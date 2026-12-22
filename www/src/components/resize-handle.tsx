import {
  DEFAULT_SIDEBAR_WIDTH,
  MAX_SIDEBAR_WIDTH,
  MIN_SIDEBAR_WIDTH,
} from '@/lib/sidebar-width';
import { type KeyboardEvent, useRef } from 'react';

const STEP = 16;

export function ResizeHandle({
  onResize,
  width,
}: {
  onResize: (width: number) => void;
  width: number;
}) {
  const offset = useRef<number>(undefined);

  const release = () => {
    offset.current = undefined;
  };

  const press = (event: KeyboardEvent) => {
    const next = {
      ArrowLeft: width - STEP,
      ArrowRight: width + STEP,
      End: MAX_SIDEBAR_WIDTH,
      Home: MIN_SIDEBAR_WIDTH,
    }[event.key];

    if (next !== undefined) {
      event.preventDefault();
      onResize(next);
    }
  };

  return (
    <div className='relative z-10 max-lg:hidden'>
      <div
        aria-label='Resize sidebar'
        aria-orientation='vertical'
        aria-valuemax={MAX_SIDEBAR_WIDTH}
        aria-valuemin={MIN_SIDEBAR_WIDTH}
        aria-valuenow={width}
        className='absolute inset-y-0 -left-1 w-2 cursor-col-resize touch-none outline-none select-none after:absolute after:inset-y-0 after:left-0.5 after:w-0.5 after:transition-colors hover:after:bg-input focus-visible:after:bg-ring active:after:bg-ring pointer-coarse:-left-2.5 pointer-coarse:w-5 pointer-coarse:after:left-2'
        onDoubleClick={() => {
          onResize(DEFAULT_SIDEBAR_WIDTH);
        }}
        onKeyDown={press}
        onLostPointerCapture={release}
        onPointerDown={(event) => {
          if (event.button === 0) {
            event.currentTarget.setPointerCapture(event.pointerId);
            offset.current = width - event.clientX;
          }
        }}
        onPointerMove={(event) => {
          if (offset.current !== undefined) {
            onResize(event.clientX + offset.current);
          }
        }}
        onPointerUp={release}
        role='separator'
        tabIndex={0}
        title='Drag to resize, double-click to reset'
      />
    </div>
  );
}
