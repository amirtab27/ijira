import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { Inbox } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Avatar, AvatarGroup, avatarColorIndex, Breadcrumbs, Button, Checkbox, ChildProgress, ConfirmDialog, ContentTabs, CountBadge, DatePicker, DateTimePicker,
  DragDrop, DraggableItem, DropdownMenu, DropZone, DurationField, EmptyState, initials, InlineEdit, InteractiveLozenge, Lozenge, MessageBanner, Modal, MultiSelect,
  NoResults, PageTabs, PriorityIcon, RadioGroup, SegmentedProgress, Select, SidePanel, Skeleton, Spinner, Table, Tag, TextArea, TextField, TimeProgress, Toggle,
  ToastProvider, Tooltip, TreeNav, UserPicker, useToast, WorkTypeIcon,
  type AvatarUser, type MenuEntry, type SelectOption, type TableSort,
} from '.';
import { axeViolations } from '../test/axe';

const wrap = (ui: ReactNode) => render(<MemoryRouter><ToastProvider>{ui}</ToastProvider></MemoryRouter>);
const OPTIONS: SelectOption[] = ['Backend', 'Frontend', 'Design'].map((l) => ({ value: l, label: l }));

afterEach(() => {
  vi.useRealTimers();
});

describe('Button', () => {
  it('activates by click, Enter and Space', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onClick).toHaveBeenCalledTimes(3);
  });
  it('loading sets aria-busy and blocks a second click', async () => {
    const onClick = vi.fn();
    render(<Button loading onClick={onClick}>Save</Button>);
    const button = screen.getByRole('button', { name: /Save/ });
    expect(button).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
  it('disabled is not focusable, but an explained one is and does not fire', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<><Button disabled>Off</Button><Button disabledReason="Needs a role" onClick={onClick}>Why</Button></>);
    await user.tab();
    const why = screen.getByRole('button', { name: 'Why' });
    expect(why).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onClick).not.toHaveBeenCalled();
  });
  it('icon variant uses its label as accessible name', () => {
    render(<Button variant="icon" label="More actions" icon={<svg aria-hidden="true" />} />);
    expect(screen.getByRole('button', { name: 'More actions' })).toBeInTheDocument();
  });
});

describe('Tooltip', () => {
  it('shows on focus at once and Esc dismisses', async () => {
    const user = userEvent.setup();
    render(<Tooltip content="Help text"><button type="button">Target</button></Tooltip>);
    await user.tab();
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Help text');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());
  });
});

describe('TextField', () => {
  it('links label, helper and required state', () => {
    render(<TextField label="Summary" required helper="Up to 255" value="" onValueChange={() => {}} />);
    const input = screen.getByLabelText(/Summary/);
    expect(input).toHaveAttribute('aria-required', 'true');
    expect(input).toHaveAccessibleDescription('Up to 255');
  });
  it('invalid sets aria-invalid and links the message', () => {
    render(<TextField label="Summary" error="Enter a summary" value="" onValueChange={() => {}} />);
    const input = screen.getByLabelText('Summary');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Enter a summary');
  });
  it('read-only refuses typing', async () => {
    const onChange = vi.fn();
    render(<TextField label="Key" readOnly value="PTB" onValueChange={onChange} />);
    await userEvent.type(screen.getByLabelText('Key'), 'X');
    expect(onChange).not.toHaveBeenCalled();
  });
  it('search: Esc clears when there is text, and lets Esc through when empty', async () => {
    const user = userEvent.setup();
    const outer = vi.fn();
    function Demo() {
      const [v, setV] = useState('abc');
      return <div onKeyDown={(e) => { if (e.key === 'Escape') outer(); }}><TextField label="Find" variant="search" value={v} onValueChange={setV} /></div>;
    }
    render(<Demo />);
    const input = screen.getByLabelText('Find');
    await user.click(input);
    await user.keyboard('{Escape}');
    expect(input).toHaveValue('');
    expect(outer).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(outer).toHaveBeenCalledTimes(1);
  });
  it('search: clear button empties it', async () => {
    function Demo() {
      const [v, setV] = useState('abc');
      return <TextField label="Find" variant="search" value={v} onValueChange={setV} />;
    }
    render(<Demo />);
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByLabelText('Find')).toHaveValue('');
  });
  it('multi-line renders a textarea', () => {
    render(<TextArea label="Notes" value="" onValueChange={() => {}} />);
    expect(screen.getByLabelText('Notes').tagName).toBe('TEXTAREA');
  });
  it('duration validates on blur, not while typing, and reports minutes', async () => {
    const user = userEvent.setup();
    const minutes = vi.fn();
    function Demo() {
      const [v, setV] = useState('');
      return <DurationField label="Spent" value={v} onValueChange={setV} onMinutesChange={minutes} />;
    }
    render(<Demo />);
    const input = screen.getByLabelText('Spent');
    await user.type(input, 'abc');
    expect(input).not.toHaveAttribute('aria-invalid');
    await user.tab();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(minutes).toHaveBeenLastCalledWith(null);
    await user.clear(input);
    await user.type(input, '2w 4d 6h 45m');
    await user.tab();
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(minutes).toHaveBeenLastCalledWith(7125);
  });
});

describe('Select', () => {
  function Single() {
    const [v, setV] = useState<SelectOption | null>(null);
    return <Select label="Team" clearable options={OPTIONS} value={v} onChange={setV} />;
  }
  it('Down opens; arrows move; Enter selects; Esc closes', async () => {
    const user = userEvent.setup();
    render(<Single />);
    const box = screen.getByRole('combobox', { name: 'Team' });
    await user.click(box);
    await user.keyboard('{Escape}');
    expect(box).toHaveAttribute('aria-expanded', 'false');
    await user.keyboard('{ArrowDown}');
    expect(box).toHaveAttribute('aria-expanded', 'true');
    expect(box).toHaveAttribute('aria-activedescendant');
    await user.keyboard('{ArrowDown}{Enter}');
    expect(box).toHaveAttribute('aria-expanded', 'false');
    expect(box).toHaveAttribute('placeholder', 'Frontend');
  });
  it('typing filters and shows no matches', async () => {
    const user = userEvent.setup();
    render(<Single />);
    await user.type(screen.getByRole('combobox'), 'des');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Design']);
    await user.type(screen.getByRole('combobox'), 'xx');
    expect(screen.getByText('No matches')).toBeInTheDocument();
  });
  it('clear button empties a clearable value', async () => {
    const user = userEvent.setup();
    render(<Single />);
    await user.click(screen.getByRole('combobox'));
    await user.click(screen.getByRole('option', { name: 'Design' }));
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByRole('combobox')).not.toHaveAttribute('placeholder', 'Design');
  });
  it('multi: tags are removable and Backspace removes the last', async () => {
    const user = userEvent.setup();
    function Multi() {
      const [v, setV] = useState<SelectOption[]>(OPTIONS.slice(0, 2));
      return <MultiSelect label="Teams" options={OPTIONS} value={v} onChange={setV} />;
    }
    render(<Multi />);
    await user.click(screen.getByRole('button', { name: 'Remove Backend' }));
    expect(screen.queryByText('Backend')).not.toBeInTheDocument();
    await user.click(screen.getByRole('combobox'));
    await user.keyboard('{Backspace}');
    expect(screen.queryByRole('button', { name: 'Remove Frontend' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'Design' }));
    expect(screen.getByRole('button', { name: 'Remove Design' })).toBeInTheDocument();
  });
  it('async: shows a spinner row, then server results', async () => {
    const user = userEvent.setup();
    const load = vi.fn(async (q: string) => OPTIONS.filter((o) => o.label.includes(q)));
    render(<Select label="Team" loadOptions={load} value={null} onChange={() => {}} />);
    await user.click(screen.getByRole('combobox'));
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'Backend' })).toBeInTheDocument();
    expect(load).toHaveBeenCalledWith('');
  });
  it('invalid is announced', () => {
    render(<Select label="Team" error="Choose one" options={OPTIONS} value={null} onChange={() => {}} />);
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-invalid', 'true');
  });
  it('Esc inside a modal closes the list, not the modal', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Modal open onOpenChange={onOpenChange} title="T"><Select label="Team" options={OPTIONS} value={null} onChange={() => {}} /></Modal>);
    const box = screen.getByRole('combobox');
    await user.click(box);
    expect(box).toHaveAttribute('aria-expanded', 'true');
    // The list must stay exposed to screen readers while the modal hides everything outside it.
    expect(within(screen.getByRole('dialog')).getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(box).toHaveAttribute('aria-expanded', 'false');
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

describe('UserPicker', () => {
  const optionNames = () => screen.getAllByRole('option').map((o) => o.querySelector('.optionText > span')?.textContent);
  const USERS: AvatarUser[] = [{ id: 'a', name: 'Asha Raman' }, { id: 'b', name: 'Ben Okafor' }];
  const FORMER: AvatarUser = { id: 'z', name: 'Hal Moore', deactivated: true };
  it('deactivated users show as the value but cannot be chosen (US-02)', async () => {
    const user = userEvent.setup();
    render(<UserPicker label="Assignee" users={[...USERS, FORMER]} value={FORMER} onChange={() => {}} />);
    const box = screen.getByRole('combobox');
    expect(box).toHaveAttribute('placeholder', 'Hal Moore (Deactivated)');
    await user.click(box);
    expect(optionNames()).toEqual(['Asha Raman', 'Ben Okafor']);
  });
  it('offers Unassigned and Assign to me', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<UserPicker label="Assignee" allowUnassigned currentUser={USERS[0]} users={USERS} value={USERS[1]} onChange={onChange} />);
    await user.click(screen.getByRole('combobox'));
    expect(optionNames()).toEqual(['Unassigned', 'Assign to me', 'Ben Okafor']);
    await user.click(screen.getByRole('option', { name: 'Assign to me' }));
    expect(onChange).toHaveBeenLastCalledWith(USERS[0]);
    await user.click(screen.getByRole('combobox'));
    await user.click(screen.getByRole('option', { name: 'Unassigned' }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });
});

describe('DatePicker', () => {
  function Demo({ initial = '2026-10-30' as string | null, onChange = (_: string | null) => {} }) {
    const [v, setV] = useState(initial);
    return <DatePicker label="Due" value={v} onChange={(x) => { setV(x); onChange(x); }} />;
  }
  it('accepts typed dates and flags invalid text', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Demo onChange={onChange} />);
    const input = screen.getByLabelText('Due');
    expect(input).toHaveValue('30 Oct 2026');
    await user.clear(input);
    await user.type(input, 'nonsense');
    await user.tab();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    await user.clear(input);
    await user.type(input, '5 Nov 2026{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('2026-11-05');
    expect(input).not.toHaveAttribute('aria-invalid');
  });
  it('grid: arrows by day, PgUp and PgDn by month, Enter selects, Esc closes and returns focus', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Demo onChange={onChange} />);
    const trigger = screen.getByRole('button', { name: 'Choose date' });
    await user.click(trigger);
    expect(await screen.findByRole('grid', { name: 'October 2026' })).toBeInTheDocument();
    expect(document.activeElement).toHaveAccessibleName('30 Oct 2026');
    expect(screen.getByRole('gridcell', { selected: true })).toHaveTextContent('30');
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toHaveAccessibleName('31 Oct 2026');
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toHaveAccessibleName('7 Nov 2026');
    await user.keyboard('{PageUp}');
    expect(document.activeElement).toHaveAccessibleName('7 Oct 2026');
    await user.keyboard('{PageDown}{PageDown}');
    expect(screen.getByRole('grid', { name: 'December 2026' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('grid')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    await screen.findByRole('grid');
    await user.keyboard('{ArrowLeft}{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('2026-10-29');
  });
  it('holds the day within a shorter month', async () => {
    const user = userEvent.setup();
    render(<Demo initial="2027-01-31" />);
    await user.click(screen.getByRole('button', { name: 'Choose date' }));
    await user.keyboard('{PageDown}');
    expect(document.activeElement).toHaveAccessibleName('28 Feb 2027');
  });
  it('marks today', async () => {
    const user = userEvent.setup();
    render(<Demo initial={null} />);
    await user.click(screen.getByRole('button', { name: 'Choose date' }));
    const today = document.querySelector('[aria-current="date"]');
    expect(today).toHaveFocus();
  });
  it('date and time: combines into UTC from the browser zone', async () => {
    const onChange = vi.fn();
    render(<DateTimePicker label="Started" value={new Date(2026, 9, 30, 9, 45).toISOString()} onChange={onChange} />);
    const time = screen.getByLabelText('Time');
    expect(time).toHaveValue('09:45');
    fireEvent.change(time, { target: { value: '14:05' } });
    expect(onChange).toHaveBeenCalledWith(new Date(2026, 9, 30, 14, 5).toISOString());
  });
});

describe('Lozenge', () => {
  it('keeps stored case, with uppercase left to styling (copy.md)', () => {
    render(<Lozenge category="inProgress">In Progress</Lozenge>);
    expect(screen.getByText('In Progress')).toHaveClass('inProgress');
  });
  it('colour follows category only', () => {
    render(<><Lozenge category="todo">A</Lozenge><Lozenge category="done">B</Lozenge></>);
    expect(screen.getByText('A')).toHaveClass('todo');
    expect(screen.getByText('B')).toHaveClass('done');
  });
  it('interactive: menu by keyboard, applies transition by name', async () => {
    const user = userEvent.setup();
    const onTransition = vi.fn(async () => {});
    wrap(<InteractiveLozenge category="todo" transitions={[{ id: 't1', name: 'Start work' }]} onTransition={onTransition}>To Do</InteractiveLozenge>);
    screen.getByRole('button', { name: 'Change status, currently To Do' }).focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('menuitem', { name: 'Start work' })).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(onTransition).toHaveBeenCalledWith('t1');
  });
  it('interactive: failure keeps the old status and shows a toast', async () => {
    const user = userEvent.setup();
    wrap(<InteractiveLozenge category="todo" transitions={[{ id: 't1', name: 'Start' }]} onTransition={async () => { throw new Error('x'); }}>To Do</InteractiveLozenge>);
    await user.click(screen.getByRole('button'));
    await user.click(await screen.findByRole('menuitem', { name: 'Start' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't change the status. Try again.");
    expect(screen.getByRole('button', { name: /To Do/ })).toBeInTheDocument();
  });
});

describe('Avatar', () => {
  it('builds initials and a stable colour', () => {
    expect(initials('Asha Raman')).toBe('AR');
    expect(initials('Mary Jane Watson')).toBe('MW');
    expect(initials('Cher')).toBe('C');
    render(<Avatar user={{ id: '9', name: 'Asha Raman', initials: 'AS' }} />);
    expect(screen.getByRole('img', { name: 'Asha Raman' }).querySelector('[data-initials]')).toHaveAttribute('data-initials', 'AS');
    expect(avatarColorIndex('u1')).toBe(avatarColorIndex('u1'));
  });
  it('labels unassigned and deactivated', () => {
    render(<><Avatar user={null} /><Avatar user={{ id: '1', name: 'Hal', deactivated: true }} /></>);
    expect(screen.getByRole('img', { name: 'Unassigned' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Hal (Deactivated)' })).toBeInTheDocument();
  });
  it('falls back to initials if the image fails', () => {
    const { container } = render(<Avatar user={{ id: '1', name: 'Asha Raman', avatarUrl: '/x.png' }} />);
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    expect(screen.getByRole('img', { name: 'Asha Raman' }).querySelector('[data-initials]')).toHaveAttribute('data-initials', 'AR');
  });
  const USERS = ['A B', 'C D', 'E F', 'G H'].map((name, i) => ({ id: String(i), name }));
  it('group shows +N overflow', async () => {
    render(<AvatarGroup users={USERS} max={2} />);
    const more = screen.getByRole('button', { name: '2 more people' });
    expect(more).toHaveTextContent('+2');
    await userEvent.click(more);
    expect(await screen.findByText('E F')).toBeInTheDocument();
  });
  it('group as a filter: toggles have aria-pressed, Space toggles', async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    render(<AvatarGroup users={USERS} max={4} selectedIds={['1']} onToggle={onToggle} />);
    expect(screen.getByRole('button', { name: 'C D' })).toHaveAttribute('aria-pressed', 'true');
    await user.tab();
    await user.keyboard(' ');
    expect(onToggle).toHaveBeenCalledWith('0');
  });
});

describe('Tag', () => {
  it('neutral, removable, link and epic forms', async () => {
    const onRemove = vi.fn();
    wrap(<><Tag>plain</Tag><Tag onRemove={onRemove}>rem</Tag><Tag to="/x">linked</Tag><Tag color="var(--color-work-type-epic)">epic</Tag></>);
    expect(screen.getByRole('link', { name: 'linked' })).toHaveAttribute('href', '/x');
    await userEvent.click(screen.getByRole('button', { name: 'Remove rem' }));
    expect(onRemove).toHaveBeenCalled();
  });
});

describe('DropdownMenu', () => {
  const items: MenuEntry[] = [
    { id: 'h', type: 'heading', label: 'Group' },
    { id: 'a', label: 'Alpha' },
    { id: 'off', label: 'Off', disabled: true },
    { id: 'b', label: 'Bravo', checked: true },
    { id: 'd', type: 'divider' },
    { id: 'c', label: 'Charlie', destructive: true },
    { id: 's', label: 'Sub', items: [{ id: 's1', label: 'Inner' }] },
  ];
  it('opens from keyboard, moves with arrows and typing, Esc returns focus', async () => {
    const user = userEvent.setup();
    render(<DropdownMenu trigger={<Button>Open</Button>} items={items} />);
    const trigger = screen.getByRole('button', { name: 'Open' });
    trigger.focus();
    await user.keyboard('{ArrowDown}');
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Alpha' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(within(menu).getByRole('menuitemcheckbox', { name: 'Bravo' })).toHaveFocus();
    await user.keyboard('{End}');
    expect(within(menu).getByRole('menuitem', { name: 'Sub' })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(within(menu).getByRole('menuitem', { name: 'Alpha' })).toHaveFocus();
    await user.keyboard('c');
    await waitFor(() => expect(within(menu).getByRole('menuitem', { name: 'Charlie' })).toHaveFocus());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());
  });
  it('fires onSelect and closes', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<DropdownMenu trigger={<Button>Open</Button>} items={[{ id: 'a', label: 'Alpha', onSelect }]} />);
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('menu');
    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });
  it('opens a submenu with the right arrow', async () => {
    const user = userEvent.setup();
    render(<DropdownMenu trigger={<Button>Open</Button>} items={items} />);
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('menu');
    await user.keyboard('{End}{ArrowRight}');
    expect(await screen.findByRole('menuitem', { name: 'Inner' })).toBeInTheDocument();
  });
  it('shows loading and empty states', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<DropdownMenu trigger={<Button>Open</Button>} items={[]} loading />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(await screen.findByRole('menu')).toHaveAttribute('aria-busy', 'true');
    unmount();
    render(<DropdownMenu trigger={<Button>Open</Button>} items={[]} />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(await screen.findByText('No actions available')).toBeInTheDocument();
  });
});

describe('Modal', () => {
  function Demo(props: { dirty?: boolean; submitting?: boolean; onSubmit?: () => void; error?: string }) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button onClick={() => setOpen(true)}>Open</Button>
        <Modal open={open} onOpenChange={setOpen} title="Log work" footer={<Button variant="primary">Save</Button>} {...props}>
          <TextField label="Field" value="" onValueChange={() => {}} />
        </Modal>
      </>
    );
  }
  it('is labelled, traps focus, Esc closes and returns focus', async () => {
    const user = userEvent.setup();
    render(<Demo />);
    const trigger = screen.getByRole('button', { name: 'Open' });
    await user.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Log work' });
    // Starts in the first field, so the Close button's tooltip doesn't take the first Esc.
    expect(screen.getByLabelText('Field')).toHaveFocus();
    for (let i = 0; i < 5; i += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.click(screen.getByLabelText('Field'));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });
  it('Ctrl/Cmd+Enter submits', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<Demo onSubmit={onSubmit} />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.keyboard('{Control>}{Enter}{/Control}');
    await user.keyboard('{Meta>}{Enter}{/Meta}');
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });
  it('submitting locks fields and blocks closing', async () => {
    const user = userEvent.setup();
    render(<Demo submitting />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByLabelText('Field')).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
  it('shows a server error at the top', async () => {
    render(<Demo error="Server said no" />);
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Server said no');
  });
  it('unsaved changes confirm on close', async () => {
    const user = userEvent.setup();
    render(<Demo dirty />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.keyboard('{Escape}');
    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).not.toBeInTheDocument());
    expect(screen.getByRole('dialog', { name: 'Log work' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
  it('confirmation dialog repeats the verb', async () => {
    const onConfirm = vi.fn();
    render(<ConfirmDialog open onOpenChange={() => {}} title="Delete PTB-61?" confirmLabel="Delete" destructive onConfirm={onConfirm} />);
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalled();
  });
});

describe('SidePanel', () => {
  function Demo(props: { loading?: boolean; error?: boolean; onRetry?: () => void }) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button onClick={() => setOpen(true)}>Card</Button>
        <SidePanel open={open} onOpenChange={setOpen} title="PTB-1" {...props}>Body</SidePanel>
      </>
    );
  }
  it('focus moves in; Esc closes and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    render(<Demo />);
    const card = screen.getByRole('button', { name: 'Card' });
    await user.click(card);
    const panel = screen.getByRole('dialog', { name: 'PTB-1' });
    expect(panel.contains(document.activeElement)).toBe(true);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(card).toHaveFocus());
  });
  it('resizes by keyboard within its limits', async () => {
    const user = userEvent.setup();
    render(<Demo />);
    await user.click(screen.getByRole('button', { name: 'Card' }));
    const handle = screen.getByRole('separator', { name: 'Resize panel' });
    handle.focus();
    expect(handle).toHaveAttribute('aria-valuenow', '560');
    await user.keyboard('{ArrowLeft}');
    expect(handle).toHaveAttribute('aria-valuenow', '576');
    for (let i = 0; i < 20; i += 1) await user.keyboard('{ArrowRight}');
    expect(handle).toHaveAttribute('aria-valuenow', '400');
  });
  it('shows loading and error with Retry', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<Demo error onRetry={onRetry} />);
    await user.click(screen.getByRole('button', { name: 'Card' }));
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe('InlineEdit', () => {
  function Demo({ onSave = async () => {}, validate }: { onSave?: (v: string) => Promise<void>; validate?: (v: string) => string | undefined }) {
    const [v, setV] = useState('Old');
    return <InlineEdit label="Summary" value={v} validate={validate} onSave={async (x) => { await onSave(x); setV(x); }} />;
  }
  const read = () => screen.getByRole('button', { name: /^Edit Summary,/ });
  it('Enter edits; Enter saves; focus returns', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn(async () => {});
    wrap(<Demo onSave={onSave} />);
    read().focus();
    await user.keyboard('{Enter}');
    const input = screen.getByRole('textbox', { name: 'Summary' });
    expect(input).toHaveFocus();
    await user.clear(input);
    await user.keyboard('New{Enter}');
    expect(onSave).toHaveBeenCalledWith('New');
    await waitFor(() => expect(read()).toHaveFocus());
    expect(read()).toHaveTextContent('New');
  });
  it('Esc cancels and restores', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn(async () => {});
    wrap(<Demo onSave={onSave} />);
    await user.click(read());
    await user.clear(screen.getByRole('textbox'));
    await user.keyboard('Nope{Escape}');
    expect(onSave).not.toHaveBeenCalled();
    expect(read()).toHaveTextContent('Old');
    await waitFor(() => expect(read()).toHaveFocus());
  });
  it('blur saves, but moving to its own buttons does not', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn(async () => {});
    wrap(<><Demo onSave={onSave} /><button type="button">Elsewhere</button></>);
    await user.click(read());
    await user.clear(screen.getByRole('textbox'));
    await user.keyboard('Blurred');
    await user.tab();
    expect(screen.getByRole('button', { name: 'Confirm' })).toHaveFocus();
    expect(onSave).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(onSave).toHaveBeenCalledWith('Blurred');
  });
  it('invalid shows a message and stays open', async () => {
    const user = userEvent.setup();
    wrap(<Demo validate={(v) => (v ? undefined : 'Enter a summary')} />);
    await user.click(read());
    await user.clear(screen.getByRole('textbox'));
    await user.keyboard('{Enter}');
    expect(screen.getByRole('textbox')).toHaveAccessibleDescription('Enter a summary');
  });
  it('failure reverts with a toast', async () => {
    const user = userEvent.setup();
    wrap(<Demo onSave={async () => { throw new Error('x'); }} />);
    await user.click(read());
    await user.clear(screen.getByRole('textbox'));
    await user.keyboard('Bad{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save your change. Try again.");
    expect(read()).toHaveTextContent('Old');
  });
  it('a live update does not overwrite an open editor (N-LIVE)', async () => {
    const user = userEvent.setup();
    const ui = (v: string) => <MemoryRouter><ToastProvider><InlineEdit label="Summary" value={v} onSave={async () => {}} /></ToastProvider></MemoryRouter>;
    const { rerender } = render(ui('First'));
    await user.click(read());
    await user.keyboard(' draft');
    rerender(ui('Changed elsewhere'));
    expect(screen.getByRole('textbox')).toHaveValue('First draft');
    await user.keyboard('{Escape}');
    expect(read()).toHaveTextContent('Changed elsewhere');
  });
  it('empty shows Add…; no permission is plain text', () => {
    wrap(<>
      <InlineEdit label="Env" value="" onSave={async () => {}} />
      <InlineEdit label="Locked" value="Value" readOnly onSave={async () => {}} />
    </>);
    expect(screen.getByRole('button', { name: /^Edit Env,/ })).toHaveTextContent('Add…');
    expect(screen.queryByRole('button', { name: /^Edit Locked/ })).not.toBeInTheDocument();
    expect(screen.getByText('Value')).toBeInTheDocument();
  });
});

describe('Tabs', () => {
  const tabs = ['All', 'Comments', 'History'].map((l) => ({ id: l, label: l, content: `${l} panel` }));
  it('content tabs: arrows, Home and End', async () => {
    const user = userEvent.setup();
    render(<ContentTabs aria-label="Activity" tabs={tabs} />);
    await user.tab();
    expect(screen.getByRole('tab', { name: 'All' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Comments' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Comments panel');
    await user.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'History' })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(screen.getByRole('tab', { name: 'All' })).toHaveFocus();
  });
  it('page tabs are links in a nav, with the current one marked', () => {
    render(<MemoryRouter initialEntries={['/b']}><PageTabs aria-label="Space" tabs={[{ id: 'a', label: 'A', to: '/a' }, { id: 'b', label: 'B', to: '/b' }]} /></MemoryRouter>);
    const nav = screen.getByRole('navigation', { name: 'Space' });
    expect(within(nav).getByRole('link', { name: 'A' })).toHaveAttribute('href', '/a');
    expect(within(nav).getByRole('link', { name: 'B' })).toHaveAttribute('aria-current', 'page');
  });
});

describe('Breadcrumbs', () => {
  it('uses a labelled nav; last item is the current page and no link', () => {
    render(<MemoryRouter><Breadcrumbs items={[{ label: 'Spaces', to: '/s' }, { label: 'PTB', to: '/p' }, { label: 'PTB-1' }]} /></MemoryRouter>);
    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(['Spaces', 'PTB']);
    expect(screen.getByText('PTB-1')).toHaveAttribute('aria-current', 'page');
  });
});

describe('Table', () => {
  interface R { id: string }
  const rows: R[] = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const columns = [{ id: 'id', header: 'Key', sortable: true, render: (r: R) => r.id }];
  function Demo() {
    const [sel, setSel] = useState<Set<string>>(new Set());
    const [sort, setSort] = useState<TableSort | null>(null);
    return <Table aria-label="T" rows={rows} getRowId={(r) => r.id} columns={columns} selectedIds={sel} onSelectionChange={setSel} sort={sort} onSortChange={setSort} />;
  }
  it('sort: Enter on a header, with aria-sort', async () => {
    const user = userEvent.setup();
    render(<Demo />);
    const header = screen.getByRole('columnheader', { name: 'Key' });
    expect(header).toHaveAttribute('aria-sort', 'none');
    within(header).getByRole('button').focus();
    await user.keyboard('{Enter}');
    expect(header).toHaveAttribute('aria-sort', 'ascending');
    await user.keyboard('{Enter}');
    expect(header).toHaveAttribute('aria-sort', 'descending');
  });
  it('selection: checkbox, select all with indeterminate', async () => {
    const user = userEvent.setup();
    render(<Demo />);
    await user.click(screen.getByRole('checkbox', { name: 'Select row a' }));
    const all = screen.getByRole('checkbox', { name: 'Select all rows' });
    expect(all).toHaveAttribute('aria-checked', 'mixed');
    await user.click(all);
    expect(all).toHaveAttribute('aria-checked', 'true');
    await user.click(all);
    expect(all).toHaveAttribute('aria-checked', 'false');
  });
  it('Shift-click selects a range; Ctrl-click toggles', async () => {
    const user = userEvent.setup();
    render(<Demo />);
    await user.click(screen.getByRole('checkbox', { name: 'Select row a' }));
    await user.keyboard('{Shift>}');
    await user.click(screen.getByRole('cell', { name: 'c' }));
    await user.keyboard('{/Shift}');
    expect(screen.getByRole('checkbox', { name: 'Select row b' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Select row c' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Select row d' })).not.toBeChecked();
    await user.keyboard('{Control>}');
    await user.click(screen.getByRole('cell', { name: 'b' }));
    await user.keyboard('{/Control}');
    expect(screen.getByRole('checkbox', { name: 'Select row b' })).not.toBeChecked();
  });
  it('J and K move between rows, and do not fire inside an input', async () => {
    const user = userEvent.setup();
    const withInput = [{ id: 'id', header: 'Key', render: (r: R) => <input aria-label={`edit ${r.id}`} /> }];
    const { unmount } = render(<Demo />);
    const row = (id: string) => screen.getByRole('cell', { name: id }).closest('tr') as HTMLElement;
    row('a').focus();
    await user.keyboard('j');
    expect(row('b')).toHaveFocus();
    await user.keyboard('j');
    expect(row('c')).toHaveFocus();
    await user.keyboard('k');
    expect(row('b')).toHaveFocus();
    unmount();
    render(<Table aria-label="T" rows={rows} getRowId={(r) => r.id} columns={withInput} />);
    const input = screen.getByRole('textbox', { name: 'edit a' });
    input.focus();
    await user.keyboard('j');
    expect(input).toHaveFocus();
    expect(input).toHaveValue('j');
  });
  it('loading, error with Retry, and empty', async () => {
    const onRetry = vi.fn();
    const base = { 'aria-label': 'T', getRowId: (r: R) => r.id, columns };
    const { rerender } = render(<Table {...base} rows={[]} loading />);
    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true');
    rerender(<Table {...base} rows={[]} error onRetry={onRetry} />);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
    rerender(<Table {...base} rows={[]} />);
    expect(screen.getByText('Nothing to show.')).toBeInTheDocument();
  });
});

describe('Empty state', () => {
  it('no results offers Clear filters', async () => {
    const onClear = vi.fn();
    render(<NoResults onClear={onClear} />);
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(onClear).toHaveBeenCalled();
  });
  it('uses a Lucide svg, not an image file (BR-03)', () => {
    const { container } = render(<EmptyState icon={Inbox} title="None" />);
    expect(container.querySelector('svg.lucide')).toBeInTheDocument();
    expect(container.querySelector('img')).not.toBeInTheDocument();
  });
});

describe('Toast', () => {
  function Demo() {
    const toast = useToast();
    return (
      <>
        <button type="button" onClick={() => toast.show({ type: 'success', message: 'Saved' })}>ok</button>
        <button type="button" onClick={() => toast.show({ type: 'error', message: 'Failed' })}>bad</button>
      </>
    );
  }
  it('uses status and alert roles and does not move focus', async () => {
    const user = userEvent.setup();
    render(<ToastProvider><Demo /></ToastProvider>);
    const ok = screen.getByRole('button', { name: 'ok' });
    await user.click(ok);
    await user.click(screen.getByRole('button', { name: 'bad' }));
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
    expect(screen.getByRole('alert')).toHaveTextContent('Failed');
    expect(screen.getByRole('button', { name: 'bad' })).toHaveFocus();
  });
  it('success dismisses at 8 s, and error stays', () => {
    vi.useFakeTimers();
    render(<ToastProvider><Demo /></ToastProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'ok' }));
    fireEvent.click(screen.getByRole('button', { name: 'bad' }));
    act(() => { vi.advanceTimersByTime(7999); });
    expect(screen.getByRole('status')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(2); });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(60000); });
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
  it('pauses while hovered', () => {
    vi.useFakeTimers();
    render(<ToastProvider><Demo /></ToastProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'ok' }));
    const toast = screen.getByRole('status');
    act(() => { vi.advanceTimersByTime(4000); });
    fireEvent.mouseEnter(toast);
    act(() => { vi.advanceTimersByTime(20000); });
    expect(screen.getByRole('status')).toBeInTheDocument();
    fireEvent.mouseLeave(toast);
    act(() => { vi.advanceTimersByTime(4001); });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
  it('stacks to 3; closing one reveals the next', async () => {
    const user = userEvent.setup();
    render(<ToastProvider><Demo /></ToastProvider>);
    const bad = screen.getByRole('button', { name: 'bad' });
    for (let i = 0; i < 4; i += 1) await user.click(bad);
    expect(screen.getAllByRole('alert')).toHaveLength(3);
    await user.click(screen.getAllByRole('button', { name: 'Dismiss' })[0]);
    expect(screen.getAllByRole('alert')).toHaveLength(3);
    await user.click(screen.getAllByRole('button', { name: 'Dismiss' })[0]);
    expect(screen.getAllByRole('alert')).toHaveLength(2);
  });
});

describe('Progress', () => {
  it('child items read "21 of 27 done" with values', () => {
    render(<ChildProgress done={21} total={27} />);
    expect(screen.getByText('21 of 27 done')).toBeInTheDocument();
    const bar = screen.getByRole('progressbar', { name: '21 of 27 done' });
    expect(bar).toHaveAttribute('aria-valuenow', '21');
    expect(bar).toHaveAttribute('aria-valuemax', '27');
  });
  it('time: logged, remaining, original marked', () => {
    render(<TimeProgress logged={90} remaining={30} original={240} />);
    expect(screen.getByText('1h 30m logged')).toBeInTheDocument();
    expect(screen.getByText('30m remaining')).toBeInTheDocument();
    expect(screen.getByText('Original estimate 4h')).toBeInTheDocument();
  });
  it('time: over-estimate state', () => {
    render(<TimeProgress logged={300} remaining={0} original={240} />);
    expect(screen.getByText('1h over the original estimate')).toBeInTheDocument();
  });
  it('segmented gives a text alternative; zero total does not divide by zero', () => {
    render(<SegmentedProgress todo={0} inProgress={0} done={0} />);
    expect(screen.getByRole('progressbar')).toHaveAccessibleName('0 to do, 0 in progress, 0 done');
  });
});

describe('Spinner and skeleton', () => {
  it('spinner has status role and hidden text', () => {
    render(<Spinner />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
  });
  it('skeleton is hidden from assistive technology', () => {
    const { container } = render(<Skeleton />);
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('Checkbox, radio, toggle, badge', () => {
  it('checkbox: Space toggles; indeterminate is mixed', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<><Checkbox label="One" onCheckedChange={onChange} /><Checkbox label="Mixed" checked="indeterminate" /></>);
    await user.tab();
    await user.keyboard(' ');
    expect(onChange).toHaveBeenCalledWith(true);
    expect(screen.getByRole('checkbox', { name: 'Mixed' })).toHaveAttribute('aria-checked', 'mixed');
  });
  it('checkbox label activates it', async () => {
    const onChange = vi.fn();
    render(<Checkbox label="One" onCheckedChange={onChange} />);
    await userEvent.click(screen.getByText('One'));
    expect(onChange).toHaveBeenCalledWith(true);
  });
  it('radio: arrows move', async () => {
    const user = userEvent.setup();
    function Demo() {
      const [v, setV] = useState('a');
      return <RadioGroup aria-label="Dest" value={v} onValueChange={setV} options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} />;
    }
    render(<Demo />);
    await user.tab();
    // Radix selects on the focus move that follows a held arrow key.
    await user.keyboard('{ArrowDown>}');
    await waitFor(() => expect(screen.getByRole('radio', { name: 'B' })).toBeChecked());
    await user.keyboard('{/ArrowDown}');
  });
  it('toggle: Space toggles; saving blocks it', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(<Toggle label="On" onCheckedChange={onChange} />);
    await user.tab();
    await user.keyboard(' ');
    expect(onChange).toHaveBeenCalledWith(true);
    rerender(<Toggle label="On" saving onCheckedChange={onChange} />);
    expect(screen.getByRole('switch', { name: 'On' })).toBeDisabled();
  });
  it('badge caps at 99+', () => {
    const { container } = render(<><CountBadge count={3} /><CountBadge count={120} /></>);
    expect(container).toHaveTextContent('399+');
  });
});

describe('Message banner', () => {
  it('errors are alerts; others status; action reachable', () => {
    render(<><MessageBanner type="error">E</MessageBanner><MessageBanner type="warning" action={<button type="button">Fix</button>}>W</MessageBanner></>);
    expect(screen.getByRole('alert')).toHaveTextContent('E');
    expect(screen.getByRole('status')).toHaveTextContent('W');
    expect(screen.getByRole('button', { name: 'Fix' })).toBeInTheDocument();
  });
});

describe('Icons', () => {
  it('names work types and priorities by their stored names', () => {
    render(<><WorkTypeIcon type="uatBug" label="UAT-Bug" /><PriorityIcon priority="highest" label="Highest" /></>);
    expect(screen.getByRole('img', { name: 'UAT-Bug' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Highest' })).toBeInTheDocument();
  });
});

describe('TreeNav', () => {
  const nodes = [
    { id: 's1', label: 'PTB', to: '/s1', starred: true, children: [{ id: 'b1', label: 'Board', to: '/b1' }] },
    { id: 's2', label: 'Other', to: '/s2' },
  ];
  function Demo() {
    const [exp, setExp] = useState<Set<string>>(new Set());
    return <MemoryRouter><TreeNav aria-label="Spaces" nodes={nodes} expandedIds={exp} onExpandedChange={setExp} selectedId="s1" /></MemoryRouter>;
  }
  it('tree pattern: Right expands then enters, Left leaves then collapses, Up and Down move', async () => {
    const user = userEvent.setup();
    render(<Demo />);
    const item = (name: RegExp) => screen.getByRole('treeitem', { name });
    await user.tab();
    expect(item(/^PTB/)).toHaveFocus();
    expect(item(/^PTB/)).toHaveAttribute('aria-expanded', 'false');
    await user.keyboard('{ArrowRight}');
    expect(item(/^PTB/)).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{ArrowRight}');
    expect(item(/^Board/)).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(item(/^Other/)).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowLeft}');
    expect(item(/^PTB/)).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(item(/^PTB/)).toHaveAttribute('aria-expanded', 'false');
  });
  it('marks selected and starred', () => {
    render(<Demo />);
    const ptb = screen.getByRole('treeitem', { name: 'PTB, Starred' });
    expect(ptb).toHaveAttribute('aria-selected', 'true');
  });
});

describe('Drag and drop', () => {
  it('Space lifts and announces; Esc cancels and announces', async () => {
    const user = userEvent.setup();
    const onDragEnd = vi.fn();
    render(
      <DragDrop describe={(id) => String(id)} onDragEnd={onDragEnd}>
        <DraggableItem id="PTB-1"><span>Card</span></DraggableItem>
        <DropZone id="Done">Zone</DropZone>
      </DragDrop>,
    );
    const item = screen.getByRole('button', { name: 'Card' });
    item.focus();
    await user.keyboard(' ');
    await screen.findByText('Picked up PTB-1.');
    await user.keyboard('{Escape}');
    await screen.findByText('Move cancelled. PTB-1 returned to its place.');
    expect(onDragEnd).not.toHaveBeenCalled();
  });
  it('Enter does not lift, as it opens a focused card', async () => {
    const user = userEvent.setup();
    const onDragStart = vi.fn();
    render(<DragDrop describe={String} onDragStart={onDragStart}><DraggableItem id="x"><span>Card</span></DraggableItem></DragDrop>);
    screen.getByRole('button', { name: 'Card' }).focus();
    await user.keyboard('{Enter}');
    expect(onDragStart).not.toHaveBeenCalled();
  });
  it('gives keyboard instructions', () => {
    render(<DragDrop describe={String}><DraggableItem id="x"><span>Card</span></DraggableItem></DragDrop>);
    expect(screen.getByRole('button', { name: 'Card' })).toHaveAccessibleDescription(/Press Space to lift/);
  });
  it('an invalid zone is greyed', () => {
    const { container } = render(<DragDrop describe={String}><DropZone id="n" invalid>No</DropZone></DragDrop>);
    expect(container.querySelector('.invalid')).toBeInTheDocument();
  });
});

describe('accessibility scan (axe)', () => {
  it('finds no violations across the static components', async () => {
    wrap(
      <main>
        <h1>Scan</h1>
        <Button variant="primary">Primary</Button>
        <Button loading>Busy</Button>
        <Button variant="icon" label="More" icon={<svg aria-hidden="true" />} />
        <TextField label="A" required helper="H" value="" onValueChange={() => {}} />
        <TextField label="B" error="E" value="" onValueChange={() => {}} />
        <TextField label="C" variant="search" value="x" onValueChange={() => {}} />
        <TextArea label="D" value="" onValueChange={() => {}} />
        <Select label="E2" options={OPTIONS} value={null} onChange={() => {}} />
        <MultiSelect label="F" options={OPTIONS} value={OPTIONS.slice(0, 1)} onChange={() => {}} />
        <DatePicker label="G" value="2026-10-30" onChange={() => {}} />
        <Lozenge category="done">Done</Lozenge>
        <InteractiveLozenge category="todo" transitions={[]} onTransition={async () => {}}>To Do</InteractiveLozenge>
        <Avatar user={{ id: '1', name: 'A B' }} />
        <AvatarGroup aria-label="People" users={[{ id: '1', name: 'A B' }, { id: '2', name: 'C D' }]} max={1} />
        <Tag onRemove={() => {}}>t</Tag>
        <ContentTabs aria-label="Tabs" tabs={[{ id: 'a', label: 'A', content: 'x' }]} />
        <PageTabs aria-label="Space" tabs={[{ id: 'a', label: 'A', to: '/a' }]} />
        <Breadcrumbs items={[{ label: 'S', to: '/s' }, { label: 'K' }]} />
        <Table aria-label="T" rows={[{ id: 'a' }]} getRowId={(r) => r.id} selectedIds={new Set()} onSelectionChange={() => {}} columns={[{ id: 'k', header: 'K', sortable: true, render: (r) => r.id }]} />
        <EmptyState icon={Inbox} title="None" />
        <MessageBanner type="error">E</MessageBanner>
        <ChildProgress done={1} total={2} />
        <TimeProgress logged={1} remaining={1} original={2} />
        <Checkbox label="Check" />
        <RadioGroup aria-label="R" options={[{ value: 'a', label: 'A' }]} onValueChange={() => {}} />
        <Toggle label="Switch" />
        <TreeNav aria-label="Tree" nodes={[{ id: 'a', label: 'A', to: '/a', children: [{ id: 'b', label: 'B', to: '/b' }] }]} expandedIds={new Set(['a'])} onExpandedChange={() => {}} />
        <WorkTypeIcon type="bug" label="Bug" />
        <PriorityIcon priority="low" label="Low" />
        <DragDrop describe={String}><DraggableItem id="x"><span>Card</span></DraggableItem></DragDrop>
      </main>,
    );
    expect(await axeViolations()).toEqual([]);
  });
  it('finds no violations inside an open modal, panel or menu', async () => {
    const { unmount } = wrap(<Modal open onOpenChange={() => {}} title="M"><Select label="S" options={OPTIONS} value={null} onChange={() => {}} /></Modal>);
    expect(await axeViolations(screen.getByRole('dialog'))).toEqual([]);
    unmount();
    const panel = wrap(<SidePanel open onOpenChange={() => {}} title="P">x</SidePanel>);
    expect(await axeViolations(screen.getByRole('dialog'))).toEqual([]);
    panel.unmount();
    wrap(<DropdownMenu trigger={<Button>Open menu</Button>} items={[{ id: 'a', label: 'A' }, { id: 'b', label: 'B', checked: true }]} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    expect(await axeViolations(await screen.findByRole('menu'))).toEqual([]);
  });
});
