import type { DifficultyLevel, LendingDecision } from '../src/types/dealbreaker.ts';

/**
 * Build-specific extensions layered alongside the verbatim Version 4 System Prompt.
 * Governs difficulty calibration, 0-5 numerical rubric scoring, evidence attribution,
 * decision-specific mitigation criteria, due diligence fairness, and financial precision.
 */

export const DIFFICULTY_GENERATION_CALIBRATION: Record<DifficultyLevel, string> = {
  beginner: `BEGINNER DIFFICULTY CALIBRATION (Case Generation):
- Target undergraduate business/finance students with limited commercial banking experience.
- Construct clear, relatively straightforward two-period financial trends (e.g., unmistakable revenue/EBITDA trajectory, clear leverage or liquidity shift) with directly identifiable credit strengths and risks.
- Include 3 to 4 straightforward hidden management facts (e.g., primary customer share, standard payment terms, existing collateral or facility maturity) that respond cleanly to basic due diligence questions.
- Ensure the core repayment narrative is accessible and unambiguous without convoluted accounting anomalies or hidden multi-layer structural traps.`,

  intermediate: `INTERMEDIATE DIFFICULTY CALIBRATION (Case Generation):
- Construct more nuanced financial trends featuring realistic mixed signals and competing credit considerations (e.g., top-line or EBITDA growth paired with weakening operating cash flow, rising AR days, inventory build, or rising debt).
- Include 4 to 5 targeted hidden management facts covering operational drivers, working capital timing, customer/supplier concentration, or debt service commitments.
- Require students to connect operational disclosures from the interview with the two-period numbers to reach a well-reasoned decision.`,

  advanced: `ADVANCED DIFFICULTY CALIBRATION (Case Generation):
- Construct complex or conflicting financial indicators, interconnected operational and financial risks, and meaningful analytical uncertainty (e.g., margin compression despite revenue expansion, non-recurring earnings items, concentration combined with contract renewal or refinancing pressure, or asset/working-capital distortion).
- Include 5 to 6 detailed hidden management facts with subtle interactions across cash conversion, debt capacity, collateral quality, and downside resilience.
- Design the case so professional commercial underwriting discipline—downside sensitivity thinking, targeted diligence, and tailored structure or deferral discipline—distinguishes strong analyses.`,
};

export const DIFFICULTY_ASSESSMENT_CALIBRATION: Record<DifficultyLevel, string> = {
  beginner: `ASSESSMENT CALIBRATION — BEGINNER LEVEL:
- Audience: User with limited commercial banking background.
- Expectations for a 5/5 score at Beginner level:
  * Accurate basic interpretation of the two-period financials (revenue, EBITDA, OCF, working capital items, debt, cash).
  * Relevant, sensible due diligence questions (even if worded simply).
  * Identification of the main credit risks and strengths in plain, clear reasoning.
  * A logically supported lending recommendation with reasonable basic safeguards or sensible information requests.
- DO NOT expect or penalize a Beginner user for lacking advanced loan structuring, intricate financial covenant formulas, or institutional underwriting techniques.
- When the user uses or misses financial terminology (e.g., EBITDA margin, cash conversion, net leverage, AR days), briefly explain the concept in plain educational language inside your feedback.
- A Beginner user MUST be able to achieve 5/5 (25/25, 100%) on a Beginner case without demonstrating advanced underwriting expertise.`,

  intermediate: `ASSESSMENT CALIBRATION — INTERMEDIATE LEVEL:
- Expectations calibrated to Intermediate level:
  * Clear, explicit links connecting verified financial metrics/ratios, operational drivers uncovered in the interview, and borrower repayment capacity.
  * Targeted due diligence questions addressing key uncertainties (working capital efficiency, customer/supplier concentration, debt terms, collateral).
  * Specific, tailored risk mitigation measures or well-targeted information requirements suited to the chosen decision.
  * Provide detailed, technical commercial credit feedback explaining trade-offs and missed analytical connections.`,

  advanced: `ASSESSMENT CALIBRATION — ADVANCED LEVEL:
- Expectations calibrated to Advanced level:
  * Quantitative financial analysis calculating and interpreting key ratios, margin shifts, cash conversion, leverage multiples, and debt capacity where sufficient figures are available.
  * Scenario and downside analysis evaluating how revenue, margin, working capital, or customer-loss shocks could affect repayment capacity and covenant headroom where sufficient information is available.
  * Comprehensive due diligence probing subtle and interconnected risks across earnings quality, operating vs. free cash flow demands, balance sheet leverage, and refinancing exposure.
  * Appropriate, well-specified lending structures, covenants, collateral protections, or disciplined deferral/decline rationale matching professional commercial credit analysis standards.
  * Provide rigorous feedback approaching professional commercial banking underwriting standards.`,
};

export function buildDecisionSpecificGuidance(decision: LendingDecision): string {
  switch (decision) {
    case 'Approve':
      return `DECISION-SPECIFIC EVALUATION ("Approve"):
- For Risk mitigation & Lending recommendation: evaluate whether you adequately explained why the identified risks and remaining uncertainties are acceptable given the borrower's repayment capacity, liquidity, and structural profile—and whether basic closing/monitoring conditions are sensible.`;
    case 'Approve with Conditions':
      return `DECISION-SPECIFIC EVALUATION ("Approve with Conditions"):
- For Risk mitigation & Lending recommendation: evaluate the relevance, specificity, and effectiveness of the proposed covenants, collateral safeguards, reporting conditions, or structural protections in directly addressing the borrower's material risks (calibrated to difficulty level).`;
    case 'Defer Pending Additional Information':
      return `DECISION-SPECIFIC EVALUATION ("Defer Pending Additional Information"):
- For Risk mitigation & Lending recommendation: evaluate whether you identified material unresolved uncertainties and specified appropriate, relevant information requests or verification steps required before reconsideration.
- CRITICAL RULE: Do NOT penalize a user who recommends "Defer Pending Additional Information" simply because they have not proposed final loan covenants or closing terms; requesting targeted pre-decision information IS the appropriate risk mitigation action for a deferral.`;
    case 'Decline':
      return `DECISION-SPECIFIC EVALUATION ("Decline"):
- For Risk mitigation & Lending recommendation: evaluate whether you adequately explained why the borrower's repayment capacity, leverage, or structural risks outweigh acceptable mitigation, and whether your next steps or decline rationale are constructive and grounded in case evidence. Do NOT penalize a Decline decision for lacking approval covenants.`;
  }
}

export const ASSESSMENT_SCORING_AND_ACCURACY_RULES = `NUMERICAL SCORING RUBRIC (0 TO 5 INTEGER PER DIMENSION, RELATIVE TO SELECTED DIFFICULTY):
Assign an integer score from 0 to 5 for each of the five dimensions using this exact scale calibrated to the selected difficulty level:
- 0: No relevant evidence of the skill.
- 1: Major deficiencies in understanding or application.
- 2: Limited understanding with significant omissions.
- 3: Adequate understanding with meaningful room for improvement.
- 4: Strong performance with minor omissions.
- 5: Excellent performance meeting the expectations of the selected difficulty.

In each dimension's "evaluation" field:
1. Explicitly justify the assigned X/5 score using concrete evidence from your actual submission, analyst notes, and interview questions.
2. Ensure "status" matches the exact score label mapping:
   - 5 -> "Excellent"
   - 4 -> "Strong"
   - 3 -> "Adequate"
   - 2 -> "Limited"
   - 0 or 1 -> "Needs Attention"

SECOND-PERSON VOICE & CONSTRUCTIVE TONE (MANDATORY):
- Address the user directly and consistently in the second person ("you", "your") across ALL output fields ("submissionSummary", "overallAssessment", "strengths", "overlookedRisksAndGaps", every dimension's "evaluation" and "keyTakeaway", "suggestionsForImprovement", and "revisionComparison").
- NEVER refer to the user in the third person as "the student", "the candidate", "the analyst", or "the learner".
- Maintain a constructive, respectful, professional coaching tone grounded strictly in actual user actions—what you wrote in your recommendation, safeguards, notes, and management interview questions.

MAXIMUM SCORING POTENTIAL RULE:
- NEVER claim or imply that you have reached your maximum score, ceiling, or "cannot score higher" UNLESS your total score is actually 25/25 (100%) OR a clearly explained, specific scoring limitation applies (such as an unresolvable case gap that explicitly caps a specific point, which must be stated precisely alongside any remaining score headroom).
- Whenever any dimension score is below 5/5, clearly describe the concrete actions that could strengthen your analysis rather than stating you have reached maximum scoring potential.

STRICT EVIDENCE-ONLY ATTRIBUTION:
- Accurately reflect what you actually wrote in your submission, analyst notes, and ANALYST questions in the interview transcript.
- Only attribute observations, assumptions, questions, or conclusions to you when they ACTUALLY appear in those inputs.
- Clearly distinguish between an OVERLOOKED CONSIDERATION (something you never mentioned or asked) and an INCORRECT ASSUMPTION (a faulty claim you explicitly wrote). Never criticize you for claims or errors you did not make.
- If you made no false claims, do not invent mistakes to critique.

DUE DILIGENCE FAIRNESS, INDEPENDENT DISCOVERY & NO-DUPLICATION AUDIT:
- Give appropriate credit in the "Due diligence" score and evaluation for asking relevant, well-aimed questions EVEN WHEN the requested information was unavailable in the case record.
- NEVER classify facts learned through previous assessment feedback (or questions only asked after seeing prior assessment feedback) as facts independently uncovered during the management interview.
- "discoveredInInterview" MUST contain ONLY hidden facts independently uncovered through your own management interview questions prior to receiving assessment feedback. If you asked no management questions or did not independently uncover hidden facts in the interview, "discoveredInInterview" MUST be [].
- Explicitly distinguish between:
  * Information you did NOT investigate in the management interview (established hidden facts you never asked about -> list in "missedOrUndisclosed"),
  * Information you ATTEMPTED to obtain via relevant questions that was unavailable/unverified in the case record (list in "attemptedButUnavailable" and credit your investigative instinct; NEVER treat an unanswered/unavailable question as poor due diligence), AND
  * Remaining unresolvable case-level gaps not already covered in "attemptedButUnavailable" (list in "unresolvableGaps").
- CRITICAL AUDIT RULE: Do NOT duplicate the same fact or information gap across multiple audit buckets (e.g., if an unavailable item was asked about and placed in "attemptedButUnavailable", do NOT repeat that same item in "unresolvableGaps" or "missedOrUndisclosed"; each point belongs in one bucket only).

FINANCIAL TERMINOLOGY & METRIC ACCURACY:
- Every percentage change, dollar/unit figure, multiple, and ratio cited MUST match the VERIFIED FINANCIAL METRICS & RATIOS SUMMARY below.
- OPERATING CASH FLOW VS. FREE CASH FLOW: Clearly distinguish Operating Cash Flow (cash generated by operations after working capital changes, reported in the summary) from Free Cash Flow (Operating Cash Flow minus Capital Expenditures). Unless historical CapEx is explicitly established in the case record, Free Cash Flow cannot be calculated—never refer to Operating Cash Flow as Free Cash Flow.
- CRITICAL TERMINOLOGY RULE: Never confuse a change in a dollar metric with a change in a margin or ratio! For example, if EBITDA declined by 55.8% (e.g., from 1,200 to 530), describe that as a 55.8% decline in EBITDA—NOT a 55.8% decline in EBITDA margin (EBITDA margin changes in percentage points, e.g., from 12.0% to 5.8%).
- Do NOT invent unsupported ratios (historical DSCR, DIO/COGS, total net working capital absorption) or cite arbitrary external benchmarks as universal requirements.

REFERENCE ANALYSIS & NON-ABSOLUTE DECISION FRAMING:
- All hidden facts, material risks, strengths, and reference conclusions revealed in assessment MUST originate exclusively from the established Stage 1 case record provided below.
- Do NOT invent brand-new company-specific facts or hidden management facts for the first time during Stage 4/5 assessment.
- Evaluate defensible alternative recommendations fairly based on reasoning quality rather than mechanical agreement with the reference decision.
- When defensible alternative lending decisions exist in the Reference Analysis, avoid absolute or dogmatic phrasing (such as "must decline", "cannot be approved", or "the only valid decision is..."). Present the reference stance as the primary well-supported view while acknowledging valid defensible alternatives and trade-offs.
- All scores are educational practice scores only, never validated credit ratings or official academic grades.`;
