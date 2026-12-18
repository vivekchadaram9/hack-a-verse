'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { PsychometricItemDTO } from '@signalbench/contracts';
import { Button, StatusPill } from '@signalbench/ui';
import { ArrowLeft, ArrowRight, CheckCircle2, Info, LayoutGrid } from 'lucide-react';

const LIKERT_OPTIONS = [
  { value: '1', label: 'Strongly Disagree' },
  { value: '2', label: 'Disagree' },
  { value: '3', label: 'Neutral / Depends on Context' },
  { value: '4', label: 'Agree' },
  { value: '5', label: 'Strongly Agree' },
];

export interface PsychometricWorkspaceProps {
  items: PsychometricItemDTO[];
  responses: Record<string, string>;
  onSelectResponse: (item: PsychometricItemDTO, value: string, latencyMs: number) => void;
  softMinutes: number;
  saveStatus: 'saved' | 'saving' | 'queued';
  onFinishClick: () => void;
}

export function PsychometricWorkspace({
  items,
  responses,
  onSelectResponse,
  softMinutes,
  saveStatus,
  onFinishClick,
}: PsychometricWorkspaceProps) {
  const [currentIndex, setCurrentIndex] = useState(() => {
    const firstUnanswered = items.findIndex((item) => !responses[item.item_code]);
    return firstUnanswered >= 0 ? firstUnanswered : 0;
  });
  const [showGrid, setShowGrid] = useState(false);
  const itemShownAtRef = useRef<number>(Date.now());

  const currentItem = items[currentIndex];
  const answeredCount = items.filter((it) => Boolean(responses[it.item_code])).length;
  const progressPct = items.length > 0 ? Math.round((answeredCount / items.length) * 100) : 0;

  useEffect(() => {
    itemShownAtRef.current = Date.now();
  }, [currentIndex]);

  const handleChoose = (val: string) => {
    if (!currentItem) return;
    const latencyMs = Math.max(0, Date.now() - itemShownAtRef.current);
    onSelectResponse(currentItem, val, latencyMs);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!currentItem) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.key === 'ArrowLeft' && currentIndex > 0) {
        e.preventDefault();
        setCurrentIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'ArrowRight' && currentIndex < items.length - 1) {
        e.preventDefault();
        setCurrentIndex((i) => Math.min(items.length - 1, i + 1));
      } else if (currentItem.item_type === 'LIKERT_5' && ['1', '2', '3', '4', '5'].includes(e.key)) {
        e.preventDefault();
        handleChoose(e.key);
      } else if (
        currentItem.item_type === 'FORCED_CHOICE' &&
        (e.key.toUpperCase() === 'A' || e.key.toUpperCase() === 'B')
      ) {
        e.preventDefault();
        handleChoose(e.key.toUpperCase());
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIndex, currentItem, items.length]);

  if (!currentItem) {
    return null;
  }

  const selectedValue = responses[currentItem.item_code];

  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-[#F8FAFC] py-8 px-4">
      <div className="mx-auto max-w-[680px]">
        {/* Calm Progress Bar Header */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-base font-bold text-[#0F172A]">
              Workplace Behavioural Preferences Inventory (WBPI-40)
            </h1>
            <p className="text-xs text-[#64748B]">
              Untimed section (typical pace ~{softMinutes || 15} min) · Keyboard: 1–5 or A/B, Arrows
            </p>
          </div>
          <div className="flex items-center gap-2">
            {saveStatus === 'queued' ? (
              <StatusPill tone="warning">Saved Offline</StatusPill>
            ) : saveStatus === 'saving' ? (
              <StatusPill tone="info">Saving…</StatusPill>
            ) : (
              <StatusPill tone="success">Saved</StatusPill>
            )}
            <button
              type="button"
              onClick={() => setShowGrid((v) => !v)}
              className="sb-focus-ring inline-flex items-center gap-1 rounded-[6px] border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              {answeredCount}/{items.length}
            </button>
          </div>
        </div>

        <div className="mb-6 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
          <div
            className="h-full bg-[#6D5DFC] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Item Grid Navigator */}
        {showGrid && (
          <div className="mb-6 rounded-[12px] border border-[#E2E8F0] bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-[#475569]">
                Jump to Item ({answeredCount} of {items.length} answered)
              </span>
              <button
                type="button"
                onClick={() => setShowGrid(false)}
                className="text-xs text-[#6D5DFC] hover:underline cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-8 sm:grid-cols-10 gap-1.5">
              {items.map((item, idx) => {
                const answered = Boolean(responses[item.item_code]);
                const active = idx === currentIndex;
                return (
                  <button
                    key={item.item_code}
                    type="button"
                    onClick={() => {
                      setCurrentIndex(idx);
                      setShowGrid(false);
                    }}
                    className={`h-8 rounded-[6px] text-xs font-medium sb-tabular border cursor-pointer ${
                      active
                        ? 'bg-[#1E296B] text-white border-[#1E296B]'
                        : answered
                          ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                          : 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0] hover:bg-[#F1F5F9]'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Main Question Card */}
        <section className="rounded-[12px] border border-[#E2E8F0] bg-white p-6 sm:p-8 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#6D5DFC] sb-tabular">
              Item {currentIndex + 1} of {items.length}
            </span>
            <span className="text-xs text-[#64748B]">
              {currentItem.item_type === 'LIKERT_5' ? 'Preference Scale' : 'Forced Choice'}
            </span>
          </div>

          <h2 className="mt-3 text-lg sm:text-xl font-semibold leading-snug text-[#0F172A]">
            {currentItem.prompt}
          </h2>

          {currentItem.item_type === 'LIKERT_5' ? (
            <div
              role="radiogroup"
              aria-label={`Item ${currentIndex + 1} response options`}
              className="mt-6 space-y-2.5"
            >
              {LIKERT_OPTIONS.map((opt) => {
                const checked = selectedValue === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    onClick={() => handleChoose(opt.value)}
                    className={`sb-focus-ring w-full flex items-center justify-between rounded-[8px] border px-4 py-3 text-left text-sm transition-all cursor-pointer ${
                      checked
                        ? 'border-[#6D5DFC] bg-[#F5F3FF] text-[#1E296B] font-semibold shadow-xs'
                        : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:border-[#CBD5E1] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-mono border ${
                          checked
                            ? 'bg-[#6D5DFC] text-white border-[#6D5DFC]'
                            : 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]'
                        }`}
                      >
                        {opt.value}
                      </span>
                      <span>{opt.label}</span>
                    </span>
                    {checked && <CheckCircle2 className="h-4 w-4 text-[#6D5DFC]" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          ) : (
            <div
              role="radiogroup"
              aria-label={`Item ${currentIndex + 1} forced choice`}
              className="mt-6 grid grid-cols-1 gap-3"
            >
              {[
                { key: 'A', text: currentItem.statement_a ?? '' },
                { key: 'B', text: currentItem.statement_b ?? '' },
              ].map((choice) => {
                const checked = selectedValue === choice.key;
                return (
                  <button
                    key={choice.key}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    onClick={() => handleChoose(choice.key)}
                    className={`sb-focus-ring w-full flex items-start gap-3.5 rounded-[10px] border p-4 text-left text-sm transition-all cursor-pointer ${
                      checked
                        ? 'border-[#6D5DFC] bg-[#F5F3FF] text-[#1E296B] font-medium shadow-xs'
                        : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:border-[#CBD5E1] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <span
                      className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-xs font-mono font-bold border ${
                        checked
                          ? 'bg-[#6D5DFC] text-white border-[#6D5DFC]'
                          : 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]'
                      }`}
                    >
                      {choice.key}
                    </span>
                    <span className="flex-1 leading-relaxed">{choice.text}</span>
                    {checked && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 mt-1 text-[#6D5DFC]" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-8 flex items-center justify-between border-t border-[#E2E8F0] pt-5">
            <Button
              variant="secondary"
              size="md"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </Button>

            {currentIndex < items.length - 1 ? (
              <Button
                variant="primary"
                size="md"
                onClick={() => setCurrentIndex((i) => Math.min(items.length - 1, i + 1))}
              >
                {selectedValue ? 'Save & Next' : 'Skip for Now'}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            ) : (
              <Button variant="accent" size="md" onClick={onFinishClick}>
                Review &amp; Finish
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            )}
          </div>
        </section>

        {/* Non-Diagnostic Ethical Notice */}
        <div className="mt-5 flex items-start gap-2.5 rounded-[8px] border border-[#E2E8F0] bg-white px-4 py-3 text-xs text-[#475569]">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-[#64748B]" aria-hidden="true" />
          <p>
            This workplace behavioural inventory explores work-style preferences. There are no right
            or wrong answers, and responses are never used as clinical diagnoses.
          </p>
        </div>
      </div>
    </div>
  );
}
