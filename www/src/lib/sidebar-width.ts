export const DEFAULT_SIDEBAR_WIDTH = 248;

export const MAX_SIDEBAR_WIDTH = 420;

export const MIN_SIDEBAR_WIDTH = 200;

export function sidebarWidth(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_SIDEBAR_WIDTH;
  }

  return Math.min(
    MAX_SIDEBAR_WIDTH,
    Math.max(MIN_SIDEBAR_WIDTH, Math.round(value))
  );
}
