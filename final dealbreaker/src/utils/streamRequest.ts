import type { ProgressStageEvent } from '../types/dealbreaker';

export interface StreamJsonResult<T> {
  ok: boolean;
  status: number;
  data: T | Record<string, unknown>;
}

export async function postWithStageStream<T>(
  url: string,
  body: unknown,
  options: {
    signal: AbortSignal;
    onStage?: (stage: ProgressStageEvent) => void;
  }
): Promise<StreamJsonResult<T>> {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream, application/json',
    },
    signal: options.signal,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const rawText = await res.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
    } catch {
      parsed = {};
    }
    return { ok: false, status: res.status, data: parsed };
  }

  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('text/event-stream') || !res.body) {
    const rawText = await res.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
    } catch {
      parsed = {};
    }
    return { ok: true, status: res.status, data: parsed as T };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const streamState: {
    completePayload: T | null;
    streamError: Record<string, unknown> | null;
  } = {
    completePayload: null,
    streamError: null,
  };

  const processEventBlock = (block: string) => {
    const lines = block.split(/\r?\n/);
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      return;
    }

    if (eventName === 'stage' && parsed && typeof parsed === 'object') {
      const ev = parsed as Partial<ProgressStageEvent>;
      if (typeof ev.message === 'string' && typeof ev.minPct === 'number') {
        options.onStage?.({
          stageKey: typeof ev.stageKey === 'string' ? ev.stageKey : 'stage',
          message: ev.message,
          minPct: ev.minPct,
        });
      }
    } else if (eventName === 'complete') {
      streamState.completePayload = parsed as T;
    } else if (eventName === 'error' && parsed && typeof parsed === 'object') {
      streamState.streamError = parsed as Record<string, unknown>;
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (value) {
        buffer += decoder.decode(value, { stream: !done });
        const parts = buffer.split(/\r?\n\r?\n/);
        buffer = parts.pop() ?? '';
        for (const part of parts) {
          if (part.trim()) {
            processEventBlock(part);
          }
        }
      }
      if (done) break;
    }
    if (buffer.trim()) {
      processEventBlock(buffer);
    }
  } finally {
    reader.releaseLock();
  }

  if (streamState.streamError !== null) {
    const statusCode =
      typeof streamState.streamError.statusCode === 'number'
        ? streamState.streamError.statusCode
        : 500;
    return { ok: false, status: statusCode, data: streamState.streamError };
  }

  if (streamState.completePayload !== null) {
    return { ok: true, status: 200, data: streamState.completePayload };
  }

  return {
    ok: false,
    status: 502,
    data: { error: 'Stream ended before a complete response was received. Please retry.' },
  };
}
