import type { ComponentProps } from 'react';

export function Mark(props: ComponentProps<'svg'>) {
  return (
    <svg aria-hidden fill='currentColor' viewBox='0 0 24 24' {...props}>
      <rect height='4' rx='2' width='11' x='3' y='3' />
      <rect height='11' rx='2' width='4' x='17' y='3' />
      <rect height='4' rx='2' width='11' x='10' y='17' />
      <rect height='11' rx='2' width='4' x='3' y='10' />
    </svg>
  );
}
