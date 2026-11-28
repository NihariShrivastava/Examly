import type { LiveConnectionStatus } from './constants.ts';

export interface LiveDerivationInput {
  attemptStatus: string | null;
  lastHeartbeatAt: string | null;
  visibleState: string | null;
  tabSwitchCount: number;
  fullscreenExitCount: number;
  tabSwitchLimit?: number;
  nowMs?: number;
}

/**
 * Derives connection status from heartbeat age & tab visibility:
 * - Online: last beat within 15s and tab visible
 * - Idle/Away: 15s-60s OR tab hidden while heartbeat < 60s
 * - Disconnected: > 60s since last beat
 */
export function deriveLiveConnectionStatus(input: LiveDerivationInput): LiveConnectionStatus {
  if (!input.attemptStatus) return 'not_started';
  if (
    input.attemptStatus === 'submitted' ||
    input.attemptStatus === 'auto_submitted' ||
    input.attemptStatus === 'force_submitted'
  ) {
    return 'submitted';
  }
  if (!input.lastHeartbeatAt) {
    return 'disconnected';
  }

  const now = input.nowMs ?? Date.now();
  const lastMs = new Date(input.lastHeartbeatAt).getTime();
  if (Number.isNaN(lastMs)) return 'disconnected';

  const elapsedSeconds = Math.max(0, (now - lastMs) / 1000);
  if (elapsedSeconds > 60) {
    return 'disconnected';
  }
  if (elapsedSeconds > 15 || input.visibleState === 'hidden') {
    return 'idle';
  }
  return 'online';
}

export function isAttemptFlagged(input: {
  tabSwitchCount: number;
  fullscreenExitCount: number;
  warningsCount: number;
  tabSwitchLimit?: number;
}): boolean {
  const limit = input.tabSwitchLimit ?? 3;
  return (
    input.tabSwitchCount >= limit ||
    input.fullscreenExitCount >= 2 ||
    input.warningsCount >= 2
  );
}
