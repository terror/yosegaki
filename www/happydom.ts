import { GlobalRegistrator } from '@happy-dom/global-registrator';
import 'fake-indexeddb/auto';

GlobalRegistrator.register({
  settings: { navigator: { maxTouchPoints: 1 } },
  url: 'http://localhost',
});

Object.assign(document, {
  fonts: Object.assign(new EventTarget(), { ready: Promise.resolve() }),
});

const { MotionGlobalConfig } = await import('motion/react');

MotionGlobalConfig.skipAnimations = true;
