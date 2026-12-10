import * as React from 'react';

import { Slot } from '@radix-ui/react-slot';
import { type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/tw';

import LoadingDots from '../LoadingDots';
import { buttonVariants } from './button-variants';

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  isLoading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, isLoading, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';

    if (isLoading) {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { children, disabled, ...otherProps } = props;
      return (
        <Comp
          disabled
          className={cn(buttonVariants({ variant, size, className }))}
          ref={ref}
          {...otherProps}
        >
          <LoadingDots />
        </Comp>
      );
    }

    return (
      <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  }
);
Button.displayName = 'Button';

export { Button };
