import { useSettings } from '@/hooks/use-settings';
import { LazyMotion, MotionConfig } from 'motion/react';
import type { ReactNode } from 'react';

const loadFeatures = async () => {
  const { default: features } = await import('@/lib/motion-features');

  return features;
};

export function Motion({ children }: { children: ReactNode }) {
  const { still } = useSettings();

  return (
    <MotionConfig reducedMotion={still ? 'always' : 'user'}>
      <LazyMotion features={loadFeatures} strict>
        {children}
      </LazyMotion>
    </MotionConfig>
  );
}
