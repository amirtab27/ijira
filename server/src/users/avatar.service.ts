import { Inject, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { ApiError } from '../common/api-error';
import { DATABASE, Database } from '../db/database.module';
import { FileStorage } from '../storage/file-storage.service';
import type { UserDto } from './users.dto';
import { UsersService } from './users.service';

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

/** The type is read from the bytes, never from what the browser says. SVG is not accepted: it can carry script. */
export function sniffImage(b: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length >= 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

/** US-03, P-32. */
@Injectable()
export class AvatarService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly storage: FileStorage,
    private readonly users: UsersService,
    private readonly audit: AuditService,
  ) {}

  async upload(userId: number, file: { buffer: Buffer; size: number } | undefined): Promise<UserDto> {
    if (!file || file.size === 0) throw ApiError.validation([{ field: 'file', message: 'Choose an image.' }]);
    if (!sniffImage(file.buffer)) throw ApiError.validation([{ field: 'file', message: 'Choose a JPEG, PNG or WebP image.' }]);
    const stored = await this.storage.save(file.buffer, 'avatar');
    const old = await this.db.transaction().execute(async (trx) => {
      const before = await trx.selectFrom('users').select('avatar_file').where('id', '=', userId).forUpdate().executeTakeFirstOrThrow();
      // The query string changes with every upload, so browsers do not keep showing the old picture.
      await trx.updateTable('users').set({ avatar: `/api/v1/avatars/${userId}?v=${randomBytes(4).toString('hex')}`, avatar_file: stored }).where('id', '=', userId).execute();
      await this.audit.record({ actorId: userId, action: 'user.avatar.upload', entity: 'user', entityId: userId }, trx);
      return before.avatar_file;
    });
    await this.storage.remove(old);
    return this.users.get(userId);
  }

  async remove(userId: number): Promise<void> {
    const old = await this.db.transaction().execute(async (trx) => {
      const before = await trx.selectFrom('users').select('avatar_file').where('id', '=', userId).forUpdate().executeTakeFirstOrThrow();
      await trx.updateTable('users').set({ avatar: null, avatar_file: null }).where('id', '=', userId).execute();
      await this.audit.record({ actorId: userId, action: 'user.avatar.remove', entity: 'user', entityId: userId }, trx);
      return before.avatar_file;
    });
    await this.storage.remove(old);
  }

  async read(userId: number): Promise<{ data: Buffer; mimeType: string }> {
    const row = await this.db.selectFrom('users').select('avatar_file').where('id', '=', userId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!row?.avatar_file) throw ApiError.notFound();
    const chunks: Buffer[] = [];
    for await (const chunk of await this.storage.open(row.avatar_file)) chunks.push(chunk as Buffer);
    const data = Buffer.concat(chunks);
    const mimeType = sniffImage(data);
    if (!mimeType) throw ApiError.notFound();
    return { data, mimeType };
  }
}
