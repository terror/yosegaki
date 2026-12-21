import App from '@/app.tsx';
import '@/index.css';
import {
  documentPath,
  newDocumentId,
  parseDocumentId,
} from '@/lib/document-id';
import { openSession } from '@/lib/open-session';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const existing = parseDocumentId(location.pathname);

const documentId = existing ?? newDocumentId();

history.replaceState(null, '', documentPath(documentId));

const session = openSession(documentId, !existing);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(console.warn);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App session={session} />
  </StrictMode>
);
