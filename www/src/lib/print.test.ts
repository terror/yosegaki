import { enablePrinting } from '@/lib/print';
import { expect, test } from 'bun:test';

function page() {
  return document.querySelector<HTMLElement>('[data-print]');
}

test('printing shows the whole document', () => {
  const disable = enablePrinting(
    () => '# foo\n\n![bar](https://baz)![bob](/images/foo)'
  );

  window.dispatchEvent(new Event('beforeprint'));

  expect(page()?.shadowRoot?.querySelector('h1')?.textContent).toBe('foo');
  expect(page()?.shadowRoot?.querySelector('p')?.innerHTML).toBe(
    'bar<img src="/images/foo" alt="bob">'
  );

  window.dispatchEvent(new Event('afterprint'));

  expect(page()).toBeNull();

  disable();

  window.dispatchEvent(new Event('beforeprint'));

  expect(page()).toBeNull();
});
