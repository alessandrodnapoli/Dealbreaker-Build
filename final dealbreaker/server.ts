import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  AnalystNotes,
  DifficultyLevel,
  IndustryOption,
  LendingDecision,
  SubmittedRecommendation,
} from './src/types/dealbreaker.ts';
import {
  deleteCase,
  getCase,
  persistCaseStore,
  saveCase,
  syncRecordDerivedFields,
  toPublicCaseState,
} from './server/caseStore.ts';
import {
  generateNewCase,
  runCreditAssessment,
  runManagementInterviewTurn,
} from './server/caseService.ts';
import { GeminiServiceError } from './server/geminiClient.ts';
import { logDiag } from './server/logger.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_INDUSTRIES = new Set<IndustryOption>([
  'Random',
  'Manufacturing',
  'Transportation',
  'Hospitality',
  'Construction',
  'Healthcare',
  'Wholesale distribution',
  'Technology',
  'Professional services',
]);

const VALID_DIFFICULTIES = new Set<DifficultyLevel>(['beginner', 'intermediate', 'advanced']);

const VALID_DECISIONS = new Set<LendingDecision>([
  'Approve',
  'Approve with Conditions',
  'Defer Pending Additional Information',
  'Decline',
]);

function validateRecommendationInput(body: {
  decision?: unknown;
  supportingReasoning?: unknown;
  safeguardsAndNextSteps?: unknown;
}): { ok: true; data: SubmittedRecommendation } | { ok: false; fieldErrors: Record<string, string>; message: string } {
  const fieldErrors: Record<string, string> = {};
  const decision = typeof body.decision === 'string' ? body.decision.trim() : '';
  const supportingReasoning = typeof body.supportingReasoning === 'string' ? body.supportingReasoning.trim() : '';
  const safeguardsAndNextSteps = typeof body.safeguardsAndNextSteps === 'string' ? body.safeguardsAndNextSteps.trim() : '';

  if (!VALID_DECISIONS.has(decision as LendingDecision)) {
    fieldErrors.decision = 'Please select one of the four lending decisions.';
  }

  const reasoningWords = supportingReasoning.split(/\s+/).filter(Boolean);
  if (supportingReasoning.length < 40 || reasoningWords.length < 8) {
    fieldErrors.supportingReasoning =
      'Please provide substantive supporting reasoning grounded in the borrower’s financials and risks (at least 8 words).';
  }

  const safeguardWords = safeguardsAndNextSteps.split(/\s+/).filter(Boolean);
  if (decision === 'Approve with Conditions' || decision === 'Defer Pending Additional Information') {
    if (safeguardsAndNextSteps.length < 20 || safeguardWords.length < 4) {
      fieldErrors.safeguardsAndNextSteps =
        decision === 'Approve with Conditions'
          ? 'Please specify concrete loan conditions, covenants, or collateral safeguards.'
          : 'Please specify the additional information or due diligence items required before making a decision.';
    }
  } else if (safeguardsAndNextSteps.length < 12 || safeguardWords.length < 3) {
    fieldErrors.safeguardsAndNextSteps =
      decision === 'Decline'
        ? 'Please note the key rationale or constructive next steps to communicate with the borrower.'
        : 'Please note standard monitoring covenants, reporting conditions, or closing next steps.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      fieldErrors,
      message: 'Please complete all required recommendation fields before submitting for assessment.',
    };
  }

  return {
    ok: true,
    data: {
      submissionId: crypto.randomUUID(),
      decision: decision as LendingDecision,
      supportingReasoning,
      safeguardsAndNextSteps,
      submittedAt: new Date().toISOString(),
    },
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  function initSseStream(_req: express.Request, res: express.Response) {
    let closed = false;
    res.on('close', () => {
      closed = true;
    });
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    return {
      send(event: string, data: unknown) {
        if (!closed && !res.writableEnded) {
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        }
      },
      end() {
        if (!res.writableEnded) {
          res.end();
        }
      },
    };
  }

  // Create a fresh credit case
  app.post('/api/cases', async (req, res) => {
    const requestId = crypto.randomUUID();
    const reqStart = Date.now();
    const wantsStream = typeof req.headers.accept === 'string' && req.headers.accept.includes('text/event-stream');
    const sse = wantsStream ? initSseStream(req, res) : null;

    try {
      const requestedIndustry = (req.body?.industry ?? 'Random') as IndustryOption;
      const requestedDifficulty = (req.body?.difficulty ?? 'intermediate') as DifficultyLevel;

      const industry: IndustryOption = VALID_INDUSTRIES.has(requestedIndustry) ? requestedIndustry : 'Random';
      const difficulty: DifficultyLevel = VALID_DIFFICULTIES.has(requestedDifficulty)
        ? requestedDifficulty
        : 'intermediate';

      logDiag('api_cases', 'request_received', { requestId, industry, difficulty });

      const record = await generateNewCase(
        industry,
        difficulty,
        requestId,
        sse ? (stageEvent) => sse.send('stage', stageEvent) : undefined
      );
      saveCase(record);

      logDiag('api_cases', 'request_succeeded', {
        requestId,
        caseId: record.caseId,
        durationMs: Date.now() - reqStart,
      });

      const payload = toPublicCaseState(record);
      if (sse) {
        sse.send('complete', payload);
        sse.end();
      } else {
        res.status(201).json(payload);
      }
    } catch (err) {
      const durationMs = Date.now() - reqStart;
      if (err instanceof GeminiServiceError) {
        logDiag(
          'api_cases',
          'request_failed',
          { requestId, statusCode: err.statusCode, code: err.code, message: err.message, durationMs },
          'error'
        );
        if (sse) {
          sse.send('error', { error: err.message, code: err.code, statusCode: err.statusCode });
          sse.end();
        } else {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
        }
        return;
      }
      const message = err instanceof Error ? err.message : String(err);
      logDiag('api_cases', 'request_failed_unexpected', { requestId, message, durationMs }, 'error');
      const fallbackMsg = 'Failed to generate credit case. Please try again.';
      if (sse) {
        sse.send('error', { error: fallbackMsg, statusCode: 500 });
        sse.end();
      } else {
        res.status(500).json({ error: fallbackMsg });
      }
    }
  });

  // Get active public case state
  app.get('/api/cases/:caseId', (req, res) => {
    const record = getCase(req.params.caseId);
    if (!record) {
      res.status(404).json({ error: 'Case session not found or expired. Please start a new case.' });
      return;
    }
    res.json(toPublicCaseState(record));
  });

  // Save analyst notes
  app.put('/api/cases/:caseId/notes', (req, res) => {
    const record = getCase(req.params.caseId);
    if (!record) {
      res.status(404).json({ error: 'Case session not found.' });
      return;
    }
    const notes = req.body?.analystNotes as Partial<AnalystNotes> | undefined;
    if (!notes || typeof notes !== 'object') {
      res.status(400).json({ error: 'Invalid notes payload.' });
      return;
    }
    record.analystNotes = {
      observations: typeof notes.observations === 'string' ? notes.observations.slice(0, 4000) : record.analystNotes.observations,
      strengths: typeof notes.strengths === 'string' ? notes.strengths.slice(0, 4000) : record.analystNotes.strengths,
      risks: typeof notes.risks === 'string' ? notes.risks.slice(0, 4000) : record.analystNotes.risks,
      dueDiligence: typeof notes.dueDiligence === 'string' ? notes.dueDiligence.slice(0, 4000) : record.analystNotes.dueDiligence,
    };
    persistCaseStore();
    res.json({ analystNotes: record.analystNotes });
  });

  // Update allowed workflow stage (server enforces stage gating)
  app.put('/api/cases/:caseId/stage', (req, res) => {
    const record = getCase(req.params.caseId);
    if (!record) {
      res.status(404).json({ error: 'Case session not found.' });
      return;
    }
    syncRecordDerivedFields(record);
    const targetStage = req.body?.stage;
    if (targetStage === 'investigation' || targetStage === 'recommendation') {
      record.stage = targetStage;
      persistCaseStore(true);
      res.json(toPublicCaseState(record));
      return;
    }
    if ((targetStage === 'assessment' || targetStage === 'completed') && record.submissionHistory.length >= 1) {
      record.stage = targetStage;
      persistCaseStore(true);
      res.json(toPublicCaseState(record));
      return;
    }
    res.status(403).json({
      error: 'Cannot access assessment stage before submitting a complete lending recommendation.',
    });
  });

  // Management interview message
  app.post('/api/cases/:caseId/interview', async (req, res) => {
    const record = getCase(req.params.caseId);
    if (!record) {
      res.status(404).json({ error: 'Case session not found or expired.' });
      return;
    }
    if (record.inFlight) {
      res.status(409).json({ error: 'A request is already being processed for this case.' });
      return;
    }

    const messageText = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!messageText) {
      res.status(400).json({ error: 'Please enter a question or observation before sending.' });
      return;
    }
    if (messageText.length > 2000) {
      res.status(400).json({ error: 'Message exceeds the 2,000-character limit.' });
      return;
    }

    record.inFlight = true;
    const reqStart = Date.now();
    logDiag('api_interview', 'request_received', { caseId: record.caseId, messageLength: messageText.length });
    try {
      const userMsg = {
        id: crypto.randomUUID(),
        role: 'user' as const,
        content: messageText,
        timestamp: new Date().toISOString(),
      };

      const replyMsg = await runManagementInterviewTurn(record, messageText);
      record.messages.push(userMsg, replyMsg);
      persistCaseStore(true);

      logDiag('api_interview', 'request_succeeded', {
        caseId: record.caseId,
        responseType: replyMsg.responseType,
        durationMs: Date.now() - reqStart,
      });

      res.json({
        userMessage: userMsg,
        replyMessage: replyMsg,
        messages: record.messages,
      });
    } catch (err) {
      const durationMs = Date.now() - reqStart;
      if (err instanceof GeminiServiceError) {
        logDiag(
          'api_interview',
          'request_failed',
          { caseId: record.caseId, statusCode: err.statusCode, code: err.code, message: err.message, durationMs },
          'error'
        );
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      const message = err instanceof Error ? err.message : String(err);
      logDiag('api_interview', 'request_failed_unexpected', { caseId: record.caseId, message, durationMs }, 'error');
      res.status(500).json({ error: 'Unable to obtain management response. Please retry.' });
    } finally {
      record.inFlight = false;
    }
  });

  // Submit or revise lending recommendation for assessment
  app.post('/api/cases/:caseId/assess', async (req, res) => {
    const record = getCase(req.params.caseId);
    if (!record) {
      res.status(404).json({ error: 'Case session not found or expired.' });
      return;
    }
    if (record.inFlight) {
      res.status(409).json({ error: 'An assessment is already in progress for this case.' });
      return;
    }

    syncRecordDerivedFields(record);

    const attemptId =
      typeof req.body?.attemptId === 'string' && req.body.attemptId.trim().length > 0
        ? req.body.attemptId.trim().slice(0, 128)
        : '';

    // Idempotent retry protection: if this exact attempt already completed before disconnect, return it without re-running as a revision
    if (attemptId && record.processedAttemptIds.includes(attemptId) && record.submissionHistory.length >= 1) {
      res.json(toPublicCaseState(record));
      return;
    }

    const validation = validateRecommendationInput(req.body ?? {});
    if (!validation.ok) {
      res.status(400).json({
        error: validation.message,
        fieldErrors: validation.fieldErrors,
      });
      return;
    }

    const completedCount = record.submissionHistory.length;
    const requestedMode = req.body?.submissionMode;
    // Revision status is strictly determined by completed submission history (never AI fields or stage flags)
    const isRevision = completedCount >= 1;

    if (requestedMode === 'initial' && completedCount >= 1) {
      // Protect against a stale initial retry ever being processed as a revision
      res.json(toPublicCaseState(record));
      return;
    }

    const questionCountNow = record.messages.filter((m) => m.role === 'user').length;
    if (isRevision) {
      const latestEntry = record.submissionHistory[completedCount - 1];
      const noSubmissionChanges =
        latestEntry.submission.decision === validation.data.decision &&
        latestEntry.submission.supportingReasoning.trim() === validation.data.supportingReasoning.trim() &&
        latestEntry.submission.safeguardsAndNextSteps.trim() === validation.data.safeguardsAndNextSteps.trim();
      const noNewQuestions =
        typeof latestEntry.questionCountAtSubmission === 'number' &&
        questionCountNow <= latestEntry.questionCountAtSubmission;

      if (noSubmissionChanges && noNewQuestions) {
        res.status(400).json({
          error:
            'No changes were made from your previous submission. Revise your decision, reasoning, or safeguards—or ask additional management questions—before resubmitting.',
        });
        return;
      }
    }

    record.inFlight = true;
    const reqStart = Date.now();
    const clientAbortController = new AbortController();
    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableFinished) {
        clientDisconnected = true;
        clientAbortController.abort();
      }
    });

    const wantsStream = typeof req.headers.accept === 'string' && req.headers.accept.includes('text/event-stream');
    const sse = wantsStream ? initSseStream(req, res) : null;

    logDiag('api_assess', 'request_received', {
      caseId: record.caseId,
      isRevision,
      completedCount,
      decision: validation.data.decision,
    });

    try {
      const assessment = await runCreditAssessment(
        record,
        validation.data,
        isRevision,
        sse ? (stageEvent) => sse.send('stage', stageEvent) : undefined,
        clientAbortController.signal
      );

      if (clientDisconnected || clientAbortController.signal.aborted) {
        return;
      }

      record.submissionHistory.push({
        submissionNumber: completedCount + 1,
        submission: validation.data,
        assessment,
        questionCountAtSubmission: questionCountNow,
      });
      if (attemptId && !record.processedAttemptIds.includes(attemptId)) {
        record.processedAttemptIds.push(attemptId);
      }
      syncRecordDerivedFields(record);

      record.stage = 'assessment';
      persistCaseStore(true);
      logDiag('api_assess', 'request_succeeded', {
        caseId: record.caseId,
        isRevision,
        submissionNumber: record.submissionHistory.length,
        revisionCount: Math.max(0, record.submissionHistory.length - 1),
        durationMs: Date.now() - reqStart,
      });
      const payload = toPublicCaseState(record);
      if (sse) {
        sse.send('complete', payload);
        sse.end();
      } else {
        res.json(payload);
      }
    } catch (err) {
      if (clientDisconnected || (err instanceof GeminiServiceError && err.code === 'CLIENT_ABORTED')) {
        logDiag('api_assess', 'request_cancelled_by_client', {
          caseId: record.caseId,
          isRevision,
          durationMs: Date.now() - reqStart,
        });
        return;
      }
      const durationMs = Date.now() - reqStart;
      if (err instanceof GeminiServiceError) {
        logDiag(
          'api_assess',
          'request_failed',
          { caseId: record.caseId, statusCode: err.statusCode, code: err.code, message: err.message, durationMs },
          'error'
        );
        if (sse) {
          sse.send('error', { error: err.message, code: err.code, statusCode: err.statusCode });
          sse.end();
        } else {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
        }
        return;
      }
      const message = err instanceof Error ? err.message : String(err);
      logDiag('api_assess', 'request_failed_unexpected', { caseId: record.caseId, message, durationMs }, 'error');
      const fallbackMsg = 'Unable to complete credit assessment. Your recommendation has been preserved—please retry.';
      if (sse) {
        sse.send('error', { error: fallbackMsg, statusCode: 500 });
        sse.end();
      } else {
        res.status(500).json({ error: fallbackMsg });
      }
    } finally {
      record.inFlight = false;
    }
  });

  // Delete / reset a case session
  app.delete('/api/cases/:caseId', (req, res) => {
    deleteCase(req.params.caseId);
    res.json({ reset: true });
  });

  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(__dirname, 'dist', 'index.html'));

  if (isProd) {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Dealbreaker server listening on port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Dealbreaker server:', err);
  process.exit(1);
});
