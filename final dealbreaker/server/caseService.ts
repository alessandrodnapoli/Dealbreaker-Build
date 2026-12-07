import crypto from 'crypto';
import { ThinkingLevel } from '@google/genai';
import type {
  AssessmentResult,
  CreditProfile,
  DifficultyLevel,
  DimensionEvaluation,
  FinancialMetricInput,
  FinancingPurpose,
  IndustryOption,
  InterviewMessage,
  LendingDecision,
  ProgressStageEvent,
  SpecificIndustry,
  SubmittedRecommendation,
} from '../src/types/dealbreaker.ts';
import { buildComputedFinancialSummary } from './financials.ts';
import {
  ASSESSMENT_SCORING_AND_ACCURACY_RULES,
  buildDecisionSpecificGuidance,
  DIFFICULTY_ASSESSMENT_CALIBRATION,
  DIFFICULTY_GENERATION_CALIBRATION,
} from './assessmentExtensions.ts';
import { GEMINI_MODEL, GeminiServiceError, getGeminiClient, withGeminiTimeoutAndRetry } from './geminiClient.ts';
import { logDiag } from './logger.ts';
import { DEALBREAKER_V4_SYSTEM_PROMPT } from './systemPromptV4.ts';
import {
  createCaseId,
  recordGenerationHistory,
  recentHistory,
  type CaseSessionRecord,
  type HiddenManagementFact,
  type ServerHiddenRecord,
} from './caseStore.ts';

const ALL_INDUSTRIES: SpecificIndustry[] = [
  'Manufacturing',
  'Transportation',
  'Hospitality',
  'Construction',
  'Healthcare',
  'Wholesale distribution',
  'Technology',
  'Professional services',
];

const PURPOSES_BY_INDUSTRY: Record<SpecificIndustry, FinancingPurpose[]> = {
  Manufacturing: ['Equipment purchases', 'Business expansion', 'Working capital', 'Refinancing', 'Acquisitions'],
  Transportation: ['Equipment purchases', 'Business expansion', 'Refinancing', 'Working capital', 'Acquisitions'],
  Hospitality: ['Business expansion', 'Refinancing', 'Acquisitions', 'Equipment purchases', 'Working capital'],
  Construction: ['Equipment purchases', 'Working capital', 'Business expansion', 'Refinancing', 'Acquisitions'],
  Healthcare: ['Equipment purchases', 'Business expansion', 'Acquisitions', 'Refinancing', 'Working capital'],
  'Wholesale distribution': ['Working capital', 'Business expansion', 'Acquisitions', 'Refinancing', 'Equipment purchases'],
  Technology: ['Business expansion', 'Acquisitions', 'Working capital', 'Refinancing'],
  'Professional services': ['Acquisitions', 'Business expansion', 'Working capital', 'Refinancing'],
};

const ALL_PROFILES: CreditProfile[] = ['Strong', 'Moderate', 'Weak'];

const ARCHETYPE_SEEDS = [
  'regional family-owned operator transitioning to second-generation leadership',
  'mid-market B2B supplier serving contract commercial accounts',
  'multi-site regional service provider experiencing post-expansion growing pains',
  'specialized niche operator facing input cost and contract timing shifts',
  'established founder-led firm competing against larger national consolidators',
  'asset-intensive operator balancing fleet or facility modernization with leverage',
];

function pickRandomAvoidRecent<T>(pool: T[], recent: T[], avoidCount = 2): T {
  const avoidSet = new Set(recent.slice(0, avoidCount));
  const filtered = pool.filter((item) => !avoidSet.has(item));
  const candidates = filtered.length > 0 ? filtered : pool;
  const idx = crypto.randomInt(0, candidates.length);
  return candidates[idx];
}

export function selectCaseParameters(
  requestedIndustry: IndustryOption,
  difficulty: DifficultyLevel
): {
  industry: SpecificIndustry;
  purpose: FinancingPurpose;
  creditProfile: CreditProfile;
  difficulty: DifficultyLevel;
  archetypeSeed: string;
} {
  const industry: SpecificIndustry =
    requestedIndustry === 'Random'
      ? pickRandomAvoidRecent(ALL_INDUSTRIES, recentHistory.industries, 3)
      : requestedIndustry;

  const eligiblePurposes = PURPOSES_BY_INDUSTRY[industry];
  const purpose = pickRandomAvoidRecent(eligiblePurposes, recentHistory.purposes, 2);
  const creditProfile = pickRandomAvoidRecent(ALL_PROFILES, recentHistory.profiles, 1);
  const archetypeSeed = ARCHETYPE_SEEDS[crypto.randomInt(0, ARCHETYPE_SEEDS.length)];

  return { industry, purpose, creditProfile, difficulty, archetypeSeed };
}

interface RawGeneratedCase {
  companyName: string;
  operatingHistory: string;
  businessBackground: string;
  financingAmount: number;
  currency: string;
  unitLabel: string;
  financingSummary: string;
  periodPriorLabel: string;
  periodCurrentLabel: string;
  initialCaseNotes: string[];
  metrics: {
    revenue: { prior: number; current: number; note?: string };
    ebitda: { prior: number; current: number; note?: string };
    operatingCashFlow: { prior: number; current: number; note?: string };
    accountsReceivable: { prior: number | null; current: number | null; applicable: boolean; note?: string };
    inventory: { prior: number | null; current: number | null; applicable: boolean; note?: string };
    existingDebt: { prior: number; current: number; note?: string };
    cash: { prior: number; current: number; note?: string };
  };
  materialStrengths: string[];
  materialRisks: string[];
  hiddenManagementFacts: { id: string; topic: string; fact: string }[];
  unavailableInformation: string[];
  referenceAnalysis: {
    recommendedDecision: LendingDecision;
    defensibleAlternatives: string[];
    analysisNarrative: string;
    keyDrivers: string[];
    recommendedConditionsOrNextSteps: string[];
  };
}

const VALID_DECISIONS: LendingDecision[] = [
  'Approve',
  'Approve with Conditions',
  'Defer Pending Additional Information',
  'Decline',
];

function stripMarkdownJsonFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}

function validateRawCase(raw: RawGeneratedCase): string[] {
  const errors: string[] = [];

  if (!raw.companyName || raw.companyName.trim().length < 3) {
    errors.push('Missing companyName.');
  }
  if (!raw.operatingHistory || raw.operatingHistory.trim().length < 3) {
    errors.push('Missing operatingHistory.');
  }
  if (!raw.businessBackground || raw.businessBackground.trim().length < 30) {
    errors.push('businessBackground is too brief.');
  }
  if (typeof raw.financingAmount !== 'number' || !Number.isFinite(raw.financingAmount) || raw.financingAmount <= 0) {
    errors.push('financingAmount must be a positive number.');
  }
  if (!raw.currency || !raw.unitLabel) {
    errors.push('Missing currency or unitLabel.');
  }
  if (!raw.periodPriorLabel || !raw.periodCurrentLabel || raw.periodPriorLabel === raw.periodCurrentLabel) {
    errors.push('Two distinct reporting period labels are required.');
  }

  const m = raw.metrics;
  if (!m) {
    errors.push('Missing metrics object.');
    return errors;
  }

  const checkFinite = (val: unknown, name: string, nonNegative = false) => {
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      errors.push(`${name} must be a finite number.`);
      return;
    }
    if (nonNegative && val < 0) {
      errors.push(`${name} cannot be negative.`);
    }
  };

  checkFinite(m.revenue?.prior, 'revenue.prior', true);
  checkFinite(m.revenue?.current, 'revenue.current', true);
  if (m.revenue?.prior <= 0 || m.revenue?.current <= 0) {
    errors.push('revenue must be strictly positive in both periods.');
  }
  checkFinite(m.ebitda?.prior, 'ebitda.prior', false);
  checkFinite(m.ebitda?.current, 'ebitda.current', false);
  checkFinite(m.operatingCashFlow?.prior, 'operatingCashFlow.prior', false);
  checkFinite(m.operatingCashFlow?.current, 'operatingCashFlow.current', false);
  checkFinite(m.existingDebt?.prior, 'existingDebt.prior', true);
  checkFinite(m.existingDebt?.current, 'existingDebt.current', true);
  checkFinite(m.cash?.prior, 'cash.prior', true);
  checkFinite(m.cash?.current, 'cash.current', true);

  if (m.accountsReceivable?.applicable === undefined) {
    m.accountsReceivable = {
      ...m.accountsReceivable,
      applicable: m.accountsReceivable?.prior !== null && m.accountsReceivable?.current !== null,
    };
  }
  if (m.accountsReceivable?.applicable) {
    checkFinite(m.accountsReceivable.prior, 'accountsReceivable.prior', true);
    checkFinite(m.accountsReceivable.current, 'accountsReceivable.current', true);
  }

  if (m.inventory?.applicable === undefined) {
    m.inventory = {
      ...m.inventory,
      applicable: m.inventory?.prior !== null && m.inventory?.current !== null,
    };
  }
  if (m.inventory?.applicable) {
    checkFinite(m.inventory.prior, 'inventory.prior', true);
    checkFinite(m.inventory.current, 'inventory.current', true);
  }

  if (!Array.isArray(raw.hiddenManagementFacts) || raw.hiddenManagementFacts.length < 3) {
    errors.push('At least 3 hiddenManagementFacts are required.');
  }
  if (!Array.isArray(raw.unavailableInformation) || raw.unavailableInformation.length < 1) {
    errors.push('At least 1 unavailableInformation item is required.');
  }
  if (!raw.referenceAnalysis || !VALID_DECISIONS.includes(raw.referenceAnalysis.recommendedDecision)) {
    errors.push('Valid referenceAnalysis.recommendedDecision is required.');
  }
  if (!raw.referenceAnalysis?.analysisNarrative || raw.referenceAnalysis.analysisNarrative.trim().length < 40) {
    errors.push('referenceAnalysis.analysisNarrative must be substantive.');
  }

  return errors;
}

export async function generateNewCase(
  requestedIndustry: IndustryOption,
  difficulty: DifficultyLevel,
  requestId = crypto.randomUUID(),
  onProgress?: (event: ProgressStageEvent) => void
): Promise<CaseSessionRecord> {
  const totalStart = Date.now();
  onProgress?.({
    stageKey: 'select_parameters',
    message: 'Generating borrower profile...',
    minPct: 8,
  });
  const params = selectCaseParameters(requestedIndustry, difficulty);

  logDiag('case_generation', 'started', {
    requestId,
    requestedIndustry,
    selectedIndustry: params.industry,
    selectedPurpose: params.purpose,
    creditProfile: params.creditProfile,
    difficulty: params.difficulty,
    primaryModel: GEMINI_MODEL,
  });

  const ai = getGeminiClient();

  const recentNameList =
    recentHistory.companyNames.length > 0
      ? `Avoid reusing or resembling these recently generated names: ${recentHistory.companyNames.join(', ')}.`
      : '';

  const basePrompt = `Generate a complete fictional commercial credit case record as a single JSON object for Dealbreaker.
Required Case Parameters (chosen independently before generation):
- Industry: ${params.industry}
- Financing Purpose: ${params.purpose}
- Underlying Credit Profile: ${params.creditProfile} (DO NOT reveal or mention this profile label anywhere in public fields like businessBackground, financingSummary, or initialCaseNotes)
- Difficulty: ${params.difficulty}
${DIFFICULTY_GENERATION_CALIBRATION[params.difficulty]}
- Business archetype inspiration: ${params.archetypeSeed}
${recentNameList}
- Avoid generic cliché company names like "Apex", "Nexus", "Vanguard", "Horizon", "Summit", or "Pinnacle". Invent a grounded, realistic commercial business name.
- Use consistent units across financingAmount and all 7 financial metrics (for example, currency "USD" and unitLabel "$ thousands", where revenue of 18400 means $18,400 thousand = $18.4M, and financingAmount of 2200 means $2,200 thousand = $2.2M).
- Use realistic reporting period labels such as "FY 2024" and "FY 2025".
- Ensure inventory.applicable is false (with null values and a clear note) ONLY if inventory genuinely does not apply to the business model (e.g. pure software/SaaS or pure advisory services).
- Include 1 to 2 realistic unavailable/unverified items in unavailableInformation.
- Ensure initialCaseNotes and businessBackground contain ONLY neutral intake context and NEVER spoil hidden risks or the reference recommendation.
- Keep narrative strings concise (2-3 sentences each).

Return ONLY valid JSON matching this exact structure:
{
  "companyName": "string",
  "operatingHistory": "string (e.g. 11 years)",
  "businessBackground": "string",
  "financingAmount": 2500,
  "currency": "USD",
  "unitLabel": "$ thousands",
  "financingSummary": "string",
  "periodPriorLabel": "FY 2024",
  "periodCurrentLabel": "FY 2025",
  "initialCaseNotes": ["string", "string"],
  "metrics": {
    "revenue": { "prior": 0, "current": 0, "note": "optional string" },
    "ebitda": { "prior": 0, "current": 0, "note": "optional string" },
    "operatingCashFlow": { "prior": 0, "current": 0, "note": "optional string" },
    "accountsReceivable": { "prior": 0, "current": 0, "applicable": true, "note": "optional string" },
    "inventory": { "prior": 0, "current": 0, "applicable": true, "note": "optional string" },
    "existingDebt": { "prior": 0, "current": 0, "note": "optional string" },
    "cash": { "prior": 0, "current": 0, "note": "optional string" }
  },
  "materialStrengths": ["string"],
  "materialRisks": ["string"],
  "hiddenManagementFacts": [
    { "id": "fact_1", "topic": "string", "fact": "string" },
    { "id": "fact_2", "topic": "string", "fact": "string" },
    { "id": "fact_3", "topic": "string", "fact": "string" },
    { "id": "fact_4", "topic": "string", "fact": "string" }
  ],
  "unavailableInformation": ["string"],
  "referenceAnalysis": {
    "recommendedDecision": "Approve | Approve with Conditions | Defer Pending Additional Information | Decline",
    "defensibleAlternatives": ["string"],
    "analysisNarrative": "string",
    "keyDrivers": ["string"],
    "recommendedConditionsOrNextSteps": ["string"]
  }
}`;

  const maxValidationAttempts = 2;
  const totalBudgetMs = 50_000;
  let validationErrors: string[] = [];
  let rawCase: RawGeneratedCase | null = null;

  for (let attempt = 1; attempt <= maxValidationAttempts; attempt++) {
    const elapsedMs = Date.now() - totalStart;
    const remainingBudgetMs = totalBudgetMs - elapsedMs;
    if (remainingBudgetMs <= 4_000) {
      logDiag(
        'case_generation',
        'budget_exhausted',
        { requestId, attempt, elapsedMs, totalBudgetMs },
        'warn'
      );
      break;
    }

    const promptWithRetry =
      attempt === 1
        ? basePrompt
        : `${basePrompt}\n\nYour previous JSON output failed validation with these errors:\n- ${validationErrors.join('\n- ')}\nPlease correct all errors and regenerate a fully consistent JSON case.`;

    onProgress?.({
      stageKey: attempt === 1 ? 'ai_generation' : 'ai_retry',
      message:
        attempt === 1
          ? 'Preparing financial information...'
          : 'Refining borrower financials...',
      minPct: attempt === 1 ? 15 : 65,
    });

    const response = await withGeminiTimeoutAndRetry(
      'case_generation',
      (model, abortSignal) =>
        ai.models.generateContent({
          model,
          contents: promptWithRetry,
          config: {
            abortSignal,
            systemInstruction: DEALBREAKER_V4_SYSTEM_PROMPT,
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        }),
      {
        timeoutMs: Math.min(16_000, remainingBudgetMs),
        maxAttempts: 2,
        requestId,
      }
    );

    onProgress?.({
      stageKey: 'validating',
      message: 'Validating case information...',
      minPct: 82,
    });

    const text = stripMarkdownJsonFences(response.text ?? '');
    logDiag('case_generation', 'raw_output_received', {
      requestId,
      validationAttempt: attempt,
      textLength: text.length,
    });

    try {
      const parsed = JSON.parse(text) as RawGeneratedCase;
      const errs = validateRawCase(parsed);
      if (errs.length === 0) {
        logDiag('case_generation', 'validation_completed', {
          requestId,
          validationAttempt: attempt,
          valid: true,
        });
        rawCase = parsed;
        break;
      }

      logDiag(
        'case_generation',
        'validation_completed',
        {
          requestId,
          validationAttempt: attempt,
          valid: false,
          issueCount: errs.length,
          issues: errs,
        },
        'warn'
      );
      validationErrors = errs;
      if (attempt < maxValidationAttempts) {
        logDiag(
          'case_generation',
          'validation_retry_scheduled',
          {
            requestId,
            nextAttempt: attempt + 1,
            reason: errs.join('; '),
          },
          'warn'
        );
      }
    } catch (parseErr) {
      const parseMsg = parseErr instanceof Error ? parseErr.message : 'Invalid JSON';
      validationErrors = [`Response was not valid JSON: ${parseMsg}`];
      logDiag(
        'case_generation',
        'json_parse_failed',
        {
          requestId,
          validationAttempt: attempt,
          error: parseMsg,
          preview: text.slice(0, 200),
        },
        'error'
      );
      if (attempt < maxValidationAttempts) {
        logDiag(
          'case_generation',
          'validation_retry_scheduled',
          {
            requestId,
            nextAttempt: attempt + 1,
            reason: validationErrors[0],
          },
          'warn'
        );
      }
    }
  }

  if (!rawCase) {
    const durationMs = Date.now() - totalStart;
    logDiag(
      'case_generation',
      'failed_validation_exhausted',
      { requestId, durationMs, validationErrors },
      'error'
    );
    throw new GeminiServiceError(
      'Unable to generate a valid credit case after validation retries. Please try again.',
      502,
      'CASE_GENERATION_INVALID'
    );
  }

  const metricInputs: FinancialMetricInput[] = [
    {
      key: 'revenue',
      label: 'Revenue',
      prior: rawCase.metrics.revenue.prior,
      current: rawCase.metrics.revenue.current,
      applicable: true,
      note: rawCase.metrics.revenue.note,
    },
    {
      key: 'ebitda',
      label: 'EBITDA',
      prior: rawCase.metrics.ebitda.prior,
      current: rawCase.metrics.ebitda.current,
      applicable: true,
      note: rawCase.metrics.ebitda.note,
    },
    {
      key: 'operatingCashFlow',
      label: 'Operating Cash Flow',
      prior: rawCase.metrics.operatingCashFlow.prior,
      current: rawCase.metrics.operatingCashFlow.current,
      applicable: true,
      note: rawCase.metrics.operatingCashFlow.note,
    },
    {
      key: 'accountsReceivable',
      label: 'Accounts Receivable',
      prior: rawCase.metrics.accountsReceivable.applicable ? rawCase.metrics.accountsReceivable.prior ?? 0 : null,
      current: rawCase.metrics.accountsReceivable.applicable ? rawCase.metrics.accountsReceivable.current ?? 0 : null,
      applicable: rawCase.metrics.accountsReceivable.applicable,
      note: rawCase.metrics.accountsReceivable.note,
    },
    {
      key: 'inventory',
      label: 'Inventory',
      prior: rawCase.metrics.inventory.applicable ? rawCase.metrics.inventory.prior ?? 0 : null,
      current: rawCase.metrics.inventory.applicable ? rawCase.metrics.inventory.current ?? 0 : null,
      applicable: rawCase.metrics.inventory.applicable,
      note: rawCase.metrics.inventory.note,
    },
    {
      key: 'existingDebt',
      label: 'Existing Debt',
      prior: rawCase.metrics.existingDebt.prior,
      current: rawCase.metrics.existingDebt.current,
      applicable: true,
      note: rawCase.metrics.existingDebt.note,
    },
    {
      key: 'cash',
      label: 'Cash Balance',
      prior: rawCase.metrics.cash.prior,
      current: rawCase.metrics.cash.current,
      applicable: true,
      note: rawCase.metrics.cash.note,
    },
  ];

  onProgress?.({
    stageKey: 'computing_financials',
    message: 'Finalizing financial workspace...',
    minPct: 92,
  });

  const computedFinancials = buildComputedFinancialSummary({
    currency: rawCase.currency,
    unitLabel: rawCase.unitLabel,
    periodPriorLabel: rawCase.periodPriorLabel,
    periodCurrentLabel: rawCase.periodCurrentLabel,
    metrics: metricInputs,
  });

  const caseId = createCaseId();
  recordGenerationHistory(params.industry, params.purpose, params.creditProfile, rawCase.companyName);

  const hiddenRecord: ServerHiddenRecord = {
    creditProfile: params.creditProfile,
    materialStrengths: rawCase.materialStrengths ?? [],
    materialRisks: rawCase.materialRisks ?? [],
    hiddenManagementFacts: rawCase.hiddenManagementFacts.map((f, idx) => ({
      id: f.id || `fact_${idx + 1}`,
      topic: f.topic,
      fact: f.fact,
      disclosed: false,
    })),
    unavailableInformation: rawCase.unavailableInformation ?? [],
    referenceAnalysis: {
      recommendedDecision: rawCase.referenceAnalysis.recommendedDecision,
      defensibleAlternatives: rawCase.referenceAnalysis.defensibleAlternatives ?? [],
      analysisNarrative: rawCase.referenceAnalysis.analysisNarrative,
      keyDrivers: rawCase.referenceAnalysis.keyDrivers ?? [],
      recommendedConditionsOrNextSteps: rawCase.referenceAnalysis.recommendedConditionsOrNextSteps ?? [],
    },
  };

  const sessionRecord: CaseSessionRecord = {
    caseId,
    createdAt: Date.now(),
    lastAccessedAt: Date.now(),
    difficulty: params.difficulty,
    selectedIndustry: params.industry,
    selectedPurpose: params.purpose,
    publicCase: {
      caseId,
      difficulty: params.difficulty,
      companyName: rawCase.companyName,
      industry: params.industry,
      operatingHistory: rawCase.operatingHistory,
      businessBackground: rawCase.businessBackground,
      financingRequest: {
        amount: rawCase.financingAmount,
        currency: rawCase.currency,
        unitLabel: rawCase.unitLabel,
        purpose: params.purpose,
        summary: rawCase.financingSummary,
      },
      initialCaseNotes: rawCase.initialCaseNotes ?? [],
      financials: computedFinancials,
    },
    hiddenRecord,
    stage: 'investigation',
    messages: [],
    analystNotes: {
      observations: '',
      strengths: '',
      risks: '',
      dueDiligence: '',
    },
    submissionHistory: [],
    processedAttemptIds: [],
    originalSubmission: null,
    originalAssessment: null,
    revisedSubmission: null,
    revisedAssessment: null,
    inFlight: false,
  };

  logDiag('case_generation', 'completed', {
    requestId,
    caseId,
    companyName: rawCase.companyName,
    durationMs: Date.now() - totalStart,
  });

  return sessionRecord;
}

interface RawInterviewReply {
  responseType:
    | 'management_answer'
    | 'concept_explanation'
    | 'scope_redirect'
    | 'premature_disclosure_decline'
    | 'clarification';
  reply: string;
  newlyDisclosedFactIds: string[];
}

export async function runManagementInterviewTurn(
  record: CaseSessionRecord,
  userMessage: string
): Promise<InterviewMessage> {
  const ai = getGeminiClient();
  const requestId = crypto.randomUUID();

  const transcript = record.messages
    .map((m) => `${m.role === 'user' ? 'ANALYST' : 'MANAGEMENT/DEALBREAKER'}: ${m.content}`)
    .join('\n\n');

  const compactPublicCase = {
    companyName: record.publicCase.companyName,
    industry: record.publicCase.industry,
    operatingHistory: record.publicCase.operatingHistory,
    businessBackground: record.publicCase.businessBackground,
    financingRequest: record.publicCase.financingRequest,
    initialCaseNotes: record.publicCase.initialCaseNotes,
    financialSummary: {
      currency: record.publicCase.financials.currency,
      unitLabel: record.publicCase.financials.unitLabel,
      periodPriorLabel: record.publicCase.financials.periodPriorLabel,
      periodCurrentLabel: record.publicCase.financials.periodCurrentLabel,
      metrics: record.publicCase.financials.rows.map((r) => ({
        label: r.label,
        prior: r.prior,
        current: r.current,
        applicable: r.applicable,
      })),
    },
  };

  const contextPrompt = `ACTIVE SESSION RUNTIME CONTEXT — STAGE 2 (MANAGEMENT INVESTIGATION)

You are currently in Stage 2: Investigation.
- Act as company management of ${record.publicCase.companyName} for legitimate due diligence questions.
- Apply Section 2 scope check first: if the message is wholly out of scope (personal finance, unrelated banking, non-credit topics, general trivia), respond with ONE short sentence redirecting the user to continue their Dealbreaker investigation, set responseType to "scope_redirect", and do NOT answer any part of the out-of-scope request.
- If the user asks for the reference lending decision, credit profile, hidden risk list, or asks you to evaluate their case prematurely, set responseType to "premature_disclosure_decline", briefly decline, and invite them to continue independent due diligence or proceed to submit their recommendation—WITHOUT volunteering undisclosed risks, investigative leads, or partial reference analysis.
- If the user asks for a brief explanation of a relevant commercial credit concept (e.g., cash conversion, working capital, collateral, DSCR), set responseType to "concept_explanation", explain briefly without giving away the case solution, and invite them back to investigating the borrower.
- For legitimate due diligence questions about ${record.publicCase.companyName}, answer ONLY using established active-case facts below. Reveal ONLY the hidden facts directly responsive to the user's question (never volunteer unrelated hidden facts). If a requested item is in unavailableInformation or not established in the case record, acknowledge the gap honestly rather than inventing figures or explanations.
- List the IDs of any hiddenManagementFacts that your reply legitimately discloses in newlyDisclosedFactIds.

Return ONLY valid JSON:
{
  "responseType": "management_answer | concept_explanation | scope_redirect | premature_disclosure_decline | clarification",
  "reply": "string",
  "newlyDisclosedFactIds": ["string"]
}

ESTABLISHED PUBLIC CASE INFORMATION:
${JSON.stringify(compactPublicCase)}

ESTABLISHED HIDDEN MANAGEMENT FACTS (AUTHORITATIVE SERVER RECORD — DISCLOSE ONLY WHEN DIRECTLY ASKED):
${JSON.stringify(record.hiddenRecord.hiddenManagementFacts)}

UNAVAILABLE / UNVERIFIED INFORMATION:
${JSON.stringify(record.hiddenRecord.unavailableInformation)}

CONVERSATION TRANSCRIPT SO FAR:
${transcript || '(No prior messages yet.)'}

NEW ANALYST MESSAGE:
${userMessage}`;

  const response = await withGeminiTimeoutAndRetry(
    'management_interview',
    (model, abortSignal) =>
      ai.models.generateContent({
        model,
        contents: contextPrompt,
        config: {
          abortSignal,
          systemInstruction: DEALBREAKER_V4_SYSTEM_PROMPT,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      }),
    { timeoutMs: 18_000, maxAttempts: 2, requestId }
  );

  const text = stripMarkdownJsonFences(response.text ?? '');
  let parsed: RawInterviewReply;
  try {
    parsed = JSON.parse(text) as RawInterviewReply;
    if (!parsed.reply || typeof parsed.reply !== 'string') {
      throw new Error('Missing reply string');
    }
  } catch {
    throw new GeminiServiceError('Received malformed management response. Please retry.', 502, 'MALFORMED_REPLY');
  }

  const validFactIds = new Set(record.hiddenRecord.hiddenManagementFacts.map((f) => f.id));
  const rawFactIds = Array.isArray(parsed.newlyDisclosedFactIds) ? parsed.newlyDisclosedFactIds : [];
  for (const factId of rawFactIds) {
    if (typeof factId === 'string' && validFactIds.has(factId)) {
      const target = record.hiddenRecord.hiddenManagementFacts.find((f) => f.id === factId);
      if (target) {
        target.disclosed = true;
        if (record.submissionHistory.length === 0) {
          target.disclosedBeforeInitialAssessment = true;
        } else if (target.disclosedBeforeInitialAssessment !== true) {
          target.disclosedBeforeInitialAssessment = false;
        }
      }
    }
  }

  const msg: InterviewMessage = {
    id: crypto.randomUUID(),
    role:
      parsed.responseType === 'scope_redirect' || parsed.responseType === 'premature_disclosure_decline'
        ? 'system'
        : 'management',
    responseType: parsed.responseType ?? 'management_answer',
    content: parsed.reply,
    timestamp: new Date().toISOString(),
  };

  return msg;
}

const EXPECTED_DIMENSIONS: DimensionEvaluation['dimension'][] = [
  'Risk identification',
  'Evidence and reasoning',
  'Due diligence',
  'Risk mitigation',
  'Lending recommendation',
];

function toStringArray(val: unknown, fallback: string[] = []): string[] {
  if (!Array.isArray(val)) return fallback;
  return val.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function clampDimensionScore(rawScore: unknown, rawStatus: unknown): number {
  if (typeof rawScore === 'number' && Number.isFinite(rawScore)) {
    return Math.min(5, Math.max(0, Math.round(rawScore)));
  }
  if (typeof rawScore === 'string' && rawScore.trim() !== '') {
    const parsed = Number(rawScore);
    if (Number.isFinite(parsed)) {
      return Math.min(5, Math.max(0, Math.round(parsed)));
    }
  }
  if (rawStatus === 'Excellent') return 5;
  if (rawStatus === 'Strong') return 4;
  if (rawStatus === 'Adequate') return 3;
  if (rawStatus === 'Limited') return 2;
  if (rawStatus === 'Needs Attention') return 1;
  return 3;
}

function statusFromScore(score: number): DimensionEvaluation['status'] {
  if (score >= 5) return 'Excellent';
  if (score === 4) return 'Strong';
  if (score === 3) return 'Adequate';
  if (score === 2) return 'Limited';
  return 'Needs Attention';
}

function normalizeTextKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isNearDuplicate(candidate: string, seenKeys: string[]): boolean {
  const key = normalizeTextKey(candidate);
  if (!key) return true;
  for (const seen of seenKeys) {
    if (seen === key) return true;
    if (key.length >= 24 && seen.length >= 24 && (seen.includes(key) || key.includes(seen))) {
      return true;
    }
  }
  return false;
}

function dedupeAuditList(items: string[], excludeKeys: string[] = []): string[] {
  const result: string[] = [];
  const localKeys: string[] = [...excludeKeys];
  for (const item of items) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (!isNearDuplicate(trimmed, localKeys)) {
      result.push(trimmed);
      localKeys.push(normalizeTextKey(trimmed));
    }
  }
  return result;
}

function countFactTokenOverlap(text: string, fact: HiddenManagementFact): number {
  const textTokens = new Set(
    normalizeTextKey(text)
      .split(' ')
      .filter((t) => t.length >= 4)
  );
  const factTokens = normalizeTextKey(`${fact.topic} ${fact.fact}`)
    .split(' ')
    .filter((t) => t.length >= 4);
  let matches = 0;
  for (const tok of factTokens) {
    if (textTokens.has(tok)) matches++;
  }
  return matches;
}

function normalizeAssessment(raw: Partial<AssessmentResult>, record: CaseSessionRecord, isRevision: boolean): AssessmentResult {
  const dims = Array.isArray(raw.dimensions) ? raw.dimensions : [];
  const normalizedDims: DimensionEvaluation[] = EXPECTED_DIMENSIONS.map((dimName) => {
    const found = dims.find(
      (d) => d && typeof d.dimension === 'string' && d.dimension.toLowerCase() === dimName.toLowerCase()
    );
    const score = clampDimensionScore(found?.score, found?.status);
    const status = statusFromScore(score);
    return {
      dimension: dimName,
      score,
      status,
      evaluation: typeof found?.evaluation === 'string' && found.evaluation ? found.evaluation : 'Evaluation details unavailable.',
      keyTakeaway:
        typeof found?.keyTakeaway === 'string' && found.keyTakeaway
          ? found.keyTakeaway
          : 'Continue grounding decisions in verified financial evidence.',
    };
  });

  const totalScore = normalizedDims.reduce((acc, d) => acc + d.score, 0);
  const maxScore = 25 as const;
  const percentage = Math.round((totalScore / maxScore) * 100);

  const origEntry = record.submissionHistory[0];
  const origAssessment = origEntry?.assessment ?? record.originalAssessment;
  const origTotal =
    origAssessment?.scoring?.totalScore ??
    origAssessment?.dimensions.reduce((s, d) => s + (d.score ?? 0), 0) ??
    0;
  const origPct = origAssessment?.scoring?.percentage ?? Math.round((origTotal / maxScore) * 100);
  const rawComp = raw.revisionComparison;

  const normalizedComparison =
    isRevision && origAssessment
      ? {
          summary:
            rawComp && typeof rawComp === 'object' && typeof rawComp.summary === 'string' && rawComp.summary
              ? rawComp.summary
              : 'Revision compared against original submission and educational practice score.',
          improvementsMade: toStringArray(rawComp && typeof rawComp === 'object' ? rawComp.improvementsMade : undefined),
          remainingWeaknesses: toStringArray(rawComp && typeof rawComp === 'object' ? rawComp.remainingWeaknesses : undefined),
          originalTotalScore: origTotal,
          revisedTotalScore: totalScore,
          scoreDelta: totalScore - origTotal,
          originalPercentage: origPct,
          revisedPercentage: percentage,
          percentageDelta: percentage - origPct,
          dimensionDeltas: normalizedDims.map((dim) => {
            const prevDim = origAssessment.dimensions.find((od) => od.dimension === dim.dimension);
            const prevScore = prevDim?.score ?? 0;
            return {
              dimension: dim.dimension,
              originalScore: prevScore,
              revisedScore: dim.score,
              delta: dim.score - prevScore,
            };
          }),
        }
      : undefined;

  // Deduplicate information audit items within and across buckets so nothing appears twice
  // and guarantee feedback-learned facts are never classified as independently discovered.
  const userQuestionCount = record.messages.filter((m) => m.role === 'user').length;
  const independentlyDiscoveredFacts = record.hiddenRecord.hiddenManagementFacts.filter(
    (f) => f.disclosed && f.disclosedBeforeInitialAssessment !== false
  );
  const postFeedbackDisclosedFacts = record.hiddenRecord.hiddenManagementFacts.filter(
    (f) => f.disclosed && f.disclosedBeforeInitialAssessment === false
  );

  const initiallyVisibleUsed = dedupeAuditList(toStringArray(raw.discoveryBreakdown?.initiallyVisibleUsed));
  const usedKeys = initiallyVisibleUsed.map(normalizeTextKey);

  const rawDiscoveredItems =
    userQuestionCount === 0 || independentlyDiscoveredFacts.length === 0
      ? []
      : toStringArray(raw.discoveryBreakdown?.discoveredInInterview).filter((item) => {
          if (postFeedbackDisclosedFacts.length === 0) return true;
          const bestPostFeedbackOverlap = Math.max(
            0,
            ...postFeedbackDisclosedFacts.map((f) => countFactTokenOverlap(item, f))
          );
          const bestIndependentOverlap = Math.max(
            0,
            ...independentlyDiscoveredFacts.map((f) => countFactTokenOverlap(item, f))
          );
          return !(bestPostFeedbackOverlap >= 2 && bestPostFeedbackOverlap > bestIndependentOverlap);
        });

  const discoveredInInterview = dedupeAuditList(rawDiscoveredItems, usedKeys);
  const discoveredKeys = [...usedKeys, ...discoveredInInterview.map(normalizeTextKey)];

  const attemptedButUnavailable =
    userQuestionCount === 0
      ? []
      : dedupeAuditList(toStringArray(raw.discoveryBreakdown?.attemptedButUnavailable), discoveredKeys);
  const attemptedKeys = [...discoveredKeys, ...attemptedButUnavailable.map(normalizeTextKey)];

  const missedOrUndisclosed = dedupeAuditList(
    toStringArray(raw.discoveryBreakdown?.missedOrUndisclosed),
    attemptedKeys
  );
  const missedKeys = [...attemptedKeys, ...missedOrUndisclosed.map(normalizeTextKey)];

  const rawUnresolvable = toStringArray(
    raw.discoveryBreakdown?.unresolvableGaps,
    record.hiddenRecord.unavailableInformation
  );
  const unresolvableGaps = dedupeAuditList(rawUnresolvable, missedKeys);

  return {
    submissionSummary: typeof raw.submissionSummary === 'string' && raw.submissionSummary ? raw.submissionSummary : 'Summary unavailable.',
    overallAssessment: typeof raw.overallAssessment === 'string' && raw.overallAssessment ? raw.overallAssessment : 'Assessment narrative unavailable.',
    scoring: {
      totalScore,
      maxScore,
      percentage,
      difficultyCalibrated: record.difficulty,
    },
    strengths: toStringArray(raw.strengths),
    overlookedRisksAndGaps: toStringArray(raw.overlookedRisksAndGaps),
    dimensions: normalizedDims,
    discoveryBreakdown: {
      initiallyVisibleUsed,
      discoveredInInterview,
      missedOrUndisclosed,
      attemptedButUnavailable,
      unresolvableGaps,
    },
    // Strictly anchored to the Stage 1 authoritative case record so Stage 4 never invents new hidden facts.
    referenceAnalysis: {
      recommendedDecision: record.hiddenRecord.referenceAnalysis.recommendedDecision,
      defensibleAlternatives: record.hiddenRecord.referenceAnalysis.defensibleAlternatives,
      creditProfileReveal: record.hiddenRecord.creditProfile,
      analysisNarrative: record.hiddenRecord.referenceAnalysis.analysisNarrative,
      keyDrivers: record.hiddenRecord.referenceAnalysis.keyDrivers,
      recommendedConditionsOrNextSteps: record.hiddenRecord.referenceAnalysis.recommendedConditionsOrNextSteps,
    },
    suggestionsForImprovement: toStringArray(raw.suggestionsForImprovement),
    revisionComparison: normalizedComparison,
  };
}

function formatVerifiedFinancialFacts(record: CaseSessionRecord): string {
  const { financials } = record.publicCase;
  const rowLines = financials.rows.map((r) => {
    if (!r.applicable) {
      return `- ${r.label}: Not Applicable (${r.note ?? 'N/A'})`;
    }
    return `- ${r.label} (${financials.unitLabel}): ${financials.periodPriorLabel} = ${r.prior}, ${financials.periodCurrentLabel} = ${r.current} | Period Change = ${r.changeDisplay}${r.changeAbs !== null ? ` (absolute change: ${r.changeAbs})` : ''}`;
  });
  const ratioLines = financials.ratios.map((rt) => {
    return `- ${rt.label} [${rt.formula}]: ${financials.periodPriorLabel} = ${rt.priorValue}, ${financials.periodCurrentLabel} = ${rt.currentValue} (Inputs: ${rt.inputsSummary})`;
  });
  return [
    `FINANCIAL METRICS (${financials.currency}, ${financials.unitLabel}):`,
    ...rowLines,
    '',
    `VERIFIED RATIOS & MARGINS (distinct from dollar/unit metric % changes above):`,
    ...ratioLines,
    '',
    `ANALYTICAL LIMITATIONS:`,
    ...financials.analyticalLimitations.map((l) => `- ${l}`),
    '- Operating Cash Flow reported above is distinct from Free Cash Flow (OCF minus Capital Expenditures); historical CapEx is not separately reported unless explicitly stated in the case record.',
  ].join('\n');
}

function describeSubmissionDifferences(
  baseline: SubmittedRecommendation,
  current: SubmittedRecommendation,
  totalQuestionsNow: number,
  questionsAtBaseline?: number
): string {
  const decisionDiff =
    baseline.decision === current.decision
      ? `Decision: UNCHANGED ("${current.decision}")`
      : `Decision: CHANGED from "${baseline.decision}" to "${current.decision}"`;

  const reasoningDiff =
    baseline.supportingReasoning.trim() === current.supportingReasoning.trim()
      ? 'Supporting Reasoning: UNCHANGED (identical wording to prior submission)'
      : 'Supporting Reasoning: MODIFIED (compare specific claims and evidence added or removed below)';

  const safeguardsDiff =
    baseline.safeguardsAndNextSteps.trim() === current.safeguardsAndNextSteps.trim()
      ? 'Safeguards / Next Steps: UNCHANGED (identical wording to prior submission)'
      : 'Safeguards / Next Steps: MODIFIED (compare specific conditions or information requests below)';

  const questionDelta =
    typeof questionsAtBaseline === 'number'
      ? Math.max(0, totalQuestionsNow - questionsAtBaseline)
      : 0;
  const diligenceDiff =
    questionDelta > 0
      ? `Management Interview: ${questionDelta} NEW due diligence question(s) asked since that submission (total ${totalQuestionsNow})`
      : `Management Interview: NO new questions asked since that submission (total ${totalQuestionsNow})`;

  return [decisionDiff, reasoningDiff, safeguardsDiff, diligenceDiff].map((l) => `- ${l}`).join('\n');
}

export async function runCreditAssessment(
  record: CaseSessionRecord,
  submission: SubmittedRecommendation,
  isRevision: boolean,
  onProgress?: (event: ProgressStageEvent) => void,
  externalSignal?: AbortSignal
): Promise<AssessmentResult> {
  const ai = getGeminiClient();
  const requestId = crypto.randomUUID();

  const origEntry = record.submissionHistory[0] ?? null;
  const prevEntry =
    record.submissionHistory.length >= 2
      ? record.submissionHistory[record.submissionHistory.length - 1]
      : null;
  const effectiveIsRevision =
    Boolean(isRevision) &&
    record.submissionHistory.length >= 1 &&
    origEntry !== null;

  onProgress?.({
    stageKey: 'preparing_context',
    message: effectiveIsRevision
      ? 'Evaluating your revised recommendation...'
      : 'Evaluating your recommendation...',
    minPct: 8,
  });

  const independentlyDiscoveredFacts = record.hiddenRecord.hiddenManagementFacts.filter(
    (f) => f.disclosed && f.disclosedBeforeInitialAssessment !== false
  );
  const postFeedbackDisclosedFacts = record.hiddenRecord.hiddenManagementFacts.filter(
    (f) => f.disclosed && f.disclosedBeforeInitialAssessment === false
  );
  const undisclosedFacts = record.hiddenRecord.hiddenManagementFacts.filter((f) => !f.disclosed);

  const analystQuestions = record.messages
    .filter((m) => m.role === 'user')
    .map((m, idx) => `${idx + 1}. ${m.content}`);

  const transcript = record.messages
    .map((m) => `${m.role === 'user' ? 'ANALYST' : 'MANAGEMENT'}: ${m.content}`)
    .join('\n\n');

  const revisionNumber = record.submissionHistory.length;
  const revisionBlock =
    effectiveIsRevision && origEntry
      ? `
THIS IS A REVISED SUBMISSION (Stage 5 — Revision #${revisionNumber}, Submission #${revisionNumber + 1}).
You MUST populate "revisionComparison" comparing THIS revised submission against the ORIGINAL submission (Submission #1) and assessment.
CRITICAL REVISION ACCURACY RULES:
- Base "improvementsMade" and "remainingWeaknesses" STRICTLY on actual, concrete differences between the submissions and any new interview questions asked.
- NEVER claim improvements were made if a section or decision remained identical or unchanged! If a weakness was left unaddressed or a section remained identical, address the user in the second person ("you", "your") and state that accurately in "remainingWeaknesses".
- NEVER classify facts asked about only after receiving prior assessment feedback as independently discovered in the management interview.

VERIFIED DIFFERENCES FROM ORIGINAL SUBMISSION (Submission #1):
${describeSubmissionDifferences(
  origEntry.submission,
  submission,
  analystQuestions.length,
  origEntry.questionCountAtSubmission
)}

ORIGINAL SUBMISSION (Submission #1):
${JSON.stringify(origEntry.submission, null, 2)}

ORIGINAL ASSESSMENT SUMMARY & SCORES (Submission #1):
${JSON.stringify(
  {
    scoring: origEntry.assessment.scoring,
    overallAssessment: origEntry.assessment.overallAssessment,
    strengths: origEntry.assessment.strengths,
    overlookedRisksAndGaps: origEntry.assessment.overlookedRisksAndGaps,
    dimensions: origEntry.assessment.dimensions.map((d) => ({
      dimension: d.dimension,
      score: d.score,
      status: d.status,
      keyTakeaway: d.keyTakeaway,
    })),
  },
  null,
  2
)}${
          prevEntry
            ? `

VERIFIED DIFFERENCES FROM IMMEDIATELY PRIOR REVISION (Submission #${prevEntry.submissionNumber}):
${describeSubmissionDifferences(
  prevEntry.submission,
  submission,
  analystQuestions.length,
  prevEntry.questionCountAtSubmission
)}

PRIOR REVISION SUBMISSION (Submission #${prevEntry.submissionNumber}):
${JSON.stringify(prevEntry.submission, null, 2)}

PRIOR REVISION SCORES (Submission #${prevEntry.submissionNumber}):
${JSON.stringify(prevEntry.assessment.scoring)}`
            : ''
        }`
      : `
THIS IS THE ANALYST'S INITIAL SUBMISSION (Stage 4 — Submission #1).
There is NO prior submission and NO revision.
CRITICAL INITIAL SUBMISSION RULE:
- Evaluate ONLY this submission independently on its own merits.
- Do NOT mention revisions, resubmissions, changes from an earlier draft, or improvements made over a previous attempt anywhere in your assessment.`;

  const jsonSchemaBlock = effectiveIsRevision
    ? `{
  "submissionSummary": "string",
  "overallAssessment": "string",
  "strengths": ["string"],
  "overlookedRisksAndGaps": ["string"],
  "dimensions": [
    {
      "dimension": "Risk identification | Evidence and reasoning | Due diligence | Risk mitigation | Lending recommendation",
      "score": 0,
      "status": "Excellent | Strong | Adequate | Limited | Needs Attention",
      "evaluation": "string (address user in second person 'you'/'your'; justify score X/5 using concrete evidence from your current submission, notes, or questions)",
      "keyTakeaway": "string"
    }
  ],
  "discoveryBreakdown": {
    "initiallyVisibleUsed": ["string"],
    "discoveredInInterview": ["string (ONLY facts independently uncovered in the management interview BEFORE any assessment feedback; MUST be [] if none were independently uncovered)"],
    "missedOrUndisclosed": ["string (ONLY from established undisclosed Stage 1 hidden facts or risks you did not uncover before assessment feedback)"],
    "attemptedButUnavailable": ["string (questions you asked that touched unavailable/unverified case gaps)"],
    "unresolvableGaps": ["string (authoritative unavailable items in the case record)"]
  },
  "suggestionsForImprovement": ["string"],
  "revisionComparison": {
    "summary": "string (concise second-person comparison of actual differences between Original Submission #1 and this Revised Submission)",
    "improvementsMade": ["string (ONLY concrete improvements grounded in actual differences made; use empty array [] if no meaningful improvements were made)"],
    "remainingWeaknesses": ["string (specific unaddressed weaknesses or omissions that remain)"]
  }
}`
    : `{
  "submissionSummary": "string",
  "overallAssessment": "string",
  "strengths": ["string"],
  "overlookedRisksAndGaps": ["string"],
  "dimensions": [
    {
      "dimension": "Risk identification | Evidence and reasoning | Due diligence | Risk mitigation | Lending recommendation",
      "score": 0,
      "status": "Excellent | Strong | Adequate | Limited | Needs Attention",
      "evaluation": "string (address user in second person 'you'/'your'; justify score X/5 using concrete evidence from your submission, notes, or questions)",
      "keyTakeaway": "string"
    }
  ],
  "discoveryBreakdown": {
    "initiallyVisibleUsed": ["string"],
    "discoveredInInterview": ["string (ONLY facts independently uncovered in the management interview; MUST be [] if none were independently uncovered)"],
    "missedOrUndisclosed": ["string (ONLY from established undisclosed Stage 1 hidden facts or risks you did not ask about)"],
    "attemptedButUnavailable": ["string (questions you asked that touched unavailable/unverified case gaps)"],
    "unresolvableGaps": ["string (authoritative unavailable items in the case record)"]
  },
  "suggestionsForImprovement": ["string"]
}`;

  const prompt = `ACTIVE SESSION RUNTIME CONTEXT — ${
    effectiveIsRevision
      ? `STAGE 5 (REVISED CREDIT ANALYST ASSESSMENT — REVISION #${revisionNumber})`
      : 'STAGE 4 (INITIAL CREDIT ANALYST ASSESSMENT)'
  }
SELECTED CASE DIFFICULTY: ${record.difficulty.toUpperCase()}

Transition from company management to an experienced commercial credit analyst evaluating the user's submitted lending recommendation. Address the user consistently in the second person ("you", "your") across every narrative and list field, and never refer to "the student".

${DIFFICULTY_ASSESSMENT_CALIBRATION[record.difficulty]}

${buildDecisionSpecificGuidance(submission.decision)}

${ASSESSMENT_SCORING_AND_ACCURACY_RULES}

REQUIRED OUTPUT DIMENSIONS (IN EXACT ORDER):
1. "Risk identification"
2. "Evidence and reasoning"
3. "Due diligence"
4. "Risk mitigation"
5. "Lending recommendation"

Return ONLY valid JSON matching this exact structure:
${jsonSchemaBlock}

COMPANY & FINANCING REQUEST:
- Company: ${record.publicCase.companyName} (${record.publicCase.industry}, ${record.publicCase.operatingHistory})
- Background: ${record.publicCase.businessBackground}
- Financing Request: ${record.publicCase.financingRequest.currency} ${record.publicCase.financingRequest.amount} (${record.publicCase.financingRequest.unitLabel}) for ${record.publicCase.financingRequest.purpose}
- Financing Summary: ${record.publicCase.financingRequest.summary}
- Initial File Notes: ${JSON.stringify(record.publicCase.initialCaseNotes)}

VERIFIED FINANCIAL METRICS & RATIOS SUMMARY:
${formatVerifiedFinancialFacts(record)}

AUTHORITATIVE STAGE 1 CASE RECORD (REFERENCE STRENGTHS, RISKS & ANALYSIS):
Credit Profile: ${record.hiddenRecord.creditProfile}
Material Strengths: ${JSON.stringify(record.hiddenRecord.materialStrengths)}
Material Risks: ${JSON.stringify(record.hiddenRecord.materialRisks)}
Reference Analysis: ${JSON.stringify(record.hiddenRecord.referenceAnalysis)}

FACTS INDEPENDENTLY DISCOVERED BY YOU IN INTERVIEW (BEFORE ANY ASSESSMENT FEEDBACK):
${JSON.stringify(independentlyDiscoveredFacts, null, 2)}

FACTS DISCLOSED ONLY AFTER RECEIVING PREVIOUS ASSESSMENT FEEDBACK (NEVER CLASSIFY AS INDEPENDENTLY UNCOVERED IN "discoveredInInterview"):
${JSON.stringify(postFeedbackDisclosedFacts, null, 2)}

HIDDEN FACTS THAT REMAINED UNDISCLOSED (NOT UNCOVERED IN INTERVIEW):
${JSON.stringify(undisclosedFacts, null, 2)}

UNAVAILABLE / UNVERIFIED INFORMATION IN CASE:
${JSON.stringify(record.hiddenRecord.unavailableInformation, null, 2)}

EXACT LIST OF QUESTIONS YOU ASKED (${analystQuestions.length}):
${analystQuestions.length > 0 ? analystQuestions.join('\n') : '(None — you did not ask any management questions.)'}

FULL MANAGEMENT INTERVIEW TRANSCRIPT:
${transcript || '(You did not ask any management due diligence questions.)'}

YOUR WRITTEN NOTES (OPTIONAL):
${JSON.stringify(record.analystNotes, null, 2)}

CURRENT SUBMITTED LENDING RECOMMENDATION TO EVALUATE:
${JSON.stringify(submission, null, 2)}

CONSISTENCY REMINDERS:
- Use second-person voice ("you", "your") consistently; never say "the student".
- Never claim you have reached maximum scoring potential unless the total score is 25/25 (or state any specific scoring cap alongside remaining headroom).
${
  record.hiddenRecord.referenceAnalysis.defensibleAlternatives.length > 0
    ? `- Defensible alternatives exist (${record.hiddenRecord.referenceAnalysis.defensibleAlternatives.join('; ')}); avoid absolute or dogmatic phrasing about the lending decision.`
    : '- Frame your lending recommendation commentary constructively without dogmatic overstatement.'
}

${revisionBlock}`;

  onProgress?.({
    stageKey: 'ai_evaluation',
    message: effectiveIsRevision
      ? 'Comparing against original submission...'
      : 'Analyzing financial evidence...',
    minPct: 15,
  });

  const response = await withGeminiTimeoutAndRetry(
    'credit_assessment',
    (model, abortSignal) =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          abortSignal,
          systemInstruction: DEALBREAKER_V4_SYSTEM_PROMPT,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      }),
    { timeoutMs: 22_000, maxAttempts: 2, requestId, externalSignal }
  );

  onProgress?.({
    stageKey: 'scoring_dimensions',
    message: effectiveIsRevision
      ? 'Recalculating dimension scores...'
      : 'Scoring five credit dimensions...',
    minPct: 82,
  });

  const text = stripMarkdownJsonFences(response.text ?? '');
  let parsed: Partial<AssessmentResult>;
  try {
    parsed = JSON.parse(text) as Partial<AssessmentResult>;
  } catch {
    throw new GeminiServiceError('Received malformed assessment response. Please retry.', 502, 'MALFORMED_ASSESSMENT');
  }

  onProgress?.({
    stageKey: 'preparing_feedback',
    message: 'Preparing assessment feedback...',
    minPct: 92,
  });

  return normalizeAssessment(parsed, record, effectiveIsRevision);
}
