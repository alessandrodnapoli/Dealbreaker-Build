import type {
  AppStage,
  DifficultyLevel,
  IndustryOption,
  LendingRecommendationInput,
} from '../types/dealbreaker';

const ACTIVE_SESSION_KEY = 'dealbreaker.activeSession.v1';
const GUIDE_DISMISSED_KEY = 'dealbreaker.guideDismissed.v1';

export interface StoredSessionSnapshot {
  caseId: string;
  stage: AppStage;
  draftInterviewMessage: string;
  recommendationForm: LendingRecommendationInput;
  selectedIndustry: IndustryOption;
  selectedDifficulty: DifficultyLevel;
  updatedAt: number;
}

export function loadStoredSession(): StoredSessionSnapshot | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(ACTIVE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSessionSnapshot>;
    if (!parsed || typeof parsed.caseId !== 'string' || !parsed.caseId.trim()) {
      return null;
    }
    return {
      caseId: parsed.caseId,
      stage:
        parsed.stage === 'investigation' ||
        parsed.stage === 'recommendation' ||
        parsed.stage === 'assessment' ||
        parsed.stage === 'completed'
          ? parsed.stage
          : 'investigation',
      draftInterviewMessage:
        typeof parsed.draftInterviewMessage === 'string' ? parsed.draftInterviewMessage : '',
      recommendationForm: {
        decision:
          parsed.recommendationForm && typeof parsed.recommendationForm.decision === 'string'
            ? parsed.recommendationForm.decision
            : '',
        supportingReasoning:
          parsed.recommendationForm &&
          typeof parsed.recommendationForm.supportingReasoning === 'string'
            ? parsed.recommendationForm.supportingReasoning
            : '',
        safeguardsAndNextSteps:
          parsed.recommendationForm &&
          typeof parsed.recommendationForm.safeguardsAndNextSteps === 'string'
            ? parsed.recommendationForm.safeguardsAndNextSteps
            : '',
      },
      selectedIndustry:
        typeof parsed.selectedIndustry === 'string'
          ? (parsed.selectedIndustry as IndustryOption)
          : 'Random',
      selectedDifficulty:
        parsed.selectedDifficulty === 'beginner' ||
        parsed.selectedDifficulty === 'intermediate' ||
        parsed.selectedDifficulty === 'advanced'
          ? parsed.selectedDifficulty
          : 'intermediate',
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveStoredSession(snapshot: StoredSessionSnapshot): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(snapshot));
  } catch {
    // Non-fatal in storage-restricted contexts
  }
}

export function clearStoredSession(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch {
    // Non-fatal
  }
}

export function isFirstTimeGuideDismissed(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return true;
    return window.localStorage.getItem(GUIDE_DISMISSED_KEY) === 'true';
  } catch {
    return true;
  }
}

export function markFirstTimeGuideDismissed(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(GUIDE_DISMISSED_KEY, 'true');
  } catch {
    // Non-fatal
  }
}
