import * as RT from '@radix-ui/react-tooltip';
import type { ReactNode } from 'react';
import styles from './Tooltip.module.css';

export interface TooltipProps {
  content: ReactNode;
  /** One focusable element that accepts a ref. */
  children: ReactNode;
  side?: 'top' | 'right' | 'bottom' | 'left';
}

/** Shows after 300 ms hover, at once on focus; Esc dismisses; stays while hovered (WCAG 1.4.13). */
export function Tooltip({ content, children, side = 'top' }: TooltipProps) {
  return (
    <RT.Provider delayDuration={300}>
      <RT.Root>
        <RT.Trigger asChild>{children}</RT.Trigger>
        <RT.Portal>
          <RT.Content className={styles.tooltip} side={side} sideOffset={4} collisionPadding={8}>
            {content}
          </RT.Content>
        </RT.Portal>
      </RT.Root>
    </RT.Provider>
  );
}
