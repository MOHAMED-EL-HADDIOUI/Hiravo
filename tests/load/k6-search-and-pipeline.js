import http from 'k6/http';
import { check, sleep } from 'k6';

// Hiravo ATS - Production Load Test Scenario (k6)
// Targets: Authentication, Candidate Search, Job Pipeline Retrieval
export const options = {
  stages: [
    { duration: '30s', target: 20 },  // Ramp up to 20 concurrent users
    { duration: '1m', target: 50 },   // Sustained load at 50 concurrent users
    { duration: '20s', target: 100 }, // Peak burst load at 100 users
    { duration: '30s', target: 0 },   // Ramp down
  ],
  thresholds: {
    // Production Service Level Objectives (SLOs)
    http_req_duration: ['p(95)<250', 'p(99)<500'], // 95% of requests under 250ms, 99% under 500ms
    http_req_failed: ['rate<0.01'],                 // Error rate < 1%
  },
};

const BASE_URL = __ENV.API_URL || 'http://localhost:4000';

export default function () {
  // 1. Recruiter Authentication
  const loginRes = http.post(
    `${BASE_URL}/api/v1/auth/login`,
    JSON.stringify({
      email: 'recruiter@acme.com',
      password: 'Password123!',
    }),
    { headers: { 'Content-Type': 'application/json' } }
  );

  check(loginRes, {
    'login status is 200 or 201': (r) => r.status === 200 || r.status === 201,
  });

  const token = loginRes.json('tokens.accessToken');
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  sleep(1);

  // 2. Published Jobs Retrieval
  const jobsRes = http.get(`${BASE_URL}/api/v1/jobs`, { headers: authHeaders });
  check(jobsRes, {
    'jobs retrieval status is 200': (r) => r.status === 200,
  });

  const jobsData = jobsRes.json();
  const jobsList = Array.isArray(jobsData) ? jobsData : (jobsData.items || []);
  const firstJobId = jobsList.length > 0 ? jobsList[0].id : null;

  sleep(1);

  // 3. Candidate Search & Filtering
  const searchRes = http.get(`${BASE_URL}/api/v1/candidates?search=engineer&limit=20`, {
    headers: authHeaders,
  });
  check(searchRes, {
    'candidate search status is 200': (r) => r.status === 200,
  });

  sleep(1);

  // 4. Recruitment Pipeline Retrieval
  if (firstJobId) {
    const pipelineRes = http.get(
      `${BASE_URL}/api/v1/jobs/${firstJobId}/pipeline`,
      { headers: authHeaders }
    );
    check(pipelineRes, {
      'pipeline retrieval status is 200': (r) => r.status === 200,
    });
  }

  sleep(1);
}
