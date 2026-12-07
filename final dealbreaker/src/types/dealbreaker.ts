export type IndustryOption =
  | 'Random'
  | 'Manufacturing'
  | 'Transportation'
  | 'Hospitality'
  | 'Construction'
  | 'Healthcare'
  | 'Wholesale distribution'
  | 'Technology'
  | 'Professional services';

export type SpecificIndustry = Exclude<IndustryOption, 'Random'>;

export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced';

export type FinancingPurpose =
  | 'Business expansion'
  | 'Acquisitions'
  | 'Refinancing'
  | 'Working capital'
  | 'Equipment purchases';

export type CreditProfile = 'Strong' | 'Moderate' | 'Weak';

export type LendingDecision =
  | 'Approve'
  | 'Approve with Conditions'
  | 'Defer Pending Additional Information'
  | 'Decline';

export type AppStage = 'setup' | 'investigation' | 'recommendation' | 'assessment' | 'completed';

export interface FinancialMetricInput {
  key:
    | 'revenue'
    | 'ebitda'
    | 'operatingCashFlow'
    | 'accountsReceivable'
    | 'inventory'
    | 'existingDebt'
    | 'cash';
  label: string;
  prior: number | null;
  current: number | null;
  applicable: boolean;
  note?: string;
}

export interface ComputedFinancialRow {
  key: FinancialMetricInput['key'];
  label: string;
  prior: number | null;
  current: number | null;
  applicable: boolean;
  changeAbs: number | null;
  changePct: number | null;
  changeDisplay: string;
  note?: string;
}

export interface ComputedRatio {
  id: string;
  label: string;
  formula: string;
  priorValue: string;
  currentValue: string;
  inputsSummary: string;
  available: boolean;
  caveat?: string;
}

export interface ComputedFinancialSummary {
  currency: string;
  unitLabel: string;
  periodPriorLabel: string;
  periodCurrentLabel: string;
  basisLabel: string;
  rows: ComputedFinancialRow[];
  ratios: ComputedRatio[];
  analyticalLimitations: string[];
}

export interface PublicCaseData {
  caseId: string;
  difficulty: DifficultyLevel;
  companyName: string;
  industry: SpecificIndustry;
  operatingHistory: string;
  businessBackground: string;
  financingRequest: {
    amount: number;
    currency: string;
    unitLabel: string;
    purpose: FinancingPurpose;
    summary: string;
  };
  initialCaseNotes: string[];
  financials: ComputedFinancialSummary;
}

export interface InterviewMessage {
  id: string;
  role: 'user' | 'management' | 'system';
  responseType?:
    | 'management_answer'
    | 'concept_explanation'
    | 'scope_redirect'
    | 'premature_disclosure_decline'
    | 'clarification';
  content: string;
  timestamp: string;
}

export interface AnalystNotes {
  observations: string;
  strengths: string;
  risks: string;
  dueDiligence: string;
}

export interface LendingRecommendationInput {
  decision: LendingDecision | '';
  supportingReasoning: string;
  safeguardsAndNextSteps: string;
}

export interface SubmittedRecommendation {
  submissionId: string;
  decision: LendingDecision;
  supportingReasoning: string;
  safeguardsAndNextSteps: string;
  submittedAt: string;
}

export interface CompletedSubmissionEntry {
  submissionNumber: number;
  submission: SubmittedRecommendation;
  assessment: AssessmentResult;
  questionCountAtSubmission?: number;
}

export type DimensionStatus =
  | 'Excellent'
  | 'Strong'
  | 'Adequate'
  | 'Limited'
  | 'Needs Attention';

export interface DimensionEvaluation {
  dimension:
    | 'Risk identification'
    | 'Evidence and reasoning'
    | 'Due diligence'
    | 'Risk mitigation'
    | 'Lending recommendation';
  score: number; // Integer 0-5 calibrated to difficulty
  status: DimensionStatus;
  evaluation: string;
  keyTakeaway: string;
}

export interface PracticeScoringSummary {
  totalScore: number; // Sum of 5 dimension scores (0-25)
  maxScore: 25;
  percentage: number; // Rounded 0-100
  difficultyCalibrated: DifficultyLevel;
}

export interface DimensionScoreDelta {
  dimension: DimensionEvaluation['dimension'];
  originalScore: number;
  revisedScore: number;
  delta: number;
}

export interface AssessmentResult {
  submissionSummary: string;
  overallAssessment: string;
  scoring: PracticeScoringSummary;
  strengths: string[];
  overlookedRisksAndGaps: string[];
  dimensions: DimensionEvaluation[];
  discoveryBreakdown: {
    initiallyVisibleUsed: string[];
    discoveredInInterview: string[];
    missedOrUndisclosed: string[];
    attemptedButUnavailable: string[];
    unresolvableGaps: string[];
  };
  referenceAnalysis: {
    recommendedDecision: LendingDecision;
    defensibleAlternatives: string[];
    creditProfileReveal: CreditProfile;
    analysisNarrative: string;
    keyDrivers: string[];
    recommendedConditionsOrNextSteps: string[];
  };
  suggestionsForImprovement: string[];
  revisionComparison?: {
    summary: string;
    improvementsMade: string[];
    remainingWeaknesses: string[];
    originalTotalScore: number;
    revisedTotalScore: number;
    scoreDelta: number;
    originalPercentage: number;
    revisedPercentage: number;
    percentageDelta: number;
    dimensionDeltas: DimensionScoreDelta[];
  };
}

export interface PublicCaseStateResponse {
  caseData: PublicCaseData;
  stage: AppStage;
  messages: InterviewMessage[];
  analystNotes: AnalystNotes;
  submissionHistory: CompletedSubmissionEntry[];
  revisionCount: number;
  originalSubmission: SubmittedRecommendation | null;
  originalAssessment: AssessmentResult | null;
  revisedSubmission: SubmittedRecommendation | null;
  revisedAssessment: AssessmentResult | null;
}

export interface ProgressStageEvent {
  stageKey: string;
  message: string;
  minPct: number;
}

