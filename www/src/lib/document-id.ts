const ALPHABET =
  '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz-';

const PATTERN = /^\/(?:d\/([\w-]{1,64})|(v\/[\w-]{1,64}))\/?$/;

const VIEW_PREFIX = 'v/';

export function documentPath(id: string): string {
  return isViewOnly(id) ? `/${id}` : `/d/${id}`;
}

export function isViewOnly(id: string): boolean {
  return id.startsWith(VIEW_PREFIX);
}

export function newDocumentId(): string {
  return Array.from(
    crypto.getRandomValues(new Uint8Array(16)),
    (byte) => ALPHABET[byte % ALPHABET.length]
  ).join('');
}

export function parseDocumentId(pathname: string): string | undefined {
  const match = PATTERN.exec(pathname);

  return match?.[1] ?? match?.[2];
}
