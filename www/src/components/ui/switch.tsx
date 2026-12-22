import { cn } from '@/lib/utils';
import { Switch as SwitchPrimitive } from '@base-ui/react/switch';

function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot='switch'
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full bg-input p-0.5 transition-colors duration-200 outline-none after:absolute after:-inset-x-2 after:-inset-y-3 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover data-checked:bg-primary',
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot='switch-thumb'
        className='size-4 rounded-full bg-background transition-transform duration-300 ease-snappy motion-reduce:transition-none data-checked:translate-x-4'
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
