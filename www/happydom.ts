import { GlobalRegistrator } from '@happy-dom/global-registrator';
import 'fake-indexeddb/auto';

GlobalRegistrator.register({
  settings: { navigator: { maxTouchPoints: 1 } },
  url: 'http://localhost',
});
