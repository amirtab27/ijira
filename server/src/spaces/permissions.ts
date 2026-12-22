/** US-07: the 11 permissions. */
export const PERMISSIONS = [
  'browse_space',
  'create_items',
  'edit_items',
  'assign_items',
  'transition_items',
  'delete_items',
  'manage_own_comments',
  'log_work',
  'edit_all_worklogs',
  'manage_sprints',
  'administer_space',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ADMINISTRATOR = 'Administrator';
export const MEMBER = 'Member';
export const VIEWER = 'Viewer';
export const DEFAULT_ROLES = [ADMINISTRATOR, MEMBER, VIEWER];

/**
 * The spec's table, copied into each new space (A-05), with one deliberate change (P-93): like Integra's Project Manager, Project Lead and
 * Administrators, a space Administrator runs sprints and the space's settings and people, but does not delete work items or edit other
 * people's work logs. Those belong to the site admin (SITE_ADMIN_PERMISSIONS).
 */
export const DEFAULT_GRANTS: Record<string, readonly Permission[]> = {
  [ADMINISTRATOR]: ['browse_space', 'create_items', 'edit_items', 'assign_items', 'transition_items', 'manage_own_comments', 'log_work', 'manage_sprints', 'administer_space'],
  [MEMBER]: ['browse_space', 'create_items', 'edit_items', 'assign_items', 'transition_items', 'manage_own_comments', 'log_work'],
  [VIEWER]: ['browse_space'],
};

/**
 * What a site admin holds in any space without a role: enough to see it (P-14) and run it, plus the clean-up rights Integra keeps for its Jira
 * admins (P-93): delete or archive work items, edit or delete other people's work logs, and delete other people's comments. Everyday item
 * work, and sprints, still need a role.
 */
export const SITE_ADMIN_PERMISSIONS: readonly Permission[] = ['browse_space', 'administer_space', 'delete_items', 'edit_all_worklogs'];

export const PRIORITY_ICONS = ['chevrons-up', 'chevron-up', 'equal', 'chevron-down', 'chevrons-down'] as const;
/** Medium is the default (space-settings.md section 7). */
export const DEFAULT_PRIORITIES = [
  { name: 'Highest', icon: 'chevrons-up' },
  { name: 'High', icon: 'chevron-up' },
  { name: 'Medium', icon: 'equal', isDefault: true },
  { name: 'Low', icon: 'chevron-down' },
  { name: 'Lowest', icon: 'chevrons-down' },
];

/** foundations.md: work type icons (Lucide) and tile colours (color.workType), plus the four spares of space-settings.md. */
export const WORK_TYPE_ICONS = ['zap', 'bookmark', 'check', 'bug', 'list-tree', 'code', 'bug-play', 'siren', 'flag', 'file-text', 'wrench', 'star'] as const;
export const WORK_TYPE_COLORS = ['epic', 'story', 'task', 'bug', 'subTask', 'devTask', 'uatBug', 'prodBug'] as const;
export const DEFAULT_WORK_TYPES = [
  { name: 'Epic', icon: 'zap', color: 'epic', level: 1 },
  { name: 'Story', icon: 'bookmark', color: 'story', level: 0 },
  { name: 'Task', icon: 'check', color: 'task', level: 0 },
  { name: 'Bug', icon: 'bug', color: 'bug', level: 0 },
  { name: 'Sub-task', icon: 'list-tree', color: 'subTask', level: -1 },
];

/** A work type's screen (U-SET Fields page). Custom fields join in Phase 2. */
export const STANDARD_FIELDS = [
  'summary',
  'work_type',
  'status',
  'description',
  'priority',
  'assignee',
  'reporter',
  'parent',
  'labels',
  'components',
  'fix_versions',
  'affects_versions',
  'due_date',
  'start_date',
  'story_points',
  'original_estimate',
  'resolution',
] as const;
export type StandardField = (typeof STANDARD_FIELDS)[number];
/** Always shown and required. */
export const LOCKED_FIELDS: readonly StandardField[] = ['summary', 'work_type', 'status'];
/** System-driven, so never required. */
export const NEVER_REQUIRED: readonly StandardField[] = ['status', 'resolution'];
/** Shown by default on a new type, in this order; Story points and time fields arrive with Phase 2 screens. */
export const DEFAULT_FIELDS: readonly StandardField[] = ['summary', 'work_type', 'status', 'description', 'priority', 'assignee', 'reporter', 'parent', 'labels', 'components', 'fix_versions', 'affects_versions', 'due_date', 'start_date', 'original_estimate', 'resolution'];

/** DA-06, Lucide. */
export const SPACE_ICONS = ['folder-kanban', 'rocket', 'code', 'wrench', 'bug', 'users', 'briefcase', 'package', 'database', 'globe', 'shield', 'target'] as const;
