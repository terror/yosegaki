const PATH = /^\/images\/[\w-]{1,64}$/;

const SOURCE = /(?<=<img src=")[^"]*/g;

export function ownImage(source: string): string | undefined {
  if (!URL.canParse(source, location.href)) {
    return undefined;
  }

  const { origin, pathname } = new URL(source, location.href);

  return origin === location.origin && PATH.test(pathname)
    ? pathname
    : undefined;
}

export function imagePaths(html: string): string[] {
  return [
    ...new Set(
      [...html.matchAll(SOURCE)].flatMap(([source]) => ownImage(source) ?? [])
    ),
  ];
}

async function readDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.addEventListener('error', () => {
      reject(new Error('failed to read image'));
    });

    reader.addEventListener('load', () => {
      resolve(reader.result as string);
    });

    reader.readAsDataURL(blob);
  });
}

async function embed(path: string): Promise<string> {
  try {
    const response = await fetch(path);

    if (response.ok) {
      return await readDataUrl(await response.blob());
    }
  } catch (error) {
    console.error(error);
  }

  return new URL(path, location.href).href;
}

export async function embedImages(html: string): Promise<string> {
  const images = new Map(
    await Promise.all(
      imagePaths(html).map(async (path) => [path, await embed(path)] as const)
    )
  );

  return html.replaceAll(
    SOURCE,
    (source) => images.get(ownImage(source) ?? '') ?? source
  );
}

export function linkImages(markdown: string): string {
  return markdown.replaceAll(
    /(?<=\]\()\/images\/[\w-]+/g,
    (path) => new URL(path, location.href).href
  );
}
