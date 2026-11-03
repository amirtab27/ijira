import { useParams } from 'react-router-dom';
import { usePageTitle } from '../../app/session';
import { t } from '../../i18n';
import { useWorkItem } from './data';
import { WorkItemView } from './WorkItemView';

/** /browse/KEY (U-WIV, NV-04). */
export function WorkItemPage() {
  const { key = '' } = useParams();
  const item = useWorkItem(key);
  usePageTitle(item.data ? t('item.titleTab', { key: item.data.key, summary: item.data.summary }) : t('item.page'));
  return <WorkItemView itemKey={key} form="page" />;
}
