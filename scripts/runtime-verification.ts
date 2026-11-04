import { spawn, ChildProcess } from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';
import IORedis from 'ioredis';
import { Client } from 'pg';
import { Queue, QueueEvents } from 'bullmq';
import * as dotenv from 'dotenv';
import * as fs from 'node:fs';

const envPaths = ['.env', '../../.env', '../.env'];
for (const p of envPaths) {
  if (fs.existsSync(p)) {
    dotenv.config({ path: p });
    break;
  }
}

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const DATABASE_URL = process.env.DATABASE_URL || 'postgres://hiravo:CHANGE-ME-app-password@localhost:5432/hiravo';
const API_PORT = process.env.PORT || 4000;
const TENANT_ID = 'c3f3e18a-9a99-4785-8e7c-b6a95f9c6d31'; // Acme Corp

async function checkHttp(url: string): Promise<{ statusCode: number; body: string }> {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => resolve({ statusCode: res.statusCode || 0, body: data }));
    }).on('error', reject);
  });
}

async function waitForHttp(url: string, maxRetries = 20, delayMs = 500): Promise<string> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const res = await checkHttp(url);
      if (res.statusCode === 200) {
        return res.body;
      }
    } catch {
      // API still starting
    }
    await new Promise((r) => setTimeout(r, delayMs));
  }
  throw new Error(`Endpoint ${url} did not become healthy within ${maxRetries * delayMs}ms`);
}

async function main() {
  console.log('===============================================================');
  console.log('HIRAVO ATS — RUNTIME VERIFICATION (API, WORKER, REDIS, POSTGRES)');
  console.log('===============================================================\n');

  // Step 1: Verify PostgreSQL
  console.log('--- STEP 1: Verifying PostgreSQL connection ---');
  const pgClient = new Client({ connectionString: DATABASE_URL });
  await pgClient.connect();
  const pgRes = await pgClient.query('SELECT version();');
  console.log('✅ PostgreSQL connected:', pgRes.rows[0].version.split(' ')[0], pgRes.rows[0].version.split(' ')[1]);
  await pgClient.end();

  // Step 2: Verify Redis
  console.log('\n--- STEP 2: Verifying Redis connection ---');
  const redis = new IORedis(REDIS_URL);
  const pong = await redis.ping();
  console.log('✅ Redis connected:', pong);

  // Step 3: Verify MinIO
  console.log('\n--- STEP 3: Verifying MinIO Object Storage ---');
  try {
    const minioRes = await checkHttp('http://localhost:9000/minio/health/live');
    console.log(`✅ MinIO live check responded with status ${minioRes.statusCode}`);
  } catch (err: any) {
    console.warn(`MinIO live check note: ${err.message}`);
  }

  // Helper to start API
  let apiProc: ChildProcess | null = null;
  let apiLogs: string[] = [];
  const startApi = () => {
    console.log(`Starting API process (port ${API_PORT})...`);
    apiLogs = [];
    apiProc = spawn('node', ['apps/api/dist/main.js'], {
      env: { ...process.env, PORT: String(API_PORT) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    apiProc.stdout?.on('data', (d) => {
      const s = d.toString();
      apiLogs.push(s);
    });
    apiProc.stderr?.on('data', (d) => {
      const s = d.toString();
      apiLogs.push(`[STDERR] ${s}`);
    });
  };

  // Helper to start Worker
  let workerProc: ChildProcess | null = null;
  let workerLogs: string[] = [];
  const startWorker = () => {
    console.log('Starting BullMQ Worker process...');
    workerLogs = [];
    workerProc = spawn('node', ['apps/worker/dist/worker.js'], {
      env: { ...process.env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    workerProc.stdout?.on('data', (d) => {
      const s = d.toString();
      workerLogs.push(s);
    });
    workerProc.stderr?.on('data', (d) => {
      const s = d.toString();
      workerLogs.push(`[STDERR] ${s}`);
    });
  };

  // Step 4: Start API and verify health
  console.log('\n--- STEP 4: Starting Production API ---');
  startApi();
  const healthzBody = await waitForHttp(`http://localhost:${API_PORT}/healthz`);
  console.log('✅ GET /healthz returned HTTP 200:', healthzBody);

  const readyzBody = await waitForHttp(`http://localhost:${API_PORT}/readyz`);
  console.log('✅ GET /readyz returned HTTP 200:', readyzBody);

  // Step 5: Start Worker and verify Queue processing
  console.log('\n--- STEP 5: Starting Production Worker & Queue Testing ---');
  startWorker();
  await new Promise((r) => setTimeout(r, 2000)); // give worker 2s to register listeners

  const queueConnection = new IORedis(REDIS_URL, { maxRetriesPerRequest: null });
  const criticalQueue = new Queue('critical', { connection: queueConnection });
  const queueEvents = new QueueEvents('critical', { connection: queueConnection });

  const testEventId = crypto.randomUUID();
  console.log(`Submitting harmless test job to 'critical' queue (eventId: ${testEventId})...`);

  const job1 = await criticalQueue.add(
    'candidate.test_event',
    {
      tenantId: TENANT_ID,
      eventId: testEventId,
      correlationId: `corr-${Date.now()}`,
      data: { action: 'ping_test', timestamp: new Date().toISOString() },
    },
    { removeOnComplete: false }
  );

  console.log(`Job 1 submitted (id: ${job1.id}). Waiting for completion...`);
  const result1 = await job1.waitUntilFinished(queueEvents, 10000);
  console.log('✅ Job 1 processed by Worker:', result1);
  if (result1.status !== 'completed') {
    throw new Error(`Job 1 expected status 'completed', got '${result1.status}'`);
  }

  // Step 6: Test Idempotency with identical eventId
  console.log('\n--- STEP 6: Testing Job Idempotency ---');
  console.log(`Submitting duplicate job with same eventId (${testEventId})...`);
  const job2 = await criticalQueue.add(
    'candidate.test_event',
    {
      tenantId: TENANT_ID,
      eventId: testEventId,
      correlationId: `corr-dup-${Date.now()}`,
      data: { action: 'ping_test_duplicate', timestamp: new Date().toISOString() },
    },
    { removeOnComplete: false }
  );

  const result2 = await job2.waitUntilFinished(queueEvents, 10000);
  console.log('✅ Job 2 processed by Worker (Idempotency check):', result2);
  if (result2.status !== 'skipped_duplicate') {
    throw new Error(`Job 2 expected status 'skipped_duplicate', got '${result2.status}'`);
  }

  // Step 7: Restart API and Worker
  console.log('\n--- STEP 7: Restarting API and Worker concurrently ---');
  console.log('Stopping current API and Worker processes...');
  apiProc?.kill('SIGTERM');
  workerProc?.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 1500));

  console.log('Restarting API...');
  startApi();
  const restartHealthz = await waitForHttp(`http://localhost:${API_PORT}/healthz`);
  console.log('✅ Post-restart GET /healthz returned HTTP 200:', restartHealthz);

  const restartReadyz = await waitForHttp(`http://localhost:${API_PORT}/readyz`);
  console.log('✅ Post-restart GET /readyz returned HTTP 200:', restartReadyz);

  console.log('Restarting Worker...');
  startWorker();
  await new Promise((r) => setTimeout(r, 2000));

  const testEventId2 = crypto.randomUUID();
  console.log(`Submitting test job 3 after restart (eventId: ${testEventId2})...`);
  const job3 = await criticalQueue.add(
    'candidate.test_event',
    {
      tenantId: TENANT_ID,
      eventId: testEventId2,
      correlationId: `corr-restart-${Date.now()}`,
      data: { action: 'ping_test_after_restart' },
    },
    { removeOnComplete: false }
  );

  const result3 = await job3.waitUntilFinished(queueEvents, 10000);
  console.log('✅ Job 3 processed by Worker after restart:', result3);
  if (result3.status !== 'completed') {
    throw new Error(`Job 3 expected status 'completed', got '${result3.status}'`);
  }

  // Clean shutdown
  console.log('\n--- Clean shutdown of test harnesses ---');
  apiProc?.kill('SIGTERM');
  workerProc?.kill('SIGTERM');
  await queueEvents.close();
  await criticalQueue.close();
  await queueConnection.quit();
  await redis.quit();

  console.log('\n===============================================================');
  console.log('✅ API & WORKER RUNTIME VERIFICATION SUCCESSFULLY COMPLETED!');
  console.log('===============================================================');
}

main().catch((err) => {
  console.error('\n❌ Fatal error during runtime verification:', err);
  process.exit(1);
});
