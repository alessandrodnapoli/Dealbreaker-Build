import { useEffect, useRef, useState } from 'react';
import type { ProgressStageEvent } from '../types/dealbreaker';

interface SmoothProgressBarProps {
  runId: number;
  serverStage: ProgressStageEvent | null;
  isCompleting: boolean;
  initialMessage: string;
  waitingMessages?: string[];
  completionMessage?: string;
  estimatedTauMs?: number;
  compact?: boolean;
  label?: string;
  onCompleteVisualized?: () => void;
}

export function SmoothProgressBar({
  runId,
  serverStage,
  isCompleting,
  initialMessage,
  waitingMessages = [],
  completionMessage = 'Completed.',
  estimatedTauMs = 9500,
  compact = false,
  label = 'Operation progress',
  onCompleteVisualized,
}: SmoothProgressBarProps) {
  const [displayPct, setDisplayPct] = useState(0);
  const [statusMessage, setStatusMessage] = useState(initialMessage);

  const barFillRef = useRef<HTMLDivElement>(null);
  const currentPctRef = useRef(0);
  const floorPctRef = useRef(0);
  const isCompletingRef = useRef(isCompleting);
  const completedCallbackFiredRef = useRef(false);
  const onCompleteRef = useRef(onCompleteVisualized);
  const lastServerStageKeyRef = useRef<string | null>(null);
  const lastServerStageTimeRef = useRef<number>(0);
  const waitingMessagesRef = useRef<string[]>(waitingMessages);

  onCompleteRef.current = onCompleteVisualized;
  waitingMessagesRef.current = waitingMessages;

  useEffect(() => {
    isCompletingRef.current = isCompleting;
    if (isCompleting) {
      setStatusMessage(completionMessage);
    }
  }, [isCompleting, completionMessage]);

  useEffect(() => {
    if (!serverStage) return;
    floorPctRef.current = Math.max(floorPctRef.current, Math.min(95, serverStage.minPct));
    lastServerStageKeyRef.current = serverStage.stageKey;
    lastServerStageTimeRef.current = performance.now();
    if (!isCompletingRef.current) {
      setStatusMessage(serverStage.message);
    }
  }, [serverStage]);

  // Reset cleanly on every new request (runId change)
  useEffect(() => {
    currentPctRef.current = 0;
    floorPctRef.current = 0;
    completedCallbackFiredRef.current = false;
    lastServerStageKeyRef.current = null;
    lastServerStageTimeRef.current = performance.now();
    setDisplayPct(0);
    setStatusMessage(initialMessage);
    if (barFillRef.current) {
      barFillRef.current.style.transform = 'scaleX(0)';
    }

    const startTime = performance.now();
    let prevTime = startTime;
    let rafId = 0;
    let finishTimer = 0;
    let waitSubMsgIdx = -1;

    const tick = (now: number) => {
      const dt = Math.min(64, Math.max(4, now - prevTime));
      prevTime = now;
      const elapsed = now - startTime;

      let nextPct = currentPctRef.current;

      if (isCompletingRef.current) {
        const remaining = 100 - nextPct;
        // Smooth sweep from current percentage to 100% without jumping
        const maxStep = (dt / 1000) * 160;
        const easedStep = Math.max((dt / 1000) * 45, remaining * Math.min(1, dt / 120));
        nextPct = Math.min(100, nextPct + Math.min(remaining, Math.max(0.4, Math.min(maxStep, easedStep))));
      } else {
        // Gradual asymptotic progress approaching 95% while awaiting AI
        const estimatedTarget = 95 * (1 - Math.exp(-elapsed / estimatedTauMs));
        const target = Math.min(95, Math.max(floorPctRef.current, estimatedTarget));
        const diff = target - nextPct;

        if (diff > 0) {
          // Cap catch-up rate so stage advances sweep smoothly through intermediate percentages
          const maxCatchUp = (dt / 1000) * 85;
          const eased = diff * Math.min(1, dt / 220);
          nextPct = Math.min(95, nextPct + Math.min(diff, Math.min(maxCatchUp, Math.max(0.05, eased))));
        }

        // Cycle helpful waiting sub-messages if awaiting AI longer than 4s without a newer stage event
        const currentWaiting = waitingMessagesRef.current;
        if (currentWaiting.length > 0 && now - lastServerStageTimeRef.current > 4000) {
          const idx = Math.min(
            currentWaiting.length - 1,
            Math.floor((now - lastServerStageTimeRef.current - 4000) / 4200)
          );
          if (idx !== waitSubMsgIdx) {
            waitSubMsgIdx = idx;
            setStatusMessage(currentWaiting[idx]);
          }
        }
      }

      currentPctRef.current = nextPct;
      if (barFillRef.current) {
        barFillRef.current.style.transform = `scaleX(${Math.max(0, Math.min(1, nextPct / 100))})`;
      }

      const rounded = Math.min(100, Math.max(0, Math.round(nextPct)));
      setDisplayPct((prev) => (prev !== rounded ? rounded : prev));

      if (isCompletingRef.current && nextPct >= 99.9) {
        currentPctRef.current = 100;
        if (barFillRef.current) {
          barFillRef.current.style.transform = 'scaleX(1)';
        }
        setDisplayPct(100);
        if (!completedCallbackFiredRef.current) {
          completedCallbackFiredRef.current = true;
          finishTimer = window.setTimeout(() => {
            onCompleteRef.current?.();
          }, 140);
        }
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      if (finishTimer) {
        window.clearTimeout(finishTimer);
      }
    };
  }, [runId, initialMessage, estimatedTauMs]);

  return (
    <div
      className={
        compact
          ? 'space-y-2'
          : 'rounded-lg border border-[#BFDBFE] bg-[#F5F7FA] p-4 space-y-2'
      }
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-3">
        <div
          className="h-2 flex-1 overflow-hidden rounded-full bg-[#DBEAFE]"
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={displayPct}
          aria-valuetext={`${displayPct}% — ${statusMessage}`}
        >
          <div
            ref={barFillRef}
            className="h-full w-full origin-left rounded-full bg-[#2563EB] will-change-transform"
            style={{ transform: 'scaleX(0)' }}
          />
        </div>
        <span className="font-mono text-xs font-semibold text-[#102A43] tabular-nums whitespace-nowrap shrink-0">
          {displayPct}%
        </span>
      </div>
      <p className="text-xs font-medium text-[#1E3A5F]">{statusMessage}</p>
    </div>
  );
}
