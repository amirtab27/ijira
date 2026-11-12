import { Extension, type JSONContent } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import LinkExtension from '@tiptap/extension-link';
import Mention from '@tiptap/extension-mention';
import Placeholder from '@tiptap/extension-placeholder';
import Table from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import type { SuggestionKeyDownProps, SuggestionProps } from '@tiptap/suggestion';
import {
  Bold, Code, Columns2, Heading1, Heading2, Heading3, Image as ImageIcon, Italic, Link as LinkIcon, List, ListOrdered, Rows2, Table as TableIcon, Trash2,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { t, type StringKey } from '../i18n';
import { cx } from '../lib/cx';
import { Avatar, type AvatarUser } from './Avatar';
import { Button } from './Button';
import { MessageBanner } from './MessageBanner';
import { Popover } from './Popover';
import styles from './RichTextEditor.module.css';
import { Spinner } from './Spinner';
import { TextField } from './TextField';

/** ProseMirror JSON. The stored format is still to be agreed with BE (components.md). */
export type RichTextDoc = JSONContent;
export type MentionUser = AvatarUser;

export interface RichTextEditorProps {
  value?: RichTextDoc | null;
  /** Initial content as HTML, as the API stores it. Used when `value` is absent. */
  html?: string | null;
  onChange?: (value: RichTextDoc, html: string) => void;
  /** Accessible name of the text area. */
  label?: string;
  /** Full: description. Compact: comment, work description. */
  variant?: 'full' | 'compact';
  /** Rendering only, with no toolbar. */
  readOnly?: boolean;
  /** Starts as a single line that opens the editor when used. */
  collapsedPlaceholder?: string;
  placeholder?: string;
  /** Shows Save and Cancel. Ctrl/Cmd+Enter also saves. */
  onSave?: (value: RichTextDoc, html: string) => void;
  onCancel?: () => void;
  saving?: boolean;
  /** Returns the uploaded image's URL. Omit to hide the image button. */
  uploadImage?: (file: File) => Promise<string>;
  /** Returns the people matching what follows `@`. Omit to turn off mentions. */
  searchMentions?: (query: string) => Promise<MentionUser[]>;
  autoFocus?: boolean;
  /** Save stays enabled with no content, for a field that may be cleared. Off by default so an empty comment can't be saved. */
  allowEmptySave?: boolean;
}

const SAFE_PROTOCOLS = /^(https?:|mailto:|\/(?!\/))/i;
export const isSafeHref = (href: string) => SAFE_PROTOCOLS.test(href.trim());

interface MentionState {
  items: MentionUser[];
  active: number;
  rect: DOMRect | null;
  command: (attrs: { id: string; label: string }) => void;
}

interface ToolButton {
  id: string;
  label: string;
  icon: LucideIcon;
  active?: boolean;
  run: () => void;
}

/** Toolbar pattern: one Tab stop, arrow keys between buttons. */
function Toolbar({ editor, variant, uploadImage, onUploadStart, onUploadEnd }: {
  editor: Editor;
  variant: 'full' | 'compact';
  uploadImage?: RichTextEditorProps['uploadImage'];
  onUploadStart: () => void;
  onUploadEnd: (ok: boolean) => void;
}) {
  const [focusIndex, setFocusIndex] = useState(0);
  const [linkOpen, setLinkOpen] = useState(false);
  const [href, setHref] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const chain = () => editor.chain().focus();

  const buttons: ToolButton[] = [];
  const add = (id: string, labelKey: StringKey, icon: LucideIcon, run: () => void, active?: boolean, vars?: Record<string, number>) =>
    buttons.push({ id, label: t(labelKey, vars), icon, run, active });

  if (variant === 'full') {
    ([[1, Heading1], [2, Heading2], [3, Heading3]] as const).forEach(([level, icon]) =>
      add(`h${level}`, 'editor.heading', icon, () => chain().toggleHeading({ level }).run(), editor.isActive('heading', { level }), { level }));
  }
  add('bold', 'editor.bold', Bold, () => chain().toggleBold().run(), editor.isActive('bold'));
  add('italic', 'editor.italic', Italic, () => chain().toggleItalic().run(), editor.isActive('italic'));
  add('bullets', 'editor.bulletList', List, () => chain().toggleBulletList().run(), editor.isActive('bulletList'));
  add('numbers', 'editor.orderedList', ListOrdered, () => chain().toggleOrderedList().run(), editor.isActive('orderedList'));
  add('code', 'editor.code', Code, () => chain().toggleCodeBlock().run(), editor.isActive('codeBlock'));
  if (uploadImage) add('image', 'editor.image', ImageIcon, () => fileRef.current?.click());
  if (variant === 'full') {
    add('table', 'editor.table', TableIcon, () => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run());
    if (editor.isActive('table')) {
      add('tableRow', 'editor.tableAddRow', Rows2, () => chain().addRowAfter().run());
      add('tableColumn', 'editor.tableAddColumn', Columns2, () => chain().addColumnAfter().run());
      add('tableDelete', 'editor.tableDelete', Trash2, () => chain().deleteTable().run());
    }
  }
  const linkIndex = buttons.length;
  const count = linkIndex + 1;
  const roving = Math.min(focusIndex, count - 1);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!delta && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const next = delta ? (roving + delta + count) % count : e.key === 'Home' ? 0 : count - 1;
    setFocusIndex(next);
    barRef.current?.querySelectorAll<HTMLButtonElement>('button[data-tool]')[next]?.focus();
  };

  const applyLink = () => {
    const url = href.trim();
    if (!url) chain().unsetLink().run();
    else if (isSafeHref(url)) chain().extendMarkRange('link').setLink({ href: url }).run();
    else return;
    setLinkOpen(false);
  };

  return (
    <div ref={barRef} role="toolbar" aria-label={t('editor.toolbar')} aria-controls={undefined} className={styles.toolbar} onKeyDown={onKeyDown}>
      {buttons.map((b, i) => (
        <Button
          key={b.id}
          data-tool={b.id}
          variant="icon"
          size="compact"
          label={b.label}
          selected={b.active}
          aria-pressed={b.active === undefined ? undefined : b.active}
          tabIndex={i === roving ? 0 : -1}
          icon={<b.icon size={16} aria-hidden="true" />}
          onClick={b.run}
        />
      ))}
      <Popover
        open={linkOpen}
        onOpenChange={(open) => {
          if (open) setHref((editor.getAttributes('link').href as string | undefined) ?? '');
          setLinkOpen(open);
        }}
        aria-label={t('editor.link')}
        trigger={
          <Button
            data-tool="link"
            variant="icon"
            size="compact"
            label={t('editor.link')}
            selected={editor.isActive('link')}
            tabIndex={roving === linkIndex ? 0 : -1}
            icon={<LinkIcon size={16} aria-hidden="true" />}
          />
        }
      >
        <div className={styles.linkForm}>
          <TextField
            label={t('editor.linkUrl')}
            value={href}
            onValueChange={setHref}
            error={href.trim() && !isSafeHref(href) ? t('editor.linkInvalid') : undefined}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                applyLink();
              }
            }}
          />
          <div className={styles.linkActions}>
            {editor.isActive('link') && (
              <Button
                size="compact"
                variant="subtle"
                onClick={() => {
                  chain().extendMarkRange('link').unsetLink().run();
                  setLinkOpen(false);
                }}
              >
                {t('editor.linkRemove')}
              </Button>
            )}
            <Button size="compact" variant="primary" onClick={applyLink}>{t('editor.linkApply')}</Button>
          </div>
        </div>
      </Popover>
      {uploadImage && (
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          aria-hidden="true"
          tabIndex={-1}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            onUploadStart();
            try {
              const src = await uploadImage(file);
              chain().setImage({ src }).run();
              onUploadEnd(true);
            } catch {
              onUploadEnd(false);
            }
          }}
        />
      )}
    </div>
  );
}

function MentionList({ state, listId }: { state: MentionState; listId: string }) {
  return createPortal(
    <ul
      id={listId}
      role="listbox"
      aria-label={t('editor.mentionList')}
      className={styles.mentions}
      style={{ left: state.rect?.left ?? 0, top: (state.rect?.bottom ?? 0) + 4 }}
    >
      {state.items.map((user, i) => (
        <li
          key={user.id}
          id={`${listId}-${i}`}
          role="option"
          aria-selected={i === state.active}
          className={cx(styles.mention, i === state.active && styles.mentionActive)}
          onMouseDown={(e) => {
            e.preventDefault();
            state.command({ id: user.id, label: user.name });
          }}
        >
          <Avatar user={user} size="small" showTooltip={false} />
          <span>{user.name}</span>
        </li>
      ))}
    </ul>,
    document.body,
  );
}

export default function RichTextEditorImpl({
  value, html, onChange, label, variant = 'full', readOnly, collapsedPlaceholder, placeholder, onSave, onCancel, saving, uploadImage, searchMentions, autoFocus, allowEmptySave,
}: RichTextEditorProps) {
  const [expanded, setExpanded] = useState(!collapsedPlaceholder);
  const [isEmpty, setIsEmpty] = useState(!(value ?? html));
  const focusOnOpen = useRef(false);
  const [upload, setUpload] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [mention, setMention] = useState<MentionState | null>(null);
  const mentionRef = useRef<MentionState | null>(null);
  mentionRef.current = mention;
  const baseId = useId();
  const listId = `${baseId}-mentions`;
  const searchRef = useRef(searchMentions);
  searchRef.current = searchMentions;
  const saveRef = useRef(onSave);
  saveRef.current = onSave;
  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  const name = label ?? t('editor.content');

  const editor = useEditor({
    editable: !readOnly && !saving,
    autofocus: autoFocus || Boolean(collapsedPlaceholder) ? 'end' : false,
    content: value ?? html ?? undefined,
    editorProps: {
      attributes: {
        class: styles.content,
        ...(readOnly ? {} : { role: 'textbox', 'aria-multiline': 'true', 'aria-label': name }),
      },
    },
    onUpdate: ({ editor: ed }) => { setIsEmpty(ed.isEmpty); changeRef.current?.(ed.getJSON(), ed.getHTML()); },
    extensions: [
      StarterKit,
      LinkExtension.configure({ openOnClick: Boolean(readOnly), autolink: true, isAllowedUri: (url) => isSafeHref(url ?? ''), HTMLAttributes: { rel: 'noopener noreferrer nofollow' } }),
      Image,
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      ...(placeholder ? [Placeholder.configure({ placeholder })] : []),
      Mention.configure({
        HTMLAttributes: { class: styles.mentionNode },
        suggestion: {
          items: async ({ query }) => (searchRef.current ? searchRef.current(query) : []),
          allow: () => Boolean(searchRef.current),
          render: () => {
            const sync = (props: SuggestionProps<MentionUser>, active: number) =>
              setMention({
                items: props.items,
                active,
                rect: props.clientRect?.() ?? null,
                command: (attrs) => props.command(attrs),
              });
            return {
              onStart: (props) => sync(props, 0),
              onUpdate: (props) => sync(props, 0),
              onExit: () => setMention(null),
              onKeyDown: ({ event }: SuggestionKeyDownProps) => {
                const current = mentionRef.current;
                if (!current || current.items.length === 0) return false;
                const size = current.items.length;
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  const delta = event.key === 'ArrowDown' ? 1 : -1;
                  setMention({ ...current, active: (current.active + delta + size) % size });
                  return true;
                }
                if (event.key === 'Enter') {
                  const user = current.items[current.active];
                  current.command({ id: user.id, label: user.name });
                  return true;
                }
                if (event.key === 'Escape') {
                  setMention(null);
                  return true;
                }
                return false;
              },
            };
          },
        },
      }),
      Extension.create({
        name: 'submitShortcut',
        addKeyboardShortcuts: () => ({
          'Mod-Enter': ({ editor: ed }) => {
            if (!saveRef.current) return false;
            saveRef.current(ed.getJSON(), ed.getHTML());
            return true;
          },
        }),
      }),
    ],
  }, [readOnly]);

  useEffect(() => {
    editor?.setEditable(!readOnly && !saving);
  }, [editor, readOnly, saving]);

  // Combobox wiring for @mentions, on the editable element itself.
  useEffect(() => {
    const dom = editor?.view.dom;
    if (!dom || readOnly) return;
    if (mention && mention.items.length > 0) {
      dom.setAttribute('aria-controls', listId);
      dom.setAttribute('aria-expanded', 'true');
      dom.setAttribute('aria-activedescendant', `${listId}-${mention.active}`);
    } else {
      dom.removeAttribute('aria-controls');
      dom.removeAttribute('aria-expanded');
      dom.removeAttribute('aria-activedescendant');
    }
  }, [editor, mention, listId, readOnly]);

  // Opening the collapsed editor puts the caret in it (the editor is created before it is shown, so its own autofocus is lost).
  useEffect(() => {
    if (expanded && focusOnOpen.current && editor) { focusOnOpen.current = false; editor.commands.focus('end'); }
  }, [expanded, editor]);

  if (readOnly) return <EditorContent editor={editor} className={styles.readOnly} />;

  if (!expanded) {
    return (
      <button type="button" className={styles.collapsed} onClick={() => { focusOnOpen.current = true; setExpanded(true); }}>
        {collapsedPlaceholder}
      </button>
    );
  }

  return (
    <div
      className={styles.editor}
      aria-busy={saving || undefined}
      onKeyDown={(e) => {
        // The editor handled it, so an enclosing dialog mustn't submit too.
        if (onSave && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.stopPropagation();
      }}
    >
      {editor && (
        <Toolbar
          editor={editor}
          variant={variant}
          uploadImage={uploadImage}
          onUploadStart={() => setUpload('busy')}
          onUploadEnd={(ok) => setUpload(ok ? 'idle' : 'failed')}
        />
      )}
      {upload === 'busy' && (
        <div role="status" className={styles.uploading}><Spinner delayed={false} /> {t('editor.uploading')}</div>
      )}
      {upload === 'failed' && <MessageBanner type="error">{t('editor.uploadFailed')}</MessageBanner>}
      <EditorContent editor={editor} className={cx(styles.area, variant === 'compact' && styles.areaCompact)} />
      {mention && mention.items.length > 0 && <MentionList state={mention} listId={listId} />}
      {(onSave || onCancel) && (
        <div className={styles.actions}>
          {onSave && (
            <Button variant="primary" size="compact" loading={saving} disabled={isEmpty && !allowEmptySave} onClick={() => editor && onSave(editor.getJSON(), editor.getHTML())}>
              {t('common.save')}
            </Button>
          )}
          {onCancel && (
            <Button
              variant="subtle"
              size="compact"
              disabled={saving}
              onClick={() => {
                if (collapsedPlaceholder) setExpanded(false);
                onCancel();
              }}
            >
              {t('common.cancel')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
