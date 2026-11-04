'use client';

import { useState } from 'react';

interface CopilotMessage {
  role: 'user' | 'assistant';
  content: string;
  citations?: Array<{
    sourceId: string;
    sourceType: string;
    title: string;
    snippet: string;
    language?: string;
  }>;
}

export default function RecruiterCopilotPage() {
  const [messages, setMessages] = useState<CopilotMessage[]>([
    {
      role: 'assistant',
      content: 'Hello! I am your Hiravo Recruiter Copilot. Ask me to find matching candidates, summarize interview feedback, analyze resume evidence, or draft interview briefings.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const userText = input;
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: userText }]);
    setLoading(true);

    try {
      const token = localStorage.getItem('accessToken') || '';
      const res = await fetch('/api/v1/ai/copilot/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ message: userText }),
      });

      if (res.ok) {
        const data = await res.json();
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: data.message,
            citations: data.citations,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: 'Sorry, I encountered an issue fulfilling your request. Please try again.',
          },
        ]);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: 'Network connection failure while communicating with AI copilot.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto py-8 px-4">
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden flex flex-col h-[750px]">
        {/* Header */}
        <div className="p-4 bg-indigo-900 text-white flex justify-between items-center border-b">
          <div>
            <h1 className="text-xl font-bold flex items-center gap-2">
              <span className="p-1 bg-indigo-700 rounded text-sm">AI</span> Recruiter Copilot
            </h1>
            <p className="text-xs text-indigo-200">Assistive Recruitment Intelligence & Grounded Evidence</p>
          </div>
          <span className="text-xs bg-indigo-800 text-indigo-200 px-2 py-1 rounded">
            Decision-Support Only
          </span>
        </div>

        {/* Message History */}
        <div className="flex-1 p-6 overflow-y-auto space-y-4 bg-gray-50">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-2xl px-4 py-3 rounded-lg text-sm shadow-sm ${
                  m.role === 'user'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white border border-gray-200 text-gray-900'
                }`}
              >
                <p className="whitespace-pre-wrap">{m.content}</p>

                {/* Evidence Citations */}
                {m.citations && m.citations.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-gray-100 text-xs text-gray-500 space-y-1">
                    <span className="font-semibold text-gray-700 block">Verified Evidence Citations:</span>
                    {m.citations.map((c, cIdx) => (
                      <div key={cIdx} className="bg-gray-50 p-2 rounded border border-gray-200">
                        <span className="font-medium text-indigo-700">{c.title}</span> ({c.language?.toUpperCase() || 'EN'}): {c.snippet}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2 text-sm text-gray-500 italic">
              <span className="animate-spin text-lg">⏳</span> Analyzing candidate evidence and generating response...
            </div>
          )}
        </div>

        {/* Input */}
        <form onSubmit={sendMessage} className="p-4 bg-white border-t border-gray-200 flex gap-2">
          <input
            type="text"
            className="flex-1 border border-gray-300 rounded px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            placeholder="Ask Copilot (e.g. 'Find candidates with Python and PostgreSQL', 'Summarize interview feedback')..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="bg-indigo-600 text-white px-6 py-2 rounded text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
          >
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
