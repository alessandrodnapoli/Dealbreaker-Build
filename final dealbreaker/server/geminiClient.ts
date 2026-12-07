import { GoogleGenAI } from '@google/genai';
import { logDiag } from './logger.ts';

export const GEMINI_MODEL = 'gemini-4-hydrogen';
export const GEMINI_FALLBACK_MODEL = 'gemini-3.1-flash-lite';
export const DEFAULT_GEMINI_TIMEOUT_MS = 20_000;

let cachedClient: GoogleGenAI | null = null;
let primaryQuotaCooldownUntil = 0;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new GeminiServiceError(
      'GEMINI_API_KEY is not configured. Please add a valid key in Settings > Secrets.',
      400,
      'API_KEY_MISSING'
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

export class GeminiServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 500, code = 'GEMINI_ERROR') {
    super(message);
    this.name = 'GeminiServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function isTransientError(err: unknown): boolean {
  if (err instanceof GeminiServiceError && err.code === 'REQUEST_TIMEOUT') {
    return false;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('fetch failed')
  );
}

function isDailyQuotaExhausted(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('GenerateRequestsPerDay') || msg.includes('generate_content_free_tier_requests');
}

function shouldFallbackModel(mappedErr: GeminiServiceError): boolean {
  return (
    mappedErr.code === 'RATE_LIMITED' ||
    mappedErr.code === 'REQUEST_TIMEOUT' ||
    mappedErr.code === 'UPSTREAM_ERROR' ||
    mappedErr.code === 'MODEL_NOT_FOUND'
  );
}

export function mapGeminiError(err: unknown): GeminiServiceError {
  if (err instanceof GeminiServiceError) return err;
  const msg = err instanceof Error ? err.message : String(err);
  const name = err instanceof Error ? err.name : 'UnknownError';

  if (name === 'AbortError' || msg.includes('timed out') || msg.includes('aborted')) {
    return new GeminiServiceError(
      'The AI service took too long to respond and timed out. Please retry.',
      504,
      'REQUEST_TIMEOUT'
    );
  }
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    return new GeminiServiceError(
      'Gemini API authentication failed. Please verify your GEMINI_API_KEY in Settings > Secrets.',
      403,
      'API_KEY_INVALID'
    );
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return new GeminiServiceError(
      'Gemini API rate limit reached on the current quota. Please retry in a moment or check your billing/quota in Settings > Secrets.',
      429,
      'RATE_LIMITED'
    );
  }
  if (msg.includes('NOT_FOUND') || msg.includes('404')) {
    return new GeminiServiceError(
      `Requested Gemini model (${GEMINI_MODEL}) was unavailable. Please retry.`,
      404,
      'MODEL_NOT_FOUND'
    );
  }
  return new GeminiServiceError(
    `Unable to complete the AI request right now (${msg.slice(0, 140)}). Please try again.`,
    502,
    'UPSTREAM_ERROR'
  );
}

async function runSingleModelWithTimeout<T>(
  operationName: string,
  model: string,
  fn: (model: string, signal: AbortSignal) => Promise<T>,
  options: {
    timeoutMs: number;
    maxAttempts: number;
    requestId?: string;
    hasFallbackAvailable: boolean;
    externalSignal?: AbortSignal;
  }
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= options.maxAttempts; attempt++) {
    if (options.externalSignal?.aborted) {
      throw new GeminiServiceError('Request was cancelled before completion.', 499, 'CLIENT_ABORTED');
    }

    const controller = new AbortController();
    const attemptStart = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;

    const onExternalAbort = () => {
      controller.abort();
    };
    options.externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    logDiag(operationName, 'gemini_request_start', {
      requestId: options.requestId,
      model,
      attempt,
      maxAttempts: options.maxAttempts,
      timeoutMs: options.timeoutMs,
    });

    try {
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          controller.abort();
          reject(
            new GeminiServiceError(
              `Gemini request (${operationName} on ${model}) timed out after ${options.timeoutMs}ms.`,
              504,
              'REQUEST_TIMEOUT'
            )
          );
        }, options.timeoutMs);
      });

      const result = await Promise.race([fn(model, controller.signal), timeoutPromise]);
      if (timer) clearTimeout(timer);
      options.externalSignal?.removeEventListener('abort', onExternalAbort);

      if (options.externalSignal?.aborted) {
        throw new GeminiServiceError('Request was cancelled before completion.', 499, 'CLIENT_ABORTED');
      }

      logDiag(operationName, 'gemini_response_received', {
        requestId: options.requestId,
        model,
        attempt,
        durationMs: Date.now() - attemptStart,
      });

      return result;
    } catch (err) {
      if (timer) clearTimeout(timer);
      options.externalSignal?.removeEventListener('abort', onExternalAbort);
      lastError = err;

      if (options.externalSignal?.aborted && !timedOut) {
        throw new GeminiServiceError('Request was cancelled before completion.', 499, 'CLIENT_ABORTED');
      }

      const durationMs = Date.now() - attemptStart;
      const errMsg = err instanceof Error ? err.message : String(err);
      const mapped = mapGeminiError(err);

      const willRetry =
        attempt < options.maxAttempts && !options.hasFallbackAvailable && isTransientError(err);
      const willFallback = !willRetry && options.hasFallbackAvailable && shouldFallbackModel(mapped);

      if (model === GEMINI_MODEL) {
        if (isDailyQuotaExhausted(err)) {
          primaryQuotaCooldownUntil = Date.now() + 5 * 60_000;
        } else if (
          mapped.code === 'REQUEST_TIMEOUT' ||
          mapped.code === 'UPSTREAM_ERROR' ||
          mapped.code === 'RATE_LIMITED'
        ) {
          primaryQuotaCooldownUntil = Math.max(primaryQuotaCooldownUntil, Date.now() + 90_000);
        }
      }

      const isRecoverable = willRetry || willFallback;
      const safeCode =
        isRecoverable && mapped.code === 'UPSTREAM_ERROR' ? 'UPSTREAM_TRANSIENT' : mapped.code;
      logDiag(
        operationName,
        isRecoverable ? 'gemini_attempt_recoverable_issue' : 'gemini_request_error',
        {
          requestId: options.requestId,
          model,
          attempt,
          maxAttempts: options.maxAttempts,
          durationMs,
          code: safeCode,
          recoverable: isRecoverable,
          ...(isRecoverable
            ? { statusCode: mapped.statusCode }
            : { error: errMsg.slice(0, 300) }),
        },
        isRecoverable ? 'warn' : 'error'
      );

      if (willRetry) {
        const delayMs = 400 * attempt;
        logDiag(
          operationName,
          'gemini_retry_scheduled',
          {
            requestId: options.requestId,
            model,
            nextAttempt: attempt + 1,
            code: safeCode,
            delayMs,
          },
          'warn'
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }

      throw mapped;
    }
  }

  throw mapGeminiError(lastError);
}

export async function withGeminiTimeoutAndRetry<T>(
  operationName: string,
  fn: (model: string, signal: AbortSignal) => Promise<T>,
  options?: {
    timeoutMs?: number;
    maxAttempts?: number;
    requestId?: string;
    allowFallback?: boolean;
    externalSignal?: AbortSignal;
  }
): Promise<T> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_GEMINI_TIMEOUT_MS;
  const maxAttempts = options?.maxAttempts ?? 2;
  const requestId = options?.requestId;
  const allowFallback = options?.allowFallback ?? true;
  const externalSignal = options?.externalSignal;

  if (externalSignal?.aborted) {
    throw new GeminiServiceError('Request was cancelled before completion.', 499, 'CLIENT_ABORTED');
  }

  if (allowFallback && Date.now() < primaryQuotaCooldownUntil) {
    logDiag(operationName, 'gemini_primary_cooldown_skip', {
      requestId,
      primaryModel: GEMINI_MODEL,
      activeModel: GEMINI_FALLBACK_MODEL,
    });
    return await runSingleModelWithTimeout(operationName, GEMINI_FALLBACK_MODEL, fn, {
      timeoutMs,
      maxAttempts: 2,
      requestId,
      hasFallbackAvailable: false,
      externalSignal,
    });
  }

  try {
    return await runSingleModelWithTimeout(operationName, GEMINI_MODEL, fn, {
      timeoutMs,
      maxAttempts: allowFallback ? 1 : maxAttempts,
      requestId,
      hasFallbackAvailable: allowFallback,
      externalSignal,
    });
  } catch (err) {
    const mapped = mapGeminiError(err);
    if (mapped.code === 'CLIENT_ABORTED' || externalSignal?.aborted) {
      throw mapped;
    }
    if (allowFallback && shouldFallbackModel(mapped)) {
      const safeReasonCode =
        mapped.code === 'UPSTREAM_ERROR' ? 'UPSTREAM_TRANSIENT' : mapped.code;
      logDiag(
        operationName,
        'gemini_model_fallback',
        {
          requestId,
          fromModel: GEMINI_MODEL,
          toModel: GEMINI_FALLBACK_MODEL,
          reasonCode: safeReasonCode,
        },
        'warn'
      );
      return await runSingleModelWithTimeout(operationName, GEMINI_FALLBACK_MODEL, fn, {
        timeoutMs,
        maxAttempts: 2,
        requestId,
        hasFallbackAvailable: false,
        externalSignal,
      });
    }
    throw mapped;
  }
}
