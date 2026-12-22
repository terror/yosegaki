import { documentPath } from '@/lib/document-id';

export async function fetchViewLink(documentId: string): Promise<string> {
  const response = await fetch(`/api/view/${documentId}`, { method: 'POST' });

  if (!response.ok) {
    throw new Error(`failed to get view link: ${response.status}`);
  }

  return new URL(documentPath(await response.text()), location.href).href;
}
