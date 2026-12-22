import { Avatar } from '@/components/avatar';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { useSettings } from '@/hooks/use-settings';
import { useTheme } from '@/hooks/use-theme';
import { glide } from '@/lib/motion';
import { loadPerson } from '@/lib/person';
import { settings, TEXT_SIZES, TYPEFACES } from '@/lib/settings';
import { setTheme } from '@/lib/theme';
import * as m from 'motion/react-m';
import { type ReactNode, useId, useState } from 'react';

const ROW = 'flex min-h-9 items-center justify-between gap-4';

const THEMES = ['system', 'light', 'dark'] as const;

const MOVEMENTS = ['system', 'less'] as const;

function Choice<T extends string>({
  label,
  onChange,
  options,
  value,
}: {
  label: string;
  onChange: (value: T) => void;
  options: readonly T[];
  value: T;
}) {
  const id = useId();

  return (
    <fieldset className={ROW}>
      <legend className='sr-only'>{label}</legend>
      <span aria-hidden>{label}</span>
      <div className='flex rounded-lg bg-muted p-0.5 dark:bg-background'>
        {options.map((option) => (
          <label
            className='relative flex h-7.5 cursor-pointer items-center rounded-md px-2.5 text-muted-foreground capitalize transition-colors hover:text-foreground has-checked:text-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring pointer-coarse:h-10'
            key={option}
          >
            <input
              checked={option === value}
              className='sr-only'
              name={id}
              onChange={() => {
                onChange(option);
              }}
              type='radio'
              value={option}
            />
            {option === value && (
              <m.span
                className='absolute inset-0 rounded-md bg-background shadow-xs ring-1 ring-foreground/10 dark:bg-accent'
                layoutId={id}
                transition={glide}
              />
            )}
            <span className='relative'>{option}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Toggle({
  children,
  label,
  onChange,
  value,
}: {
  children: ReactNode;
  label: string;
  onChange: (value: boolean) => void;
  value: boolean;
}) {
  const id = useId();

  return (
    <div className={ROW}>
      <div>
        <label className='cursor-pointer' htmlFor={id}>
          {label}
        </label>
        <p className='text-caption text-muted-foreground' id={`${id}-hint`}>
          {children}
        </p>
      </div>
      <Switch
        aria-describedby={`${id}-hint`}
        checked={value}
        id={id}
        onCheckedChange={onChange}
      />
    </div>
  );
}

function Person({ onRename }: { onRename: () => void }) {
  const [person] = useState(loadPerson);

  return (
    <div className={ROW}>
      <div className='flex min-w-0 items-center gap-2.5'>
        <Avatar {...person} className='size-9' />
        <span className='truncate font-medium'>{person.name}</span>
      </div>
      <Button
        className='pointer-coarse:h-11'
        onClick={onRename}
        variant='outline'
      >
        Change
      </Button>
    </div>
  );
}

export function SettingsDialog({
  onOpenChange,
  onRename,
  open,
}: {
  onOpenChange: (open: boolean) => void;
  onRename?: () => void;
  open: boolean;
}) {
  const { chosen } = useTheme();

  const { spelling, still, textSize, typeface, waves } = useSettings();

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className='max-h-[85dvh] overflow-y-auto shadow-popover ring-0 sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>
            Saved on this device. Nobody else’s view changes.
          </DialogDescription>
        </DialogHeader>
        <div className='grid gap-3'>
          {onRename && <Person onRename={onRename} />}
          <Choice
            label='Theme'
            onChange={(theme) => {
              setTheme(theme === 'system' ? undefined : theme);
            }}
            options={THEMES}
            value={chosen ?? 'system'}
          />
          <Choice
            label='Text size'
            onChange={(textSize) => {
              settings.change({ textSize });
            }}
            options={TEXT_SIZES}
            value={textSize}
          />
          <Choice
            label='Typeface'
            onChange={(typeface) => {
              settings.change({ typeface });
            }}
            options={TYPEFACES}
            value={typeface}
          />
          <Choice
            label='Movement'
            onChange={(movement) => {
              settings.change({ still: movement === 'less' });
            }}
            options={MOVEMENTS}
            value={still ? 'less' : 'system'}
          />
          <Toggle
            label='Check spelling'
            onChange={(spelling) => {
              settings.change({ spelling });
            }}
            value={spelling}
          >
            Underline words your browser doesn’t know.
          </Toggle>
          <Toggle
            label='Waves'
            onChange={(waves) => {
              settings.change({ waves });
            }}
            value={waves}
          >
            Let people in a document wave to you.
          </Toggle>
        </div>
      </DialogContent>
    </Dialog>
  );
}
