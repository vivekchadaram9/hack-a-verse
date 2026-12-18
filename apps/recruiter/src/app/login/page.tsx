'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Building2, Lock, Mail, User } from 'lucide-react';
import { Button, SignalBenchLogo } from '@signalbench/ui';
import { apiFetch, saveAuthSession } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [orgName, setOrgName] = useState('');
  const [fullName, setFullName] = useState('');
  const [industry, setIndustry] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data =
        mode === 'login'
          ? await apiFetch('/api/v1/auth/login', {
              method: 'POST',
              body: JSON.stringify({ email, password }),
            })
          : await apiFetch('/api/v1/auth/register-org', {
              method: 'POST',
              body: JSON.stringify({
                organisation_name: orgName,
                full_name: fullName,
                email,
                password,
                ...(industry.trim() ? { industry: industry.trim() } : {}),
              }),
            });

      saveAuthSession(data.access_token, data.user, data.organisation);
      router.replace('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] px-4 py-12">
      <div className="w-full max-w-[440px]">
        <div className="mb-6 flex flex-col items-center text-center">
          <SignalBenchLogo />
          <p className="mt-2 text-sm text-[#475569]">
            Enterprise Technical Coding &amp; Workplace Behavioural Assessment Platform
          </p>
        </div>

        <div className="rounded-[16px] border border-[#E2E8F0] bg-white p-7 shadow-sm">
          <div className="mb-6 grid grid-cols-2 rounded-[10px] bg-[#F1F5F9] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`rounded-[8px] py-2 text-sm font-semibold transition-colors cursor-pointer ${
                mode === 'login' ? 'bg-white text-[#1E296B] shadow-xs' : 'text-[#64748B]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`rounded-[8px] py-2 text-sm font-semibold transition-colors cursor-pointer ${
                mode === 'register' ? 'bg-white text-[#1E296B] shadow-xs' : 'text-[#64748B]'
              }`}
            >
              Create Organisation
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-[8px] border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                    Organisation name
                  </label>
                  <div className="relative">
                    <Building2 className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#94A3B8]" />
                    <input
                      type="text"
                      required
                      value={orgName}
                      onChange={(e) => setOrgName(e.target.value)}
                      placeholder="Enter organisation name"
                      className="w-full rounded-[8px] border border-[#CBD5E1] py-2 pl-9 pr-3 text-sm focus:border-[#6D5DFC] focus:outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                      Full name
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#94A3B8]" />
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Your full name"
                        className="w-full rounded-[8px] border border-[#CBD5E1] py-2 pl-9 pr-3 text-sm focus:border-[#6D5DFC] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                      Industry
                    </label>
                    <input
                      type="text"
                      value={industry}
                      onChange={(e) => setIndustry(e.target.value)}
                      placeholder="e.g. Software"
                      className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#6D5DFC] focus:outline-none"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                Work email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#94A3B8]" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full rounded-[8px] border border-[#CBD5E1] py-2 pl-9 pr-3 text-sm focus:border-[#6D5DFC] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#94A3B8]" />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-[8px] border border-[#CBD5E1] py-2 pl-9 pr-3 text-sm focus:border-[#6D5DFC] focus:outline-none"
                />
              </div>
            </div>

            <Button type="submit" variant="primary" size="lg" loading={loading} className="w-full">
              {mode === 'login' ? 'Sign in to workspace' : 'Create organisation workspace'}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
