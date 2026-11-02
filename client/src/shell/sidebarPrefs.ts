import { useCallback, useEffect, useState } from 'react';

export interface SidebarPrefs {
  width: number;
  collapsed: boolean;
  /** Optional items the user unticked in Customize sidebar. */
  hidden: string[];
  /** Keys of spaces expanded in the tree. */
  expanded: string[];
}

/** layout.sidebarWidth, Min and Max tokens, as numbers for resizing. */
export const SIDEBAR_WIDTH = { default: 240, min: 180, max: 400 };
const DEFAULTS: SidebarPrefs = { width: SIDEBAR_WIDTH.default, collapsed: false, hidden: [], expanded: [] };

/**
 * Sidebar preferences. shell.md section 4.4 keeps them on the server per user; that endpoint
 * isn't in the contract yet (shell.md section 9), so they live in this browser, per user, for now.
 */
export function useSidebarPrefs(userId: number | undefined) {
  const key = userId === undefined ? null : `ijira.sidebar.${userId}`;
  const read = useCallback((): SidebarPrefs => {
    if (!key) return DEFAULTS;
    try {
      return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<SidebarPrefs>) };
    } catch {
      return DEFAULTS;
    }
  }, [key]);
  const [prefs, setPrefs] = useState(read);
  useEffect(() => setPrefs(read()), [read]);
  const update = useCallback((change: Partial<SidebarPrefs>) => {
    setPrefs((current) => {
      const next = { ...current, ...change };
      if (key) localStorage.setItem(key, JSON.stringify(next));
      return next;
    });
  }, [key]);
  return [prefs, update] as const;
}

/** Tablet range (768 to 1023 px): the sidebar starts collapsed and expands as an overlay. */
export function useIsTablet(): boolean {
  const query = '(max-width: 1023px)';
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const onChange = () => setMatch(list.matches);
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, []);
  return match;
}
