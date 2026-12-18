'use client';

import React, { useEffect, useState } from 'react';
import {
  Copy,
  Key,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Webhook,
} from 'lucide-react';
import { WebhookEventType } from '@signalbench/contracts';
import { Button } from '@signalbench/ui';
import { RecruiterShell } from '@/components/RecruiterShell';
import { WorkflowStatusPill } from '@/components/AssessmentBadges';
import { apiFetch } from '@/lib/api';

const ALL_WEBHOOK_EVENTS: WebhookEventType[] = [
  'campaign.created',
  'campaign.updated',
  'skills.extracted',
  'candidates.imported',
  'assessment.generated',
  'assessment.scheduled',
  'assessment.invitation.sent',
  'candidate.email_verified',
  'assessment.started',
  'assessment.proctoring_flagged',
  'assessment.submitted',
  'assessment.evaluation.started',
  'assessment.evaluation.completed',
  'assessment.report.generated',
  'assessment.expired',
  'assessment.cancelled',
];

const API_CONTRACT_LIST = [
  'POST /api/v1/integrations/campaigns',
  'PATCH /api/v1/integrations/campaigns/:campaignId',
  'POST /api/v1/integrations/campaigns/:campaignId/jd',
  'POST /api/v1/integrations/campaigns/:campaignId/candidates',
  'POST /api/v1/integrations/campaigns/:campaignId/generate',
  'POST /api/v1/integrations/campaigns/:campaignId/schedule',
  'POST /api/v1/integrations/assessments/:ccId/reschedule',
  'POST /api/v1/integrations/assessments/:ccId/cancel',
  'GET  /api/v1/integrations/campaigns/:campaignId/status',
  'GET  /api/v1/integrations/campaigns/:campaignId/results',
  'GET  /api/v1/integrations/reports/:campaignCandidateId',
];

export default function IntegrationsPage() {
  const [apiKeys, setApiKeys] = useState<any[]>([]);
  const [webhooks, setWebhooks] = useState<any[]>([]);
  const [deliveries, setDeliveries] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Create Webhook state
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookDesc, setWebhookDesc] = useState('');
  const [selectedEvents, setSelectedEvents] = useState<WebhookEventType[]>([
    'campaign.created',
    'skills.extracted',
    'assessment.scheduled',
    'assessment.started',
    'assessment.submitted',
    'assessment.report.generated',
  ]);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);

  // Create API Key state
  const [keyName, setKeyName] = useState('');
  const [revealedApiKey, setRevealedApiKey] = useState<string | null>(null);

  const loadData = async () => {
    try {
      const [kRes, wRes, dRes, jRes] = await Promise.all([
        apiFetch<{ api_keys: any[] }>('/api/v1/integrations/api-keys'),
        apiFetch<{ webhooks: any[] }>('/api/v1/integrations/webhooks'),
        apiFetch<{ deliveries: any[] }>('/api/v1/integrations/webhooks/deliveries'),
        apiFetch<{ jobs: any[] }>('/api/v1/jobs'),
      ]);
      setApiKeys(kRes.api_keys ?? []);
      setWebhooks(wRes.webhooks ?? []);
      setDeliveries(dRes.deliveries ?? []);
      setJobs(jRes.jobs ?? []);
    } catch {
      // handled by shell
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const created = await apiFetch<any>('/api/v1/integrations/webhooks', {
        method: 'POST',
        body: JSON.stringify({
          url: webhookUrl,
          description: webhookDesc,
          subscribed_events: selectedEvents,
        }),
      });
      setRevealedSecret(created.signing_secret);
      setWebhookUrl('');
      setWebhookDesc('');
      setToast('Webhook endpoint saved with HMAC-SHA256 signing secret');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create webhook');
    }
  };

  const handleCreateApiKey = async () => {
    if (!keyName.trim()) {
      setError('Enter a descriptive API key label before generating.');
      return;
    }
    setError(null);
    try {
      const created = await apiFetch<any>('/api/v1/integrations/api-keys', {
        method: 'POST',
        body: JSON.stringify({
          name: keyName.trim(),
          scopes: [
            'campaigns:read',
            'campaigns:write',
            'candidates:write',
            'reports:read',
            'webhooks:manage',
          ],
          expires_in_days: 180,
        }),
      });
      setRevealedApiKey(created.raw_key);
      setKeyName('');
      setToast('Created scoped integration API key');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create API key');
    }
  };

  const revokeApiKey = async (id: string) => {
    await apiFetch(`/api/v1/integrations/api-keys/${id}`, { method: 'DELETE' });
    setToast('API key revoked');
    await loadData();
  };

  const toggleWebhook = async (id: string, isActive: boolean) => {
    await apiFetch(`/api/v1/integrations/webhooks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: !isActive }),
    });
    await loadData();
  };

  const testPingWebhook = async (id: string) => {
    setError(null);
    try {
      const res = await apiFetch<{ delivered: boolean; deliveryId?: string }>(
        `/api/v1/integrations/webhooks/${id}/test`,
        { method: 'POST' }
      );
      setToast(
        res.delivered
          ? 'Test webhook ping delivered (HTTP 2xx)'
          : 'Test webhook ping recorded as failed/queued — check delivery log'
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Webhook test ping failed');
    }
  };

  const deleteWebhook = async (id: string) => {
    setError(null);
    try {
      await apiFetch(`/api/v1/integrations/webhooks/${id}`, { method: 'DELETE' });
      setToast('Webhook endpoint deleted');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete webhook');
    }
  };

  const copyPayloadSample = async () => {
    const sample = {
      event_id: 'evt_0193...',
      event_type: 'assessment.report.generated',
      event_version: '2026-04-01',
      organisation_id: 'org_...',
      campaign_id: 'cmp_...',
      candidate_reference: {
        campaign_candidate_id: 'cc_...',
        external_candidate_id: 'ats_cand_123',
      },
      assessment_reference: {
        assigned_assessment_type: 'COMBINED',
        status: 'REPORT_READY',
      },
      timestamp: new Date().toISOString(),
      data: {
        coding_score_pct: 85,
        shortlist_status: 'SHORTLISTED',
      },
    };
    await copyText(JSON.stringify(sample, null, 2), 'sample webhook payload');
  };

  const manualRetry = async (delId: string) => {
    await apiFetch(`/api/v1/integrations/webhooks/deliveries/${delId}/retry`, {
      method: 'POST',
    });
    setToast('Triggered manual webhook retry');
    await loadData();
  };

  const copyText = async (val: string, label: string) => {
    await navigator.clipboard.writeText(val).catch(() => undefined);
    setToast(`Copied ${label}`);
  };

  return (
    <RecruiterShell
      breadcrumb="Integrations"
      title="Integrations & webhooks"
      subtitle="Configure HMAC-SHA256 webhook endpoints, scoped X-API-Key credentials for WelHire or any ATS, and inspect delivery logs."
      headerAction={
        <Button variant="secondary" size="sm" onClick={() => void loadData()}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh logs
        </Button>
      }
      toastMessage={toast}
      onDismissToast={() => setToast(null)}
    >
      {error && (
        <div className="mb-5 rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#B91C1C]">
          {error}
        </div>
      )}

      {/* One-Time Revealed Credentials Banner */}
      {(revealedSecret || revealedApiKey) && (
        <div className="mb-6 rounded-[12px] border border-[#A7F3D0] bg-[#ECFDF5] p-4 space-y-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-[#064E3B]">
            <ShieldCheck className="h-4 w-4 text-[#059669]" />
            Copy your secret now — it will not be shown in full again
          </div>
          {revealedApiKey && (
            <div className="flex items-center justify-between gap-2 rounded bg-white p-2.5 border border-[#A7F3D0]">
              <code className="font-mono text-[#0F172A] break-all">{revealedApiKey}</code>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void copyText(revealedApiKey, 'API Key')}
              >
                <Copy className="h-3 w-3" /> Copy
              </Button>
            </div>
          )}
          {revealedSecret && (
            <div className="flex items-center justify-between gap-2 rounded bg-white p-2.5 border border-[#A7F3D0]">
              <code className="font-mono text-[#0F172A] break-all">{revealedSecret}</code>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void copyText(revealedSecret, 'Webhook Secret')}
              >
                <Copy className="h-3 w-3" /> Copy
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Top 2-Column Grid: Webhook Endpoint + API Contracts */}
      <div className="mb-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Webhook Endpoint Config */}
        <form
          onSubmit={handleCreateWebhook}
          className="rounded-[14px] border border-[#E2E8F0] bg-white p-6 shadow-xs space-y-4"
        >
          <div className="flex items-center gap-2">
            <Webhook className="h-4 w-4 text-[#6D5DFC]" />
            <h2 className="text-[15px] font-bold text-[#0F172A]">Webhook endpoint configuration</h2>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#334155]">
                Endpoint URL
              </label>
              <input
                type="url"
                required
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://your-ats.example.com/webhooks/assessments"
                className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#334155]">
                Signing method &amp; label
              </label>
              <input
                type="text"
                value={webhookDesc}
                onChange={(e) => setWebhookDesc(e.target.value)}
                placeholder="Production ATS Webhook Receiver"
                className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-xs"
              />
              <p className="mt-1 text-[10px] text-[#64748B]">
                HMAC-SHA256 (t=&lt;ts&gt;,v1=&lt;hex&gt;) · ±300s replay protection
              </p>
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold text-[#334155]">
              Subscribed events ({selectedEvents.length})
            </label>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {ALL_WEBHOOK_EVENTS.map((ev) => (
                <label
                  key={ev}
                  className="flex cursor-pointer items-center gap-2 rounded border border-[#E2E8F0] px-2.5 py-1.5 text-[11px] font-mono text-[#334155] hover:bg-[#F8FAFC]"
                >
                  <input
                    type="checkbox"
                    checked={selectedEvents.includes(ev)}
                    onChange={() =>
                      setSelectedEvents((prev) =>
                        prev.includes(ev) ? prev.filter((x) => x !== ev) : [...prev, ev]
                      )
                    }
                  />
                  {ev}
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="md">
              <Plus className="h-4 w-4" />
              Save webhook endpoint
            </Button>
          </div>
        </form>

        {/* API Keys & WelHire REST Contracts */}
        <div className="space-y-6">
          <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Key className="h-4 w-4 text-[#1E296B]" />
                <h2 className="text-[15px] font-bold text-[#0F172A]">API keys (X-API-Key)</h2>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  className="h-8 rounded-[6px] border border-[#CBD5E1] px-2.5 text-xs"
                  placeholder="Key label (e.g. WelHire Production)"
                />
                <Button variant="accent" size="sm" onClick={handleCreateApiKey}>
                  Generate key
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              {apiKeys.map((k) => (
                <div
                  key={k._id}
                  className="flex items-center justify-between rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#0F172A]">{k.name}</p>
                    <p className="font-mono text-[11px] text-[#64748B]">
                      {k.key_prefix}_•••••••• · {k.scopes?.join(', ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <WorkflowStatusPill status={k.status} />
                    {k.status === 'ACTIVE' && (
                      <button
                        type="button"
                        onClick={() => void revokeApiKey(k._id)}
                        className="text-[#DC2626] hover:underline"
                        aria-label="Revoke key"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {apiKeys.length === 0 && (
                <p className="text-xs text-[#64748B]">
                  No API keys provisioned yet. Generate one for WelHire or external ATS consumers.
                </p>
              )}
            </div>
          </div>

          <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-6 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[15px] font-bold text-[#0F172A]">
                ATS / WelHire REST integration contracts
              </h3>
              <Button variant="secondary" size="sm" onClick={() => void copyPayloadSample()}>
                <Copy className="h-3.5 w-3.5" />
                Copy payload sample
              </Button>
            </div>
            <div className="rounded-[10px] bg-[#0B1020] p-3.5 font-mono text-[11px] text-slate-200 space-y-1">
              {API_CONTRACT_LIST.map((line) => (
                <div key={line}>{line}</div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Active Endpoints + Delivery Logs + Background Jobs */}
      <div className="space-y-6">
        {webhooks.length > 0 && (
          <div className="rounded-[14px] border border-[#E2E8F0] bg-white shadow-xs">
            <div className="border-b border-[#E2E8F0] px-5 py-4">
              <h3 className="text-[15px] font-bold text-[#0F172A]">
                Registered webhook endpoints ({webhooks.length})
              </h3>
            </div>
            <div className="divide-y divide-[#E2E8F0]">
              {webhooks.map((w) => (
                <div
                  key={w._id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
                >
                  <div>
                    <p className="font-mono font-semibold text-[#0F172A]">{w.url}</p>
                    <p className="text-[#64748B]">
                      {w.description} · {w.subscribed_events?.length ?? 0} events · Secret:{' '}
                      {w.signing_secret}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <WorkflowStatusPill status={w.is_active ? 'ACTIVE' : 'PAUSED'} />
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void testPingWebhook(w._id)}
                    >
                      <Send className="h-3.5 w-3.5" />
                      Test ping
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void toggleWebhook(w._id, w.is_active)}
                    >
                      {w.is_active ? 'Pause' : 'Activate'}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void deleteWebhook(w._id)}
                      className="text-[#DC2626]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="rounded-[14px] border border-[#E2E8F0] bg-white shadow-xs">
          <div className="border-b border-[#E2E8F0] px-5 py-4">
            <h3 className="text-[15px] font-bold text-[#0F172A]">
              Webhook deliveries &amp; background processing logs
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-semibold text-[#64748B]">
                <tr>
                  <th className="px-5 py-3">Event / Job ID</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Attempt</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Latency / Detail</th>
                  <th className="px-5 py-3 text-right">Retry</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {deliveries.map((d) => (
                  <tr key={d._id}>
                    <td className="px-5 py-3 font-mono text-[#0F172A]">{d.webhook_event_id}</td>
                    <td className="px-4 py-3">Webhook Delivery</td>
                    <td className="px-4 py-3 sb-tabular">
                      {d.attempt_number}/{d.max_attempts ?? 3}
                    </td>
                    <td className="px-4 py-3">
                      <WorkflowStatusPill status={d.status} />
                    </td>
                    <td className="px-4 py-3 text-[#475569] sb-tabular">
                      HTTP {d.http_status ?? 'ERR'} · {d.latency_ms} ms
                    </td>
                    <td className="px-5 py-3 text-right">
                      {d.status !== 'DELIVERED' && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void manualRetry(d._id)}
                        >
                          Retry now
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
                {jobs.slice(0, 10).map((j) => (
                  <tr key={j._id}>
                    <td className="px-5 py-3 font-mono text-[#0F172A]">{j._id}</td>
                    <td className="px-4 py-3 font-mono">{j.job_type}</td>
                    <td className="px-4 py-3 sb-tabular">
                      {j.attempt}/{j.max_attempts}
                    </td>
                    <td className="px-4 py-3">
                      <WorkflowStatusPill status={j.status} />
                    </td>
                    <td className="px-4 py-3 text-[#64748B]">
                      {j.error_message || `Resource ${j.resource_id}`}
                    </td>
                    <td className="px-5 py-3 text-right text-[#64748B]">—</td>
                  </tr>
                ))}
                {deliveries.length === 0 && jobs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-[#64748B]">
                      No webhook deliveries or async jobs logged yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </RecruiterShell>
  );
}
