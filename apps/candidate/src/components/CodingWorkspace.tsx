'use client';

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  formatLanguageLabel,
  normalizeLanguageCode,
  type AllowedLanguage,
  type CandidateCodingQuestionDTO,
  type CandidateSubmissionSummaryDTO,
} from '@signalbench/contracts';
import { Button, StatusPill } from '@signalbench/ui';
import {
  AlertCircle,
  CheckCircle2,
  Flag,
  Lock,
  Moon,
  Play,
  RotateCcw,
  Send,
  Sun,
  Terminal,
  Unlock,
  XCircle,
} from 'lucide-react';

const MonacoEditor = dynamic(() => import('@monaco-editor/react'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center bg-[#0B1020] text-xs text-[#94A3B8]">
      Loading code editor…
    </div>
  ),
});

const LANGUAGE_LABELS: Record<AllowedLanguage, string> = {
  typescript: 'TypeScript',
  python: 'Python',
  java: 'Java',
  go: 'Go',
  cpp: 'C++',
};

const MONACO_LANG_MAP: Record<AllowedLanguage, string> = {
  typescript: 'typescript',
  python: 'python',
  java: 'java',
  go: 'go',
  cpp: 'cpp',
};

interface SampleRunOutput {
  compile_error?: string;
  passed_samples: number;
  total_samples: number;
  sample_results: Array<{
    test_case_id: string;
    input_data: string;
    expected_output: string;
    actual_output: string;
    stderr: string;
    verdict: string;
    execution_time_ms: number;
  }>;
}

export interface CodingWorkspaceProps {
  question: CandidateCodingQuestionDTO;
  questionNumber?: number;
  allowedLanguages: AllowedLanguage[];
  selectedLanguage: AllowedLanguage;
  onChangeLanguage: (lang: AllowedLanguage) => void;
  code: string;
  onChangeCode: (nextCode: string) => void;
  onResetCode: () => void;
  isFlagged: boolean;
  allowFlagging: boolean;
  onToggleFlag: () => void;
  onRunSample: () => Promise<SampleRunOutput | null>;
  onSubmitCode: () => Promise<void>;
  runningSample: boolean;
  submittingCode: boolean;
  submissionSummary: CandidateSubmissionSummaryDTO | null;
  submissionTimeoutWarning: boolean;
  onPasteBurst: (charCount: number) => void;
  onBlockedClipboard?: (action: string) => void;
  thinkAloudBar?: React.ReactNode;
  deadlineExpired: boolean;
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={i}
          className="rounded bg-[#F1F5F9] px-1.5 py-0.5 font-mono text-[12px] text-[#1E296B]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-[#0F172A]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

export function CodingWorkspace({
  question,
  questionNumber,
  allowedLanguages,
  selectedLanguage,
  onChangeLanguage,
  code,
  onChangeCode,
  onResetCode,
  isFlagged,
  allowFlagging,
  onToggleFlag,
  onRunSample,
  onSubmitCode,
  runningSample,
  submittingCode,
  submissionSummary,
  submissionTimeoutWarning,
  onPasteBurst,
  onBlockedClipboard,
  thinkAloudBar,
  deadlineExpired,
}: CodingWorkspaceProps) {
  const [darkTheme, setDarkTheme] = useState(true);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [clipboardEnabled, setClipboardEnabled] = useState(false);
  const clipboardEnabledRef = useRef(false);
  const [clipboardBlockedMsg, setClipboardBlockedMsg] = useState<string | null>(null);
  const [activeConsoleTab, setActiveConsoleTab] = useState<'sample' | 'submission'>('sample');
  const [sampleOutput, setSampleOutput] = useState<SampleRunOutput | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const prevLenRef = useRef<number>(code.length);

  clipboardEnabledRef.current = clipboardEnabled;

  const notifyBlockedClipboard = (action: string) => {
    if (clipboardEnabledRef.current) return;
    setClipboardBlockedMsg('Copy, cut, and paste are disabled in the coding playground.');
    onBlockedClipboard?.(action);
  };

  useEffect(() => {
    setSampleOutput(null);
    setRunError(null);
    prevLenRef.current = code.length;
  }, [question.question_id]);

  useEffect(() => {
    if (submissionSummary) {
      setActiveConsoleTab('submission');
    }
  }, [submissionSummary?.submission_id]);

  const handleRunClick = async () => {
    setRunError(null);
    setActiveConsoleTab('sample');
    try {
      const res = await onRunSample();
      if (res) {
        setSampleOutput(res);
      }
    } catch (err) {
      setRunError((err as Error).message);
    }
  };

  const handleSubmitClick = async () => {
    setRunError(null);
    setActiveConsoleTab('submission');
    try {
      await onSubmitCode();
    } catch (err) {
      setRunError((err as Error).message);
    }
  };

  const rawAvailable =
    allowedLanguages.length > 0
      ? allowedLanguages
      : (question.variants.map((v) => v.language) as AllowedLanguage[]);
  const availableLanguages = Array.from(new Set(rawAvailable.map((l) => normalizeLanguageCode(l))));

  return (
    <div className="h-[calc(100vh-3.5rem)] flex flex-col lg:flex-row overflow-hidden bg-[#F8FAFC]">
      {/* Desktop Gate below 1024px */}
      <div className="flex lg:hidden flex-1 items-center justify-center p-6">
        <div className="max-w-md rounded-[12px] border border-[#E2E8F0] bg-white p-6 text-center shadow-sm">
          <AlertCircle className="mx-auto h-8 w-8 text-[#D97706]" aria-hidden="true" />
          <h2 className="mt-3 text-base font-bold text-[#0F172A]">
            Desktop Screen Required (&ge; 1024px)
          </h2>
          <p className="mt-1.5 text-sm text-[#475569]">
            The Coding IDE requires a desktop or laptop viewport of at least 1024px width. Please
            maximize your browser window or switch to a desktop computer. Your progress is safely saved.
          </p>
        </div>
      </div>

      {/* Left Pane: Problem Description (40%) */}
      <section
        aria-label="Problem description"
        className="hidden lg:flex lg:w-[40%] flex-col border-r border-[#E2E8F0] bg-white overflow-y-auto"
      >
        <div className="p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <StatusPill
                  tone={
                    question.difficulty === 'EASY'
                      ? 'success'
                      : question.difficulty === 'HARD'
                        ? 'danger'
                        : 'warning'
                  }
                >
                  {question.difficulty}
                </StatusPill>
                <span className="text-xs font-medium text-[#64748B] sb-tabular">
                  {question.max_score} pts
                </span>
              </div>
              <h1 className="mt-2 text-xl font-bold text-[#0F172A]">
                {questionNumber ?? question.display_order}. {question.title}
              </h1>
            </div>

            {allowFlagging && (
              <button
                type="button"
                onClick={onToggleFlag}
                className={`sb-focus-ring inline-flex items-center gap-1 rounded-[6px] border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  isFlagged
                    ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                    : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC]'
                }`}
              >
                <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                {isFlagged ? 'Flagged' : 'Flag'}
              </button>
            )}
          </div>

          {/* Sanitized Paragraph Rendering */}
          <div className="space-y-3 text-sm leading-relaxed text-[#334155]">
            {question.prompt_markdown.split('\n\n').map((para, idx) => (
              <p key={idx}>{renderInlineMarkdown(para)}</p>
            ))}
          </div>

          {(question.input_format || question.output_format) && (
            <div className="rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2 text-xs">
              {question.input_format && (
                <div>
                  <span className="font-semibold text-[#0F172A]">Input Format: </span>
                  <span className="text-[#475569] font-mono">{question.input_format}</span>
                </div>
              )}
              {question.output_format && (
                <div>
                  <span className="font-semibold text-[#0F172A]">Output Format: </span>
                  <span className="text-[#475569] font-mono">{question.output_format}</span>
                </div>
              )}
            </div>
          )}

          {question.constraints.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#475569] mb-2">
                Constraints
              </h2>
              <ul className="space-y-1 text-xs font-mono text-[#334155] list-disc pl-5">
                {question.constraints.map((c, idx) => (
                  <li key={idx}>{c}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#475569]">
              Public Sample Cases
            </h2>
            {question.sample_test_cases.map((tc, idx) => (
              <div
                key={tc.test_case_id}
                className="rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs space-y-2"
              >
                <div className="font-semibold text-[#0F172A]">Example {idx + 1}</div>
                <div>
                  <span className="text-[#64748B]">Input: </span>
                  <code className="font-mono text-[#0F172A] break-all">{tc.input_data}</code>
                </div>
                <div>
                  <span className="text-[#64748B]">Expected Output: </span>
                  <code className="font-mono text-[#059669] break-all">{tc.expected_output}</code>
                </div>
                {tc.explanation && (
                  <p className="text-[#475569] leading-relaxed">{tc.explanation}</p>
                )}
              </div>
            ))}

            <div className="flex items-center gap-2 rounded-[8px] border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#64748B]">
              <Lock className="h-3.5 w-3.5 text-[#1E296B]" aria-hidden="true" />
              <span>
                +{question.hidden_test_case_count} hidden evaluation cases will be checked upon{' '}
                <strong>Submit Code</strong>.
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Right Pane: Monaco Editor + Console (60%) */}
      <section
        aria-label="Code editor and output"
        className="hidden lg:flex lg:w-[60%] flex-col overflow-hidden"
      >
        {/* Editor Toolbar */}
        <div
          className={`flex h-12 shrink-0 items-center justify-between border-b px-4 ${
            darkTheme
              ? 'bg-[#0B1020] border-slate-800 text-slate-200'
              : 'bg-white border-[#E2E8F0] text-[#0F172A]'
          }`}
        >
          <div className="flex items-center gap-3">
            <label htmlFor="language-select" className="sr-only">
              Programming language
            </label>
            <select
              id="language-select"
              value={selectedLanguage}
              onChange={(e) => onChangeLanguage(e.target.value as AllowedLanguage)}
              className={`sb-focus-ring h-8 rounded-[6px] border px-2.5 text-xs font-medium cursor-pointer ${
                darkTheme
                  ? 'bg-slate-900 border-slate-700 text-slate-100'
                  : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#0F172A]'
              }`}
            >
              {availableLanguages.map((lang) => (
                <option key={lang} value={lang}>
                  {LANGUAGE_LABELS[lang] ?? formatLanguageLabel(lang)}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setDarkTheme((d) => !d)}
              className={`sb-focus-ring inline-flex h-8 items-center gap-1.5 rounded-[6px] border px-2.5 text-xs cursor-pointer ${
                darkTheme
                  ? 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:bg-[#F1F5F9]'
              }`}
              title="Toggle IDE light/dark theme"
            >
              {darkTheme ? (
                <>
                  <Sun className="h-3.5 w-3.5" aria-hidden="true" /> Light
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" /> Dark
                </>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setClipboardEnabled((prev) => {
                  const next = !prev;
                  clipboardEnabledRef.current = next;
                  if (next) setClipboardBlockedMsg(null);
                  return next;
                });
              }}
              title={
                clipboardEnabled
                  ? 'Demo mode: copy/paste enabled. Click to lock again.'
                  : 'Copy/paste disabled. Click to enable for demo.'
              }
              className={`sb-focus-ring inline-flex items-center gap-1 rounded-[6px] border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                clipboardEnabled
                  ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] hover:bg-[#D1FAE5]'
                  : 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] hover:bg-[#FEF3C7]'
              }`}
            >
              {clipboardEnabled ? (
                <>
                  <Unlock className="h-3 w-3" aria-hidden="true" />
                  Copy/Paste Enabled
                </>
              ) : (
                <>
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  Copy/Paste Disabled
                </>
              )}
            </button>
            {confirmResetOpen ? (
              <div className="flex items-center gap-1.5 rounded-md bg-[#FEF2F2] px-2.5 py-1 text-xs text-[#991B1B]">
                <span>Reset to starter?</span>
                <button
                  type="button"
                  onClick={() => {
                    onResetCode();
                    setConfirmResetOpen(false);
                  }}
                  className="font-bold underline cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(false)}
                  className="ml-1 text-[#475569] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className={`sb-focus-ring inline-flex h-8 items-center gap-1.5 rounded-[6px] border px-2.5 text-xs cursor-pointer ${
                  darkTheme
                    ? 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:bg-[#F1F5F9]'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset Code
              </button>
            )}
          </div>
        </div>

        {thinkAloudBar}

        {clipboardBlockedMsg && (
          <div className="flex items-center justify-between border-b border-[#FECACA] bg-[#FEF2F2] px-4 py-1.5 text-xs font-medium text-[#B91C1C]">
            <span>{clipboardBlockedMsg}</span>
            <button
              type="button"
              onClick={() => setClipboardBlockedMsg(null)}
              className="underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Monaco Editor Area (copy/cut/paste/drop controlled by demo toggle) */}
        <div
          className="flex-1 min-h-0 relative"
          onPasteCapture={(e) => {
            if (clipboardEnabledRef.current) return;
            e.preventDefault();
            e.stopPropagation();
            notifyBlockedClipboard('paste');
          }}
          onCopyCapture={(e) => {
            if (clipboardEnabledRef.current) return;
            e.preventDefault();
            e.stopPropagation();
            notifyBlockedClipboard('copy');
          }}
          onCutCapture={(e) => {
            if (clipboardEnabledRef.current) return;
            e.preventDefault();
            e.stopPropagation();
            notifyBlockedClipboard('cut');
          }}
          onDropCapture={(e) => {
            if (clipboardEnabledRef.current) return;
            e.preventDefault();
            e.stopPropagation();
            notifyBlockedClipboard('drop');
          }}
          onContextMenuCapture={(e) => {
            if (clipboardEnabledRef.current) return;
            e.preventDefault();
          }}
        >
          <MonacoEditor
            height="100%"
            language={MONACO_LANG_MAP[selectedLanguage] ?? 'typescript'}
            theme={darkTheme ? 'vs-dark' : 'light'}
            value={code}
            onMount={(editor, monaco) => {
              editor.onKeyDown((e) => {
                if (clipboardEnabledRef.current) return;
                const isPaste =
                  ((e.ctrlKey || e.metaKey) && e.keyCode === monaco.KeyCode.KeyV) ||
                  (e.shiftKey && e.keyCode === monaco.KeyCode.Insert);
                const isCopy =
                  (e.ctrlKey || e.metaKey) &&
                  (e.keyCode === monaco.KeyCode.KeyC || e.keyCode === monaco.KeyCode.Insert);
                const isCut = (e.ctrlKey || e.metaKey) && e.keyCode === monaco.KeyCode.KeyX;
                if (isPaste || isCopy || isCut) {
                  e.preventDefault();
                  e.stopPropagation();
                  notifyBlockedClipboard(isPaste ? 'paste' : isCopy ? 'copy' : 'cut');
                }
              });
              const domNode = editor.getContainerDomNode();
              (['paste', 'copy', 'cut', 'drop', 'contextmenu'] as const).forEach((evtName) => {
                domNode.addEventListener(
                  evtName,
                  (ev) => {
                    if (clipboardEnabledRef.current) return;
                    ev.preventDefault();
                    ev.stopPropagation();
                    if (evtName !== 'contextmenu') {
                      notifyBlockedClipboard(evtName);
                    }
                  },
                  true
                );
              });
            }}
            onChange={(val) => {
              const nextVal = val ?? '';
              const delta = nextVal.length - prevLenRef.current;
              if (!clipboardEnabledRef.current && delta > 200) {
                onPasteBurst(delta);
              }
              prevLenRef.current = nextVal.length;
              onChangeCode(nextVal);
            }}
            options={{
              minimap: { enabled: false },
              fontSize: 13,
              fontFamily: 'JetBrains Mono, Fira Code, monospace',
              lineNumbers: 'on',
              autoIndent: 'full',
              formatOnPaste: false,
              contextmenu: clipboardEnabled,
              dragAndDrop: clipboardEnabled,
              scrollBeyondLastLine: false,
              automaticLayout: true,
              tabSize: 2,
              padding: { top: 12 },
            }}
          />
        </div>

        {/* Console / Test Output Panel */}
        <div className="h-[255px] shrink-0 flex flex-col border-t border-[#E2E8F0] bg-white">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-[#475569]" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setActiveConsoleTab('sample')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  activeConsoleTab === 'sample'
                    ? 'bg-white text-[#0F172A] border border-[#E2E8F0] shadow-2xs'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                Sample Results
              </button>
              <button
                type="button"
                onClick={() => setActiveConsoleTab('submission')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  activeConsoleTab === 'submission'
                    ? 'bg-white text-[#0F172A] border border-[#E2E8F0] shadow-2xs'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                Submission Evaluation
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                loading={runningSample}
                disabled={deadlineExpired || submittingCode}
                onClick={handleRunClick}
              >
                <Play className="h-3.5 w-3.5 text-[#10B981]" aria-hidden="true" />
                Run Sample Tests
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={submittingCode}
                disabled={deadlineExpired || runningSample}
                onClick={handleSubmitClick}
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Submit Code
              </Button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 text-xs" aria-live="polite">
            {deadlineExpired && (
              <div className="mb-3 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[#B91C1C]">
                Coding time limit has expired. Further code runs or submissions are locked.
              </div>
            )}

            {runError && (
              <div className="mb-3 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[#B91C1C]">
                {runError}
              </div>
            )}

            {activeConsoleTab === 'sample' ? (
              !sampleOutput ? (
                <p className="text-[#64748B]">
                  Click <strong>Run Sample Tests</strong> to verify your solution against the{' '}
                  {question.sample_test_cases.length} public sample test case(s).
                </p>
              ) : sampleOutput.compile_error ? (
                <div className="space-y-2">
                  <StatusPill tone="danger">Compilation / Syntax Error</StatusPill>
                  <pre className="rounded-md bg-[#0B1020] p-3 text-rose-300 font-mono overflow-x-auto whitespace-pre-wrap">
                    {sampleOutput.compile_error}
                  </pre>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <StatusPill
                      tone={
                        sampleOutput.passed_samples === sampleOutput.total_samples
                          ? 'success'
                          : 'warning'
                      }
                    >
                      Passed {sampleOutput.passed_samples} / {sampleOutput.total_samples} Sample Cases
                    </StatusPill>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {sampleOutput.sample_results.map((r, idx) => (
                      <div
                        key={r.test_case_id}
                        className={`rounded-md border p-2.5 space-y-1 ${
                          r.verdict === 'PASSED'
                            ? 'border-[#A7F3D0] bg-[#ECFDF5]/60'
                            : 'border-[#FECACA] bg-[#FEF2F2]/60'
                        }`}
                      >
                        <div className="flex items-center justify-between font-semibold">
                          <span className="inline-flex items-center gap-1">
                            {r.verdict === 'PASSED' ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5 text-[#DC2626]" />
                            )}
                            Sample {idx + 1}: {r.verdict}
                          </span>
                          <span className="font-mono text-[#64748B] sb-tabular">
                            {r.execution_time_ms}ms
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-[#334155]">
                          <div>Expected: {r.expected_output}</div>
                          <div>Actual: {r.actual_output || '(empty)'}</div>
                          {r.stderr && <div className="text-[#B91C1C]">Stderr: {r.stderr}</div>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )
            ) : !submissionSummary ? (
              <p className="text-[#64748B]">
                Click <strong>Submit Code</strong> to evaluate your solution against all public and
                hidden test cases on the server.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  {submissionSummary.status === 'QUEUED' || submissionSummary.status === 'RUNNING' ? (
                    <StatusPill tone="info">Evaluating in Isolated Sandbox…</StatusPill>
                  ) : submissionSummary.status === 'COMPLETED' ? (
                    <StatusPill
                      tone={
                        submissionSummary.passed_cases === submissionSummary.total_cases
                          ? 'success'
                          : 'warning'
                      }
                    >
                      Passed {submissionSummary.passed_cases} / {submissionSummary.total_cases} Test Cases
                    </StatusPill>
                  ) : (
                    <StatusPill tone="danger">Evaluation Error</StatusPill>
                  )}

                  <span className="inline-flex items-center gap-1 text-[#64748B]">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    Includes {submissionSummary.hidden_case_count} hidden evaluation cases (I/O protected)
                  </span>
                </div>

                {submissionTimeoutWarning && (
                  <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-2.5 text-[#92400E]">
                    Evaluation is taking longer than expected; it will continue in the background.
                  </div>
                )}

                {submissionSummary.compile_error && (
                  <pre className="rounded-md bg-[#0B1020] p-3 text-rose-300 font-mono overflow-x-auto whitespace-pre-wrap">
                    {submissionSummary.compile_error}
                  </pre>
                )}

                {submissionSummary.runtime_error && !submissionSummary.compile_error && (
                  <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[#B91C1C] font-mono">
                    {submissionSummary.runtime_error}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
