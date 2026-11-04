import { spawn, execSync, ChildProcess } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';

const API_PORT = 4000;

async function checkHttp(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    http.get(url, (res) => {
      resolve(res.statusCode === 200);
    }).on('error', () => resolve(false));
  });
}

async function waitForHttp(url: string, maxRetries = 20): Promise<void> {
  for (let i = 0; i < maxRetries; i++) {
    if (await checkHttp(url)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

async function main() {
  console.log('Starting staging API for load testing...');
  const apiProc = spawn('node', ['apps/api/dist/main.js'], {
    env: { ...process.env, PORT: String(API_PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await waitForHttp(`http://localhost:${API_PORT}/readyz`);
    console.log(`✅ Staging API healthy on port ${API_PORT}. Launching k6 load scenario...`);

    const startTimestamp = new Date().toISOString();
    console.log(`Load test start time: ${startTimestamp}`);

    let rawOutput = '';
    try {
      rawOutput = execSync(
        'docker run --rm -i --network=host grafana/k6 run - < tests/load/k6-search-and-pipeline.js',
        { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'inherit'] }
      );
    } catch (err: any) {
      rawOutput = err.stdout || err.message;
      console.error('k6 finished with error / threshold failure:', err.status);
    }

    const finishTimestamp = new Date().toISOString();
    console.log(`Load test finish time: ${finishTimestamp}`);

    console.log('\n--- RAW K6 OUTPUT ---');
    console.log(rawOutput);

    const fullReport = `=== HIRAVO ATS LOAD TEST EXECUTION RESULTS ===\n` +
      `Start Timestamp: ${startTimestamp}\n` +
      `Finish Timestamp: ${finishTimestamp}\n` +
      `Target Endpoint: http://localhost:${API_PORT}\n` +
      `Raw Output:\n\n${rawOutput}`;

    fs.writeFileSync('tests/load/k6-results.txt', fullReport);
    console.log('Results written to tests/load/k6-results.txt');
  } finally {
    apiProc.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error('Error during load test runner:', err);
  process.exit(1);
});
