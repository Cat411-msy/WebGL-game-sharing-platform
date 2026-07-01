export const HEARTBEAT_MAX_SECONDS = 15;
export const LEGACY_COMPLETION_SECONDS = 60;
export const PLAY_SESSION_STALE_SECONDS = 120;

export const acceptHeartbeatSeconds = (elapsedSeconds: number) => {
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) return 0;
  return Math.min(Math.floor(elapsedSeconds), HEARTBEAT_MAX_SECONDS);
};

export const canCompleteLegacy = (activeSeconds: number) =>
  activeSeconds >= LEGACY_COMPLETION_SECONDS;
