import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { AppFooter } from './components/AppFooter';
import { AppHeader } from './components/AppHeader';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlossaryProvider } from './components/GlossaryProvider';
import { HelpGuideModal } from './components/HelpGuideModal';
import { NewCaseConfirmModal } from './components/NewCaseConfirmModal';
import { StageAssessment } from './components/StageAssessment';
import { StageCompleted } from './components/StageCompleted';
import { StageInvestigation } from './components/StageInvestigation';
import { StageRecommendation } from './components/StageRecommendation';
import { StageSetup } from './components/StageSetup';
import type {
  AnalystNotes,
  AppStage,
  DifficultyLevel,
  IndustryOption,
  LendingRecommendationInput,
  ProgressStageEvent,
  PublicCaseStateResponse,
} from './types/dealbreaker';
import { generateCaseReportPdf } from './utils/generateCaseReportPdf';
import {
  clearStoredSession,
  isFirstTimeGuideDismissed,
  loadStoredSession,
  markFirstTimeGuideDismissed,
  saveStoredSession,
} from './utils/sessionStorage';
import { postWithStageStream } from './utils/streamRequest';

const EMPTY_NOTES: AnalystNotes = {
  observations: '',
  strengths: '',
  risks: '',
  dueDiligence: '',
};

const EMPTY_FORM: LendingRecommendationInput = {
  decision: '',
  supportingReasoning: '',
  safeguardsAndNextSteps: '',
};

export default function App() {
  const [selectedIndustry, setSelectedIndustry] = useState<IndustryOption>('Random');
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyLevel>('intermediate');

  const [caseState, setCaseState] = useState<PublicCaseStateResponse | null>(null);
  const [stage, setStage] = useState<AppStage>('setup');

  // Session persistence & recovery state
  const [isRestoringSession, setIsRestoringSession] = useState<boolean>(() =>
    Boolean(loadStoredSession())
  );
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  // Help guide & New-case confirmation modals
  const [isHelpGuideOpen, setIsHelpGuideOpen] = useState<boolean>(false);
  const [isNewCaseConfirmOpen, setIsNewCaseConfirmOpen] = useState<boolean>(false);

  // Generation state
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [generationRunId, setGenerationRunId] = useState(0);
  const [generationStage, setGenerationStage] = useState<ProgressStageEvent | null>(null);
  const [isGenerationCompleting, setIsGenerationCompleting] = useState(false);
  const pendingGeneratedStateRef = useRef<PublicCaseStateResponse | null>(null);
  const isGeneratingRef = useRef(false);

  // Interview state
  const [draftInterviewMessage, setDraftInterviewMessage] = useState('');
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const isSendingMessageRef = useRef(false);
  const [interviewError, setInterviewError] = useState<string | null>(null);
  const [lastFailedMessage, setLastFailedMessage] = useState<string | null>(null);

  // Notes auto-save state
  const [notesSaveState, setNotesSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const notesTimerRef = useRef<number | null>(null);

  // Stage 3 Recommendation state (preserved across stage navigation & failed submissions)
  const [recommendationForm, setRecommendationForm] =
    useState<LendingRecommendationInput>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [isSubmittingAssessment, setIsSubmittingAssessment] = useState(false);
  const isSubmittingAssessmentRef = useRef(false);
  const [assessmentRunId, setAssessmentRunId] = useState(0);
  const [assessmentStage, setAssessmentStage] = useState<ProgressStageEvent | null>(null);
  const [isAssessmentCompleting, setIsAssessmentCompleting] = useState(false);
  const pendingAssessmentStateRef = useRef<PublicCaseStateResponse | null>(null);
  const pendingAttemptIdRef = useRef<string | null>(null);

  // Restore persisted active session + check first-time user guide on mount
  useEffect(() => {
    let cancelled = false;
    const stored = loadStoredSession();

    if (!isFirstTimeGuideDismissed()) {
      setIsHelpGuideOpen(true);
    }

    if (!stored) {
      setIsRestoringSession(false);
      return;
    }

    setSelectedIndustry(stored.selectedIndustry);
    setSelectedDifficulty(stored.selectedDifficulty);

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);

    fetch(`/api/cases/${encodeURIComponent(stored.caseId)}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('Session unavailable');
        }
        const data = (await res.json()) as PublicCaseStateResponse;
        if (
          !data?.caseData?.caseId ||
          !data?.caseData?.financials?.rows ||
          !Array.isArray(data.messages)
        ) {
          throw new Error('Corrupt session payload');
        }
        if (cancelled) return;

        setCaseState(data);
        const completedCount = data.submissionHistory?.length ?? (data.originalAssessment && data.originalSubmission ? 1 : 0);
        const hasAssessment = completedCount >= 1 && Boolean(data.originalAssessment && data.originalSubmission);
        const targetStage: AppStage =
          stored.stage === 'completed' && hasAssessment
            ? 'completed'
            : stored.stage === 'assessment' && hasAssessment
            ? 'assessment'
            : stored.stage === 'recommendation'
            ? 'recommendation'
            : data.stage === 'completed' && hasAssessment
            ? 'completed'
            : data.stage === 'assessment' && hasAssessment
            ? 'assessment'
            : data.stage === 'recommendation'
            ? 'recommendation'
            : 'investigation';

        setStage(targetStage);
        setDraftInterviewMessage(stored.draftInterviewMessage);

        // Prefer non-empty client draft recommendation form; otherwise hydrate from latest submitted memo
        const hasDraftForm =
          Boolean(stored.recommendationForm.decision) ||
          stored.recommendationForm.supportingReasoning.trim().length > 0 ||
          stored.recommendationForm.safeguardsAndNextSteps.trim().length > 0;
        const latestSubmitted = data.revisedSubmission ?? data.originalSubmission;
        if (hasDraftForm) {
          setRecommendationForm(stored.recommendationForm);
        } else if (latestSubmitted) {
          setRecommendationForm({
            decision: latestSubmitted.decision,
            supportingReasoning: latestSubmitted.supportingReasoning,
            safeguardsAndNextSteps: latestSubmitted.safeguardsAndNextSteps,
          });
        }
      })
      .catch(() => {
        if (cancelled) return;
        clearStoredSession();
        setCaseState(null);
        setStage('setup');
        setSessionNotice(
          'Your previous simulation session could not be restored because it expired or was no longer available. You can start a new case below.'
        );
      })
      .finally(() => {
        window.clearTimeout(timeout);
        if (!cancelled) {
          setIsRestoringSession(false);
        }
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, []);

  // Persist active session metadata and user drafts to localStorage
  useEffect(() => {
    if (isRestoringSession) return;
    if (!caseState || stage === 'setup') return;
    saveStoredSession({
      caseId: caseState.caseData.caseId,
      stage,
      draftInterviewMessage,
      recommendationForm,
      selectedIndustry,
      selectedDifficulty,
      updatedAt: Date.now(),
    });
  }, [
    isRestoringSession,
    caseState,
    stage,
    draftInterviewMessage,
    recommendationForm,
    selectedIndustry,
    selectedDifficulty,
  ]);

  useEffect(() => {
    return () => {
      if (notesTimerRef.current) {
        window.clearTimeout(notesTimerRef.current);
      }
    };
  }, []);

  const handleCloseHelpGuide = () => {
    setIsHelpGuideOpen(false);
    markFirstTimeGuideDismissed();
  };

  const resetAllLocalState = () => {
    if (notesTimerRef.current) {
      window.clearTimeout(notesTimerRef.current);
      notesTimerRef.current = null;
    }
    clearStoredSession();
    pendingGeneratedStateRef.current = null;
    pendingAssessmentStateRef.current = null;
    pendingAttemptIdRef.current = null;
    isSubmittingAssessmentRef.current = false;
    isGeneratingRef.current = false;
    isSendingMessageRef.current = false;
    setCaseState(null);
    setStage('setup');
    setGenerationError(null);
    setGenerationStage(null);
    setIsGenerationCompleting(false);
    setIsGenerating(false);
    setDraftInterviewMessage('');
    setInterviewError(null);
    setLastFailedMessage(null);
    setNotesSaveState('idle');
    setRecommendationForm(EMPTY_FORM);
    setFieldErrors({});
    setSubmissionError(null);
    setAssessmentStage(null);
    setIsAssessmentCompleting(false);
    setIsSubmittingAssessment(false);
    setIsNewCaseConfirmOpen(false);
  };

  const finalizeCaseGeneration = () => {
    const nextState = pendingGeneratedStateRef.current;
    pendingGeneratedStateRef.current = null;
    pendingAssessmentStateRef.current = null;
    pendingAttemptIdRef.current = null;
    if (nextState) {
      setCaseState(nextState);
      setStage('investigation');
      setSessionNotice(null);
      setDraftInterviewMessage('');
      setInterviewError(null);
      setLastFailedMessage(null);
      setNotesSaveState('idle');
      setRecommendationForm(EMPTY_FORM);
      setFieldErrors({});
      setSubmissionError(null);
      setAssessmentStage(null);
      setIsAssessmentCompleting(false);
      setIsSubmittingAssessment(false);
      isSubmittingAssessmentRef.current = false;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    setIsGenerationCompleting(false);
    setIsGenerating(false);
    isGeneratingRef.current = false;
  };

  const handleStartNewCase = async () => {
    if (
      isGenerating ||
      isSendingMessage ||
      isSubmittingAssessment ||
      isGeneratingRef.current ||
      isSendingMessageRef.current ||
      isSubmittingAssessmentRef.current
    ) {
      return;
    }
    isGeneratingRef.current = true;
    clearStoredSession();
    setSessionNotice(null);
    setGenerationRunId((n) => n + 1);
    setGenerationStage(null);
    setIsGenerationCompleting(false);
    pendingGeneratedStateRef.current = null;
    pendingAssessmentStateRef.current = null;
    pendingAttemptIdRef.current = null;
    setIsGenerating(true);
    setGenerationError(null);

    const previousCaseId = caseState?.caseData.caseId;
    if (previousCaseId) {
      void fetch(`/api/cases/${previousCaseId}`, { method: 'DELETE' }).catch(() => undefined);
    }

    const controller = new AbortController();
    const clientTimeout = window.setTimeout(() => controller.abort(), 60_000);
    let completingStarted = false;

    try {
      const result = await postWithStageStream<PublicCaseStateResponse>(
        '/api/cases',
        {
          industry: selectedIndustry,
          difficulty: selectedDifficulty,
        },
        {
          signal: controller.signal,
          onStage: (ev) => setGenerationStage(ev),
        }
      );

      if (!result.ok) {
        const errRecord = result.data as Record<string, unknown>;
        const errMsg =
          typeof errRecord.error === 'string'
            ? errRecord.error
            : `Unable to generate a new credit case (HTTP ${result.status}). Please retry.`;
        setGenerationError(errMsg);
        return;
      }

      const nextState = result.data as PublicCaseStateResponse;
      if (!nextState?.caseData?.financials?.rows || !Array.isArray(nextState.messages)) {
        setGenerationError('Received an incomplete case payload from the server. Please retry.');
        return;
      }

      pendingGeneratedStateRef.current = nextState;
      completingStarted = true;
      setIsGenerationCompleting(true);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setGenerationError('Case generation timed out waiting for a response. Please retry.');
      } else {
        setGenerationError('Network error while generating case. Please retry.');
      }
    } finally {
      window.clearTimeout(clientTimeout);
      if (!completingStarted) {
        setIsGenerationCompleting(false);
        setIsGenerating(false);
        isGeneratingRef.current = false;
      }
    }
  };

  const confirmAndResetToSetup = () => {
    if (isGenerating || isSendingMessage || isSubmittingAssessment) return;
    const previousCaseId = caseState?.caseData.caseId;
    if (previousCaseId) {
      void fetch(`/api/cases/${previousCaseId}`, { method: 'DELETE' }).catch(() => undefined);
    }
    resetAllLocalState();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const requestStartNewCase = () => {
    if (isGenerating || isSendingMessage || isSubmittingAssessment) return;
    // Never show unnecessary confirmations when no active case exists
    if (!caseState) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setIsNewCaseConfirmOpen(true);
  };

  const handleDownloadReport = () => {
    if (!caseState?.originalAssessment || !caseState?.originalSubmission) return;
    generateCaseReportPdf(caseState);
  };

  const handleNavigateStage = async (target: AppStage) => {
    if (!caseState) return;
    if (target === 'setup') {
      requestStartNewCase();
      return;
    }
    if ((target === 'assessment' || target === 'completed') && !hasAssessment) {
      return;
    }

    setSubmissionError(null);
    setFieldErrors({});
    setStage(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    void fetch(`/api/cases/${caseState.caseData.caseId}/stage`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage: target }),
    }).catch(() => undefined);
  };

  const handleSendMessage = async (message: string): Promise<boolean> => {
    if (!caseState || isSendingMessage || isSendingMessageRef.current) return false;
    isSendingMessageRef.current = true;
    setIsSendingMessage(true);
    setInterviewError(null);
    setLastFailedMessage(null);

    const controller = new AbortController();
    const clientTimeout = window.setTimeout(() => controller.abort(), 35_000);

    try {
      const res = await fetch(`/api/cases/${caseState.caseData.caseId}/interview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ message }),
      });
      const rawText = await res.text();
      let data: Record<string, unknown> = {};
      try {
        data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        setInterviewError(
          typeof data.error === 'string'
            ? data.error
            : `Failed to get management response (HTTP ${res.status}).`
        );
        setLastFailedMessage(message);
        return false;
      }

      if (!Array.isArray(data.messages)) {
        setInterviewError(
          'Received an unexpected management response format. Your question was preserved—please retry.'
        );
        setLastFailedMessage(message);
        return false;
      }

      setCaseState((prev) =>
        prev
          ? {
              ...prev,
              messages: data.messages as PublicCaseStateResponse['messages'],
            }
          : prev
      );
      return true;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setInterviewError('Request timed out waiting for management. Your question was preserved.');
      } else {
        setInterviewError('Network error while contacting management. Your question was preserved.');
      }
      setLastFailedMessage(message);
      return false;
    } finally {
      window.clearTimeout(clientTimeout);
      setIsSendingMessage(false);
      isSendingMessageRef.current = false;
    }
  };

  const handleUpdateNotes = (nextNotes: AnalystNotes) => {
    if (!caseState) return;
    setCaseState((prev) => (prev ? { ...prev, analystNotes: nextNotes } : prev));
    setNotesSaveState('saving');

    if (notesTimerRef.current) {
      window.clearTimeout(notesTimerRef.current);
    }

    const activeCaseId = caseState.caseData.caseId;
    notesTimerRef.current = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/cases/${activeCaseId}/notes`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ analystNotes: nextNotes }),
        });
        setNotesSaveState(res.ok ? 'saved' : 'error');
      } catch {
        setNotesSaveState('error');
      }
    }, 450);
  };

  const validateClientForm = (): Record<string, string> => {
    const errors: Record<string, string> = {};
    const { decision, supportingReasoning, safeguardsAndNextSteps } = recommendationForm;

    if (!decision) {
      errors.decision = 'Please select one of the four lending decisions.';
    }

    const trimmedReasoning = supportingReasoning.trim();
    const reasoningWords = trimmedReasoning.split(/\s+/).filter(Boolean);
    if (trimmedReasoning.length < 40 || reasoningWords.length < 8) {
      errors.supportingReasoning =
        'Please provide substantive supporting reasoning grounded in the borrower’s financials and risks (at least 8 words).';
    }

    const trimmedSafeguards = safeguardsAndNextSteps.trim();
    const safeguardWords = trimmedSafeguards.split(/\s+/).filter(Boolean);
    if (
      decision === 'Approve with Conditions' ||
      decision === 'Defer Pending Additional Information'
    ) {
      if (trimmedSafeguards.length < 20 || safeguardWords.length < 4) {
        errors.safeguardsAndNextSteps =
          decision === 'Approve with Conditions'
            ? 'Please specify concrete loan conditions, covenants, or collateral safeguards.'
            : 'Please specify the additional information or due diligence items required before making a decision.';
      }
    } else if (trimmedSafeguards.length < 12 || safeguardWords.length < 3) {
      errors.safeguardsAndNextSteps =
        decision === 'Decline'
          ? 'Please note the key rationale or constructive next steps to communicate with the borrower.'
          : 'Please note standard monitoring covenants, reporting conditions, or closing next steps.';
    }

    return errors;
  };

  const finalizeAssessment = () => {
    const nextState = pendingAssessmentStateRef.current;
    pendingAssessmentStateRef.current = null;
    pendingAttemptIdRef.current = null;
    if (nextState) {
      setCaseState(nextState);
      setStage('assessment');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    setIsAssessmentCompleting(false);
    setIsSubmittingAssessment(false);
    isSubmittingAssessmentRef.current = false;
  };

  const handleSubmitRecommendation = async () => {
    if (!caseState || isSubmittingAssessment || isSubmittingAssessmentRef.current) return;

    const clientErrors = validateClientForm();
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      setSubmissionError('Please complete all highlighted fields before submitting.');
      return;
    }

    const completedCount =
      caseState.submissionHistory?.length ??
      (caseState.originalSubmission && caseState.originalAssessment ? 1 : 0);
    const isRevisionSubmission = completedCount >= 1;

    if (!pendingAttemptIdRef.current) {
      pendingAttemptIdRef.current =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }

    isSubmittingAssessmentRef.current = true;
    setFieldErrors({});
    setSubmissionError(null);
    setAssessmentRunId((n) => n + 1);
    setAssessmentStage(null);
    setIsAssessmentCompleting(false);
    pendingAssessmentStateRef.current = null;
    setIsSubmittingAssessment(true);

    const controller = new AbortController();
    const clientTimeout = window.setTimeout(() => controller.abort(), 65_000);
    let completingStarted = false;

    try {
      const result = await postWithStageStream<PublicCaseStateResponse>(
        `/api/cases/${caseState.caseData.caseId}/assess`,
        {
          ...recommendationForm,
          submissionMode: isRevisionSubmission ? 'revision' : 'initial',
          attemptId: pendingAttemptIdRef.current,
        },
        {
          signal: controller.signal,
          onStage: (ev) => setAssessmentStage(ev),
        }
      );

      if (!result.ok) {
        const errData = result.data as Record<string, unknown>;
        if (errData.fieldErrors && typeof errData.fieldErrors === 'object') {
          setFieldErrors(errData.fieldErrors as Record<string, string>);
        }
        if (result.status === 400) {
          // Validation rejected: let next edit/attempt generate a fresh attemptId
          pendingAttemptIdRef.current = null;
        }
        setSubmissionError(
          typeof errData.error === 'string'
            ? errData.error
            : `Unable to submit recommendation for assessment (HTTP ${result.status}).`
        );
        return;
      }

      const nextState = result.data as PublicCaseStateResponse;
      if (!nextState?.originalAssessment || !nextState?.originalSubmission) {
        setSubmissionError(
          'Received an incomplete assessment response. Your entered text has been preserved—please retry.'
        );
        return;
      }

      pendingAssessmentStateRef.current = nextState;
      completingStarted = true;
      setIsAssessmentCompleting(true);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setSubmissionError(
          'Assessment request timed out. Your entered recommendation has been preserved—please retry.'
        );
      } else {
        setSubmissionError(
          'Network error while evaluating recommendation. Your entered text has been preserved.'
        );
      }
    } finally {
      window.clearTimeout(clientTimeout);
      if (!completingStarted) {
        setIsAssessmentCompleting(false);
        setIsSubmittingAssessment(false);
        isSubmittingAssessmentRef.current = false;
      }
    }
  };

  const handleReviseRecommendation = () => {
    if (!caseState) return;
    pendingAttemptIdRef.current = null;
    const latest = caseState.revisedSubmission ?? caseState.originalSubmission;
    if (latest) {
      setRecommendationForm({
        decision: latest.decision,
        supportingReasoning: latest.supportingReasoning,
        safeguardsAndNextSteps: latest.safeguardsAndNextSteps,
      });
    }
    setFieldErrors({});
    setSubmissionError(null);
    void handleNavigateStage('recommendation');
  };

  const handleFinishSession = () => {
    void handleNavigateStage('completed');
  };

  const isBusy = isGenerating || isSendingMessage || isSubmittingAssessment || isRestoringSession;
  const completedSubmissionCount =
    caseState?.submissionHistory?.length ??
    (caseState?.originalAssessment && caseState?.originalSubmission ? 1 : 0);
  const hasAssessment =
    completedSubmissionCount >= 1 &&
    Boolean(caseState?.originalAssessment && caseState?.originalSubmission);
  const latestSubmissionEntry =
    caseState?.submissionHistory && caseState.submissionHistory.length > 0
      ? caseState.submissionHistory[caseState.submissionHistory.length - 1]
      : null;
  const stageViewKey = !caseState ? 'setup' : `${caseState.caseData.caseId}:${stage}`;

  return (
    <MotionConfig reducedMotion="user">
      <GlossaryProvider>
        <div className="flex min-h-screen flex-col bg-white text-[#172B4D]">
          <AppHeader
            stage={stage}
            hasActiveCase={caseState !== null}
            hasAssessment={hasAssessment}
            isBusy={isBusy}
            onNavigateStage={(target) => void handleNavigateStage(target)}
            onStartNewCaseClick={requestStartNewCase}
            onOpenHelpGuide={() => setIsHelpGuideOpen(true)}
          />

          <main className="flex-1">
            <ErrorBoundary onReset={resetAllLocalState}>
              {isRestoringSession ? (
                <div className="mx-auto max-w-[640px] px-4 py-20 text-center space-y-3">
                  <div className="mx-auto h-1.5 w-48 overflow-hidden rounded-full bg-[#DBEAFE]">
                    <div className="h-full w-2/3 rounded-full bg-[#2563EB]" />
                  </div>
                  <p className="text-sm font-medium text-[#1E3A5F]">
                    Restoring your active credit simulation...
                  </p>
                </div>
              ) : (
                <AnimatePresence mode="wait">
                  <motion.div
                    key={stageViewKey}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  >
                    {stage === 'setup' || !caseState ? (
                      <StageSetup
                        selectedIndustry={selectedIndustry}
                        selectedDifficulty={selectedDifficulty}
                        isGenerating={isGenerating}
                        generationRunId={generationRunId}
                        generationStage={generationStage}
                        isGenerationCompleting={isGenerationCompleting}
                        onGenerationCompleteVisualized={finalizeCaseGeneration}
                        error={generationError}
                        sessionNotice={sessionNotice}
                        onDismissSessionNotice={() => setSessionNotice(null)}
                        onSelectIndustry={setSelectedIndustry}
                        onSelectDifficulty={setSelectedDifficulty}
                        onStartCase={() => void handleStartNewCase()}
                      />
                    ) : stage === 'investigation' ? (
                      <StageInvestigation
                        key={caseState.caseData.caseId}
                        caseData={caseState.caseData}
                        messages={caseState.messages}
                        analystNotes={caseState.analystNotes ?? EMPTY_NOTES}
                        draftMessage={draftInterviewMessage}
                        onChangeDraftMessage={setDraftInterviewMessage}
                        isSendingMessage={isSendingMessage}
                        interviewError={interviewError}
                        lastFailedMessage={lastFailedMessage}
                        notesSaveState={notesSaveState}
                        onSendMessage={handleSendMessage}
                        onUpdateNotes={handleUpdateNotes}
                        onProceedToRecommendation={() => void handleNavigateStage('recommendation')}
                      />
                    ) : stage === 'recommendation' ? (
                      <StageRecommendation
                        key={caseState.caseData.caseId}
                        caseData={caseState.caseData}
                        messages={caseState.messages}
                        analystNotes={caseState.analystNotes ?? EMPTY_NOTES}
                        formState={recommendationForm}
                        isRevising={hasAssessment}
                        latestCompletedSubmission={
                          latestSubmissionEntry?.submission ??
                          caseState.revisedSubmission ??
                          caseState.originalSubmission
                        }
                        questionCountAtLastSubmission={
                          latestSubmissionEntry?.questionCountAtSubmission
                        }
                        onBackToAssessment={
                          hasAssessment ? () => void handleNavigateStage('assessment') : undefined
                        }
                        isSubmitting={isSubmittingAssessment}
                        assessmentRunId={assessmentRunId}
                        assessmentStage={assessmentStage}
                        isAssessmentCompleting={isAssessmentCompleting}
                        onAssessmentCompleteVisualized={finalizeAssessment}
                        submissionError={submissionError}
                        fieldErrors={fieldErrors}
                        onChangeForm={(next) => {
                          pendingAttemptIdRef.current = null;
                          setRecommendationForm(next);
                          if (Object.keys(fieldErrors).length > 0 || submissionError) {
                            setFieldErrors({});
                            setSubmissionError(null);
                          }
                        }}
                        onBackToInvestigation={() => void handleNavigateStage('investigation')}
                        onSubmitRecommendation={() => void handleSubmitRecommendation()}
                      />
                    ) : stage === 'completed' &&
                      hasAssessment &&
                      caseState.originalSubmission &&
                      caseState.originalAssessment ? (
                      <StageCompleted
                        key={caseState.caseData.caseId}
                        caseData={caseState.caseData}
                        submissionHistory={caseState.submissionHistory ?? []}
                        originalSubmission={caseState.originalSubmission}
                        originalAssessment={caseState.originalAssessment}
                        revisedSubmission={caseState.revisedSubmission}
                        revisedAssessment={caseState.revisedAssessment}
                        onDownloadReport={handleDownloadReport}
                        onStartNewCase={requestStartNewCase}
                        onBackToAssessment={() => void handleNavigateStage('assessment')}
                      />
                    ) : hasAssessment &&
                      caseState.originalSubmission &&
                      caseState.originalAssessment ? (
                      <StageAssessment
                        key={caseState.caseData.caseId}
                        caseData={caseState.caseData}
                        messages={caseState.messages}
                        submissionHistory={caseState.submissionHistory ?? []}
                        originalSubmission={caseState.originalSubmission}
                        originalAssessment={caseState.originalAssessment}
                        revisedSubmission={caseState.revisedSubmission}
                        revisedAssessment={caseState.revisedAssessment}
                        isCompleted={false}
                        onDownloadReport={handleDownloadReport}
                        onReviseRecommendation={handleReviseRecommendation}
                        onStartNewCase={requestStartNewCase}
                        onFinishSession={handleFinishSession}
                      />
                    ) : null}
                  </motion.div>
                </AnimatePresence>
              )}
            </ErrorBoundary>
          </main>

          <AppFooter />

          <HelpGuideModal isOpen={isHelpGuideOpen} onClose={handleCloseHelpGuide} />

          <NewCaseConfirmModal
            isOpen={isNewCaseConfirmOpen && caseState !== null}
            companyName={caseState?.caseData.companyName ?? ''}
            hasAssessment={hasAssessment}
            onDownloadReport={handleDownloadReport}
            onContinueCurrent={() => setIsNewCaseConfirmOpen(false)}
            onConfirmNewCase={confirmAndResetToSetup}
          />
        </div>
      </GlossaryProvider>
    </MotionConfig>
  );
}
