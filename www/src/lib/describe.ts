const DAY = 86_400_000;

const RELATIVE = new Intl.RelativeTimeFormat('en-GB', { numeric: 'auto' });

const LIST = new Intl.ListFormat('en-GB');

export function describeDay(timestamp: number, now = Date.now()): string {
  const days = Math.max(
    0,
    Math.round(
      (new Date(now).setHours(0, 0, 0, 0) -
        new Date(timestamp).setHours(0, 0, 0, 0)) /
        DAY
    )
  );

  return days < 7
    ? RELATIVE.format(-days, 'day')
    : new Intl.DateTimeFormat('en-GB', {
        day: 'numeric',
        month: 'short',
        ...(new Date(timestamp).getFullYear() !==
          new Date(now).getFullYear() && { year: 'numeric' }),
      }).format(timestamp);
}

export function describePeople(people: { name: string }[]): string {
  return LIST.format(people.map(({ name }) => name));
}

export function describePresence(people: { name: string }[]): string {
  if (people.length === 0) {
    return '';
  }

  const names = people.map(({ name }) => name);

  const shown =
    names.length > 3
      ? [...names.slice(0, 2), `${names.length - 2} others`]
      : names;

  return `${LIST.format(shown)} ${names.length > 1 ? 'are' : 'is'} here`;
}

export function describeTime(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();

  return new Intl.DateTimeFormat(undefined, {
    ...(date.toDateString() !== now.toDateString() && {
      day: 'numeric',
      month: 'short',
    }),
    ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }),
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}
