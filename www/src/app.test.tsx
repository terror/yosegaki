import App from '@/app';
import { render, screen } from '@testing-library/react';
import { expect, test } from 'bun:test';

test('app', () => {
  render(<App session={new Promise(() => {})} />);

  expect(screen.getByRole('heading').textContent).toBe('yosegaki');
});
