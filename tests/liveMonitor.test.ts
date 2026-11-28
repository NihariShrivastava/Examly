import { describe, it, expect } from 'vitest';
import { deriveLiveConnectionStatus, isAttemptFlagged } from '../shared/liveStatus.ts';

describe('Live Test Monitor Status Derivation', () => {
  const now = new Date('2026-01-01T10:00:30.000Z').getTime();

  it('returns online when heartbeat is <=15s ago and tab is visible', () => {
    expect(
      deriveLiveConnectionStatus({
        attemptStatus: 'in_progress',
        lastHeartbeatAt: '2026-01-01T10:00:22.000Z',
        visibleState: 'visible',
        tabSwitchCount: 0,
        fullscreenExitCount: 0,
        nowMs: now,
      }),
    ).toBe('online');
  });

  it('returns idle when heartbeat is 15s-60s ago or tab is hidden', () => {
    expect(
      deriveLiveConnectionStatus({
        attemptStatus: 'in_progress',
        lastHeartbeatAt: '2026-01-01T10:00:05.000Z',
        visibleState: 'visible',
        tabSwitchCount: 0,
        fullscreenExitCount: 0,
        nowMs: now,
      }),
    ).toBe('idle');

    expect(
      deriveLiveConnectionStatus({
        attemptStatus: 'in_progress',
        lastHeartbeatAt: '2026-01-01T10:00:25.000Z',
        visibleState: 'hidden',
        tabSwitchCount: 1,
        fullscreenExitCount: 0,
        nowMs: now,
      }),
    ).toBe('idle');
  });

  it('returns disconnected when heartbeat is >60s ago and submitted when finished', () => {
    expect(
      deriveLiveConnectionStatus({
        attemptStatus: 'in_progress',
        lastHeartbeatAt: '2026-01-01T09:59:00.000Z',
        visibleState: 'visible',
        tabSwitchCount: 0,
        fullscreenExitCount: 0,
        nowMs: now,
      }),
    ).toBe('disconnected');

    expect(
      deriveLiveConnectionStatus({
        attemptStatus: 'submitted',
        lastHeartbeatAt: null,
        visibleState: null,
        tabSwitchCount: 0,
        fullscreenExitCount: 0,
        nowMs: now,
      }),
    ).toBe('submitted');
  });

  it('flags attempts exceeding tab switch or fullscreen exit thresholds', () => {
    expect(
      isAttemptFlagged({ tabSwitchCount: 3, fullscreenExitCount: 0, warningsCount: 0, tabSwitchLimit: 3 }),
    ).toBe(true);
    expect(
      isAttemptFlagged({ tabSwitchCount: 0, fullscreenExitCount: 1, warningsCount: 0, tabSwitchLimit: 3 }),
    ).toBe(false);
  });
});
