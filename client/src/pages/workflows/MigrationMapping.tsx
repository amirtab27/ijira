import { useMemo, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ApiError, type ApiSchemas } from '../../api/client';
import { Button, MessageBanner, Modal, Select, type SelectOption } from '../../components';
import { t } from '../../i18n';
import { StatusLozenge } from './shared';
import styles from './workflows.module.css';

type Required = ApiSchemas['RequiredMappingDto'];
type Target = { id: number; name: string; category: ApiSchemas['StatusCategory']; isFinal: boolean };

const groupKey = (r: { statusId: number; workTypeId: number }) => `${r.statusId}:${r.workTypeId}`;

export interface MigrationMappingProps {
  title: string;
  confirmLabel: (total: number) => string;
  rows: Required[];
  boards: ApiSchemas['BoardColumnsDto'][];
  /** Statuses of the workflow the items are moving to. */
  targets: Target[];
  /** Runs the change with the chosen mappings; throws ApiError on failure. */
  onSubmit: (mappings: ApiSchemas['StatusMappingDto'][]) => Promise<void>;
  /** Called when the server says counts changed, to fetch the impact again. */
  onReload: () => void;
  onClose: () => void;
}

/** Migration mapping (WF-06, P-21, P-24): where items go when their status won't exist. */
export function MigrationMapping({ title, confirmLabel, rows, boards, targets, onSubmit, onReload, onClose }: MigrationMappingProps) {
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Set<string>>(new Set());
  const [banner, setBanner] = useState<'changed' | 'failed' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const first = useRef<HTMLDivElement>(null);
  const total = rows.reduce((n, r) => n + r.itemCount, 0);
  const options: SelectOption[] = targets.map((s) => ({ value: String(s.id), label: s.name }));
  const spaces = new Set(rows.map((r) => r.spaceKey));
  const target = (id: string | undefined) => targets.find((s) => String(s.id) === id);

  const offBoard = useMemo(() => {
    const out: string[] = [];
    for (const r of rows) {
      const to = target(choice[groupKey(r)]);
      if (!to) continue;
      for (const b of boards.filter((x) => x.spaceKey === r.spaceKey && !x.statusIds.includes(to.id))) {
        const line = t('migration.offBoard', { status: to.name, board: b.boardName });
        if (!out.includes(line)) out.push(line);
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, boards, choice, targets]);

  const submit = async () => {
    setBanner(null);
    const missing = new Set(rows.filter((r) => !choice[groupKey(r)]).map(groupKey));
    setErrors(missing);
    if (missing.size) {
      first.current?.querySelector<HTMLElement>('[role="combobox"], input, button')?.focus();
      return;
    }
    const grouped = new Map<string, ApiSchemas['StatusMappingDto']>();
    for (const r of rows) {
      const k = groupKey(r);
      const existing = grouped.get(k);
      if (existing) existing.itemCount += r.itemCount;
      else grouped.set(k, { fromStatusId: r.statusId, workTypeId: r.workTypeId, toStatusId: Number(choice[k]), itemCount: r.itemCount });
    }
    setSubmitting(true);
    try {
      await onSubmit([...grouped.values()]);
    } catch (e) {
      setSubmitting(false);
      if (e instanceof ApiError && e.code === 'MIGRATION_COUNTS_CHANGED') {
        setBanner('changed');
        setChoice({});
        onReload();
      } else setBanner('failed');
    }
  };

  const requestClose = () => { if (!submitting) setConfirmingCancel(true); };
  return (
    <>
      <Modal
        open onOpenChange={(o) => { if (!o) requestClose(); }} title={title} size="large" submitting={submitting}
        onSubmit={() => void submit()}
        footer={
          <>
            <Button variant="subtle" disabled={submitting} onClick={requestClose}>{t('migration.cancel')}</Button>
            <Button variant="primary" loading={submitting} onClick={() => void submit()}>{confirmLabel(total)}</Button>
          </>
        }
      >
        <div className={styles.form}>
          {banner === 'changed' && <MessageBanner type="warning">{t('migration.changed')}</MessageBanner>}
          {banner === 'failed' && <MessageBanner type="error">{t('migration.failed')}</MessageBanner>}
          {offBoard.length > 0 && <MessageBanner type="information">{offBoard.map((l) => <div key={l}>{l}</div>)}</MessageBanner>}
          <p className={styles.sentence}>{t('migration.sentence', { total })}</p>
          <Select
            label={t('migration.setAll')} options={options} value={null}
            onChange={(o) => { if (o) { setChoice(Object.fromEntries(rows.map((r) => [groupKey(r), o.value]))); setErrors(new Set()); } }}
          />
          <table className="mapping-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th scope="col">{t('migration.colCurrent')}</th>
                <th scope="col">{t('migration.colType')}</th>
                {spaces.size > 1 && <th scope="col">{t('migration.colSpace')}</th>}
                <th scope="col">{t('migration.colItems')}</th>
                <th scope="col"><span className="sr-only">{t('migration.colNew')}</span></th>
                <th scope="col">{t('migration.colNew')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const k = groupKey(r);
                const to = target(choice[k]);
                const impact = to ? (!r.statusIsFinal && to.isFinal ? 'toFinal' : r.statusIsFinal && !to.isFinal ? 'fromFinal' : r.statusIsFinal && to.isFinal ? 'finalToFinal' : null) : null;
                return (
                  <tr key={`${k}:${r.spaceKey}`} style={{ verticalAlign: 'top' }}>
                    <td><StatusLozenge name={r.statusName} category={r.statusIsFinal ? 'done' : 'todo'} /></td>
                    <td>{r.workTypeName}</td>
                    {spaces.size > 1 && <td>{r.spaceKey}</td>}
                    <td>{r.itemCount}</td>
                    <td><ArrowRight size={16} aria-hidden="true" /></td>
                    <td>
                      <div ref={i === 0 ? first : undefined}>
                        <Select
                          hideLabel label={t('migration.rowLabel', { status: r.statusName, type: r.workTypeName })} className={styles.mapSelect}
                          options={options} value={options.find((o) => o.value === choice[k]) ?? null}
                          error={errors.has(k) ? t('migration.chooseStatus') : undefined}
                          onChange={(o) => { if (o) { setChoice((c) => ({ ...c, [k]: o.value })); setErrors((e) => { const n = new Set(e); n.delete(k); return n; }); } }}
                        />
                      </div>
                      {impact && <div className={styles.impact}>{t(`migration.${impact}`)}</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Modal>
      {confirmingCancel && (
        <Modal
          open onOpenChange={(o) => { if (!o) setConfirmingCancel(false); }} size="small" title={t('migration.cancelTitle')}
          footer={<><Button variant="subtle" onClick={() => setConfirmingCancel(false)}>{t('migration.keepGoing')}</Button><Button variant="primary" onClick={onClose}>{t('migration.cancel')}</Button></>}
        >
          {t('migration.cancelBody')}
        </Modal>
      )}
    </>
  );
}
