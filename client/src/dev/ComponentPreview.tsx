// Development-only gallery. Sample data here is not product copy, so it is exempt from N-I18N.
import { Bug, Eye, Inbox, Pencil, Share2, Trash2, Ellipsis } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { api } from '../api/client';
import {
  Avatar, AvatarGroup, Breadcrumbs, Button, Checkbox, ChildProgress, ConfirmDialog, ContentTabs, CountBadge, DatePicker, DateTimePicker,
  DraggableItem, DragDrop, DropdownMenu, DropZone, DurationField, EmptyState, InlineEdit, InteractiveLozenge, Lozenge, MessageBanner, Modal,
  MultiSelect, NoResults, PageTabs, Popover, PriorityIcon, RadioGroup, RichTextEditor, SegmentedProgress, Select, SidePanel, Skeleton, Spinner,
  Table, Tag, TextArea, TextField, TimeProgress, Toggle, Tooltip, TreeNav, UserPicker, useToast, WorkTypeIcon,
  type AvatarUser, type SelectOption, type TableSort,
} from '../components';
import styles from './ComponentPreview.module.css';


const USERS: AvatarUser[] = [
  { id: 'u1', name: 'Asha Raman' },
  { id: 'u2', name: 'Ben Okafor' },
  { id: 'u3', name: 'Chen Li' },
  { id: 'u4', name: 'Dana Silva' },
  { id: 'u5', name: 'Elif Kaya' },
  { id: 'u6', name: 'Farid Noor' },
  { id: 'u7', name: 'Gita Rao' },
];
const FORMER: AvatarUser = { id: 'u9', name: 'Hal Moore', deactivated: true };
const OPTIONS: SelectOption[] = ['Backend', 'Frontend', 'Design', 'QA'].map((label) => ({ value: label, label }));

interface Row { key: string; summary: string; points: number }
const ROWS: Row[] = [
  { key: 'PTB-58', summary: 'Sign-in page', points: 3 },
  { key: 'PTB-59', summary: 'Session timeout', points: 5 },
  { key: 'PTB-60', summary: 'Profile page', points: 2 },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <h2 className={styles.heading}>{title}</h2>
      <div className={styles.row}>{children}</div>
    </section>
  );
}

function ContractCheck() {
  const [result, setResult] = useState('not called');
  return (
    <div className={styles.row}>
      <Button
        onClick={async () => {
          const { data, response } = await api.GET('/api/v1/settings/public');
          setResult(`${response.status} ${data?.productName ?? ''}`);
        }}
      >
        GET /api/v1/settings/public
      </Button>
      <span data-testid="contract-result">{result}</span>
    </div>
  );
}

export default function ComponentPreview() {
  const toast = useToast();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('PTB');
  const [area, setArea] = useState('');
  const [duration, setDuration] = useState('2w 4d 6h 45m');
  const [single, setSingle] = useState<SelectOption | null>(OPTIONS[0]);
  const [multi, setMulti] = useState<SelectOption[]>(OPTIONS.slice(0, 2));
  const [assignee, setAssignee] = useState<AvatarUser | null>(FORMER);
  const [due, setDue] = useState<string | null>('2026-10-30');
  const [started, setStarted] = useState<string | null>('2026-10-30T09:45:00.000Z');
  const [avatarFilter, setAvatarFilter] = useState<string[]>(['u2']);
  const [modal, setModal] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [panel, setPanel] = useState(false);
  const [modalValue, setModalValue] = useState<SelectOption | null>(null);
  const [dirtyText, setDirtyText] = useState('');
  const [inline, setInline] = useState('Edit this summary');
  const [emptyInline, setEmptyInline] = useState('');
  const [sort, setSort] = useState<TableSort | null>({ columnId: 'key', direction: 'ascending' });
  const [selected, setSelected] = useState<Set<string>>(new Set(['PTB-59']));
  const [expanded, setExpanded] = useState<Set<string>>(new Set(['s1']));
  const [checked, setChecked] = useState(true);
  const [radio, setRadio] = useState('new');
  const [toggle, setToggle] = useState(true);
  const [dragged, setDragged] = useState<string | null>(null);
  const [droppedIn, setDroppedIn] = useState('todo');

  const rows = useMemo(() => {
    if (!sort) return ROWS;
    const sign = sort.direction === 'ascending' ? 1 : -1;
    return [...ROWS].sort((a, b) => a.key.localeCompare(b.key) * sign);
  }, [sort]);

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Component preview</h1>

      <Section title="Button">
        <Button variant="primary">Primary</Button>
        <Button>Default</Button>
        <Button variant="subtle">Subtle</Button>
        <Button variant="danger">Danger</Button>
        <Button variant="icon" label="More actions" icon={<Ellipsis size={20} aria-hidden="true" />} />
        <Button selected>Selected</Button>
        <Button loading variant="primary">Loading</Button>
        <Button disabled>Disabled</Button>
        <Button disabledReason="You need Manage sprints">Explained</Button>
        <Button size="compact">Compact</Button>
      </Section>

      <Section title="Text field">
        <TextField label="Summary" required helper="Up to 255 characters" value={text} onValueChange={setText} placeholder="Enter a summary" />
        <TextField label="Invalid" error="Enter a summary" value="" onValueChange={() => {}} />
        <TextField label="Space key" readOnly value="PTB" onValueChange={() => {}} />
        <TextField label="Disabled" disabled value="" onValueChange={() => {}} />
        <TextField label="Search" variant="search" value={search} onValueChange={setSearch} />
        <DurationField label="Time spent" value={duration} onValueChange={setDuration} />
        <TextArea label="Notes" value={area} onValueChange={setArea} />
      </Section>

      <Section title="Select">
        <Select label="Team" clearable options={OPTIONS} value={single} onChange={setSingle} />
        <MultiSelect label="Teams" options={OPTIONS} value={multi} onChange={setMulti} />
        <UserPicker label="Assignee (deactivated value)" allowUnassigned currentUser={USERS[0]} users={[...USERS, FORMER]} value={assignee} onChange={setAssignee} />
        <Select
          label="Async"
          value={null}
          onChange={() => {}}
          loadOptions={(q) => new Promise((resolve) => { setTimeout(() => resolve(OPTIONS.filter((o) => o.label.toLowerCase().includes(q.toLowerCase()))), 500); })}
        />
        <Select label="Invalid" error="Choose a team" options={OPTIONS} value={null} onChange={() => {}} required />
      </Section>

      <Section title="Date picker">
        <DatePicker label="Due date" value={due} onChange={setDue} />
        <DateTimePicker label="Date started" value={started} onChange={setStarted} />
        <DatePicker label="Invalid" error="Enter a date" value={null} onChange={() => {}} />
      </Section>

      <Section title="Lozenge">
        <Lozenge category="todo">To Do</Lozenge>
        <Lozenge category="inProgress">In Progress</Lozenge>
        <Lozenge category="done">Done</Lozenge>
        <Lozenge category="inProgress">A very long status name that must truncate past two hundred pixels</Lozenge>
        <InteractiveLozenge
          category="todo"
          transitions={[{ id: 't1', name: 'Start work' }, { id: 't2', name: 'Fails on purpose' }]}
          onTransition={async (id) => {
            await new Promise((r) => { setTimeout(r, 400); });
            if (id === 't2') throw new Error('no');
          }}
        >
          To Do
        </InteractiveLozenge>
      </Section>

      <Section title="Avatar">
        <Avatar user={USERS[0]} size="small" />
        <Avatar user={USERS[1]} size="medium" />
        <Avatar user={USERS[2]} size="large" />
        <Avatar user={null} />
        <Avatar user={FORMER} />
        <AvatarGroup aria-label="People" users={USERS} max={4} />
        <AvatarGroup
          aria-label="Filter by person"
          users={USERS}
          max={4}
          selectedIds={avatarFilter}
          onToggle={(id) => setAvatarFilter((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]))}
        />
      </Section>

      <Section title="Tag, count badge, icons">
        <Tag>label</Tag>
        <Tag onRemove={() => {}}>removable</Tag>
        <Tag color="var(--color-work-type-epic)">Epic tag</Tag>
        <Tag to="/dev/components">link tag</Tag>
        <CountBadge count={3} />
        <CountBadge count={120} />
        {(['epic', 'story', 'task', 'bug', 'subTask', 'devTask', 'uatBug', 'prodBug'] as const).map((type) => <WorkTypeIcon key={type} type={type} label={type} />)}
        {(['highest', 'high', 'medium', 'low', 'lowest'] as const).map((p) => <PriorityIcon key={p} priority={p} label={p} />)}
      </Section>

      <Section title="Tooltip, menu, popover">
        <Tooltip content="Tooltip text"><Button>Hover or focus</Button></Tooltip>
        <DropdownMenu
          trigger={<Button>Menu</Button>}
          items={[
            { id: 'h', type: 'heading', label: 'Actions' },
            { id: 'e', label: 'Edit', icon: <Pencil size={16} aria-hidden="true" />, description: 'With a description' },
            { id: 'c', label: 'Watching', icon: <Eye size={16} aria-hidden="true" />, checked: true },
            { id: 's', label: 'Share', icon: <Share2 size={16} aria-hidden="true" />, items: [{ id: 's1', label: 'Copy link' }] },
            { id: 'x', label: 'Disabled', disabled: true },
            { id: 'd1', type: 'divider' },
            { id: 'd', label: 'Delete', icon: <Trash2 size={16} aria-hidden="true" />, destructive: true },
          ]}
        />
        <DropdownMenu trigger={<Button>Loading menu</Button>} items={[]} loading />
        <DropdownMenu trigger={<Button>Empty menu</Button>} items={[]} />
        <Popover aria-label="Example" trigger={<Button>Popover</Button>}>
          <TextField label="In a popover" value={text} onValueChange={setText} />
        </Popover>
      </Section>

      <Section title="Modal, side panel">
        <Button onClick={() => setModal(true)}>Modal</Button>
        <Button variant="danger" onClick={() => setConfirm(true)}>Confirm</Button>
        <Button onClick={() => setPanel(true)}>Side panel</Button>
        <Modal
          open={modal}
          onOpenChange={setModal}
          title="Create work item"
          size="large"
          dirty={Boolean(dirtyText)}
          footerLeft={<Checkbox label="Create another" />}
          footer={<><Button variant="subtle" onClick={() => setModal(false)}>Cancel</Button><Button variant="primary">Create</Button></>}
        >
          <TextField label="Summary (type here to test unsaved changes)" value={dirtyText} onValueChange={setDirtyText} />
          <Select label="Team" options={OPTIONS} value={modalValue} onChange={setModalValue} />
          <DatePicker label="Due date" value={due} onChange={setDue} />
        </Modal>
        <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Delete PTB-61?" confirmLabel="Delete" destructive onConfirm={() => setConfirm(false)}>
          This can't be undone.
        </ConfirmDialog>
        <SidePanel open={panel} onOpenChange={setPanel} title="PTB-61" closeOnOutsideClick={false}>
          <p>Panel content. Drag the left edge or use arrow keys on it.</p>
        </SidePanel>
      </Section>

      <Section title="Inline edit">
        <div className={styles.block}><InlineEdit label="Summary" value={inline} onSave={async (v) => setInline(v)} validate={(v) => (v.trim() ? undefined : 'Enter a summary')} /></div>
        <div className={styles.block}><InlineEdit label="Environment" value={emptyInline} onSave={async (v) => setEmptyInline(v)} /></div>
        <div className={styles.block}><InlineEdit label="Fails" value="Saving this fails" onSave={async () => { throw new Error('no'); }} /></div>
        <div className={styles.block}><InlineEdit label="Read only" value="No permission" onSave={async () => {}} readOnly /></div>
      </Section>

      <Section title="Rich text">
        <div className={styles.wide}>
          <RichTextEditor
            label="Description"
            placeholder="Add a description…"
            searchMentions={async (q) => USERS.filter((u) => u.name.toLowerCase().includes(q.toLowerCase()))}
            uploadImage={async () => { throw new Error('No storage in preview'); }}
            onSave={() => toast.show({ type: 'success', message: 'Saved' })}
            onCancel={() => {}}
            value={{ type: 'doc', content: [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Description' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'Type @ to mention someone.' }] }] }}
          />
        </div>
        <div className={styles.wide}>
          <RichTextEditor variant="compact" label="Comment" collapsedPlaceholder="Add a comment…" onSave={() => {}} onCancel={() => {}} />
        </div>
        <div className={styles.wide}>
          <RichTextEditor readOnly value={{ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Read-only rendering.' }] }] }} />
        </div>
      </Section>

      <Section title="Tabs, breadcrumbs">
        <div className={styles.wide}>
          <PageTabs aria-label="Space" tabs={['Summary', 'Kanban board', 'Releases', 'Components'].map((label, i) => ({ id: label, label, to: i === 0 ? '/dev/components' : `/dev/components/${i}` }))} />
        </div>
        <div className={styles.wide}>
          <ContentTabs aria-label="Activity" tabs={['All', 'Comments', 'History', 'Work log'].map((label) => ({ id: label, label, content: `${label} panel` }))} />
        </div>
        <Breadcrumbs items={[{ label: 'Spaces', to: '/dev/components' }, { label: 'PTB', to: '/dev/components' }, { label: 'PTB-1', to: '/dev/components' }, { label: 'PTB-61' }]} />
      </Section>

      <Section title="Table">
        <div className={styles.wide}>
          <Table
            aria-label="Work items"
            rows={rows}
            getRowId={(r) => r.key}
            getRowLabel={(r) => r.key}
            selectedIds={selected}
            onSelectionChange={setSelected}
            sort={sort}
            onSortChange={setSort}
            columns={[
              { id: 'key', header: 'Key', sortable: true, render: (r) => r.key, width: '120px' },
              { id: 'summary', header: 'Summary', render: (r) => r.summary },
              { id: 'points', header: 'Points', render: (r) => r.points, width: '80px' },
            ]}
          />
        </div>
        <div className={styles.block}><Table aria-label="Loading" loading skeletonRows={2} rows={[] as Row[]} getRowId={(r) => r.key} columns={[{ id: 'a', header: 'Loading state', render: (r) => r.key }]} /></div>
        <div className={styles.block}><Table aria-label="Failed" error onRetry={() => {}} rows={[] as Row[]} getRowId={(r) => r.key} columns={[{ id: 'a', header: 'Error state', render: (r) => r.key }]} /></div>
        <div className={styles.block}><Table aria-label="Empty" rows={[] as Row[]} getRowId={(r) => r.key} columns={[{ id: 'a', header: 'Empty state', render: (r) => r.key }]} /></div>
      </Section>

      <Section title="Empty state">
        <div className={styles.block}><EmptyState icon={Inbox} title="No spaces" description="Create a space to get started." action={<Button variant="primary">Create space</Button>} /></div>
        <div className={styles.block}><EmptyState variant="compact" icon={Inbox} title="No work items" description="No work items. Create a work item to get started." /></div>
        <div className={styles.block}><NoResults onClear={() => {}} /></div>
      </Section>

      <Section title="Toast, banner">
        {(['success', 'information', 'warning', 'error'] as const).map((type) => (
          <Button key={type} onClick={() => toast.show({ type, message: `A ${type} toast` })}>{type}</Button>
        ))}
        <div className={styles.wide}>
          <MessageBanner type="information">Information</MessageBanner>
          <MessageBanner type="warning" action={<Button size="compact">Act</Button>}>Warning</MessageBanner>
          <MessageBanner type="error">Error</MessageBanner>
          <MessageBanner type="success">Success</MessageBanner>
        </div>
      </Section>

      <Section title="Progress">
        <div className={styles.block}><ChildProgress done={21} total={27} /></div>
        <div className={styles.block}><SegmentedProgress todo={3} inProgress={5} done={12} /></div>
        <div className={styles.block}><TimeProgress logged={600} remaining={360} original={1440} /></div>
        <div className={styles.block}><TimeProgress logged={1800} remaining={0} original={1440} /></div>
      </Section>

      <Section title="Spinner, skeleton">
        <Spinner />
        <Spinner size={24} />
        <div className={styles.block}><Skeleton /></div>
        <Skeleton width="var(--size-avatar-medium)" height="var(--size-avatar-medium)" round />
      </Section>

      <Section title="Checkbox, radio, toggle">
        <Checkbox label="Checked" checked={checked} onCheckedChange={(v) => setChecked(v === true)} />
        <Checkbox label="Indeterminate" checked="indeterminate" />
        <Checkbox label="Invalid" invalid />
        <Checkbox label="Disabled" disabled />
        <RadioGroup aria-label="Destination" value={radio} onValueChange={setRadio} options={[{ value: 'new', label: 'New sprint' }, { value: 'backlog', label: 'Backlog' }]} />
        <Toggle label="Parallel sprints" checked={toggle} onCheckedChange={setToggle} />
        <Toggle label="Saving" checked saving />
      </Section>

      <Section title="Tree nav">
        <div className={styles.block}>
          <TreeNav
            aria-label="Spaces"
            expandedIds={expanded}
            onExpandedChange={setExpanded}
            selectedId="b1"
            nodes={[
              { id: 's1', label: 'PTB', to: '/dev/components', icon: <Bug size={16} aria-hidden="true" />, starred: true, children: [{ id: 'b1', label: 'PTB board', to: '/dev/components' }, { id: 'b2', label: 'Requests', to: '/dev/components' }] },
              { id: 's2', label: 'Second space', to: '/dev/components', children: [{ id: 'b3', label: 'Board', to: '/dev/components' }] },
              { id: 's3', label: 'No boards', to: '/dev/components' },
            ]}
          />
        </div>
      </Section>

      <Section title="Drag and drop">
        <DragDrop
          describe={(id) => String(id)}
          activeId={dragged}
          renderOverlay={(id) => <div className={styles.card}>{String(id)}</div>}
          onDragStart={({ active }) => setDragged(String(active.id))}
          onDragCancel={() => setDragged(null)}
          onDragEnd={({ over }) => {
            setDragged(null);
            if (over) setDroppedIn(String(over.id));
          }}
        >
          {['todo', 'doing'].map((zone) => (
            <DropZone key={zone} id={zone} active={Boolean(dragged)} className={styles.zone}>
              {zone}
              {droppedIn === zone && <DraggableItem id="PTB-61"><div className={styles.card}>PTB-61</div></DraggableItem>}
            </DropZone>
          ))}
          <DropZone id="blocked" invalid className={styles.zone}>disallowed</DropZone>
        </DragDrop>
      </Section>

      <Section title="Generated API client">
        <ContractCheck />
      </Section>
    </main>
  );
}
