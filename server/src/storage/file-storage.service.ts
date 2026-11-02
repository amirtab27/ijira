import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createReadStream, ReadStream } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

/** Same depth from src/ and dist/, so server/uploads in both (already ignored by git). */
export function storageRoot(): string {
  return process.env.FILE_STORAGE_DIR ?? resolve(__dirname, '../../uploads');
}

/** Files on local disk under random names. The database holds the original name and type; the disk holds only bytes. */
@Injectable()
export class FileStorage {
  private ready: Promise<unknown> | null = null;

  private async root(): Promise<string> {
    const root = storageRoot();
    this.ready ??= mkdir(root, { recursive: true });
    await this.ready;
    return root;
  }

  async save(data: Buffer, prefix = 'f'): Promise<string> {
    const name = `${prefix}-${randomUUID()}`;
    await writeFile(join(await this.root(), name), data, { flag: 'wx' });
    return name;
  }

  async open(name: string): Promise<ReadStream> {
    return createReadStream(join(await this.root(), this.safe(name)));
  }

  /** Best effort: a file already gone is not an error. */
  async remove(name: string | null): Promise<void> {
    if (name) await rm(join(await this.root(), this.safe(name)), { force: true });
  }

  /** Stored names are ours, but they come back from the database, so path tricks are refused anyway. */
  private safe(name: string): string {
    if (!/^[a-z]+-[0-9a-f-]{36}$/.test(name)) throw new Error('Unsafe stored file name');
    return name;
  }
}
