import fs from 'fs';

const DIAG_LOG_PATH = '/tmp/dealbreaker-diagnostics.log';

export function logDiag(
  scope: string,
  event: string,
  details?: Record<string, unknown>,
  level: 'info' | 'warn' | 'error' = 'info'
): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    scope,
    event,
    ...(details ?? {}),
  };
  const line = JSON.stringify(entry);

  if (level === 'error') {
    console.error(`[Dealbreaker:${scope}] ${event} ${JSON.stringify(details ?? {})}`);
  } else {
    console.log(`[Dealbreaker:${scope}] ${event} ${JSON.stringify(details ?? {})}`);
  }

  try {
    fs.appendFileSync(DIAG_LOG_PATH, line + '\n', 'utf8');
  } catch {
    // Non-fatal if /tmp is unavailable
  }
}
