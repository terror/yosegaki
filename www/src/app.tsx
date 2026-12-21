import { Mark } from '@/components/mark';

export default function App() {
  return (
    <main className='flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center'>
      <Mark className='size-10' />
      <h1 className='text-title'>yosegaki</h1>
      <p className='text-body text-muted-foreground'>
        One card that many people write on.
      </p>
    </main>
  );
}
