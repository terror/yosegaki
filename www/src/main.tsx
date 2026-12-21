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

const documentId = parseDocumentId(location.pathname) ?? newDocumentId();

history.replaceState(null, '', documentPath(documentId));

const session = openSession(documentId);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App session={session} />
  </StrictMode>
);
