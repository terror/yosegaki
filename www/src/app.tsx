import { Mark } from '@/components/mark';
import type { Session } from '@/lib/session';
import { lazy, Suspense } from 'react';

const Document = lazy(() => import('@/components/document'));

function Loading() {
  return (
    <main className='flex h-dvh items-center justify-center'>
      <Mark className='size-10' />
      <h1 className='sr-only'>yosegaki</h1>
    </main>
  );
}

export default function App({ session }: { session: Promise<Session> }) {
  return (
    <Suspense fallback={<Loading />}>
      <Document session={session} />
    </Suspense>
  );
}
