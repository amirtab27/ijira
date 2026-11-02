import { createContext, useCallback, useContext, useRef, type RefObject } from 'react';

/**
 * Where overlays opened inside a modal must portal. A modal marks everything outside itself
 * aria-hidden, so a listbox portalled to the body would be hidden from screen readers.
 */
const PortalContainerContext = createContext<HTMLElement | null>(null);
export const PortalContainerProvider = PortalContainerContext.Provider;
export function usePortalContainer(): HTMLElement | undefined {
  return useContext(PortalContainerContext) ?? undefined;
}

/**
 * Returns focus when a dialog built without a Radix trigger closes. Remembers what had focus at
 * the moment it opened; pass `explicit` when that won't survive, as when a menu item opened it.
 */
export function useReturnFocus(open: boolean, explicit?: RefObject<HTMLElement>) {
  const remembered = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current) remembered.current = document.activeElement as HTMLElement | null;
  wasOpen.current = open;
  return useCallback((event: Event) => {
    const target = explicit?.current ?? remembered.current;
    if (target?.isConnected) {
      event.preventDefault();
      target.focus();
    }
  }, [explicit]);
}
