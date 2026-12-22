import { AnimalFigure } from '@/components/animal';
import { Button } from '@/components/ui/button';
import type { Animal } from '@/lib/animal';
import type { Person } from '@/lib/person';
import type { Greeting } from '@/lib/waves';

const BIRDS: ReadonlySet<Animal> = new Set([
  'crane',
  'heron',
  'owl',
  'robin',
  'wren',
]);

function describe(greeting: Greeting | undefined, resting: boolean): string {
  switch (greeting?.stage) {
    case 'met':
      return 'High five';
    case 'received':
      return 'Waved at you';
    case 'sent':
      return resting ? 'Dozing. Your wave will wait.' : 'You waved';
    default:
      return resting ? 'Dozing' : 'Here now';
  }
}

function Paw({
  person: { animal, color },
  side,
}: {
  person: Person;
  side: 'left' | 'right';
}) {
  return (
    <svg
      className='animal'
      data-part='paw'
      data-person={color}
      data-side={side}
      viewBox='0 0 36 66'
    >
      {BIRDS.has(animal) ? (
        <>
          <path
            className='a-fur'
            d='M9 90V66C4 50 2.5 30 6 17 7.2 11.5 11.8 11 13.2 15 13.5 7.5 20.5 6.5 21.8 13 24.2 9.5 29.5 11.5 30 17.5 33 32 32 50 27 66V90Z'
          />
          <path
            className='a-detail'
            d='M13.2 15c0.4 4 .4 7-.2 11M21.8 13c0.6 4 .8 8 .4 12M12.5 36l3 3 3-3M18 45l3 3 3-3'
            strokeWidth='2.2'
          />
        </>
      ) : (
        <>
          <path
            className='a-fur'
            d='M10 90 9 31C4 28 3 20.5 4.2 14.5 5.2 9.3 10.5 8.5 12.3 12 13 6 23 6 23.7 12 25.5 8.5 30.8 9.3 31.8 14.5 33 20.5 32 28 27 31L26 90Z'
          />
          <g className='a-light'>
            <ellipse cx='18' cy='24' rx='6.5' ry='4.8' />
            <ellipse cx='9.7' cy='16' rx='2.5' ry='3' />
            <ellipse cx='18' cy='13' rx='2.7' ry='3.2' />
            <ellipse cx='26.3' cy='16' rx='2.5' ry='3' />
          </g>
        </>
      )}
    </svg>
  );
}

export function PersonCard({
  compact,
  followed,
  greeting,
  onFollow,
  onWave,
  person,
  resting,
  self,
}: {
  compact: boolean;
  followed: boolean;
  greeting: Greeting | undefined;
  onFollow: () => void;
  onWave: () => void;
  person: Person;
  resting: boolean;
  self: Person | undefined;
}) {
  const met = greeting?.stage === 'met';

  const received = greeting?.stage === 'received';

  const dozing = resting && !met && !received;

  return (
    <>
      <div
        aria-hidden
        className='greeting relative h-31 overflow-hidden rounded-lg bg-muted'
        data-stage={greeting?.stage}
        key={greeting?.id}
      >
        <AnimalFigure
          animal={person.animal}
          className='absolute -bottom-1.5 left-1 size-24'
          color={person.color}
          mood={(met && 'happy') || (dozing ? 'dozing' : 'awake')}
          style={{ '--look-x': 0.9 }}
        />
        {self && (
          <>
            <AnimalFigure
              animal={self.animal}
              className='absolute right-1 -bottom-1.5 size-24'
              color={self.color}
              mood={met ? 'happy' : 'awake'}
              style={{ '--look-x': -0.9 }}
            />
            <Paw person={person} side='left' />
            <Paw person={self} side='right' />
            <svg data-part='burst' viewBox='0 0 60 50'>
              <path d='M8 38 1 40M16 14 11 7M37 9 39 1M23 9 21 1M44 14 49 7M52 38 59 40' />
            </svg>
          </>
        )}
      </div>
      <div className='flex items-center gap-3 px-1'>
        <div className='min-w-0 flex-1'>
          <div className='truncate font-medium'>{person.name}</div>
          <output className='block text-caption text-muted-foreground'>
            {describe(greeting, resting)}
          </output>
        </div>
        {compact && received && (
          <Button className='pointer-coarse:min-h-11' onClick={onWave}>
            Wave back
          </Button>
        )}
      </div>
      {!compact && (
        <div className='grid auto-cols-fr grid-flow-col gap-2'>
          {self && (
            <Button className='pointer-coarse:min-h-11' onClick={onWave}>
              {received ? 'Wave back' : 'Wave'}
            </Button>
          )}
          <Button
            aria-pressed={followed}
            className='pointer-coarse:min-h-11'
            onClick={onFollow}
            variant='outline'
          >
            {followed ? 'Stop following' : 'Follow'}
          </Button>
        </div>
      )}
    </>
  );
}
