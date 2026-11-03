import { CircleCheck, Flag, TriangleAlert } from 'lucide-react';
import { Avatar, Lozenge, Tag, Tooltip } from '../../components';
import { t } from '../../i18n';
import { cx } from '../../lib/cx';
import { formatDate, todayDateOnly } from '../../lib/format';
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
}

/** A board card (SC-12). Click or Enter opens the side panel. */
export function CardView({ card, selected, isLast, timeZone, busy, showStatus }: CardViewProps) {
  const overdue = card.dueDate && !card.status.isFinal && card.dueDate <= todayDateOnly(new Date(), timeZone);
  return (
    <div
      aria-busy={busy || undefined}
      className={cx(styles.card, card.flagged && styles.cardFlagged, selected && styles.cardSelected)}
    >
      <p className={styles.summary}>{card.summary}</p>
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
        {card.priority && <Tooltip content={card.priority.name}><span><PriorityGlyph icon={card.priority.icon as never} label={card.priority.name} /></span></Tooltip>}
        <Avatar user={card.assignee ? toAvatarUser(card.assignee) : null} size="small" />
        {isLast && <CircleCheck size={16} role="img" aria-label={t('board.lastColumn')} className={styles.tickIcon} />}
      </div>
    </div>
  );
}
