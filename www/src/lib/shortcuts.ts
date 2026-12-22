const MAC = /Mac|iP(?:ad|hone)/.test(navigator.userAgent);

export function hasCommandModifier(event: KeyboardEvent | MouseEvent) {
  return MAC
    ? event.metaKey && !event.ctrlKey
    : event.ctrlKey && !event.metaKey;
}

export const paletteShortcut = MAC ? '⌘K' : 'Ctrl K';
