import { Lozenge, type StatusCategory as LozengeCategory } from '../../components';
import type { ApiSchemas } from '../../api/client';
import { t, type StringKey } from '../../i18n';

export type StatusCategory = ApiSchemas['StatusCategory'];
export const CATEGORIES: StatusCategory[] = ['todo', 'in_progress', 'done'];
export const CATEGORY_LABEL: Record<StatusCategory, StringKey> = { todo: 'statusAdmin.todo', in_progress: 'statusAdmin.in_progress', done: 'statusAdmin.done' };
export const categoryText = (c: StatusCategory): string => t(CATEGORY_LABEL[c]);
const LOZENGE: Record<StatusCategory, LozengeCategory> = { todo: 'todo', in_progress: 'inProgress', done: 'done' };

export function StatusLozenge({ name, category }: { name: string; category: StatusCategory }) {
  return <Lozenge category={LOZENGE[category]}>{name}</Lozenge>;
}
