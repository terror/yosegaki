import { isViewOnly } from '@/lib/document-id';
import { loadPerson, parsePerson, type Person } from '@/lib/person';

export type People = Record<string, Person[]>;

export function parsePeople(value: unknown, self: Person): People {
  return typeof value === 'object' && value !== null
    ? Object.fromEntries(
        Object.entries(value).map(([id, people]) => [
          id,
          Array.isArray(people)
            ? people
                .flatMap((person) => parsePerson(person) ?? [])
                .filter(
                  ({ color, name }) =>
                    color !== self.color || name !== self.name
                )
            : [],
        ])
      )
    : {};
}

export async function fetchPeople(
  ids: string[],
  signal: AbortSignal
): Promise<People> {
  const query = new URLSearchParams(
    ids.filter((id) => !isViewOnly(id)).map((id) => ['id', id])
  );

  const response = await fetch(`/api/people?${query}`, { signal });

  return response.ok ? parsePeople(await response.json(), loadPerson()) : {};
}
