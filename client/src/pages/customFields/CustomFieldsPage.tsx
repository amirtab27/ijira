import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DragEndEvent } from '@dnd-kit/core';
import { ArrowDown, ArrowUp, GripVertical, MoreHorizontal, SlidersHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { useMe, usePageTitle } from '../../app/session';
import {
  Button, ConfirmDialog, DragDrop, DragHandleItem, DropdownMenu, DropZone, EmptyState, MessageBanner, Modal, MultiSelect, Select, SidePanel, Table, Tag, TextField, Tooltip, useToast, type SelectOption, type TableColumn,
} from '../../components';
import { t } from '../../i18n';
import { useDebounced } from '../../lib/useDebounced';
import { PageState } from '../../shell/PageState';
import { useSpaceMeta } from '../workItem/data';
import { CustomControl, FIELD_TYPES, ValueDisplay, isEmptyValue, isSelectType, typeLabel, type CustomFieldType } from './values';
import styles from './customFields.module.css';

type Field = ApiSchemas['CustomFieldDto'];
type Context = ApiSchemas['ContextDto'];
const PAGE_SIZE = 100;
const asShape = (f: Field) => ({ fieldId: f.id, name: f.name, type: f.type, description: f.description, options: f.options });

/** /settings/custom-fields (WI-03): definitions, options, contexts. Site admins only. */
export function CustomFieldsPage() {
  usePageTitle(t('customFields.page'));
  const toast = useToast();
  const me = useMe().data;
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const urlSearch = params.get('q') ?? '';
  const type = FIELD_TYPES.find((x) => x === params.get('type')) ?? null;
  const [text, setText] = useState(urlSearch);
  const search = useDebounced(text, 300).trim();
  const [editing, setEditing] = useState<Field | 'new' | null>(null);
  const [contextsFor, setContextsFor] = useState<Field | null>(null);
  const [deleting, setDeleting] = useState<Field | null>(null);

  const setParam = (changes: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) { if (v) p.set(k, v); else p.delete(k); }
    setParams(p, { replace: true });
  };
  useEffect(() => {
    if (search !== urlSearch) setParam({ q: search || null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const query = useInfiniteQuery({
    queryKey: ['custom-fields', { q: urlSearch, type }],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => unwrap(api.GET('/api/v1/custom-fields', { params: { query: { cursor: pageParam, limit: PAGE_SIZE, search: urlSearch || undefined, type: type ?? undefined } } })),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: false,
  });
  if ((me && me.siteRole !== 'admin') || (query.error instanceof ApiError && query.error.status === 403)) return <PageState kind="denied" site />;
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  const refresh = () => { void queryClient.invalidateQueries({ queryKey: ['custom-fields'] }); void queryClient.invalidateQueries({ queryKey: ['iql', 'metadata'] }); };
  const typeOptions = FIELD_TYPES.map((x) => ({ value: x, label: typeLabel(x) }));
  const filtered = Boolean(urlSearch || type);
  const clear = () => { setText(''); setParams(new URLSearchParams(), { replace: true }); };

  const columns: TableColumn<Field>[] = [
    { id: 'name', header: t('customFields.colName'), render: (r) => <span className={styles.strong}>{r.name}</span> },
    { id: 'type', header: t('customFields.colType'), width: '180px', render: (r) => typeLabel(r.type) },
    {
      id: 'used', header: t('customFields.colUsed'), width: '140px',
      render: (r) => (r.spaceKeys.length === 0
        ? <span className={styles.subtle}>{t('customFields.notUsed')}</span>
        : <Tooltip content={r.spaceKeys.join(', ')}><span>{t('customFields.usedIn', { count: r.spaceKeys.length })}</span></Tooltip>),
    },
    { id: 'items', header: t('customFields.colItems'), width: '120px', className: styles.hideNarrow, render: (r) => r.itemCount },
    {
      id: 'actions', header: t('customFields.colActions'), width: '48px',
      render: (r) => (
        <DropdownMenu
          align="end"
          items={[
            { id: 'edit', label: t('customFields.edit'), onSelect: () => setEditing(r) },
            { id: 'contexts', label: t('customFields.contexts'), onSelect: () => setContextsFor(r) },
            ...(isSelectType(r.type) ? [{ id: 'options', label: t('customFields.options'), onSelect: () => setEditing(r) }] : []),
            { id: 'delete', label: t('customFields.delete'), destructive: true, onSelect: () => setDeleting(r) },
          ]}
          trigger={<Button variant="icon" size="compact" label={t('customFields.menuLabel', { name: r.name })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />}
        />
      ),
    },
  ];

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 tabIndex={-1} className={styles.title}>{t('customFields.title')}</h1>
        <Button variant="primary" onClick={() => setEditing('new')}>{t('customFields.create')}</Button>
      </div>
      <p className={styles.sentence}>{t('customFields.intro')}</p>
      <div className={styles.toolbar}>
        <TextField variant="search" hideLabel label={t('customFields.search')} placeholder={t('customFields.search')} className={styles.search} value={text} onValueChange={setText} />
        <Select
          hideLabel label={t('customFields.typeFilter')} placeholder={t('customFields.allTypes')} className={styles.filter} clearable
          options={typeOptions} value={typeOptions.find((o) => o.value === type) ?? null} onChange={(o) => setParam({ type: o?.value ?? null })}
        />
      </div>
      <div className={styles.table}>
        <Table
          aria-label={t('customFields.tableLabel')} columns={columns} rows={rows} getRowId={(r) => String(r.id)} getRowLabel={(r) => r.name}
          loading={query.isPending} skeletonRows={8} error={query.isError} errorMessage={t('customFields.loadFailed')} onRetry={() => void query.refetch()}
          empty={filtered
            ? <EmptyState variant="compact" icon={SlidersHorizontal} title={t('customFields.noMatchesTitle')} action={<Button onClick={clear}>{t('common.clearFilters')}</Button>} />
            : <EmptyState variant="compact" icon={SlidersHorizontal} title={t('customFields.emptyTitle')} description={t('customFields.emptyBody')} action={<Button variant="primary" onClick={() => setEditing('new')}>{t('customFields.create')}</Button>} />}
        />
      </div>
      {query.hasNextPage && <Button className={styles.search} loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{t('customFields.loadMore')}</Button>}
      {editing && <FieldDialog field={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={refresh} />}
      {contextsFor && <ContextsPanel field={contextsFor} onClose={() => { setContextsFor(null); refresh(); }} />}
      {deleting && <DeleteFieldDialog field={deleting} onClose={() => setDeleting(null)} onDone={(name) => { refresh(); toast.show({ type: 'success', message: t('customFields.deleted', { name }) }); }} />}
    </div>
  );
}

interface OptionDraft { key: number; id?: number; name: string; disabled: boolean; itemCount: number }
let draftKey = 0;
const newDraft = (name = ''): OptionDraft => ({ key: ++draftKey, name, disabled: false, itemCount: 0 });

/** Create or edit (custom-fields.md 2.2 and 2.3). The type is fixed once created. */
function FieldDialog({ field, onClose, onSaved }: { field: Field | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(field?.name ?? '');
  const [type, setType] = useState<CustomFieldType | null>(field?.type ?? null);
  const [description, setDescription] = useState(field?.description ?? '');
  const [options, setOptions] = useState<OptionDraft[]>(() => (field ? field.options.map((o) => ({ key: ++draftKey, id: o.id, name: o.name, disabled: o.disabled, itemCount: o.itemCount })) : [newDraft()]));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [optionErrors, setOptionErrors] = useState<Record<number, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const focusKey = useRef<number | null>(null);
  useEffect(() => {
    if (focusKey.current !== null) { document.getElementById(`option-${focusKey.current}`)?.focus(); focusKey.current = null; }
  }, [options.length]);

  const typeOptions = FIELD_TYPES.map((x) => ({ value: x, label: typeLabel(x) }));
  const hasOptions = type !== null && isSelectType(type);
  const setOption = (key: number, change: Partial<OptionDraft>) => setOptions((list) => list.map((o) => (o.key === key ? { ...o, ...change } : o)));
  const move = (i: number, d: number) => setOptions((list) => { const n = [...list]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); return n; });
  const onDragEnd = (e: DragEndEvent) => {
    const from = options.findIndex((o) => `opt:${o.key}` === String(e.active.id));
    const to = e.over ? options.findIndex((o) => `opt:${o.key}` === String(e.over?.id)) : -1;
    if (from >= 0 && to >= 0 && from !== to) move(from, to - from);
  };
  const describeOption = (id: string | number) => options.find((o) => `opt:${o.key}` === String(id))?.name || t('customFields.optionN', { n: options.findIndex((o) => `opt:${o.key}` === String(id)) + 1 });
  const addAfter = (i: number, names: string[] = ['']) => {
    const added = names.map((n) => newDraft(n));
    focusKey.current = added[added.length - 1].key;
    setOptions((list) => [...list.slice(0, i + 1), ...added, ...list.slice(i + 1)]);
  };

  const submit = async () => {
    setFailure(null);
    const found: Record<string, string> = {};
    if (!name.trim()) found.name = t('customFields.nameRequired');
    if (!type) found.type = t('customFields.typeRequired');
    const oerr: Record<number, string> = {};
    if (hasOptions) {
      const seen = new Set<string>();
      for (const o of options) {
        const n = o.name.trim().toLowerCase();
        if (!n) oerr[o.key] = t('customFields.optionRequired');
        else if (seen.has(n)) oerr[o.key] = t('customFields.optionExists');
        seen.add(n);
      }
      if (options.length === 0) found.options = t('customFields.optionsRequired');
    }
    setErrors(found);
    setOptionErrors(oerr);
    if (Object.keys(found).length || Object.keys(oerr).length || !type) return;
    setSubmitting(true);
    try {
      if (field) {
        await unwrap(api.PATCH('/api/v1/custom-fields/{id}', {
          params: { path: { id: field.id } },
          body: { name: name.trim(), description: description.trim() || null, ...(hasOptions ? { options: options.map((o) => ({ ...(o.id !== undefined ? { id: o.id } : {}), name: o.name.trim(), disabled: o.disabled })) } : {}) },
        }));
        toast.show({ type: 'success', message: t('customFields.saved', { name: name.trim() }) });
      } else {
        await unwrap(api.POST('/api/v1/custom-fields', { body: { name: name.trim(), type, description: description.trim() || null, ...(hasOptions ? { options: options.map((o) => o.name.trim()) } : {}) } }));
        toast.show({ type: 'success', message: t('customFields.created', { name: name.trim() }) });
      }
      onSaved();
      onClose();
    } catch (e) {
      setSubmitting(false);
      if (e instanceof ApiError && e.code === 'NAME_TAKEN') setErrors({ name: t('customFields.nameTaken') });
      else if (e instanceof ApiError && e.fieldError('name')) setErrors({ name: t('customFields.nameReserved') });
      else if (e instanceof ApiError && e.code === 'OPTION_IN_USE') setFailure(e.message);
      else setFailure(t('customFields.failedGeneric'));
    }
  };
  const dirty = name !== (field?.name ?? '') || description !== (field?.description ?? '') || (!field && type !== null) || (hasOptions && JSON.stringify(options.map((o) => [o.name, o.disabled])) !== JSON.stringify((field?.options ?? [{ name: '', disabled: false }]).map((o) => [o.name, o.disabled])));
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="medium" title={t(field ? 'customFields.editTitle' : 'customFields.createTitle')}
      submitting={submitting} error={failure} onSubmit={() => void submit()} dirty={dirty}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={submitting} onClick={() => void submit()}>{t(field ? 'common.save' : 'common.create')}</Button></>}
    >
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <TextField label={t('customFields.name')} required value={name} onValueChange={(v) => { setName(v); setErrors((x) => ({ ...x, name: '' })); }} error={errors.name || undefined} maxLength={60} autoFocus />
        <Select
          label={t('customFields.type')} required disabled={Boolean(field)} options={typeOptions} value={typeOptions.find((o) => o.value === type) ?? null} error={errors.type}
          helper={field ? t('customFields.typeFixed') : undefined} onChange={(o) => { if (o) { setType(o.value as CustomFieldType); setErrors((x) => ({ ...x, type: '' })); } }}
        />
        <TextField label={t('customFields.description')} value={description} onValueChange={setDescription} maxLength={200} helper={t('customFields.descriptionHelp')} />
        {hasOptions && (
          <div>
            <div className={styles.groupLabel} id="cf-options-label">{t('customFields.optionsLabel')} *</div>
            <DragDrop describe={describeOption} onDragEnd={onDragEnd}>
            <ul className={styles.options} aria-labelledby="cf-options-label">
              {options.map((o, i) => (
                <li key={o.key}>
                <DropZone id={`opt:${o.key}`}>
                <DragHandleItem id={`opt:${o.key}`}>
                {({ handleRef, handleProps }) => (
                <div className={styles.option}>
                  <button type="button" ref={handleRef as never} className={styles.dragHandle} aria-label={t('customFields.dragOption', { name: o.name || t('customFields.optionN', { n: i + 1 }) })} {...handleProps}><GripVertical size={16} aria-hidden="true" /></button>
                  <div className={styles.optionName}>
                    <TextField
                      id={`option-${o.key}`} hideLabel label={t('customFields.optionN', { n: i + 1 })} value={o.name} maxLength={80} error={optionErrors[o.key]}
                      helper={o.disabled ? t('customFields.optionDisabledNote') : o.itemCount > 0 ? t('customFields.optionInUse', { count: o.itemCount }) : undefined}
                      onValueChange={(v) => { setOption(o.key, { name: v }); setOptionErrors((x) => ({ ...x, [o.key]: '' })); }}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (i === options.length - 1) addAfter(i); } }}
                      onPaste={(e) => {
                        const lines = e.clipboardData.getData('text').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
                        if (lines.length > 1) { e.preventDefault(); setOption(o.key, { name: lines[0] }); addAfter(i, lines.slice(1)); }
                      }}
                    />
                  </div>
                  <Button variant="icon" size="compact" label={t('customFields.moveUp', { name: o.name || t('customFields.optionN', { n: i + 1 }) })} disabled={i === 0} icon={<ArrowUp size={16} aria-hidden="true" />} onClick={() => move(i, -1)} />
                  <Button variant="icon" size="compact" label={t('customFields.moveDown', { name: o.name || t('customFields.optionN', { n: i + 1 }) })} disabled={i === options.length - 1} icon={<ArrowDown size={16} aria-hidden="true" />} onClick={() => move(i, 1)} />
                  <DropdownMenu
                    align="end"
                    items={[
                      { id: 'toggle', label: t(o.disabled ? 'customFields.enableOption' : 'customFields.disableOption'), onSelect: () => setOption(o.key, { disabled: !o.disabled }) },
                      ...(o.itemCount === 0 ? [{ id: 'delete', label: t('customFields.deleteOption'), destructive: true, onSelect: () => setOptions((list) => list.filter((x) => x.key !== o.key)) }] : []),
                    ]}
                    trigger={<Button variant="icon" size="compact" label={t('customFields.optionMenu', { name: o.name || t('customFields.optionN', { n: i + 1 }) })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />}
                  />
                </div>
                )}
                </DragHandleItem>
                </DropZone>
                </li>
              ))}
            </ul>
            </DragDrop>
            {errors.options && <div className={styles.fieldError}>{errors.options}</div>}
            <Button className={styles.search} onClick={() => addAfter(options.length - 1)}>{t('customFields.addOption')}</Button>
          </div>
        )}
      </form>
    </Modal>
  );
}

/** Contexts side panel (custom-fields.md 2.4). */
function ContextsPanel({ field, onClose }: { field: Field; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const contexts = useQuery({ queryKey: ['custom-fields', field.id, 'contexts'], queryFn: () => unwrap(api.GET('/api/v1/custom-fields/{id}/contexts', { params: { path: { id: field.id } } })), retry: false });
  const [editing, setEditing] = useState<Context | 'new' | null>(null);
  const [removing, setRemoving] = useState<Context | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['custom-fields', field.id, 'contexts'] });
  const rows = contexts.data?.items ?? [];

  const columns: TableColumn<Context>[] = [
    { id: 'space', header: t('customFields.colSpace'), render: (r) => <><span className={styles.strong}>{r.spaceName}</span> <span className={styles.small}>{r.spaceKey}</span></> },
    {
      id: 'types', header: t('customFields.colWorkTypes'),
      render: (r) => (r.workTypeId === null ? t('customFields.allWorkTypes') : <span className={styles.tags}><Tag>{r.workTypeName ?? ''}</Tag></span>),
    },
    {
      id: 'default', header: t('customFields.colDefault'),
      render: (r) => (isEmptyValue(field.type, r.defaultValue) ? '–' : <ValueDisplay type={field.type} value={r.defaultValue} display={defaultText(field, r.defaultValue)} />),
    },
    {
      id: 'actions', header: t('customFields.colActions'), width: '48px',
      render: (r) => (
        <DropdownMenu
          align="end"
          items={[
            { id: 'edit', label: t('customFields.edit'), onSelect: () => setEditing(r) },
            { id: 'remove', label: t('customFields.removeContext'), destructive: true, onSelect: () => { setRemoveError(null); setRemoving(r); } },
          ]}
          trigger={<Button variant="icon" size="compact" label={t('customFields.contextMenu', { space: r.spaceName })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />}
        />
      ),
    },
  ];
  const remove = async () => {
    if (!removing) return;
    try {
      await unwrap(api.DELETE('/api/v1/custom-field-contexts/{id}', { params: { path: { id: removing.id } } }));
      setRemoving(null);
      refresh();
    } catch (e) {
      setRemoveError(e instanceof ApiError && e.code === 'FIELD_REQUIRED_IN_SPACE' ? t('customFields.makeOptionalFirst', { space: removing.spaceName }) : t('customFields.removeFailed'));
    }
  };
  return (
    <SidePanel open onOpenChange={(o) => { if (!o) onClose(); }} title={t('customFields.contextsTitle', { name: field.name })} loading={contexts.isPending} error={contexts.isError} onRetry={() => void contexts.refetch()} variant="notification" closeOnOutsideClick={false}>
      <div className={styles.panelBody}>
        <p className={styles.sentence}>{t('customFields.contextsIntro')}</p>
        <div><Button onClick={() => setEditing('new')}>{t('customFields.addContext')}</Button></div>
        <Table
          aria-label={t('customFields.contextsTable', { name: field.name })} columns={columns} rows={rows} getRowId={(r) => String(r.id)} getRowLabel={(r) => r.spaceName}
          empty={<EmptyState variant="compact" icon={SlidersHorizontal} title={t('customFields.noContexts')} />}
        />
      </div>
      {editing && <ContextDialog field={field} context={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { refresh(); toast.show({ type: 'success', message: t('customFields.contextSaved') }); }} />}
      {removing && (
        <ConfirmDialog open onOpenChange={(o) => { if (!o) setRemoving(null); }} title={t('customFields.removeTitle')} confirmLabel={t('customFields.removeConfirm')} destructive error={removeError} onConfirm={() => void remove()}>
          {t('customFields.removeBody')}
        </ConfirmDialog>
      )}
    </SidePanel>
  );
}

/** The default as text: select types show the option names. */
function defaultText(field: Field, value: unknown): string | null {
  if (field.type === 'select') return field.options.find((o) => o.id === value)?.name ?? null;
  if (field.type === 'multiselect' && Array.isArray(value)) return value.map((id) => field.options.find((o) => o.id === id)?.name ?? id).join(', ');
  if (field.type === 'checkbox') return value ? t('customFields.yes') : t('customFields.no');
  return null;
}

function ContextDialog({ field, context, onClose, onSaved }: { field: Field; context: Context | null; onClose: () => void; onSaved: () => void }) {
  const spaces = useQuery({ queryKey: ['spaces', 'all-for-contexts'], queryFn: () => unwrap(api.GET('/api/v1/spaces', { params: { query: { limit: 100, sort: 'name', dir: 'asc' } } })), retry: false });
  const [spaceKey, setSpaceKey] = useState<string | null>(context?.spaceKey ?? null);
  const meta = useSpaceMeta(spaceKey ?? undefined);
  const [typeIds, setTypeIds] = useState<number[]>([]);
  const [value, setValue] = useState<unknown>(context?.defaultValue ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const spaceOptions: SelectOption[] = (spaces.data?.items ?? []).map((s) => ({ value: s.key, label: `${s.name} (${s.key})` }));
  const typeOptions: SelectOption[] = meta.workTypes.map((w) => ({ value: String(w.id), label: w.name }));
  const spaceName = spaceOptions.find((o) => o.value === spaceKey)?.label ?? spaceKey ?? '';

  const submit = async () => {
    setFailure(null);
    if (!spaceKey && !context) { setErrors({ space: t('customFields.spaceRequired') }); return; }
    setSubmitting(true);
    try {
      if (context) {
        await unwrap(api.PATCH('/api/v1/custom-field-contexts/{id}', { params: { path: { id: context.id } }, body: { defaultValue: isEmptyValue(field.type, value) ? null : value as never } }));
      } else {
        await unwrap(api.POST('/api/v1/custom-fields/{id}/contexts', {
          params: { path: { id: field.id } },
          body: { spaceKey: spaceKey as string, ...(typeIds.length ? { workTypeIds: typeIds } : {}), ...(isEmptyValue(field.type, value) ? {} : { defaultValue: value as never }) },
        }));
      }
      onSaved();
      onClose();
    } catch (e) {
      setSubmitting(false);
      if (e instanceof ApiError && e.code === 'CONTEXT_EXISTS') setErrors({ space: t('customFields.contextExists', { space: spaceName }) });
      else setFailure(t('customFields.failedGeneric'));
    }
  };
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t(context ? 'customFields.editContext' : 'customFields.addContext')} submitting={submitting} error={failure} onSubmit={() => void submit()}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={submitting} onClick={() => void submit()}>{t(context ? 'common.save' : 'customFields.addContextConfirm')}</Button></>}
    >
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {context ? (
          <p className={styles.sentence}>{context.spaceName}: {context.workTypeName ?? t('customFields.allWorkTypes')}</p>
        ) : (
          <>
            <Select label={t('customFields.space')} required options={spaceOptions} value={spaceOptions.find((o) => o.value === spaceKey) ?? null} error={errors.space}
              onChange={(o) => { setSpaceKey(o?.value ?? null); setTypeIds([]); setErrors({}); }} />
            <MultiSelect
              label={t('customFields.workTypes')} helper={t('customFields.workTypesHelp')} options={typeOptions} disabled={!spaceKey}
              value={typeOptions.filter((o) => typeIds.includes(Number(o.value)))} onChange={(opts) => setTypeIds(opts.map((o) => Number(o.value)))}
            />
          </>
        )}
        <CustomControl field={asShape(field)} label={t('customFields.defaultValue')} value={value} onChange={setValue} />
      </form>
    </Modal>
  );
}

function DeleteFieldDialog({ field, onClose, onDone }: { field: Field; onClose: () => void; onDone: (name: string) => void }) {
  const [submitting, setSubmitting] = useState(false);
  const [boards, setBoards] = useState<string[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const run = async () => {
    setSubmitting(true);
    try {
      await unwrap(api.DELETE('/api/v1/custom-fields/{id}', { params: { path: { id: field.id } } }));
      onDone(field.name);
      onClose();
    } catch (e) {
      setSubmitting(false);
      if (e instanceof ApiError && e.code === 'FIELD_IN_USE_AS_ESTIMATE') {
        const list = (e.details?.boards as unknown[] | undefined) ?? [];
        setBoards(list.map((b) => (typeof b === 'string' ? b : String((b as { name?: string; id?: number }).name ?? (b as { id?: number }).id ?? ''))));
      } else setFailure(t('customFields.deleteFailed', { name: field.name }));
    }
  };
  if (boards) {
    return (
      <Modal open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t('customFields.cantDeleteTitle', { name: field.name })} footer={<Button variant="primary" onClick={onClose}>{t('common.close')}</Button>}>
        <p>{t('customFields.cantDeleteBody', { boards: boards.join(', ') })}</p>
      </Modal>
    );
  }
  return (
    <ConfirmDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t('customFields.deleteTitle', { name: field.name })} confirmLabel={t('customFields.deleteConfirm')} destructive submitting={submitting} error={failure} onConfirm={() => void run()}>
      <p>{t('customFields.deleteBody', { spaces: field.spaceKeys.length, items: field.itemCount })}</p>
      {field.itemCount > 0 && <MessageBanner type="warning">{t('customFields.deleteSavedQueries')}</MessageBanner>}
    </ConfirmDialog>
  );
}
