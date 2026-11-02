import { hashPassword, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../auth/password';
import type { Database } from '../db/database.module';
import { USERNAME_PATTERN } from './users.dto';

export type BootstrapInput = { username: string; displayName: string; email: string; password: string };

/**
 * Accounts are made by site admins (A-01), so the first admin needs another way in. Refuses once an active
 * admin exists, which also makes it the recovery path if every admin has somehow gone.
 */
export async function bootstrapAdmin(db: Database, input: BootstrapInput): Promise<number> {
  if (!USERNAME_PATTERN.test(input.username)) throw new Error('The username must be 2 to 64 letters, digits, dots, underscores or hyphens.');
  if (!input.email.includes('@')) throw new Error('The email is not valid.');
  if (!input.displayName.trim()) throw new Error('A display name is required.');
  if (input.password.length < PASSWORD_MIN_LENGTH || input.password.length > PASSWORD_MAX_LENGTH) {
    throw new Error(`The password must be ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters.`);
  }
  const passwordHash = await hashPassword(input.password);

  return db.transaction().execute(async (trx) => {
    const existing = await trx
      .selectFrom('users')
      .select('id')
      .where('site_role', '=', 'admin')
      .where('active', '=', true)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (existing) throw new Error('An active site admin already exists. Use the API to create more users.');

    const { id } = await trx
      .insertInto('users')
      .values({ username: input.username, name: input.displayName.trim(), email: input.email, password_hash: passwordHash, site_role: 'admin' })
      .returning('id')
      .executeTakeFirstOrThrow();
    await trx
      .insertInto('audit_log')
      .values({ actor_id: null, action: 'user.bootstrap_admin', entity: 'user', entity_id: String(id) })
      .execute();
    return id;
  });
}
