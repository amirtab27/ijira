import * as RT from '@radix-ui/react-tooltip';
import { forwardRef, type HTMLAttributes, type ReactNode } from 'react';
import styles from './Tooltip.module.css';

export interface TooltipProps {
  content: ReactNode;
  /** One focusable element that accepts a ref. */
  children: ReactNode;
  side?: 'top' | 'right' | 'bottom' | 'left';
}

/** Shows after 300 ms hover, at once on focus; Esc dismisses; stays while hovered (WCAG 1.4.13). */
export const Tooltip = forwardRef<HTMLElement, TooltipProps & Omit<HTMLAttributes<HTMLElement>, 'content' | 'children'>>(function Tooltip({ content, children, side = 'top', ...slotProps }, ref) {
  // A parent trigger (Popover, DropdownMenu) may wrap this in `asChild`: its ref and props go to the real element.
  return (
    <RT.Provider delayDuration={300}>
      <RT.Root>
        <RT.Trigger asChild ref={ref as never} {...slotProps}>{children}</RT.Trigger>
        <RT.Portal>
          <RT.Content className={styles.tooltip} side={side} sideOffset={4} collisionPadding={8}>
            {content}
          </RT.Content>
        </RT.Portal>
      </RT.Root>
    </RT.Provider>
  );
});
