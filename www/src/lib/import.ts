const MAX_MEGABYTES = 4;

function decode(bytes: ArrayBuffer): string | undefined {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);

    return text.includes('\0') ? undefined : text;
  } catch {
    return undefined;
  }
}

export async function readMarkdown(file: File): Promise<string> {
  if (file.size > MAX_MEGABYTES * 1024 * 1024) {
    throw new Error(`That file is larger than ${MAX_MEGABYTES} MB.`);
  }

  const text = decode(await file.arrayBuffer());

  if (text === undefined) {
    throw new Error('That file isn’t plain text.');
  }

  return text.replaceAll(/\r\n?/g, '\n');
}
