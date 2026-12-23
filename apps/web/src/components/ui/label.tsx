import { forwardRef, type LabelHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

/** Etiqueta de campo, estilo shadcn/ui. */
export const Label = forwardRef<HTMLLabelElement, LabelHTMLAttributes<HTMLLabelElement>>(
  function Label({ className, ...props }, ref) {
    return (
      <label
        ref={ref}
        className={cn('text-sm leading-none font-medium', className)}
        {...props}
      />
    );
  },
);
