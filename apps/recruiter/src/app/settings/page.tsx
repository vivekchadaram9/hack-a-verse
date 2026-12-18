'use client';

import React, { useEffect, useState } from 'react';
import { Building2, Mail, Save, Send, UserPlus } from 'lucide-react';
import { Button } from '@signalbench/ui';
import { RecruiterShell } from '@/components/RecruiterShell';
import { WorkflowStatusPill } from '@/components/AssessmentBadges';
import { apiFetch } from '@/lib/api';

export default function SettingsPage() {
  const [orgName, setOrgName] = useState('');
  const [industry, setIndustry] = useState('');
  const [supportEmail, setSupportEmail] = useState('');
  const [retentionDays, setRetentionDays] = useState(180);
  const [users, setUsers] = useState<any[]>([]);
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePassword, setInvitePassword] = useState('');
  const [inviteRole, setInviteRole] = useState<'ORG_ADMIN' | 'RECRUITER' | 'HIRING_MANAGER'>(
    'RECRUITER'
  );
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('587');
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [smtpFrom, setSmtpFrom] = useState('');
  const [smtpUserMasked, setSmtpUserMasked] = useState('');
  const [smtpLastError, setSmtpLastError] = useState<string | null>(null);
  const [testEmailTo, setTestEmailTo] = useState('');
  const [smtpBusy, setSmtpBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSettings = async () => {
    try {
      const [org, team, smtp] = await Promise.all([
        apiFetch<any>('/api/v1/org/settings'),
        apiFetch<{ users: any[] }>('/api/v1/org/users'),
        apiFetch<any>('/api/v1/org/smtp').catch(() => null),
      ]);
      setOrgName(org.name ?? '');
      setIndustry(org.industry ?? '');
      setSupportEmail(org.support_email ?? '');
      setRetentionDays(org.data_retention_days ?? 180);
      setUsers(team.users ?? []);
      if (smtp) {
        setSmtpConfigured(Boolean(smtp.configured));
        setSmtpHost(smtp.host ?? '');
        setSmtpPort(String(smtp.port ?? 587));
        setSmtpSecure(Boolean(smtp.secure));
        setSmtpUserMasked(smtp.user_masked ?? '');
        setSmtpFrom(smtp.from ?? '');
        setSmtpLastError(smtp.last_error ?? null);
      }
    } catch {
      // handled by shell
    }
  };

  useEffect(() => {
    void loadSettings();
  }, []);

  const saveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/v1/org/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          name: orgName,
          industry,
          support_email: supportEmail,
          data_retention_days: Number(retentionDays),
        }),
      });
      setToast('Organisation settings updated');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update settings');
    }
  };

  const inviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/v1/org/users', {
        method: 'POST',
        body: JSON.stringify({
          full_name: inviteName,
          email: inviteEmail,
          role: inviteRole,
          ...(invitePassword.trim() ? { password: invitePassword.trim() } : {}),
        }),
      });
      setInviteName('');
      setInviteEmail('');
      setInvitePassword('');
      setToast('Team member added to organisation');
      await loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add member');
    }
  };

  const updateUser = async (
    userId: string,
    patch: { role?: 'ORG_ADMIN' | 'RECRUITER' | 'HIRING_MANAGER'; status?: 'ACTIVE' | 'DISABLED' }
  ) => {
    setError(null);
    try {
      await apiFetch(`/api/v1/org/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setToast('Updated team member permissions');
      await loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user');
    }
  };

  const saveSmtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSmtpBusy(true);
    try {
      const updated = await apiFetch<any>('/api/v1/org/smtp', {
        method: 'PUT',
        body: JSON.stringify({
          host: smtpHost.trim(),
          port: Number(smtpPort) || 587,
          secure: smtpSecure,
          user: smtpUser.trim(),
          pass: smtpPass,
          from: smtpFrom.trim(),
        }),
      });
      setSmtpConfigured(Boolean(updated.configured));
      setSmtpUserMasked(updated.user_masked ?? '');
      setSmtpLastError(null);
      setSmtpPass('');
      setToast('SMTP transport verified & configured for live email delivery');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SMTP configuration failed';
      setSmtpLastError(msg);
      setError(msg);
    } finally {
      setSmtpBusy(false);
    }
  };

  const sendSmtpTest = async () => {
    if (!testEmailTo.trim()) {
      setError('Enter a recipient email address to send a test email.');
      return;
    }
    setError(null);
    setSmtpBusy(true);
    try {
      const res = await apiFetch<{ delivered: boolean; error?: string; message?: string }>(
        '/api/v1/org/smtp/test',
        {
          method: 'POST',
          body: JSON.stringify({ to: testEmailTo.trim() }),
        }
      );
      if (res.delivered) {
        setSmtpLastError(null);
        setToast(`Test email sent via Nodemailer to ${testEmailTo.trim()}`);
      } else {
        const msg = res.error || res.message || 'SMTP delivery failed — check credentials above';
        setSmtpLastError(msg);
        setError(msg);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send test email');
    } finally {
      setSmtpBusy(false);
    }
  };

  return (
    <RecruiterShell
      breadcrumb="Team & Settings"
      title="Organisation & team management"
      subtitle="Manage multi-tenant organisation retention policies and role-based access control."
      toastMessage={toast}
      onDismissToast={() => setToast(null)}
    >
      {error && (
        <div className="mb-5 rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#B91C1C]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          onSubmit={saveOrg}
          className="rounded-[14px] border border-[#E2E8F0] bg-white p-6 shadow-xs space-y-4"
        >
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#1E296B]" />
            <h2 className="text-[15px] font-bold text-[#0F172A]">Organisation settings</h2>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#334155]">
              Organisation name
            </label>
            <input
              type="text"
              required
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#334155]">Industry</label>
              <input
                type="text"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#334155]">
                Data retention (days)
              </label>
              <input
                type="number"
                min={30}
                max={1825}
                value={retentionDays}
                onChange={(e) => setRetentionDays(Number(e.target.value))}
                className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-sm sb-tabular"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#334155]">
              Candidate support email
            </label>
            <input
              type="email"
              value={supportEmail}
              onChange={(e) => setSupportEmail(e.target.value)}
              className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="md">
              <Save className="h-4 w-4" />
              Save settings
            </Button>
          </div>
        </form>

        <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-6 shadow-xs space-y-5">
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-[#6D5DFC]" />
            <h2 className="text-[15px] font-bold text-[#0F172A]">User &amp; role management</h2>
          </div>

          <form onSubmit={inviteMember} className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              required
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="Full name"
              className="rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-xs"
            />
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="Work email"
              className="rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-xs"
            />
            <input
              type="password"
              minLength={8}
              value={invitePassword}
              onChange={(e) => setInvitePassword(e.target.value)}
              placeholder="Initial password (optional, min 8 chars)"
              className="rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-xs"
            />
            <div className="flex gap-2">
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as any)}
                className="flex-1 rounded-[8px] border border-[#CBD5E1] bg-white px-2.5 py-2 text-xs font-medium"
              >
                <option value="RECRUITER">Recruiter</option>
                <option value="HIRING_MANAGER">Hiring Manager</option>
                <option value="ORG_ADMIN">Org Admin</option>
              </select>
              <Button type="submit" variant="accent" size="sm">
                Add user
              </Button>
            </div>
          </form>

          <div className="divide-y divide-[#E2E8F0] rounded-[10px] border border-[#E2E8F0]">
            {users.map((u) => (
              <div
                key={u._id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-[#0F172A]">{u.full_name}</p>
                  <p className="text-[#64748B]">{u.email_lower}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`Role for ${u.full_name}`}
                    value={u.role}
                    onChange={(e) =>
                      void updateUser(u._id, {
                        role: e.target.value as 'ORG_ADMIN' | 'RECRUITER' | 'HIRING_MANAGER',
                      })
                    }
                    className="h-8 rounded-[6px] border border-[#CBD5E1] bg-white px-2 text-xs font-semibold text-[#1E296B]"
                  >
                    <option value="ORG_ADMIN">ORG_ADMIN</option>
                    <option value="RECRUITER">RECRUITER</option>
                    <option value="HIRING_MANAGER">HIRING_MANAGER</option>
                  </select>
                  <WorkflowStatusPill status={u.status} />
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      void updateUser(u._id, {
                        status: u.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE',
                      })
                    }
                  >
                    {u.status === 'ACTIVE' ? 'Disable' : 'Activate'}
                  </Button>
                </div>
              </div>
            ))}
            {users.length === 0 && (
              <p className="px-4 py-4 text-center text-xs text-[#64748B]">
                No team members loaded yet.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Email Delivery (Nodemailer SMTP) Configuration */}
      <div className="mt-6 rounded-[14px] border border-[#E2E8F0] bg-white p-6 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-[#1E296B]" />
            <div>
              <h2 className="text-[15px] font-bold text-[#0F172A]">
                Email delivery (Nodemailer SMTP)
              </h2>
              <p className="text-xs text-[#64748B]">
                Configure authenticated SMTP credentials for candidate OTP codes, assessment invites, and reminders.
              </p>
            </div>
          </div>
          <WorkflowStatusPill status={smtpConfigured && !smtpLastError ? 'CONNECTED' : 'NOT_CONFIGURED'} />
        </div>

        {smtpLastError && (
          <div className="rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#B91C1C]">
            <strong>Last SMTP error:</strong> {smtpLastError} (Use port <strong>587</strong> with{' '}
            <strong>Implicit SSL (465)</strong> unchecked for Outlook/Office365/Gmail STARTTLS; Gmail requires a 16-char App Password.)
          </div>
        )}

        <form onSubmit={saveSmtp} className="grid grid-cols-1 gap-3 md:grid-cols-6">
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[#334155]">SMTP Host *</label>
            <input
              type="text"
              required
              value={smtpHost}
              onChange={(e) => setSmtpHost(e.target.value)}
              placeholder="smtp.office365.com or smtp.gmail.com"
              className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-xs font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#334155]">Port *</label>
            <input
              type="number"
              required
              value={smtpPort}
              onChange={(e) => {
                const nextPort = e.target.value;
                setSmtpPort(nextPort);
                if (Number(nextPort) === 465) setSmtpSecure(true);
                else if (Number(nextPort) === 587 || Number(nextPort) === 25) setSmtpSecure(false);
              }}
              placeholder="587"
              className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-xs sb-tabular"
            />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[#334155]">
              SMTP Username * {smtpUserMasked ? `(${smtpUserMasked})` : ''}
            </label>
            <input
              type="text"
              required
              value={smtpUser}
              onChange={(e) => setSmtpUser(e.target.value)}
              placeholder="notifications@company.com"
              className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#334155]">
              App Password / Pass *
            </label>
            <input
              type="password"
              required
              value={smtpPass}
              onChange={(e) => setSmtpPass(e.target.value)}
              placeholder="••••••••••••"
              className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-xs"
            />
          </div>

          <div className="md:col-span-3">
            <label className="mb-1 block text-xs font-semibold text-[#334155]">
              From header (optional)
            </label>
            <input
              type="text"
              value={smtpFrom}
              onChange={(e) => setSmtpFrom(e.target.value)}
              placeholder="WelHire Test Labs <no-reply@company.com>"
              className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-xs"
            />
          </div>

          <div className="flex items-end md:col-span-1">
            <label
              title="Only check for port 465 implicit SSL; port 587 uses STARTTLS automatically"
              className="flex cursor-pointer items-center gap-2 rounded-[8px] border border-[#E2E8F0] px-3 py-2 text-xs font-medium text-[#334155]"
            >
              <input
                type="checkbox"
                checked={smtpSecure && Number(smtpPort) !== 587}
                disabled={Number(smtpPort) === 587}
                onChange={(e) => setSmtpSecure(e.target.checked)}
              />
              {Number(smtpPort) === 587 ? 'STARTTLS (587)' : 'Implicit SSL (465)'}
            </label>
          </div>

          <div className="flex items-end justify-end md:col-span-2">
            <Button type="submit" variant="primary" size="md" disabled={smtpBusy}>
              <Save className="h-4 w-4" />
              Verify &amp; save SMTP
            </Button>
          </div>
        </form>

        <div className="flex flex-wrap items-center gap-3 border-t border-[#E2E8F0] pt-4">
          <input
            type="email"
            value={testEmailTo}
            onChange={(e) => setTestEmailTo(e.target.value)}
            placeholder="Recipient email to verify OTP/invite delivery…"
            className="h-10 min-w-[260px] flex-1 rounded-[8px] border border-[#CBD5E1] px-3 text-xs"
          />
          <Button
            variant="secondary"
            size="md"
            onClick={() => void sendSmtpTest()}
            disabled={smtpBusy}
          >
            <Send className="h-4 w-4" />
            Send test email
          </Button>
        </div>
      </div>
    </RecruiterShell>
  );
}
