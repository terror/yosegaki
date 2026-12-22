import { micromark } from 'micromark';
import { gfm, gfmHtml } from 'micromark-extension-gfm';

const MAX_NAME_LENGTH = 100;

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
};

export const STYLES = `
:is(:host, body) {
  color: #0d0d0d;
  font: 400 17px/1.65 ui-sans-serif, system-ui, sans-serif;
  overflow-wrap: break-word;
}
body { margin: 0 auto; max-width: 680px; padding: 56px 24px 96px; }
h1, h2, h3, h4, h5, h6 { break-after: avoid; line-height: 1.3; margin: 1.6em 0 0.5em; }
h1 { font-size: 32px; letter-spacing: -0.02em; }
h2 { font-size: 22px; letter-spacing: -0.01em; }
h3, h4, h5, h6 { font-size: 17px; }
:is(:host, body) > :first-child, style + * { margin-top: 0; }
p { margin: 0.8em 0; white-space: pre-line; }
p br { display: none; }
a { color: inherit; }
blockquote { border-left: 3px solid #e6e6e6; margin: 0.8em 0; padding-left: 16px; }
code { background: #f3f3f3; border-radius: 6px; font: 0.875em ui-monospace, Menlo, monospace; padding: 0.15em 0.35em; }
pre { background: #f3f3f3; border-radius: 10px; overflow-x: auto; padding: 14px 16px; }
pre code { background: none; padding: 0; }
hr { border: 0; border-top: 1px solid #e6e6e6; margin: 2em 0; }
img { max-width: 100%; }
li:has(> input) { list-style: none; }
li > input { margin: 0 0.5em 0 -1.4em; }
table { border-collapse: collapse; margin: 0.8em 0; }
td, th { border: 1px solid #e6e6e6; padding: 6px 12px; text-align: left; }
.sr-only { display: none; }
@media print {
  body { max-width: none; padding: 0; }
  blockquote, img, pre, table { break-inside: avoid; }
  pre { white-space: pre-wrap; }
}
`;

export function toHtml(markdown: string): string {
  return micromark(markdown, {
    extensions: [gfm(), { disable: { null: ['setextUnderline'] } }],
    htmlExtensions: [gfmHtml()],
  });
}

export function toPage(title: string, markdown: string): string {
  const escaped = title.replaceAll(
    /[&<>]/g,
    (character) => ENTITIES[character]
  );

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaped}</title>
<style>${STYLES}</style>
</head>
<body>
${toHtml(markdown)}
</body>
</html>
`;
}

export function fileName(title: string, extension: string): string {
  const name = title
    .replaceAll(/[\p{Cc}"*/:<>?\\|]+/gu, ' ')
    .replace(/^[\s.]+/, '')
    .slice(0, MAX_NAME_LENGTH)
    .trim();

  return `${name || 'Untitled'}.${extension}`;
}

export function download(name: string, type: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));

  const link = document.createElement('a');

  link.download = name;
  link.href = url;

  document.body.append(link);

  link.click();
  link.remove();

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
}
