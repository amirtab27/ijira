import { useQuery } from '@tanstack/react-query';
import { SearchX, SquareKanban } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, unwrap, type ApiSchemas } from '../api/client';
import { useShortcut } from '../app/shortcuts';
import { Avatar, Button, Lozenge, Spinner } from '../components';
import { t } from '../i18n';
import { useDebounced } from '../lib/useDebounced';
import { SpaceIcon, WorkTypeTile, type SpaceIconKey } from '../pages/spaces/shared';
import { boardUrl } from '../pages/board/data';
import { itemUrl } from '../pages/workItem/data';
import styles from './Shell.module.css';

type Hit =
  | { id: string; group: string; kind: 'item'; key: string; summary: string; space: string; status?: ApiSchemas['ItemStatusDto']; type: ApiSchemas['ItemWorkTypeDto']; jump?: boolean; to: string }
  | { id: string; group: string; kind: 'space'; name: string; key: string; icon: string; to: string }
  | { id: string; group: string; kind: 'board'; name: string; space: string; to: string }
  | { id: string; group: string; kind: 'person'; person: ApiSchemas['PersonHitDto'] };
const LOZENGE = { todo: 'todo', in_progress: 'inProgress', done: 'done' } as const;

/** Global search (SE-01): `/` focuses it; combobox over grouped results; people open a profile card (P-45). */
export function SearchField() {
  const navigate = useNavigate();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [card, setCard] = useState<ApiSchemas['PersonHitDto'] | null>(null);
  const query = useDebounced(text.trim(), 200);
  useShortcut('/', (e) => { e.preventDefault(); input.current?.focus(); });

  const recent = useQuery({
    queryKey: ['search', 'recent'], enabled: open && !text.trim(), staleTime: 0,
    queryFn: async () => {
      const [items, boards, spaces] = await Promise.all([
        unwrap(api.GET('/api/v1/me/recent-items', { params: { query: { limit: 8 } } })),
        unwrap(api.GET('/api/v1/me/recent-boards')),
        unwrap(api.GET('/api/v1/me/recent-spaces')),
      ]);
      return { items: items.items, boards: boards.items, spaces: spaces.items };
    },
    retry: false,
  });
  const results = useQuery({ queryKey: ['search', query], enabled: open && Boolean(query), queryFn: () => unwrap(api.GET('/api/v1/search', { params: { query: { q: query } } })), retry: false, placeholderData: (p) => p });

  const hits: Hit[] = useMemo(() => {
    const out: Hit[] = [];
    if (!text.trim()) {
      recent.data?.items.slice(0, 8).forEach((i) => out.push({ id: `ri-${i.key}`, group: t('search.recentItems'), kind: 'item', key: i.key, summary: i.summary, space: i.spaceName, status: i.status, type: i.workType, to: itemUrl(i.key) }));
      recent.data?.boards.slice(0, 4).forEach((b) => out.push({ id: `rb-${b.id}`, group: t('search.recentBoards'), kind: 'board', name: b.name, space: b.spaceName, to: boardUrl(b.spaceKey, b.id) }));
      recent.data?.spaces.slice(0, 4).forEach((s) => out.push({ id: `rs-${s.id}`, group: t('search.recentSpaces'), kind: 'space', name: s.name, key: s.key, icon: s.icon, to: `/spaces/${s.key}` }));
      return out;
    }
    const r = results.data;
    if (!r) return out;
    if (r.keyJump) out.push({ id: 'jump', group: '', kind: 'item', key: r.keyJump.key, summary: r.keyJump.summary, space: r.keyJump.spaceName, type: r.keyJump.workType, jump: true, to: itemUrl(r.keyJump.key) });
    r.items.forEach((i) => out.push({ id: `i-${i.key}`, group: t('search.items'), kind: 'item', key: i.key, summary: i.summary, space: i.spaceName, status: i.status, type: i.workType, to: itemUrl(i.key) }));
    r.spaces.forEach((s) => out.push({ id: `s-${s.id}`, group: t('search.spaces'), kind: 'space', name: s.name, key: s.key, icon: s.icon, to: `/spaces/${s.key}` }));
    r.boards.forEach((b) => out.push({ id: `b-${b.id}`, group: t('search.boards'), kind: 'board', name: b.name, space: b.spaceName, to: boardUrl(b.spaceKey, b.id) }));
    r.people.forEach((p) => out.push({ id: `p-${p.id}`, group: t('search.people'), kind: 'person', person: p }));
    return out;
  }, [text, recent.data, results.data]);

  useEffect(() => { setActive(-1); setCard(null); }, [hits.length, text]);
  const [pendingEnter, setPendingEnter] = useState<string | null>(null);
  const finishEnter = (data: ApiSchemas['SearchResultDto'] | undefined) => {
    setPendingEnter(null);
    const typed = text.trim();
    if (data?.keyJump) { setOpen(false); input.current?.blur(); navigate(itemUrl(data.keyJump.key)); }
    else if (typed) { setOpen(false); navigate(`/search?mode=basic&text=${encodeURIComponent(typed)}`); }
  };
  useEffect(() => {
    if (pendingEnter && pendingEnter === query && results.isSuccess && !results.isFetching) finishEnter(results.data);
    if (pendingEnter && pendingEnter !== text.trim()) setPendingEnter(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingEnter, query, results.isSuccess, results.isFetching, results.data, text]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const go = (hit: Hit) => {
    if (hit.kind === 'person') { setCard(hit.person); return; }
    setOpen(false);
    input.current?.blur();
    navigate(hit.to);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(hits.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Escape') { e.preventDefault(); if (open) setOpen(false); else setText(''); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (active >= 0 && hits[active]) go(hits[active]);
      else if (text.trim()) {
        const ready = query === text.trim() && results.isSuccess && !results.isFetching;
        // Typed fast (DEF-007): wait for this text's results, then jump or open the search page.
        if (ready) finishEnter(results.data); else setPendingEnter(text.trim());
      }
    }
  };

  const busy = (results.isFetching && Boolean(query)) || recent.isFetching;
  const grouped: Array<{ group: string; rows: Array<{ hit: Hit; index: number }> }> = [];
  hits.forEach((hit, index) => {
    const g = grouped.find((x) => x.group === hit.group);
    if (g) g.rows.push({ hit, index }); else grouped.push({ group: hit.group, rows: [{ hit, index }] });
  });
  const showEmpty = open && text.trim() && results.isSuccess && hits.length === 0;
  const nothingRecent = open && !text.trim() && recent.isSuccess && hits.length === 0;

  const row = (hit: Hit): ReactNode => {
    switch (hit.kind) {
      case 'item': return (<><WorkTypeTile icon={hit.type.icon as never} color={hit.type.color as never} label={hit.type.name} />{hit.jump ? <strong>{t('search.goTo', { key: hit.key })}</strong> : <span>{hit.key}</span>}<span className={styles.searchGrow}>{hit.summary}</span><span className={styles.searchMeta}>{hit.space}</span>{hit.status && <Lozenge category={LOZENGE[hit.status.category]}>{hit.status.name}</Lozenge>}</>);
      case 'space': return (<><SpaceIcon icon={hit.icon as SpaceIconKey} /><span className={styles.searchGrow}>{hit.name}</span><span className={styles.searchMeta}>{hit.key}</span></>);
      case 'board': return (<><SquareKanban size={16} aria-hidden="true" /><span className={styles.searchGrow}>{hit.name}</span><span className={styles.searchMeta}>{hit.space}</span></>);
      default: return (<><Avatar user={{ id: String(hit.person.id), name: hit.person.displayName, avatarUrl: hit.person.avatarUrl, initials: hit.person.initials }} size="small" showTooltip={false} /><span className={styles.searchGrow}>{hit.person.displayName}</span><span className={styles.searchMeta}>{hit.person.email}</span></>);
    }
  };
  return (
    <div ref={box} className={styles.searchBox}>
      <input
        ref={input} id={id} type="text" role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list" aria-label={t('search.label')} placeholder={t('search.placeholder')} className={styles.searchInput}
        aria-activedescendant={active >= 0 && hits[active] ? `${id}-${hits[active].id}` : undefined} autoComplete="off"
        value={text} onChange={(e) => { setText(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKeyDown}
      />
      {busy && <span className={styles.searchSpinner}><Spinner size={16} /></span>}
      {open && (
        <div className={styles.searchPopover}>
          <div id={`${id}-list`} role="listbox" aria-label={t('search.results')}>
            {grouped.map((g) => (
              <div key={g.group || 'jump'} role="group" aria-label={g.group || undefined}>
                {g.group && <div className={styles.searchGroup}>{g.group}</div>}
                {g.rows.map(({ hit, index }) => (
                  <div key={hit.id} id={`${id}-${hit.id}`} role="option" aria-selected={index === active} className={`${styles.searchRow} ${index === active ? styles.searchActive : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={() => go(hit)}>{row(hit)}</div>
                ))}
              </div>
            ))}
          </div>
          {card && (
            <div role="dialog" aria-label={t('search.profile', { name: card.displayName })} className={styles.searchCard}>
              <Avatar user={{ id: String(card.id), name: card.displayName, avatarUrl: card.avatarUrl, initials: card.initials }} size="medium" showTooltip={false} />
              <strong>{card.displayName}</strong>
              <div>{card.email}</div>
              <div className={styles.searchMeta}>{t('search.timeZone')}: {card.timeZone}</div>
              <Button size="compact" variant="subtle" onClick={() => setCard(null)}>{t('search.closeCard')}</Button>
            </div>
          )}
          {nothingRecent && <p className={styles.searchEmpty}>{t('search.hint')}</p>}
          {showEmpty && <p className={styles.searchEmpty}><SearchX size={16} aria-hidden="true" /> {t('search.noResults', { query: text.trim() })}</p>}
          {results.isError && <p className={styles.searchEmpty}>{t('search.error')} <Button size="compact" onClick={() => void results.refetch()}>{t('common.retry')}</Button></p>}
          <div role="status" className="sr-only">{hits.length > 0 && text.trim() ? t('search.count', { count: hits.length }) : ''}</div>
        </div>
      )}
    </div>
  );
}
