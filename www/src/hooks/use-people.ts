import { fetchPeople, type People } from '@/lib/people';
import { useEffect, useState } from 'react';

const INTERVAL = 15_000;

export function usePeople(ids: string[]): People {
  const [people, setPeople] = useState<People>({});

  const key = ids.toSorted().join(' ');

  useEffect(() => {
    if (!key) {
      return undefined;
    }

    const controller = new AbortController();

    const { signal } = controller;

    const refresh = async () => {
      if (document.visibilityState === 'hidden') {
        return;
      }

      const people = await fetchPeople(key.split(' '), signal).catch(
        () => ({})
      );

      if (!signal.aborted) {
        setPeople(people);
      }
    };

    void refresh();

    const listener = () => void refresh();

    const interval = setInterval(listener, INTERVAL);

    document.addEventListener('visibilitychange', listener);

    return () => {
      controller.abort();
      clearInterval(interval);
      document.removeEventListener('visibilitychange', listener);
    };
  }, [key]);

  return people;
}
