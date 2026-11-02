import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';

/** Time allowed between the keys of a sequence such as G then B (shell.md section 8). */
export const SEQUENCE_TIMEOUT_MS = 1000;

type Handler = (event: KeyboardEvent) => void;
interface Binding {
  keys: string[];
  handler: Handler;
}

const TYPING = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="combobox"], [role="textbox"]';
/** Open overlays that own the keyboard: modals, menus, listboxes and popovers. */
const OVERLAY = '[role="dialog"][aria-modal="true"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-radix-popper-content-wrapper]';

/** True when a page shortcut must not fire (N-KEYS): typing, a modifier, or an open overlay. */
export function shouldIgnore(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return true;
  const target = event.target as Element | null;
  if (target?.closest?.(TYPING)) return true;
  return Boolean(document.querySelector(OVERLAY));
}

interface Registry {
  add: (binding: Binding) => () => void;
}
const ShortcutContext = createContext<Registry | null>(null);

/** Owns the single keydown listener. Bindings are added by screens with useShortcut. */
export function ShortcutProvider({ children }: { children: ReactNode }) {
  const bindings = useRef(new Set<Binding>());
  const registry = useRef<Registry>({
    add: (binding) => {
      bindings.current.add(binding);
      return () => bindings.current.delete(binding);
    },
  });

  useEffect(() => {
    let pressed: string[] = [];
    let last = 0;
    const onKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnore(event) || event.key.length !== 1) return;
      const key = event.key.toLowerCase();
      const now = Date.now();
      pressed = now - last > SEQUENCE_TIMEOUT_MS ? [key] : [...pressed, key].slice(-2);
      last = now;
      for (const candidate of [pressed, [key]]) {
        const match = [...bindings.current].find((b) => b.keys.join(' ') === candidate.join(' '));
        if (match) {
          event.preventDefault();
          pressed = [];
          match.handler(event);
          return;
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  return <ShortcutContext.Provider value={registry.current}>{children}</ShortcutContext.Provider>;
}

/** Binds a key, or a two-key sequence written "g b", while the component is mounted. */
export function useShortcut(keys: string, handler: Handler, enabled = true): void {
  const registry = useContext(ShortcutContext);
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  useEffect(() => {
    if (!registry || !enabled) return undefined;
    return registry.add({ keys: keys.toLowerCase().split(/\s+/), handler: (e) => handlerRef.current(e) });
  }, [registry, keys, enabled]);
}
