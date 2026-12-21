const LIST = new Intl.ListFormat('en-GB');

export function describePeople(people: { name: string }[]): string {
  return LIST.format(people.map(({ name }) => name));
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
