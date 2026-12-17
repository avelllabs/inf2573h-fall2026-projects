import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/*
 * Buttons (see docs/design-system.md).
 *   primary   solid blue. One per view: the action the screen exists for.
 *   secondary neutral, with a visible edge. Everything else that is a real button.
 *   outline   the same as secondary (kept so older call sites keep working).
 *   ghost     no edge until hover: toolbars, dismissals, low-stakes actions.
 *   link      text only, blue: inline actions inside copy.
 *   danger    neutral with red text; destructive actions are never the loudest thing.
 *   dark      blue in light mode, light blue in dark mode, for use on dark hero surfaces.
 * Shape is 10px, not a pill. No shadows: strength comes from contrast, weight and size.
 * Disabled is neutral grey (not a faded blue that still looks pressable).
 */
const variants = cva(
  'pressable inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] font-semibold whitespace-nowrap select-none cursor-pointer disabled:pointer-events-none disabled:cursor-not-allowed [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary:
          'bg-brand text-brand-fg hover:bg-accent-strong active:bg-accent-strong disabled:bg-surface-2 disabled:text-faint disabled:ring-1 disabled:ring-inset disabled:ring-line-strong dark:hover:brightness-110',
        secondary:
          'border border-line-strong bg-surface text-fg hover:border-field-line hover:bg-surface-2 disabled:border-line disabled:text-faint',
        ghost: 'text-muted hover:bg-surface-2 hover:text-fg disabled:text-faint',
        link: 'text-accent underline-offset-4 hover:underline disabled:text-faint',
        danger:
          'border border-line-strong bg-surface text-danger hover:border-danger/40 hover:bg-danger-soft disabled:text-faint',
      },
      size: {
        sm: 'h-8 gap-1.5 px-3 text-ui',
        md: 'h-10 px-4 text-body',
        lg: 'h-12 px-5 text-body',
        icon: 'h-10 w-10 p-0',
        'icon-sm': 'h-8 w-8 p-0',
      },
    },
    // A text link has no box, whatever size it is given.
    compoundVariants: [{ variant: 'link', className: 'h-auto px-0' }],
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);
export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<'button'> & VariantProps<typeof variants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : 'button';
  return <Comp className={cn(variants({ variant, size, className }))} {...props} />;
}
export const buttonVariants = variants;
