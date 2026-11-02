import { ChevronDown, ChevronRight, Star } from 'lucide-react';
import { useId, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { t } from '../i18n';
import { cx } from '../lib/cx';
import styles from './TreeNav.module.css';

export interface TreeNode {
  id: string;
  label: string;
  icon?: ReactNode;
  to: string;
  starred?: boolean;
  children?: TreeNode[];
}

export interface TreeNavProps {
  'aria-label': string;
  nodes: TreeNode[];
  selectedId?: string;
  /** Persisted by the shell (NV-02). */
  expandedIds: ReadonlySet<string>;
  onExpandedChange: (ids: Set<string>) => void;
}

interface Flat {
  node: TreeNode;
  parentId: string | null;
}

/** Tree pattern for the sidebar: Up and Down move, Right expands, Left collapses, Enter follows. */
export function TreeNav({ 'aria-label': ariaLabel, nodes, selectedId, expandedIds, onExpandedChange }: TreeNavProps) {
  const flat = useMemo(() => {
    const out: Flat[] = [];
    const visit = (list: TreeNode[], parentId: string | null) => {
      for (const node of list) {
        out.push({ node, parentId });
        if (node.children && expandedIds.has(node.id)) visit(node.children, node.id);
      }
    };
    visit(nodes, null);
    return out;
  }, [nodes, expandedIds]);

  const idBase = useId();
  const [focusId, setFocusId] = useState<string | null>(null);
  const rovingId = flat.some((f) => f.node.id === focusId)
    ? focusId
    : flat.some((f) => f.node.id === selectedId) ? selectedId : flat[0]?.node.id;

  const setExpanded = (id: string, expanded: boolean) => {
    const next = new Set(expandedIds);
    if (expanded) next.add(id);
    else next.delete(id);
    onExpandedChange(next);
  };
  const focusNode = (root: HTMLElement, id: string) => {
    setFocusId(id);
    root.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(id)}"]`)?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const index = flat.findIndex((f) => f.node.id === (e.target as HTMLElement).dataset.nodeId);
    if (index < 0) return;
    const { node, parentId } = flat[index];
    const isExpanded = expandedIds.has(node.id);
    const go = (id?: string) => { if (id) focusNode(e.currentTarget, id); };
    switch (e.key) {
      case 'ArrowDown': go(flat[index + 1]?.node.id); break;
      case 'ArrowUp': go(flat[index - 1]?.node.id); break;
      case 'Home': go(flat[0]?.node.id); break;
      case 'End': go(flat[flat.length - 1]?.node.id); break;
      case 'ArrowRight':
        if (node.children?.length) {
          if (isExpanded) go(node.children[0].id);
          else setExpanded(node.id, true);
        }
        break;
      case 'ArrowLeft':
        if (node.children?.length && isExpanded) setExpanded(node.id, false);
        else go(parentId ?? undefined);
        break;
      case 'Enter':
        (e.target as HTMLElement).querySelector<HTMLAnchorElement>(':scope > div a')?.click();
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  const renderNodes = (list: TreeNode[], level: number): ReactNode =>
    list.map((node) => {
      const hasChildren = Boolean(node.children?.length);
      const expanded = expandedIds.has(node.id);
      return (
        <li
          key={node.id}
          role="treeitem"
          data-node-id={node.id}
          tabIndex={node.id === rovingId ? 0 : -1}
          aria-level={level}
          aria-expanded={hasChildren ? expanded : undefined}
          aria-selected={node.id === selectedId}
          aria-labelledby={`${idBase}-${node.id}`}
          className={styles.item}
          onFocus={(e) => { if (e.target === e.currentTarget) setFocusId(node.id); }}
        >
          <div className={cx(styles.row, node.id === selectedId && styles.selected)} style={{ paddingLeft: `calc(var(--space-200) * ${level - 1} + var(--space-050))` }}>
            {hasChildren ? (
              <span
                aria-hidden="true"
                className={styles.chevron}
                onClick={() => setExpanded(node.id, !expanded)}
              >
                {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </span>
            ) : (
              <span className={styles.chevron} />
            )}
            {node.icon && <span className={styles.icon}>{node.icon}</span>}
            <span id={`${idBase}-${node.id}`} className={styles.link}>
              <Link to={node.to} tabIndex={-1} className={styles.linkText}>{node.label}</Link>
              {node.starred && <span className="sr-only">, {t('tree.starred')}</span>}
            </span>
            {node.starred && <Star size={16} aria-hidden="true" className={styles.star} />}
          </div>
          {hasChildren && expanded && (
            <ul role="group" className={styles.list}>{renderNodes(node.children ?? [], level + 1)}</ul>
          )}
        </li>
      );
    });

  return (
    <ul role="tree" aria-label={ariaLabel} className={styles.list} onKeyDown={onKeyDown}>
      {renderNodes(nodes, 1)}
    </ul>
  );
}
