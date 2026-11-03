import { useCallback, useEffect, useRef, useState } from 'react';
import { api, unwrap } from '../api/client';

const PREFERENCE_KEY = 'sidebar';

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
 * Sidebar preferences, saved per user on the server (NV-02, shell.md 4.4) so they follow the
 * user between browsers. localStorage is only a cache so the sidebar doesn't jump on load.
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
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const dirty = useRef(false);
  useEffect(() => setPrefs(read()), [read]);

  // Load the saved copy; a change made before it arrives wins.
  useEffect(() => {
    if (userId === undefined) return undefined;
    let current = true;
    dirty.current = false;
    unwrap(api.GET('/api/v1/me/preferences/{key}', { params: { path: { key: PREFERENCE_KEY } } }))
      .then((saved) => {
        if (!current || dirty.current) return;
        const next = { ...DEFAULTS, ...(saved.value as Partial<SidebarPrefs>) };
        setPrefs(next);
        if (key) localStorage.setItem(key, JSON.stringify(next));
      })
      .catch(() => {});
    return () => { current = false; };
  }, [userId, key]);

  const update = useCallback((change: Partial<SidebarPrefs>) => {
    dirty.current = true;
    setPrefs((currentPrefs) => {
      const next = { ...currentPrefs, ...change };
      if (key) localStorage.setItem(key, JSON.stringify(next));
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        unwrap(api.PUT('/api/v1/me/preferences/{key}', { params: { path: { key: PREFERENCE_KEY } }, body: { value: next as unknown as { [k: string]: unknown } } })).catch(() => {});
      }, 400);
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
