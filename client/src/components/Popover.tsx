import * as RP from '@radix-ui/react-popover';
import type { ComponentProps, ReactNode } from 'react';
import { cx } from '../lib/cx';
import { usePortalContainer } from '../lib/portal';
import styles from './Popover.module.css';

export interface PopoverProps {
  /** One focusable element that accepts a ref. */
  trigger: ReactNode;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: 'start' | 'center' | 'end';
  'aria-label'?: string;
  className?: string;
  contentProps?: ComponentProps<typeof RP.Content>;
}

/** Esc closes and returns focus to the trigger. Can hold form controls. */
export function Popover({ trigger, children, open, onOpenChange, align = 'start', className, contentProps, 'aria-label': ariaLabel }: PopoverProps) {
  const container = usePortalContainer();
  return (
    <RP.Root open={open} onOpenChange={onOpenChange}>
      <RP.Trigger asChild>{trigger}</RP.Trigger>
      <RP.Portal container={container}>
        <RP.Content
          className={cx(styles.popover, className)}
          align={align}
          sideOffset={4}
          collisionBoundary={container ?? undefined} collisionPadding={8}
          aria-label={ariaLabel}
          {...contentProps}
        >
          {children}
        </RP.Content>
      </RP.Portal>
    </RP.Root>
  );
}
