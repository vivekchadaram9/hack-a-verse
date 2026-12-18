'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import type { CandidateCompletionReceiptDTO } from '@signalbench/contracts';
import { StatusPill } from '@signalbench/ui';
import { CheckCircle2, FileCheck2, ShieldCheck } from 'lucide-react';
import { CandidateShell } from '@/components/CandidateShell';
import { loadCompletionReceipt } from '@/lib/recovery';

export default function SubmissionCompletePage() {
  const params = useParams<{ inviteToken: string }>();
  const inviteToken = decodeURIComponent(params.inviteToken);
  const [receipt, setReceipt] = useState<CandidateCompletionReceiptDTO | null>(null);

  useEffect(() => {
    setReceipt(loadCompletionReceipt(inviteToken));
  }, [inviteToken]);

  return (
    <CandidateShell stepLabel="Submission Confirmed" maxWidthClass="max-w-[580px]">
      <section className="rounded-[12px] border border-[#A7F3D0] bg-white p-8 shadow-sm text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#ECFDF5] text-[#059669]">
          <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
        </div>

        <h1 className="mt-4 text-2xl font-bold text-[#0F172A]">Assessment Submitted</h1>
        <p className="mt-2 text-sm text-[#475569]">
          Thank you! Your responses have been securely persisted, locked, and queued for evaluation.
          You may now close this browser tab.
        </p>

        {receipt ? (
          <div className="mt-6 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-5 text-left space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">Confirmation Receipt</span>
              <StatusPill tone="success">{receipt.receipt_id}</StatusPill>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E2E8F0]">
              <div>
                <span className="text-[#64748B]">Assessment</span>
                <p className="mt-0.5 font-semibold text-[#0F172A]">{receipt.campaign_title}</p>
              </div>
              <div>
                <span className="text-[#64748B]">Submitted At</span>
                <p className="mt-0.5 font-mono text-[#0F172A] sb-tabular">
                  {new Date(receipt.submitted_at).toLocaleString()}
                </p>
              </div>
              {receipt.coding_questions_total > 0 && (
                <div>
                  <span className="text-[#64748B]">Coding Submissions</span>
                  <p className="mt-0.5 font-semibold text-[#0F172A] sb-tabular">
                    {receipt.coding_questions_submitted} / {receipt.coding_questions_total} problems
                  </p>
                </div>
              )}
              {receipt.psychometric_items_total > 0 && (
                <div>
                  <span className="text-[#64748B]">Workplace Style Inventory</span>
                  <p className="mt-0.5 font-semibold text-[#0F172A] sb-tabular">
                    {receipt.psychometric_items_answered} / {receipt.psychometric_items_total} items
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-6 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 flex items-center justify-center gap-2 text-xs text-[#475569]">
            <FileCheck2 className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
            <span>Your assessment session is complete and locked against further edits.</span>
          </div>
        )}

        <div className="mt-6 flex items-center justify-center gap-2 text-xs text-[#64748B]">
          <ShieldCheck className="h-4 w-4 text-[#1E296B]" aria-hidden="true" />
          <span>Temporary session credentials and local drafts have been cleared.</span>
        </div>
      </section>
    </CandidateShell>
  );
}
