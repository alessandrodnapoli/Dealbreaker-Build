import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AnalystNotes,
  AppStage,
  AssessmentResult,
  CompletedSubmissionEntry,
  CreditProfile,
  DifficultyLevel,
  FinancingPurpose,
  InterviewMessage,
  PublicCaseData,
  PublicCaseStateResponse,
  SpecificIndustry,
  SubmittedRecommendation,
} from '../src/types/dealbreaker.ts';

export interface HiddenManagementFact {
  id: string;
  topic: string;
  fact: string;
  disclosed: boolean;
  disclosedBeforeInitialAssessment?: boolean;
}

export interface ServerHiddenRecord {
  creditProfile: CreditProfile;
  materialStrengths: string[];
  materialRisks: string[];
  hiddenManagementFacts: HiddenManagementFact[];
  unavailableInformation: string[];
  referenceAnalysis: {
    recommendedDecision: SubmittedRecommendation['decision'];
    defensibleAlternatives: string[];
    analysisNarrative: string;
    keyDrivers: string[];
    recommendedConditionsOrNextSteps: string[];
  };
}

export interface CaseSessionRecord {
  caseId: string;
  createdAt: number;
  lastAccessedAt: number;
  difficulty: DifficultyLevel;
  selectedIndustry: SpecificIndustry;
  selectedPurpose: FinancingPurpose;
  publicCase: PublicCaseData;
  hiddenRecord: ServerHiddenRecord;
  stage: AppStage;
  messages: InterviewMessage[];
  analystNotes: AnalystNotes;
  submissionHistory: CompletedSubmissionEntry[];
  processedAttemptIds: string[];
  originalSubmission: SubmittedRecommendation | null;
  originalAssessment: AssessmentResult | null;
  revisedSubmission: SubmittedRecommendation | null;
  revisedAssessment: AssessmentResult | null;
  inFlight: boolean;
}

const MAX_CASES = 200;
const TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
const SESSION_STORE_PATH = '/tmp/dealbreaker-sessions.json';

const caseMap = new Map<string, CaseSessionRecord>();

export const recentHistory = {
  industries: [] as SpecificIndustry[],
  purposes: [] as FinancingPurpose[],
  profiles: [] as CreditProfile[],
  companyNames: [] as string[],
};

function sanitizeInitialAssessment(assessment: AssessmentResult): AssessmentResult {
  if (!assessment.revisionComparison) return assessment;
  const { revisionComparison: _omitted, ...rest } = assessment;
  return rest;
}

export function normalizeSubmissionHistory(record: CaseSessionRecord): CompletedSubmissionEntry[] {
  const existing = Array.isArray(record.submissionHistory) ? record.submissionHistory : [];
  if (existing.length > 0) {
    const clean: CompletedSubmissionEntry[] = [];
    const seenIds = new Set<string>();
    for (const entry of existing) {
      if (!entry?.submission || !entry?.assessment) continue;
      const subId = entry.submission.submissionId || `legacy-${clean.length + 1}-${entry.submission.submittedAt}`;
      if (seenIds.has(subId)) continue;
      seenIds.add(subId);
      const isInitialEntry = clean.length === 0;
      clean.push({
        submissionNumber: clean.length + 1,
        submission: {
          ...entry.submission,
          submissionId: subId,
        },
        assessment: isInitialEntry ? sanitizeInitialAssessment(entry.assessment) : entry.assessment,
        questionCountAtSubmission:
          typeof entry.questionCountAtSubmission === 'number'
            ? entry.questionCountAtSubmission
            : undefined,
      });
    }
    return clean;
  }

  // Legacy migration fallback for persisted sessions saved before submissionHistory existed
  const migrated: CompletedSubmissionEntry[] = [];
  if (record.originalSubmission && record.originalAssessment) {
    migrated.push({
      submissionNumber: 1,
      submission: {
        ...record.originalSubmission,
        submissionId: record.originalSubmission.submissionId || `legacy-1-${record.originalSubmission.submittedAt}`,
      },
      assessment: sanitizeInitialAssessment(record.originalAssessment),
    });
  }
  if (
    migrated.length === 1 &&
    record.revisedSubmission &&
    record.revisedAssessment &&
    record.revisedAssessment !== record.originalAssessment &&
    record.revisedSubmission.submittedAt !== record.originalSubmission?.submittedAt
  ) {
    migrated.push({
      submissionNumber: 2,
      submission: {
        ...record.revisedSubmission,
        submissionId: record.revisedSubmission.submissionId || `legacy-2-${record.revisedSubmission.submittedAt}`,
      },
      assessment: record.revisedAssessment,
    });
  }
  return migrated;
}

export function syncRecordDerivedFields(record: CaseSessionRecord): void {
  const history = normalizeSubmissionHistory(record);
  record.submissionHistory = history;
  if (!Array.isArray(record.processedAttemptIds)) {
    record.processedAttemptIds = [];
  }
  record.originalSubmission = history[0]?.submission ?? null;
  record.originalAssessment = history[0]?.assessment ?? null;
  if (history.length >= 2) {
    const latest = history[history.length - 1];
    record.revisedSubmission = latest.submission;
    record.revisedAssessment = latest.assessment;
  } else {
    record.revisedSubmission = null;
    record.revisedAssessment = null;
  }
}

function loadPersistedCases(): void {
  try {
    if (!fs.existsSync(SESSION_STORE_PATH)) return;
    const raw = fs.readFileSync(SESSION_STORE_PATH, 'utf8');
    if (!raw.trim()) return;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return;
    const now = Date.now();
    for (const item of parsed) {
      if (
        item &&
        typeof item === 'object' &&
        typeof (item as CaseSessionRecord).caseId === 'string' &&
        (item as CaseSessionRecord).publicCase &&
        (item as CaseSessionRecord).hiddenRecord
      ) {
        const rec = item as CaseSessionRecord;
        if (now - (rec.lastAccessedAt ?? rec.createdAt ?? 0) <= TTL_MS) {
          rec.inFlight = false;
          syncRecordDerivedFields(rec);
          caseMap.set(rec.caseId, rec);
        }
      }
    }
  } catch {
    // Non-fatal if persisted session file is missing or unreadable
  }
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;

function flushSessionsToDisk(): void {
  try {
    pruneExpiredCases();
    const records = Array.from(caseMap.values()).map((rec) => ({
      ...rec,
      inFlight: false,
    }));
    const tmpPath = `${SESSION_STORE_PATH}.tmp`;
    fs.mkdirSync(path.dirname(SESSION_STORE_PATH), { recursive: true });
    fs.writeFileSync(tmpPath, JSON.stringify(records), 'utf8');
    fs.renameSync(tmpPath, SESSION_STORE_PATH);
  } catch {
    // Non-fatal if disk persistence fails
  }
}

export function persistCaseStore(immediate = false): void {
  if (immediate) {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    flushSessionsToDisk();
    return;
  }
  if (persistTimer) {
    clearTimeout(persistTimer);
  }
  persistTimer = setTimeout(() => {
    persistTimer = null;
    flushSessionsToDisk();
  }, 150);
}

loadPersistedCases();

export function recordGenerationHistory(
  industry: SpecificIndustry,
  purpose: FinancingPurpose,
  profile: CreditProfile,
  companyName?: string
): void {
  recentHistory.industries.unshift(industry);
  recentHistory.purposes.unshift(purpose);
  recentHistory.profiles.unshift(profile);
  if (companyName) recentHistory.companyNames.unshift(companyName);

  if (recentHistory.industries.length > 8) recentHistory.industries.pop();
  if (recentHistory.purposes.length > 8) recentHistory.purposes.pop();
  if (recentHistory.profiles.length > 6) recentHistory.profiles.pop();
  if (recentHistory.companyNames.length > 15) recentHistory.companyNames.pop();
}

function pruneExpiredCases(): void {
  const now = Date.now();
  for (const [id, record] of caseMap.entries()) {
    if (now - record.lastAccessedAt > TTL_MS) {
      caseMap.delete(id);
    }
  }
  if (caseMap.size > MAX_CASES) {
    const entries = Array.from(caseMap.entries()).sort(
      (a, b) => a[1].lastAccessedAt - b[1].lastAccessedAt
    );
    const removeCount = caseMap.size - MAX_CASES;
    for (let i = 0; i < removeCount; i++) {
      caseMap.delete(entries[i][0]);
    }
  }
}

export function createCaseId(): string {
  return crypto.randomUUID();
}

export function saveCase(record: CaseSessionRecord): void {
  pruneExpiredCases();
  syncRecordDerivedFields(record);
  caseMap.set(record.caseId, record);
  persistCaseStore(true);
}

export function getCase(caseId: string): CaseSessionRecord | undefined {
  const record = caseMap.get(caseId);
  if (!record) return undefined;
  if (Date.now() - record.lastAccessedAt > TTL_MS) {
    caseMap.delete(caseId);
    persistCaseStore();
    return undefined;
  }
  record.lastAccessedAt = Date.now();
  return record;
}

export function deleteCase(caseId: string): void {
  caseMap.delete(caseId);
  persistCaseStore(true);
}

export function toPublicCaseState(record: CaseSessionRecord): PublicCaseStateResponse {
  syncRecordDerivedFields(record);
  const history = record.submissionHistory;
  const hasCompletedAssessment = history.length >= 1;
  const canExposeAssessment =
    hasCompletedAssessment &&
    (record.stage === 'assessment' || record.stage === 'completed' || history.length >= 1);

  return {
    caseData: record.publicCase,
    stage: record.stage,
    messages: record.messages,
    analystNotes: record.analystNotes,
    submissionHistory: canExposeAssessment ? history : [],
    revisionCount: Math.max(0, history.length - 1),
    originalSubmission: history[0]?.submission ?? null,
    originalAssessment: canExposeAssessment ? (history[0]?.assessment ?? null) : null,
    revisedSubmission: history.length >= 2 ? history[history.length - 1].submission : null,
    revisedAssessment:
      canExposeAssessment && history.length >= 2 ? history[history.length - 1].assessment : null,
  };
}
