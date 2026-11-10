import { CircleCheck, Flag, TriangleAlert } from 'lucide-react';
import type { ApiSchemas } from '../../api/client';
import { Avatar, Lozenge, Tag, Tooltip } from '../../components';
import { t } from '../../i18n';
import { cx } from '../../lib/cx';
import { formatDate, formatDuration, todayDateOnly } from '../../lib/format';
import { PriorityGlyph, WorkTypeTile, toAvatarUser } from '../spaces/shared';
import type { Card } from './data';
import styles from './board.module.css';

export interface CardViewProps {
  card: Card;
  selected?: boolean;
  isLast: boolean;
  timeZone?: string;
    busy?: boolean;
  /** The column holds several statuses (configure-columns.md section 7). */
  showStatus?: boolean;
  display?: ApiSchemas['BoardDisplayDto'];
}

/** A board card (SC-12). Click or Enter opens the side panel. */
export const PALETTE: Record<string, number> = { blue: 0, green: 1, purple: 2, red: 3, teal: 4, orange: 5, grey: 6 };
const paletteVar = (i: number) => `var(--color-avatar-palette-${((i % 7) + 7) % 7})`;

/** The card's colour stripe: [colour, value for the tooltip] (SC-19). Never the only carrier of meaning. */
export function cardColour(card: Card, display?: ApiSchemas['BoardDisplayDto']): { colour: string; text: string } | null {
  if (!display || display.colorBy === 'none') return null;
  const by = display.colorBy;
  if (by === 'queries') {
    if (card.colorRule === null) return null;
    const name = display.colorRules[card.colorRule] ?? '';
    return { colour: paletteVar(PALETTE[name] ?? card.colorRule), text: name };
  }
  const hash = (v: string) => [...v].reduce((n, c) => n + c.charCodeAt(0), 0);
  if (by === 'priority' && card.priority) return { colour: paletteVar(card.priority.id), text: card.priority.name };
  if (by === 'work_type') return { colour: paletteVar(card.workType.id), text: card.workType.name };
  if (by === 'assignee' && card.assignee) return { colour: paletteVar(card.assignee.id), text: card.assignee.displayName };
  if (by === 'epic' && card.epic) return { colour: paletteVar(hash(card.epic.key)), text: card.epic.name };
  return null;
}

const FIELD_LABEL: Record<string, string> = { labels: 'Labels', due_date: 'Due date', fix_versions: 'Fix versions', components: 'Components', story_points: 'Story points', reporter: 'Reporter' };
/** What the card layout reads: boards cards and planning rows both have these. */
interface ExtraSource {
  labels: string[]; dueDate: string | null; fixVersions: string[]; components: string[]; storyPoints: number | null; reporter: { displayName: string } | null;
  custom?: { [key: string]: string | null };
}
function extraValue(card: ExtraSource, f: string): string | null {
  switch (f) {
    case 'labels': return card.labels.join(', ') || null;
    case 'due_date': return card.dueDate ? formatDate(card.dueDate, { withYear: true }) : null;
    case 'fix_versions': return card.fixVersions.join(', ') || null;
    case 'components': return card.components.join(', ') || null;
    case 'story_points': return card.storyPoints === null ? null : String(card.storyPoints);
    case 'reporter': return card.reporter?.displayName ?? null;
    default: return f.startsWith('cf:') ? card.custom?.[f.slice(3)] ?? card.custom?.[f] ?? null : null;
  }
}
/** The "Name: value" lines the board's card layout asks for; fields with no value are left out (SC-19). */
export function cardExtras(card: ExtraSource, display: ApiSchemas['BoardDisplayDto'] | undefined): Array<{ key: string; text: string }> {
  const info = display?.cardFieldInfo ?? [];
  return (display?.cardFields ?? []).flatMap((f) => {
    const v = extraValue(card, f);
    if (v === null) return [];
    const name = FIELD_LABEL[f] ?? info.find((i) => `cf:${i.id}` === f)?.name;
    return [{ key: f, text: name ? `${name}: ${v}` : v }];
  });
}

export function CardView({ card, selected, isLast, timeZone, busy, showStatus, display }: CardViewProps) {
  const overdue = card.dueDate && !card.status.isFinal && card.dueDate <= todayDateOnly(new Date(), timeZone);
  const colour = cardColour(card, display);
  const statistic = display?.estimationStatistic;
  const estimate = statistic === 'story_points' ? (card.storyPoints === null ? '–' : String(card.storyPoints)) : statistic === 'original_estimate' ? (card.originalEstimateMinutes === null ? '–' : formatDuration(card.originalEstimateMinutes)) : statistic === 'custom_field' ? (card.custom?.estimate ?? '–') : null;
  const extras = cardExtras(card, display);
  return (
    <div
      aria-busy={busy || undefined}
      title={colour ? colour.text : undefined}
      className={cx(styles.card, card.flagged && styles.cardFlagged, selected && styles.cardSelected)}
      style={colour ? { borderLeft: `4px solid ${colour.colour}` } : undefined}
    >
      <p className={styles.summary}>{card.summary}</p>
      {extras.map((x) => <div key={x.key} className={styles.meta}>{x.text}</div>)}
      {card.epic && <div><Tag>{card.epic.name}</Tag></div>}
      <div className={styles.meta}>
        <WorkTypeTile icon={card.workType.icon as never} color={card.workType.color as never} label={card.workType.name} />
        {showStatus && <Lozenge category={card.status.category === 'in_progress' ? 'inProgress' : card.status.category}>{card.status.name}</Lozenge>}
        {card.flagged && <Flag size={16} aria-label={t('board.flagged')} role="img" className={styles.flagIcon} />}
        {card.parentKey && <span>{card.parentKey} /</span>}
        <span>{card.key}</span>
        <span className={styles.metaSpacer} />
        {card.dueDate && (overdue
          ? <span className={styles.overdue} aria-label={t('board.overdue', { date: formatDate(card.dueDate, { withYear: true }) })}><TriangleAlert size={16} aria-hidden="true" />{formatDate(card.dueDate)}</span>
          : <span>{formatDate(card.dueDate)}</span>)}
        {estimate !== null && <span className={styles.badge} aria-label={t('scrum.estimate', { value: estimate })}>{estimate}</span>}
        {card.priority && <Tooltip content={card.priority.name}><span><PriorityGlyph icon={card.priority.icon as never} label={card.priority.name} /></span></Tooltip>}
        <Avatar user={card.assignee ? toAvatarUser(card.assignee) : null} size="small" />
        {isLast && <CircleCheck size={16} role="img" aria-label={t('board.lastColumn')} className={styles.tickIcon} />}
      </div>
    </div>
  );
}
