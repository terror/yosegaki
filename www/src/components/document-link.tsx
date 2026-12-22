import { documentPath } from '@/lib/document-id';
import type { ComponentProps } from 'react';

export function DocumentLink({
  children,
  documentId,
  onOpen,
  ...props
}: Omit<ComponentProps<'a'>, 'href' | 'onClick'> & {
  documentId: string | undefined;
  onOpen: (documentId: string | undefined) => void;
}) {
  return (
    <a
      {...props}
      href={documentId === undefined ? '/' : documentPath(documentId)}
      onClick={(event) => {
        if (
          !event.altKey &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey
        ) {
          event.preventDefault();
          onOpen(documentId);
        }
      }}
    >
      {children}
    </a>
  );
}
