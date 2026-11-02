import { expect, it } from 'vitest';
import { t } from '.';

it('interpolates variables', () => {
  expect(t('progress.childDone', { done: 21, total: 27 })).toBe('21 of 27 done');
});
it('selects plural forms by count (copy.md section 4)', () => {
  expect(t('workItem.count', { count: 1 })).toBe('1 work item');
  expect(t('workItem.count', { count: 87 })).toBe('87 work items');
});
it('holds copy.md wording exactly', () => {
  expect(t('empty.column')).toBe('No work items. Create a work item to get started.');
  expect(t('common.add')).toBe('Add…');
  expect(t('workItem.logEntry', { name: 'Asha', duration: '2h', timeAgo: 'yesterday' })).toBe('Asha logged 2h · yesterday');
});
