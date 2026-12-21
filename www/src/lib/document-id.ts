const ALPHABET =
  '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz-';

const PATTERN = /^\/d\/([\w-]{1,64})\/?$/;

export function documentPath(id: string): string {
  return `/d/${id}`;
}

export function newDocumentId(): string {
  return Array.from(
    crypto.getRandomValues(new Uint8Array(16)),
    (byte) => ALPHABET[byte % ALPHABET.length]
  ).join('');
}

export function parseDocumentId(pathname: string): string | undefined {
  return PATTERN.exec(pathname)?.[1];
}
