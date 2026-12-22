import { STYLES, toHtml } from '@/lib/export';

export function enablePrinting(markdown: () => string): () => void {
  let page: HTMLElement | undefined;

  const clear = () => {
    page?.remove();
    page = undefined;
  };

  const prepare = () => {
    clear();

    const template = document.createElement('template');

    template.innerHTML = `<style>${STYLES}</style>${toHtml(markdown())}`;

    for (const image of template.content.querySelectorAll('img')) {
      image.replaceWith(image.alt);
    }

    page = document.createElement('div');

    page.dataset.print = '';
    page.attachShadow({ mode: 'open' }).append(template.content);

    document.body.append(page);
  };

  window.addEventListener('beforeprint', prepare);
  window.addEventListener('afterprint', clear);

  return () => {
    clear();
    window.removeEventListener('beforeprint', prepare);
    window.removeEventListener('afterprint', clear);
  };
}
