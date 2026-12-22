import { slide } from '@/lib/motion';
import { useIsPresent, useReducedMotionConfig } from 'motion/react';
import * as m from 'motion/react-m';
import type { ReactNode } from 'react';

export function Reveal({
  axis,
  children,
  className,
}: {
  axis: 'height' | 'width';
  children: ReactNode;
  className?: string;
}) {
  const present = useIsPresent();

  const still = useReducedMotionConfig();

  const size = (value: number | 'auto') =>
    axis === 'height' ? { height: value } : { width: value };

  const closed = { ...size(0), opacity: 0, overflow: 'hidden' };

  return (
    <m.div
      animate={{
        ...size('auto'),
        opacity: 1,
        transitionEnd: { overflow: 'visible' },
      }}
      className={className}
      exit={closed}
      inert={!present}
      initial={closed}
      transition={still ? { duration: 0 } : slide}
    >
      {children}
    </m.div>
  );
}
