import { readStorage, writeStorage } from '@/lib/storage';
import { Store } from '@/lib/store';

const STORAGE_KEY = 'settings';

export const TEXT_SIZES = ['small', 'medium', 'large'] as const;

export const TYPEFACES = ['sans', 'serif', 'mono'] as const;

export type Preferences = {
  spelling: boolean;
  still: boolean;
  textSize: (typeof TEXT_SIZES)[number];
  typeface: (typeof TYPEFACES)[number];
  waves: boolean;
};

export function parsePreferences(value: unknown): Preferences {
  const { spelling, still, textSize, typeface, waves } = Object(value) as {
    [K in keyof Preferences]?: unknown;
  };

  return {
    spelling: spelling !== false,
    still: still === true,
    textSize: TEXT_SIZES.find((option) => option === textSize) ?? 'medium',
    typeface: TYPEFACES.find((option) => option === typeface) ?? 'sans',
    waves: waves !== false,
  };
}

export class Settings extends Store<Preferences> {
  constructor() {
    super(parsePreferences(readStorage(STORAGE_KEY)));

    this.apply(this.snapshot);

    window.addEventListener('storage', ({ key }) => {
      if (key === STORAGE_KEY || key === null) {
        this.replace(parsePreferences(readStorage(STORAGE_KEY)));
      }
    });
  }

  private apply({ still, textSize, typeface }: Preferences): void {
    const { dataset } = document.documentElement;

    dataset.motion = still ? 'reduce' : 'system';
    dataset.textSize = textSize;
    dataset.typeface = typeface;
  }

  change(preferences: Partial<Preferences>): void {
    const next = { ...this.snapshot, ...preferences };

    writeStorage(STORAGE_KEY, next);

    this.replace(next);
  }

  private replace(preferences: Preferences): void {
    this.apply(preferences);
    this.update(preferences);
  }
}

export const settings = new Settings();
