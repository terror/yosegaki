const leave = { duration: 0.12, ease: 'easeOut' } as const;

const opacity = { duration: 0.2, ease: 'easeOut' } as const;

export const glide = {
  bounce: 0,
  type: 'spring',
  visualDuration: 0.3,
} as const;

export const slide = { duration: 0.3, ease: [0.22, 1, 0.36, 1] } as const;

export const arrive = {
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.5, transition: leave },
  initial: { opacity: 0, scale: 0.5, y: 10 },
  transition: {
    bounce: 0.35,
    layout: glide,
    opacity,
    type: 'spring',
    visualDuration: 0.3,
  },
} as const;

export const enter = {
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.97, transition: leave },
  initial: { opacity: 0, scale: 0.97, y: 8 },
  transition: { ...glide, layout: glide, opacity },
} as const;

export const fade = {
  animate: { opacity: 1 },
  exit: { opacity: 0, pointerEvents: 'none', transition: leave },
  initial: { opacity: 0 },
  transition: { opacity },
} as const;
