import { cva } from 'class-variance-authority';

/** The Button's class variants, kept apart from the component so the component file exports only components. */
export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-90 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground shadow hover:bg-primary/90',
        destructive: 'bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90',
        outline:
          'border border-input border-solid bg-background shadow-sm hover:bg-accent hover:text-accent-foreground',
        secondary: 'bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/80',
        ghost: 'hover:brightness-110',
        popover: 'bg-popover border-none rounded-none justify-start hover:brightness-110',
        link: 'text-primary underline-offset-4 hover:underline',
        'gradient-primary':
          'bg-gradient-to-r from-green-500 via-teal-500 to-blue-500 text-primary-foreground shadow hover:bg-primary/90 border-input',
      },
      size: {
        default: 'rounded-md h-9 px-4 py-2',
        xs: 'h-6 rounded-sm px-3 text-xxs',
        sm: 'h-8 rounded-sm px-3 text-xs',
        lg: 'h-10 rounded-md px-8 text-lg',
        icon: 'rounded-sm size-9 min-w-9',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);
