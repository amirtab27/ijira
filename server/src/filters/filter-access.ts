import { RawBuilder, sql } from 'kysely';
import type { AuthUser } from '../auth/auth.types';
import { canSeeSpace } from '../spaces/space-access.service';

/**
 * SE-04, P-14: who can see a saved filter, over saved_filters aliased `f`. The owner and site admins always; others by the
 * sharing level. Seeing a filter never widens what its query returns: results follow the viewer's own permissions.
 */
export function filterVisible(user: AuthUser): RawBuilder<boolean> {
  if (user.siteRole === 'admin') return sql<boolean>`f.deleted_at IS NULL`;
  return sql<boolean>`(f.deleted_at IS NULL AND (
    f.owner_id = ${user.id}::int
    OR f.sharing = 'everyone'
    OR (f.sharing = 'space' AND f.share_space_id IS NOT NULL AND ${canSeeSpace(sql.ref('f.share_space_id'), user)})
    OR (f.sharing = 'group' AND f.share_group_id IN (SELECT group_id FROM user_group_members WHERE user_id = ${user.id}::int))))`;
}
