import { Injectable, PipeTransform } from '@nestjs/common';
import { ApiError } from './api-error';

const MAX_INT4 = 2_147_483_647;

/** An id that cannot exist is simply not found, and never reaches the database as an out-of-range value. */
@Injectable()
export class IdParamPipe implements PipeTransform<string, number> {
  transform(value: string): number {
    const id = /^[1-9]\d{0,9}$/.test(value) ? Number(value) : 0;
    if (id < 1 || id > MAX_INT4) throw ApiError.notFound();
    return id;
  }
}
