import {
  Bookmark, Bug, BugPlay, Check, ChevronDown, ChevronUp, ChevronsDown, ChevronsUp, Code, Equal, ListTree, Siren, Zap,
  type LucideIcon,
} from 'lucide-react';
import styles from './Icons.module.css';

/** Icon map from foundations.md section 5. */
const WORK_TYPES = {
  epic: { icon: Zap, color: 'var(--color-work-type-epic)' },
  story: { icon: Bookmark, color: 'var(--color-work-type-story)' },
  task: { icon: Check, color: 'var(--color-work-type-task)' },
  bug: { icon: Bug, color: 'var(--color-work-type-bug)' },
  subTask: { icon: ListTree, color: 'var(--color-work-type-sub-task)' },
  devTask: { icon: Code, color: 'var(--color-work-type-dev-task)' },
  uatBug: { icon: BugPlay, color: 'var(--color-work-type-uat-bug)' },
  prodBug: { icon: Siren, color: 'var(--color-work-type-prod-bug)' },
} satisfies Record<string, { icon: LucideIcon; color: string }>;

export type WorkTypeIconKey = keyof typeof WORK_TYPES;

export interface WorkTypeIconProps {
  type: WorkTypeIconKey;
  /** The work type's name, as stored. */
  label: string;
}

/** 16 px coloured tile with a 12 px white glyph. */
export function WorkTypeIcon({ type, label }: WorkTypeIconProps) {
  const { icon: Icon, color } = WORK_TYPES[type];
  return (
    <span role="img" aria-label={label} className={styles.tile} style={{ background: color }}>
      <Icon size={12} aria-hidden="true" />
    </span>
  );
}

const PRIORITIES = {
  highest: { icon: ChevronsUp, color: 'var(--color-priority-highest)' },
  high: { icon: ChevronUp, color: 'var(--color-priority-high)' },
  medium: { icon: Equal, color: 'var(--color-priority-medium)' },
  low: { icon: ChevronDown, color: 'var(--color-priority-low)' },
  lowest: { icon: ChevronsDown, color: 'var(--color-priority-lowest)' },
} satisfies Record<string, { icon: LucideIcon; color: string }>;

export type PriorityIconKey = keyof typeof PRIORITIES;

export interface PriorityIconProps {
  priority: PriorityIconKey;
  /** The priority's name, as stored. */
  label: string;
}

export function PriorityIcon({ priority, label }: PriorityIconProps) {
  const { icon: Icon, color } = PRIORITIES[priority];
  return <Icon size={16} role="img" aria-label={label} style={{ color, flex: 'none' }} />;
}
