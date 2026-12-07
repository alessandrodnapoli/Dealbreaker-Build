import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  FileText,
  MessageSquare,
  RefreshCw,
  Send,
} from 'lucide-react';
import type { AnalystNotes, InterviewMessage, PublicCaseData } from '../types/dealbreaker';
import { FinancialOverviewPanel } from './FinancialOverviewPanel';
import { GlossaryText } from './GlossaryText';
import { SmoothProgressBar } from './SmoothProgressBar';

interface StageInvestigationProps {
  caseData: PublicCaseData;
  messages: InterviewMessage[];
  analystNotes: AnalystNotes;
  draftMessage: string;
  onChangeDraftMessage: (next: string) => void;
  isSendingMessage: boolean;
  interviewError: string | null;
  lastFailedMessage: string | null;
  notesSaveState: 'idle' | 'saving' | 'saved' | 'error';
  onSendMessage: (message: string) => Promise<boolean>;
  onUpdateNotes: (notes: AnalystNotes) => void;
  onProceedToRecommendation: () => void;
}

export function StageInvestigation({
  caseData,
  messages,
  analystNotes,
  draftMessage,
  onChangeDraftMessage,
  isSendingMessage,
  interviewError,
  lastFailedMessage,
  notesSaveState,
  onSendMessage,
  onUpdateNotes,
  onProceedToRecommendation,
}: StageInvestigationProps) {
  const [rightTab, setRightTab] = useState<'interview' | 'notes'>('interview');
  const [interviewRunId, setInterviewRunId] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const prevSendingRef = useRef(false);

  const safeMessages = Array.isArray(messages) ? messages : [];
  const safeNotes: AnalystNotes = {
    observations: typeof analystNotes?.observations === 'string' ? analystNotes.observations : '',
    strengths: typeof analystNotes?.strengths === 'string' ? analystNotes.strengths : '',
    risks: typeof analystNotes?.risks === 'string' ? analystNotes.risks : '',
    dueDiligence: typeof analystNotes?.dueDiligence === 'string' ? analystNotes.dueDiligence : '',
  };

  useEffect(() => {
    if (isSendingMessage && !prevSendingRef.current) {
      setInterviewRunId((n) => n + 1);
    }
    prevSendingRef.current = isSendingMessage;
  }, [isSendingMessage]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [safeMessages.length, isSendingMessage]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftMessage.trim();
    if (!trimmed || isSendingMessage) return;
    const ok = await onSendMessage(trimmed);
    if (ok) {
      onChangeDraftMessage('');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void handleSubmit(e);
    }
  };

  const questionCount = safeMessages.filter((m) => m.role === 'user').length;
  const hasAnyNotes = Object.values(safeNotes).some((v) => v.trim().length > 0);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Company & Financial Overview */}
        <div className="lg:col-span-6 xl:col-span-6">
          <FinancialOverviewPanel caseData={caseData} />
        </div>

        {/* Right Column: Management Interview & Analyst Notes */}
        <div className="lg:col-span-6 xl:col-span-6 lg:sticky lg:top-20 space-y-4">
          <div className="flex flex-col rounded-xl border border-[#E2E8F0] bg-white overflow-hidden lg:h-[calc(100vh-11.5rem)] lg:min-h-[560px] lg:max-h-[820px]">
            {/* Tab Bar */}
            <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F5F7FA] px-4 py-2.5">
              <div className="flex items-center gap-1 rounded-lg bg-[#E2E8F0]/60 p-1" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === 'interview'}
                  onClick={() => setRightTab('interview')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                    rightTab === 'interview'
                      ? 'bg-white text-[#102A43] shadow-xs'
                      : 'text-[#64748B] hover:text-[#102A43]'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>Management Interview</span>
                  {questionCount > 0 && (
                    <span className="ml-1 font-mono text-[11px] text-[#64748B] tabular-nums">
                      ({questionCount})
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === 'notes'}
                  onClick={() => setRightTab('notes')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                    rightTab === 'notes'
                      ? 'bg-white text-[#102A43] shadow-xs'
                      : 'text-[#64748B] hover:text-[#102A43]'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Analyst Notes</span>
                  {hasAnyNotes && (
                    <span className="ml-1 text-[11px] text-[#2563EB]">· Active</span>
                  )}
                </button>
              </div>

              {rightTab === 'notes' && (
                <div className="text-xs text-[#64748B]">
                  {notesSaveState === 'saving' && 'Saving...'}
                  {notesSaveState === 'saved' && (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <Check className="h-3.5 w-3.5" />
                      Saved
                    </span>
                  )}
                  {notesSaveState === 'error' && (
                    <span className="text-red-600">Save failed</span>
                  )}
                </div>
              )}
            </div>

            {/* Tab 1: Management Interview (kept mounted to preserve scroll position) */}
            <div
              className={
                rightTab === 'interview'
                  ? 'flex flex-1 flex-col min-h-0 animate-dealbreaker-fade'
                  : 'hidden'
              }
              aria-hidden={rightTab !== 'interview'}
            >
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {safeMessages.length === 0 ? (
                  <div className="rounded-lg border border-[#E2E8F0] bg-[#F5F7FA] p-5 space-y-3">
                    <h2 className="font-display text-sm font-semibold text-[#102A43]">
                      Due Diligence Session — {caseData.companyName}
                    </h2>
                    <p className="text-sm leading-relaxed text-[#172B4D]">
                      <GlossaryText text="Company management is available to answer your commercial credit questions. Investigate operational drivers, working capital dynamics, debt service, collateral, or ask for a brief explanation of any credit concept." />
                    </p>
                    <p className="text-xs text-[#64748B]">
                      Due diligence is optional but encouraged before submitting your lending recommendation.
                    </p>
                  </div>
                ) : (
                  safeMessages.map((msg) => {
                    const isUser = msg.role === 'user';
                    const isSystem = msg.role === 'system';

                    if (isUser) {
                      return (
                        <div key={msg.id} className="flex justify-end animate-dealbreaker-fade">
                          <div className="max-w-[85%] rounded-xl bg-[#102A43] px-4 py-3 text-sm text-white">
                            <div className="mb-1 text-[11px] font-medium text-[#94A3B8]">
                              Credit Analyst (You)
                            </div>
                            <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                          </div>
                        </div>
                      );
                    }

                    const speakerLabel =
                      msg.responseType === 'concept_explanation'
                        ? 'Credit Concept Reference'
                        : isSystem
                        ? 'Simulation Guidance'
                        : `${caseData.companyName} Management`;

                    return (
                      <div key={msg.id} className="flex justify-start animate-dealbreaker-fade">
                        <div
                          className={`max-w-[88%] rounded-xl border px-4 py-3 text-sm ${
                            isSystem
                              ? 'border-amber-200 bg-amber-50/70 text-[#172B4D]'
                              : msg.responseType === 'concept_explanation'
                              ? 'border-[#BFDBFE] bg-[#DBEAFE]/35 text-[#172B4D]'
                              : 'border-[#E2E8F0] bg-[#F5F7FA] text-[#172B4D]'
                          }`}
                        >
                          <div className="mb-1 text-[11px] font-semibold text-[#1E3A5F]">
                            {speakerLabel}
                          </div>
                          <p className="whitespace-pre-wrap leading-relaxed">
                            <GlossaryText text={msg.content} />
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}

                {isSendingMessage && (
                  <div className="flex justify-start animate-dealbreaker-fade">
                    <div className="w-full max-w-[88%] rounded-xl border border-[#BFDBFE] bg-[#F5F7FA] px-4 py-3">
                      <SmoothProgressBar
                        compact
                        runId={interviewRunId}
                        serverStage={null}
                        isCompleting={false}
                        label="Waiting for management response"
                        initialMessage="Consulting company management..."
                        waitingMessages={[
                          'Reviewing borrower records...',
                          'Preparing management response...',
                        ]}
                        estimatedTauMs={3500}
                      />
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Error Notice */}
              {interviewError && (
                <div
                  role="alert"
                  className="mx-4 mb-2 flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                    <span>{interviewError}</span>
                  </div>
                  {lastFailedMessage && (
                    <button
                      type="button"
                      disabled={isSendingMessage}
                      onClick={() => void onSendMessage(lastFailedMessage)}
                      className="inline-flex items-center gap-1 font-semibold text-red-900 underline hover:no-underline whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Retry
                    </button>
                  )}
                </div>
              )}

              {/* Input Form */}
              <form
                onSubmit={handleSubmit}
                className="border-t border-[#E2E8F0] bg-white px-4 pt-3.5 pb-3 space-y-1.5"
              >
                <div className="flex items-end gap-2.5">
                  <div className="flex-1">
                    <label htmlFor="interview-input" className="sr-only">
                      Ask management a due diligence question
                    </label>
                    <textarea
                      id="interview-input"
                      rows={2}
                      value={draftMessage}
                      disabled={isSendingMessage}
                      onChange={(e) => onChangeDraftMessage(e.target.value)}
                      onKeyDown={handleKeyDown}
                      placeholder="Ask management about customers, working capital, debt service, collateral, or operations..."
                      className="w-full resize-none rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-sm text-[#172B4D] placeholder:text-[#64748B]/70 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#DBEAFE] disabled:bg-[#F5F7FA]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isSendingMessage || !draftMessage.trim()}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1E3A5F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Send className="h-4 w-4" />
                    <span>Send</span>
                  </button>
                </div>
                <p className="text-[11px] text-[#64748B]">
                  Press <kbd className="font-mono text-[#102A43]">Enter</kbd> to send ·{' '}
                  <kbd className="font-mono text-[#102A43]">Shift + Enter</kbd> for a new line
                </p>
              </form>
            </div>

            {/* Tab 2: Structured Analyst Notes (kept mounted to preserve scroll position) */}
            <div
              className={
                rightTab === 'notes'
                  ? 'flex-1 overflow-y-auto p-5 space-y-4 animate-dealbreaker-fade'
                  : 'hidden'
              }
              aria-hidden={rightTab !== 'notes'}
            >
                <p className="text-xs text-[#64748B]">
                  Optional working notes to organize your credit analysis. Notes remain accessible while
                  preparing your lending recommendation.
                </p>

                <div className="space-y-1.5">
                  <label htmlFor="notes-observations" className="block text-xs font-semibold text-[#102A43]">
                    Initial Financial Observations
                  </label>
                  <textarea
                    id="notes-observations"
                    rows={3}
                    value={safeNotes.observations}
                    onChange={(e) =>
                      onUpdateNotes({ ...safeNotes, observations: e.target.value })
                    }
                    placeholder="Record revenue trends, margin shifts, cash conversion, or leverage movement..."
                    className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172B4D] placeholder:text-[#64748B]/70 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#DBEAFE]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="notes-strengths" className="block text-xs font-semibold text-[#102A43]">
                    Credit Strengths
                  </label>
                  <textarea
                    id="notes-strengths"
                    rows={3}
                    value={safeNotes.strengths}
                    onChange={(e) =>
                      onUpdateNotes({ ...safeNotes, strengths: e.target.value })
                    }
                    placeholder="Note mitigating factors, liquidity buffers, operating history, or earnings stability..."
                    className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172B4D] placeholder:text-[#64748B]/70 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#DBEAFE]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="notes-risks" className="block text-xs font-semibold text-[#102A43]">
                    Material Risks & Concerns
                  </label>
                  <textarea
                    id="notes-risks"
                    rows={3}
                    value={safeNotes.risks}
                    onChange={(e) =>
                      onUpdateNotes({ ...safeNotes, risks: e.target.value })
                    }
                    placeholder="Note repayment pressures, working capital absorption, concentration, or debt load..."
                    className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172B4D] placeholder:text-[#64748B]/70 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#DBEAFE]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="notes-dd" className="block text-xs font-semibold text-[#102A43]">
                    Due Diligence Findings & Open Gaps
                  </label>
                  <textarea
                    id="notes-dd"
                    rows={3}
                    value={safeNotes.dueDiligence}
                    onChange={(e) =>
                      onUpdateNotes({ ...safeNotes, dueDiligence: e.target.value })
                    }
                    placeholder="Summarize key management disclosures and remaining unverified items..."
                    className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#172B4D] placeholder:text-[#64748B]/70 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#DBEAFE]"
                  />
                </div>
              </div>
          </div>

          {/* Primary Stage Transition Action */}
          <div className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F5F7FA] px-5 py-4">
            <div className="text-xs text-[#64748B]">
              Ready to formalize your underwriting stance?
            </div>
            <button
              type="button"
              disabled={isSendingMessage}
              onClick={onProceedToRecommendation}
              className="inline-flex items-center gap-2 rounded-lg bg-[#102A43] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E3A5F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <span>Proceed to Recommendation</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
