'use client';

import { useState } from 'react';

interface SearchResult {
  candidateId: string;
  fullName: string;
  email: string;
  location?: string;
  skills?: string[];
  relevanceScore: number;
  matchedSnippet?: string;
  language: string;
}

export default function SemanticSearchPage() {
  const [query, setQuery] = useState('');
  const [language, setLanguage] = useState<'en' | 'fr' | 'ar' | ''>('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || loading) return;

    setLoading(true);
    setSearched(true);

    try {
      const token = localStorage.getItem('accessToken') || '';
      const res = await fetch('/api/v1/ai/search/semantic', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          query,
          language: language || undefined,
          limit: 20,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setResults(data.results || []);
      } else {
        setResults([]);
      }
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto py-8 px-4">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Semantic & Multilingual Candidate Search</h1>
        <p className="text-sm text-gray-600">
          Find candidates using natural-language concepts, technical skills, and multilingual resume indexing.
        </p>
      </div>

      {/* Search Bar */}
      <form onSubmit={handleSearch} className="bg-white p-4 rounded-lg shadow-sm border border-gray-200 mb-6 flex flex-col md:flex-row gap-4">
        <input
          type="text"
          className="flex-1 border border-gray-300 rounded px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          placeholder="Natural-language search (e.g. 'Senior distributed systems engineer with high throughput data pipeline experience')..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          className="border border-gray-300 rounded px-3 py-2 text-sm bg-white"
          value={language}
          onChange={(e) => setLanguage(e.target.value as any)}
        >
          <option value="">All Languages</option>
          <option value="en">English</option>
          <option value="fr">French (Français)</option>
          <option value="ar">Arabic (العربية)</option>
        </select>
        <button
          type="submit"
          disabled={loading || !query.trim()}
          className="bg-indigo-600 text-white px-6 py-2 rounded text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
        >
          {loading ? 'Searching...' : 'Search'}
        </button>
      </form>

      {/* Results */}
      <div className="space-y-4">
        {results.map((r) => (
          <div key={r.candidateId} className="bg-white p-5 rounded-lg shadow-sm border border-gray-200 hover:border-indigo-300 transition">
            <div className="flex justify-between items-start mb-2">
              <div>
                <h3 className="text-lg font-bold text-gray-900">{r.fullName}</h3>
                <p className="text-sm text-gray-500">{r.email} • {r.location || 'Remote'}</p>
              </div>
              <span className="px-2.5 py-1 bg-green-50 text-green-700 border border-green-200 text-xs font-semibold rounded-full">
                Match Relevance: {Math.round(r.relevanceScore * 100)}%
              </span>
            </div>

            {r.matchedSnippet && (
              <p className="text-sm text-gray-700 bg-gray-50 p-3 rounded mb-3 border border-gray-100 font-mono text-xs">
                "...{r.matchedSnippet}"
              </p>
            )}

            {r.skills && r.skills.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {r.skills.map((s, idx) => (
                  <span key={idx} className="bg-indigo-50 text-indigo-700 text-xs px-2 py-0.5 rounded font-medium">
                    {s}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}

        {searched && results.length === 0 && !loading && (
          <div className="bg-white p-8 text-center rounded-lg border border-gray-200 text-gray-500">
            No candidates matched your semantic search criteria. Try broadening your keywords.
          </div>
        )}
      </div>
    </div>
  );
}
