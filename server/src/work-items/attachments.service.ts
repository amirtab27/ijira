import { Inject, Injectable } from '@nestjs/common';
import type { ReadStream } from 'node:fs';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { DATABASE, Database } from '../db/database.module';
import { FileStorage } from '../storage/file-storage.service';
import type { UserSummaryDto } from '../users/users.dto';
import { SUMMARY_COLUMNS, toSummary } from '../users/users.service';
import { AttachmentDto, AttachmentListDto } from './collaboration.dto';
import { ItemGate } from './item-gate.service';
import { recordHistory } from './item-support';

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
/** Only these are shown inline. Anything else, SVG and HTML included, is always a download, so an upload cannot run in our origin. */
const INLINE_IMAGES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

export type UploadedFile = { originalname: string; mimetype: string; size: number; buffer: Buffer };

/** Multer reads the name as Latin-1; browsers send UTF-8. */
export function fileNameOf(file: UploadedFile): string {
  const name = Buffer.from(file.originalname, 'latin1').toString('utf8').replace(/[\\/\u0000-\u001f]/g, '_').trim();
  return (name || 'file').slice(0, 255);
}

@Injectable()
export class AttachmentsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly gate: ItemGate,
    private readonly storage: FileStorage,
    private readonly audit: AuditService,
  ) {}

  async list(key: string, user: AuthUser): Promise<AttachmentListDto> {
    const { item, context } = await this.gate.open(key, user);
    const rows = await this.db.selectFrom('attachments').selectAll().where('work_item_id', '=', item.id).where('deleted_at', 'is', null).orderBy('id').execute();
    const people = new Map<number, UserSummaryDto>(rows.length ? (await this.db.selectFrom('users').select(SUMMARY_COLUMNS).where('id', 'in', [...new Set(rows.map((r) => r.user_id))]).execute()).map((u) => [u.id, toSummary(u)]) : []);
    const items = rows.map((r) => this.dto(r, people.get(r.user_id) ?? null, this.mayDelete(r.user_id, user, context, item.archived_at !== null)));
    return { items };
  }

  async upload(key: string, file: UploadedFile | undefined, user: AuthUser): Promise<AttachmentDto> {
    const { item } = await this.gate.open(key, user, 'edit_items', true);
    if (!file || file.size === 0) throw ApiError.validation([{ field: 'file', message: 'Choose a file that is not empty.' }]);
    const filename = fileNameOf(file);
    const stored = await this.storage.save(file.buffer, 'att');
    try {
      const id = await this.db.transaction().execute(async (trx) => {
        const row = await trx
          .insertInto('attachments')
          .values({ work_item_id: item.id, user_id: user.id, filename, stored_name: stored, mime_type: file.mimetype || 'application/octet-stream', size_bytes: file.size })
          .returning('id')
          .executeTakeFirstOrThrow();
        await recordHistory(trx, item.id, user.id, [{ field: 'attachment', old: null, new: filename }]);
        await this.audit.record({ actorId: user.id, action: 'attachment.create', entity: 'work_item', entityId: item.id, detail: { attachmentId: row.id, filename, size: file.size } }, trx);
        return row.id;
      });
      const row = await this.db.selectFrom('attachments').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
      return this.dto(row, toSummaryOrNull(await this.person(user.id)), true);
    } catch (e) {
      await this.storage.remove(stored);
      throw e;
    }
  }

  /** Reading follows Browse space on the item's space, as everything else does. */
  async content(id: number, user: AuthUser): Promise<{ stream: ReadStream; filename: string; mimeType: string; size: number; inline: boolean }> {
    const row = await this.locate(id);
    await this.gate.open(row.itemKey, user);
    return { stream: await this.storage.open(row.stored_name), filename: row.filename, mimeType: row.mime_type, size: row.size_bytes, inline: INLINE_IMAGES.has(row.mime_type) };
  }

  async remove(id: number, user: AuthUser): Promise<void> {
    const row = await this.locate(id);
    const { item, context } = await this.gate.open(row.itemKey, user, 'edit_items', true);
    if (!this.mayDelete(row.user_id, user, context, false)) throw ApiError.forbidden();
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('attachments').set({ deleted_at: new Date() }).where('id', '=', id).execute();
      await recordHistory(trx, item.id, user.id, [{ field: 'attachment', old: row.filename, new: null }]);
      await this.audit.record({ actorId: user.id, action: 'attachment.delete', entity: 'work_item', entityId: item.id, detail: { attachmentId: id, filename: row.filename } }, trx);
    });
    // The file goes after the row, so a failure leaves an orphan file rather than a dangling row.
    await this.storage.remove(row.stored_name);
  }

  private mayDelete(uploaderId: number, user: AuthUser, context: { permissions: Set<string> }, archived: boolean): boolean {
    if (archived || !context.permissions.has('edit_items')) return false;
    return uploaderId === user.id || context.permissions.has('delete_items'); // P-93: Integra's Jira lets only site admins remove other people's files
  }

  private async locate(id: number) {
    const row = await this.db
      .selectFrom('attachments as a')
      .innerJoin('work_items as i', 'i.id', 'a.work_item_id')
      .select(['a.id', 'a.user_id', 'a.filename', 'a.stored_name', 'a.mime_type', 'a.size_bytes', 'i.key as itemKey'])
      .where('a.id', '=', id)
      .where('a.deleted_at', 'is', null)
      .where('i.deleted_at', 'is', null)
      .executeTakeFirst();
    if (!row) throw ApiError.notFound();
    return row;
  }

  private person(id: number) {
    return this.db.selectFrom('users').select(SUMMARY_COLUMNS).where('id', '=', id).executeTakeFirst();
  }

  private dto(r: { id: number; filename: string; mime_type: string; size_bytes: number; created_at: unknown }, uploadedBy: UserSummaryDto | null, canDelete: boolean): AttachmentDto {
    return {
      id: r.id,
      filename: r.filename,
      mimeType: r.mime_type,
      sizeBytes: r.size_bytes,
      isImage: INLINE_IMAGES.has(r.mime_type),
      contentUrl: `/api/v1/attachments/${r.id}/content`,
      uploadedBy,
      canDelete,
      createdAt: (r.created_at as Date).toISOString(),
    };
  }
}

function toSummaryOrNull(row: Parameters<typeof toSummary>[0] | undefined): UserSummaryDto | null {
  return row ? toSummary(row) : null;
}
