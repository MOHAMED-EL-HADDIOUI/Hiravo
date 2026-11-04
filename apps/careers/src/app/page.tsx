import React from 'react';

export default function CareersLandingPage() {
  return (
    <main style={{ padding: '3rem', maxWidth: '800px', margin: '0 auto' }}>
      <h1>Hiravo Public Careers Network</h1>
      <p>Discover open requisitions across verified employer portals.</p>
      <div style={{ marginTop: '2rem' }}>
        <p>Explore demo careers sites:</p>
        <ul>
          <li>
            <a href="/acme">Acme Corporation Careers</a>
          </li>
          <li>
            <a href="/techcorp">TechCorp Global Careers</a>
          </li>
        </ul>
      </div>
    </main>
  );
}
