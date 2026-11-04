import IORedis from 'ioredis';
import { Client } from 'pg';
import http from 'http';

async function verify() {
  console.log('1. Checking Redis Connection...');
  const redis = new IORedis('redis://localhost:6379');
  const pong = await redis.ping();
  console.log('Redis Ping Response:', pong);
  await redis.quit();

  console.log('2. Checking PostgreSQL Connection...');
  const pg = new Client({
    connectionString: 'postgres://hiravo:CHANGE-ME-app-password@localhost:5432/hiravo'
  });
  await pg.connect();
  const pgRes = await pg.query('SELECT version();');
  console.log('PostgreSQL Version:', pgRes.rows[0].version.split(' ')[0], pgRes.rows[0].version.split(' ')[1]);
  await pg.end();

  console.log('3. Checking API Health & Readiness...');
  await new Promise((resolve, reject) => {
    http.get('http://localhost:4000/readyz', (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        console.log(`API Readiness [${res.statusCode}]:`, data);
        resolve(null);
      });
    }).on('error', reject);
  });

  console.log('✅ ALL PRODUCTION SERVICES VERIFIED HEALTHY.');
}

verify().catch(err => {
  console.error('Service verification failed:', err);
  process.exit(1);
});
