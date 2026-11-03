import {
  Bookmark, Briefcase, Bug, BugPlay, Check, Code, Database, FileText, Flag, FolderKanban, Globe, ListTree, Package, Rocket, Shield, Siren, Star, Target,
  Users, Wrench, Zap, type LucideIcon,
} from 'lucide-react';
import { api, unwrap, type ApiSchemas } from '../../api/client';
import { PriorityIcon, type AvatarUser } from '../../components';

export type Space = ApiSchemas['SpaceDto'];
export type SpaceIconKey = ApiSchemas['SpaceIcon'];
export type UserSummary = ApiSchemas['UserSummaryDto'];

export const SPACE_ICON_KEYS: SpaceIconKey[] = [
  'folder-kanban', 'rocket', 'code', 'wrench', 'bug', 'users', 'briefcase', 'package', 'database', 'globe', 'shield', 'target',
];
export const SPACE_ICONS: Record<SpaceIconKey, LucideIcon> = {
  'folder-kanban': FolderKanban, rocket: Rocket, code: Code, wrench: Wrench, bug: Bug, users: Users, briefcase: Briefcase,
  package: Package, database: Database, globe: Globe, shield: Shield, target: Target,
};

export function SpaceIcon({ icon, size = 20 }: { icon: SpaceIconKey; size?: number }) {
  const Icon = SPACE_ICONS[icon] ?? FolderKanban;
  return <Icon size={size} aria-hidden="true" />;
}

export const WORK_TYPE_ICONS: Record<ApiSchemas['WorkTypeIcon'], LucideIcon> = {
  zap: Zap, bookmark: Bookmark, check: Check, bug: Bug, 'list-tree': ListTree, code: Code, 'bug-play': BugPlay, siren: Siren, flag: Flag,
  'file-text': FileText, wrench: Wrench, star: Star,
};
export const WORK_TYPE_ICON_KEYS = Object.keys(WORK_TYPE_ICONS) as ApiSchemas['WorkTypeIcon'][];
export const WORK_TYPE_COLORS: ApiSchemas['WorkTypeColor'][] = ['epic', 'story', 'task', 'bug', 'subTask', 'devTask', 'uatBug', 'prodBug'];

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** 16 px tile with a white glyph, as the work type icon in foundations.md. */
export function WorkTypeTile({ icon, color, label }: { icon: ApiSchemas['WorkTypeIcon']; color: ApiSchemas['WorkTypeColor']; label: string }) {
  const Icon = WORK_TYPE_ICONS[icon] ?? Check;
  return (
    <span
      role="img"
      aria-label={label}
      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 16, height: 16, borderRadius: 3, color: 'var(--color-text-inverse)', background: `var(--color-work-type-${kebab(color)})` }}
    >
      <Icon size={12} aria-hidden="true" />
    </span>
  );
}

export const toAvatarUser = (u: UserSummary): AvatarUser => ({
  id: String(u.id), name: u.displayName, avatarUrl: u.avatarUrl, initials: u.initials, deactivated: !u.active,
});

/** Active people for pickers (any signed-in user may call this). */
export async function lookupUsers(search: string, spaceKey?: string): Promise<UserSummary[]> {
  const data = await unwrap(api.GET('/api/v1/user-lookup', { params: { query: { search: search || undefined, limit: 25, spaceKey } } }));
  return data.items as UserSummary[];
}

export const keyFromName = (name: string): string => {
  const words = name.toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  const letters = (w: string) => w.replace(/[^A-Z]/g, '');
  const parts = words.map(letters).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0].slice(0, 3);
  return parts.map((w) => w[0]).join('').slice(0, 10);
};
export const SPACE_KEY_PATTERN = /^[A-Z]{2,10}$/;

export const PRIORITY_ICON_KEYS: ApiSchemas['PriorityIcon'][] = ['chevrons-up', 'chevron-up', 'equal', 'chevron-down', 'chevrons-down'];
export const PRIORITY_FOR_ICON = { 'chevrons-up': 'highest', 'chevron-up': 'high', equal: 'medium', 'chevron-down': 'low', 'chevrons-down': 'lowest' } as const;

/** A priority's glyph, from the API's icon name. */
export function PriorityGlyph({ icon, label }: { icon: ApiSchemas['PriorityIcon']; label: string }) {
  return <PriorityIcon priority={PRIORITY_FOR_ICON[icon]} label={label} />;
}
