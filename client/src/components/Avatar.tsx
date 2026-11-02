import { UserRound } from 'lucide-react';
import { forwardRef, useState } from 'react';
import { t } from '../i18n';
import { cx } from '../lib/cx';
import { AVATAR_PALETTE_SIZE } from '../styles/tokens.generated';
import styles from './Avatar.module.css';
import { Popover } from './Popover';
import { Tooltip } from './Tooltip';

export type AvatarSize = 'small' | 'medium' | 'large';

export interface AvatarUser {
  id: string;
  name: string;
  avatarUrl?: string | null;
  /** From the server (UserDto.initials); computed from the name if absent. */
  initials?: string;
  deactivated?: boolean;
}

/** Stable palette index for a user id. */
export function avatarColorIndex(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return hash % AVATAR_PALETTE_SIZE;
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const picked = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return picked.map((w) => w[0].toUpperCase()).join('');
}

const accessibleName = (user: AvatarUser | null | undefined) => {
  if (!user) return t('avatar.unassigned');
  return user.deactivated ? t('avatar.deactivated', { name: user.name }) : user.name;
};

export interface AvatarProps {
  /** Null means unassigned. */
  user: AvatarUser | null;
  size?: AvatarSize;
  /** Off where the name is already visible beside the avatar. */
  showTooltip?: boolean;
  className?: string;
}

const AvatarFace = forwardRef<HTMLSpanElement, AvatarProps>(function AvatarFace(
  { user, size = 'small', showTooltip: _ignored, className, ...rest },
  ref,
) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url = user?.avatarUrl && user.avatarUrl !== failedUrl ? user.avatarUrl : null;
  const label = accessibleName(user);
  const background =
    user && !url && !user.deactivated
      ? `var(--color-avatar-palette-${avatarColorIndex(user.id)})`
      : undefined;
  return (
    <span
      ref={ref}
      role="img"
      aria-label={label}
      style={{ background }}
      className={cx(styles.avatar, styles[size], (!user || user.deactivated) && styles.muted, className)}
      {...rest}
    >
      {url ? (
        <img className={styles.image} src={url} alt="" onError={() => setFailedUrl(url)} />
      ) : user ? (
        // Drawn by CSS, so initials don't clash with the full name as the accessible name (WCAG 2.5.3).
        <span className={styles.initials} data-initials={user.initials ?? initials(user.name)} />
      ) : (
        <UserRound aria-hidden="true" className={styles.glyph} />
      )}
    </span>
  );
});

export function Avatar({ showTooltip = true, ...props }: AvatarProps) {
  const face = <AvatarFace {...props} />;
  return showTooltip ? <Tooltip content={accessibleName(props.user)}>{face}</Tooltip> : face;
}

export interface AvatarGroupProps {
  users: AvatarUser[];
  /** Avatars shown before the "+N" overflow. */
  max?: number;
  size?: AvatarSize;
  /** With this, each avatar is a filter toggle (SC-01). */
  selectedIds?: string[];
  onToggle?: (userId: string) => void;
  'aria-label'?: string;
}

export function AvatarGroup({ users, max = 5, size = 'small', selectedIds, onToggle, 'aria-label': ariaLabel }: AvatarGroupProps) {
  const visible = users.slice(0, max);
  const hidden = users.slice(max);
  const isFilter = Boolean(onToggle);

  const renderToggle = (user: AvatarUser, showName: boolean) => (
    <button
      key={user.id}
      type="button"
      aria-pressed={selectedIds?.includes(user.id) ?? false}
      aria-label={accessibleName(user)}
      className={cx(styles.toggle, showName && styles.listToggle)}
      onClick={() => onToggle?.(user.id)}
    >
      <AvatarFace user={user} size={size} aria-hidden="true" />
      {showName && <span>{accessibleName(user)}</span>}
    </button>
  );

  return (
    <div role="group" aria-label={ariaLabel} className={styles.group}>
      {visible.map((user) =>
        isFilter ? (
          <Tooltip key={user.id} content={accessibleName(user)}>{renderToggle(user, false)}</Tooltip>
        ) : (
          <Avatar key={user.id} user={user} size={size} />
        ),
      )}
      {hidden.length > 0 && (
        <Popover
          trigger={
            <button
              type="button"
              className={cx(styles.avatar, styles[size], styles.more)}
              aria-label={t('avatar.moreLabel', { count: hidden.length })}
            >
              {t('avatar.moreCount', { count: hidden.length })}
            </button>
          }
        >
          <div className={styles.list}>
            {hidden.map((user) =>
              isFilter ? (
                renderToggle(user, true)
              ) : (
                <div key={user.id} className={styles.listRow}>
                  <AvatarFace user={user} size={size} aria-hidden="true" />
                  <span>{accessibleName(user)}</span>
                </div>
              ),
            )}
          </div>
        </Popover>
      )}
    </div>
  );
}
