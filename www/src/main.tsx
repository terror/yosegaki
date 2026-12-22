import App from '@/app.tsx';
import '@/index.css';
import { Navigation } from '@/lib/navigation';
import { loadModules, openSession } from '@/lib/open-session';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const navigation = new Navigation(openSession);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(console.warn);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App navigation={navigation} />
  </StrictMode>
);

Promise.all([import('@/components/document'), loadModules()]).catch(
  console.warn
);
