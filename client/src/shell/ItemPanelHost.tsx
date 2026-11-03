import { useNavigate, useSearchParams } from 'react-router-dom';
import { SidePanel } from '../components';
import { t } from '../i18n';
import { itemUrl } from '../pages/workItem/data';
import { WorkItemView } from '../pages/workItem/WorkItemView';

/** The item side panel: `?item=KEY` on any page opens it; Back closes it (work-item-view.md section 1). */
export function ItemPanelHost() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const key = params.get('item');
  const boardId = Number(params.get('board')) || undefined;
  if (!key) return null;
  const close = () => {
    const next = new URLSearchParams(params);
    next.delete('item');
    next.delete('board');
    setParams(next);
  };
  return (
    <SidePanel open onOpenChange={(open) => { if (!open) close(); }} title={t('item.page')} closeOnOutsideClick={false}>
      <WorkItemView itemKey={key} form="panel" boardId={boardId} onClose={close} onOpenFull={() => navigate(itemUrl(key))} />
    </SidePanel>
  );
}
