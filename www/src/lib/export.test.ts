import { fileName, toHtml, toPage } from '@/lib/export';
import { expect, test } from 'bun:test';

test('html', () => {
  const cases = {
    '- [x] foo':
      '<ul>\n<li><input type="checkbox" disabled="" checked="" /> foo</li>\n</ul>',
    '<script>foo</script>': '&lt;script&gt;foo&lt;/script&gt;',
    '[foo](javascript:bar)': '<p><a href="">foo</a></p>',
    'foo\n===': '<p>foo\n===</p>',
    '~~foo~~': '<p><del>foo</del></p>',
  };

  for (const [markdown, html] of Object.entries(cases)) {
    expect(toHtml(markdown)).toBe(html);
  }

  expect(toPage('</title>&', '# foo')).toContain(
    '<title>&lt;/title&gt;&amp;</title>'
  );
  expect(toPage('foo', '# foo')).toContain('<body>\n<h1>foo</h1>\n</body>');
});

test('file names', () => {
  expect(fileName('foo: bar/baz?', 'md')).toBe('foo  bar baz.md');
  expect(fileName('../foo', 'md')).toBe('foo.md');
  expect(fileName('...', 'html')).toBe('Untitled.html');
  expect(fileName('a'.repeat(200), 'md')).toBe(`${'a'.repeat(100)}.md`);
});
