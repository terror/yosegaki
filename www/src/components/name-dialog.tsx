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
  const [color, setColor] = useState<Color>(person.color);
  const [name, setName] = useState(person.name);

  const next = parsePerson({ color, name });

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
      <Input
        aria-label='Name'
        autoComplete='name'
        maxLength={MAX_NAME_LENGTH}
        onChange={(event) => {
          setName(event.target.value);
        }}
        value={name}
      />
      <fieldset className='flex gap-2'>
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
          <DialogTitle>Your name</DialogTitle>
          <DialogDescription>
            Other people see this next to your cursor.
          </DialogDescription>
        </DialogHeader>
        <NameForm onSave={onSave} person={person} />
      </DialogContent>
    </Dialog>
  );
}
