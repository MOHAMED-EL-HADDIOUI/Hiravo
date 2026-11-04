'use client';

import React, { useState, useEffect } from 'react';

export default function IntegrationsPage() {
  const [activeTab, setActiveTab] = useState<'sso' | 'scim' | 'webhooks' | 'api' | 'apps'>('sso');
  const [ssoConfig, setSsoConfig] = useState({
    name: 'Okta Enterprise SSO',
    providerType: 'oidc',
    issuer: 'https://acme.okta.com',
    clientId: 'hiravo-enterprise-client',
    enforceMfa: true,
    allowedDomains: ['acme.com', 'acme-corp.com'],
    isActive: true,
  });

  const [scimToken, setScimToken] = useState<string | null>(null);
  const [webhooks, setWebhooks] = useState([
    {
      id: 'wh-1',
      url: 'https://api.acme.com/recruitment/events',
      subscribedEvents: ['job.created', 'candidate.created', 'application.submitted'],
      isActive: true,
      consecutiveFailures: 0,
    },
  ]);

  const [apiKeys, setApiKeys] = useState([
    {
      id: 'key-1',
      name: 'HRIS Automated Sync Key',
      keyPrefix: 'hrv_live_9a',
      scopes: ['jobs:read', 'candidates:read', 'applications:read'],
      isActive: true,
      lastUsedAt: '2026-11-04T12:00:00Z',
    },
  ]);

  const [connectedApps, setConnectedApps] = useState([
    { id: '1', provider: 'google_calendar', name: 'Google Calendar', category: 'calendar', status: 'connected', lastSync: '10 mins ago' },
    { id: '2', provider: 'microsoft_outlook', name: 'Microsoft Outlook Calendar', category: 'calendar', status: 'disconnected', lastSync: 'Never' },
    { id: '3', provider: 'bamboohr', name: 'BambooHR Integration', category: 'hris', status: 'connected', lastSync: '1 hour ago' },
    { id: '4', provider: 'docusign', name: 'DocuSign E-Signature', category: 'esignature', status: 'connected', lastSync: '2 hours ago' },
    { id: '5', provider: 'smtp_email', name: 'Custom SMTP Server', category: 'email', status: 'connected', lastSync: 'Live' },
  ]);

  const handleGenerateScimToken = () => {
    setScimToken('scim_9f82b7c41a20e49f82b7c41a20e49f82b7c41a20e49f82b7c41a20e4');
  };

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Enterprise Integrations & Identity</h1>
        <p className="text-slate-600 mt-1">
          Configure single sign-on (SSO), SCIM 2.0 automated provisioning, webhooks, and third-party HRIS connectors.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 space-x-6 text-sm font-medium">
        {[
          { key: 'sso', label: 'Single Sign-On (SSO/SAML)' },
          { key: 'scim', label: 'SCIM 2.0 Provisioning' },
          { key: 'webhooks', label: 'Webhooks & Subscriptions' },
          { key: 'api', label: 'Developer API Keys' },
          { key: 'apps', label: 'Connected Apps' },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key as any)}
            className={`pb-3 border-b-2 transition-colors ${
              activeTab === tab.key
                ? 'border-indigo-600 text-indigo-600 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab: SSO */}
      {activeTab === 'sso' && (
        <div className="bg-white p-6 border rounded-xl shadow-sm space-y-6">
          <div className="flex justify-between items-center">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Identity Provider Federation</h2>
              <p className="text-sm text-slate-500">Supports OpenID Connect (OIDC) and SAML 2.0 with strict tenant domain isolation.</p>
            </div>
            <span className="px-3 py-1 bg-emerald-100 text-emerald-800 rounded-full text-xs font-semibold">
              Active & Enforced
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Provider Name</label>
              <input
                type="text"
                readOnly
                value={ssoConfig.name}
                className="mt-1 w-full p-2 border rounded-md bg-slate-50 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Protocol</label>
              <input
                type="text"
                readOnly
                value="OIDC (PKCE S256)"
                className="mt-1 w-full p-2 border rounded-md bg-slate-50 text-sm"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-slate-700">Issuer URI</label>
              <input
                type="text"
                readOnly
                value={ssoConfig.issuer}
                className="mt-1 w-full p-2 border rounded-md bg-slate-50 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Client ID</label>
              <input
                type="text"
                readOnly
                value={ssoConfig.clientId}
                className="mt-1 w-full p-2 border rounded-md bg-slate-50 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Allowed Email Domains</label>
              <input
                type="text"
                readOnly
                value={ssoConfig.allowedDomains.join(', ')}
                className="mt-1 w-full p-2 border rounded-md bg-slate-50 text-sm"
              />
            </div>
          </div>

          <div className="pt-4 border-t flex justify-between items-center">
            <span className="text-xs text-slate-500">Service Provider SAML Metadata: <code className="text-indigo-600">/api/v1/sso/saml/metadata</code></span>
            <button className="px-4 py-2 bg-indigo-600 text-white rounded-md text-sm font-medium hover:bg-indigo-700">
              Save SSO Configuration
            </button>
          </div>
        </div>
      )}

      {/* Tab: SCIM */}
      {activeTab === 'scim' && (
        <div className="bg-white p-6 border rounded-xl shadow-sm space-y-6">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">SCIM 2.0 User Provisioning</h2>
            <p className="text-sm text-slate-500">
              Automate employee lifecycle management from Okta, Microsoft Entra ID, or Google Workspace via RFC 7644.
            </p>
          </div>

          <div className="p-4 bg-slate-50 border rounded-lg space-y-2">
            <div className="text-xs font-semibold text-slate-700">SCIM 2.0 Base URL</div>
            <div className="font-mono text-xs bg-white p-2 border rounded select-all text-slate-800">
              https://api.hiravo.com/scim/v2
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm font-medium text-slate-700">SCIM Bearer Token</span>
              <button
                onClick={handleGenerateScimToken}
                className="px-3 py-1 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded text-xs font-medium"
              >
                Generate New Token
              </button>
            </div>
            {scimToken ? (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded font-mono text-xs break-all text-amber-900">
                {scimToken}
                <div className="text-[10px] mt-1 text-amber-700">Copy this token now; it will not be shown again.</div>
              </div>
            ) : (
              <div className="text-xs text-slate-500 italic">No token generated recently. Active tokens remain valid until rotated.</div>
            )}
          </div>
        </div>
      )}

      {/* Tab: Webhooks */}
      {activeTab === 'webhooks' && (
        <div className="bg-white p-6 border rounded-xl shadow-sm space-y-6">
          <div className="flex justify-between items-center">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Webhook Endpoints</h2>
              <p className="text-sm text-slate-500">Deliver recruitment events to external endpoints with HMAC-SHA256 signatures.</p>
            </div>
            <button className="px-3 py-1.5 bg-indigo-600 text-white rounded-md text-xs font-semibold hover:bg-indigo-700">
              + Add Endpoint
            </button>
          </div>

          <div className="divide-y border rounded-lg">
            {webhooks.map((wh) => (
              <div key={wh.id} className="p-4 flex justify-between items-center">
                <div>
                  <div className="font-mono text-xs font-semibold text-slate-900">{wh.url}</div>
                  <div className="text-xs text-slate-500 mt-1">
                    Subscribed: {wh.subscribedEvents.join(', ')}
                  </div>
                </div>
                <div className="flex items-center space-x-3">
                  <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded text-[11px] font-medium">
                    Healthy
                  </span>
                  <button className="text-xs text-slate-600 hover:text-slate-900">Test</button>
                  <button className="text-xs text-rose-600 hover:text-rose-800">Delete</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab: API Keys */}
      {activeTab === 'api' && (
        <div className="bg-white p-6 border rounded-xl shadow-sm space-y-6">
          <div className="flex justify-between items-center">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Developer Platform API Keys</h2>
              <p className="text-sm text-slate-500">Scoped keys for automated scripts and custom background integrations.</p>
            </div>
            <button className="px-3 py-1.5 bg-indigo-600 text-white rounded-md text-xs font-semibold hover:bg-indigo-700">
              + Generate API Key
            </button>
          </div>

          <div className="divide-y border rounded-lg">
            {apiKeys.map((key) => (
              <div key={key.id} className="p-4 flex justify-between items-center">
                <div>
                  <div className="text-sm font-semibold text-slate-900">{key.name}</div>
                  <div className="font-mono text-xs text-slate-500 mt-0.5">Prefix: {key.keyPrefix}••••••••</div>
                  <div className="text-[11px] text-slate-400 mt-1">Scopes: {key.scopes.join(', ')}</div>
                </div>
                <button className="text-xs text-rose-600 hover:text-rose-800 font-medium">Revoke</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab: Connected Apps */}
      {activeTab === 'apps' && (
        <div className="grid grid-cols-2 gap-4">
          {connectedApps.map((app) => (
            <div key={app.id} className="bg-white p-5 border rounded-xl shadow-sm flex justify-between items-center">
              <div>
                <div className="text-sm font-bold text-slate-900">{app.name}</div>
                <div className="text-xs text-slate-500 capitalize">{app.category} • Last Sync: {app.lastSync}</div>
              </div>
              <div className="flex items-center space-x-2">
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                    app.status === 'connected' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {app.status}
                </span>
                <button className="px-3 py-1 text-xs border rounded-md font-medium hover:bg-slate-50">
                  {app.status === 'connected' ? 'Configure' : 'Connect'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
