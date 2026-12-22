async function remove(path: string): Promise<void> {
  const response = await fetch(path, { method: 'DELETE' });

  if (!response.ok) {
    throw new Error(`failed to delete ${path}: ${response.status}`);
  }
}

export async function deleteDocument(id: string): Promise<void> {
  await remove(`/api/documents/${id}`);
}

export async function isGone(id: string): Promise<boolean> {
  const response = await fetch(`/api/documents/${id}`);

  return response.status === 410;
}

export async function turnOffViewLinks(id: string): Promise<void> {
  await remove(`/api/view/${id}`);
}
