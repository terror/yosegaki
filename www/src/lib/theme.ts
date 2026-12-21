const STORAGE_KEY = 'theme';

const listeners = new Set<() => void>();

const query = matchMedia('(prefers-color-scheme: dark)');

export type Theme = 'dark' | 'light';

export function chosenTheme(): Theme | undefined {
  const { theme } = document.documentElement.dataset;

  return theme === 'dark' || theme === 'light' ? theme : undefined;
}

export function currentTheme(): Theme {
  return chosenTheme() ?? (query.matches ? 'dark' : 'light');
}

export function setTheme(theme: Theme | undefined): void {
  const { dataset } = document.documentElement;

  if (theme) {
    dataset.theme = theme;
  } else {
    delete dataset.theme;
  }

  try {
    if (theme) {
      localStorage.setItem(STORAGE_KEY, theme);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch (error) {
    console.warn(error);
  }

  for (const listener of listeners) {
    listener();
  }
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);

  query.addEventListener('change', listener);

  return () => {
    listeners.delete(listener);

    query.removeEventListener('change', listener);
  };
}
