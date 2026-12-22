import { AnimalFigure } from '@/components/animal';
import { Avatar } from '@/components/avatar';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { type Animal, animalName, ANIMALS } from '@/lib/animal';
import {
  type Color,
  COLORS,
  MAX_NAME_LENGTH,
  parsePerson,
  type Person,
} from '@/lib/person';
import { personBackgrounds } from '@/lib/person-styles';
import { cn } from '@/lib/utils';
import { useState } from 'react';

function NameForm({
  onSave,
  person,
}: {
  onSave: (person: Person) => void;
  person: Person;
}) {
  const [animal, setAnimal] = useState<Animal>(person.animal);
  const [color, setColor] = useState<Color>(person.color);
  const [name, setName] = useState(person.name);

  const next = parsePerson({ animal, color, name });

  const choose = (option: Animal) => {
    const suffix = animalName(animal);

    if (name.endsWith(suffix)) {
      setName(name.slice(0, -suffix.length) + animalName(option));
    }

    setAnimal(option);
  };

  return (
    <form
      className='grid gap-4'
      onSubmit={(event) => {
        event.preventDefault();

        if (next) {
          onSave(next);
        }
      }}
    >
      <Avatar
        animal={animal}
        className='size-20 justify-self-center motion-safe:animate-arrive'
        color={color}
        key={animal}
        mood='happy'
      />
      <Input
        aria-label='Name'
        autoComplete='name'
        maxLength={MAX_NAME_LENGTH}
        onChange={(event) => {
          setName(event.target.value);
        }}
        value={name}
      />
      <fieldset className='grid grid-cols-6 gap-1'>
        <legend className='sr-only'>Animal</legend>
        {ANIMALS.map((option) => (
          <label
            className='flex h-11 press cursor-pointer items-center justify-center rounded-lg hover:bg-accent has-checked:bg-accent has-focus-visible:ring-2 has-focus-visible:ring-ring'
            key={option}
            title={animalName(option)}
          >
            <input
              aria-label={animalName(option)}
              checked={option === animal}
              className='sr-only'
              name='animal'
              onChange={() => {
                choose(option);
              }}
              type='radio'
              value={option}
            />
            <AnimalFigure
              animal={option}
              className='mt-1 size-8'
              color={color}
            />
          </label>
        ))}
      </fieldset>
      <fieldset className='flex justify-center gap-2'>
        <legend className='sr-only'>Color</legend>
        {COLORS.map((option) => (
          <label
            className={cn(
              'size-8 cursor-pointer rounded-full ring-offset-2 ring-offset-popover has-checked:ring-2 has-checked:ring-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring pointer-coarse:size-10',
              personBackgrounds[option]
            )}
            key={option}
          >
            <input
              aria-label={option}
              checked={option === color}
              className='sr-only'
              name='color'
              onChange={() => {
                setColor(option);
              }}
              type='radio'
              value={option}
            />
          </label>
        ))}
      </fieldset>
      <DialogFooter>
        <Button disabled={!next} type='submit'>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

export function NameDialog({
  onOpenChange,
  onSave,
  open,
  person,
}: {
  onOpenChange: (open: boolean) => void;
  onSave: (person: Person) => void;
  open: boolean;
  person: Person;
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className='shadow-popover ring-0'>
        <DialogHeader>
          <DialogTitle>This is you</DialogTitle>
          <DialogDescription>
            Other people see you on your cursor and beside your comments.
          </DialogDescription>
        </DialogHeader>
        <NameForm onSave={onSave} person={person} />
      </DialogContent>
    </Dialog>
  );
}
