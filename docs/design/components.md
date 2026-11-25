# Component inventory and states (DS-1)

Status: **Ready**. Requirements: U-CMP, N-A11Y, N-KEYS. Uses `tokens.json`, `foundations.md` and `copy.md`. Screen-specific composites (board card, sprint header, item view) are specified in their screen packages from DS-2 on.

**Best effort (P-01).** Behaviour follows Jira conventions from general knowledge and public docs, and keyboard behaviour follows the WAI-ARIA Authoring Practices. All sizes and defaults not printed in the spec are designer assumptions.

**Build (PLAN.md 5.5):** own components on accessible headless primitives, no Atlassian Design System packages.

## 1. Rules for every component

**Common states.** Unless a row says otherwise, every interactive component has:

| State | Treatment |
|-------|-----------|
| Default | As specified |
| Hover | `surface.hovered` or the variant's hover colour |
| Focus | 2 px `border.focus` ring, 2 px offset; on keyboard focus (`:focus-visible`) |
| Pressed | `surface.pressed` or the variant's pressed colour |
| Disabled | `text.disabled`; no hover; not focusable unless a tooltip must explain why |

- **Disallowed actions are hidden, not disabled,** where the requirement says so (WF-04).
- **Text** comes from resource files.
- **Layering** uses `zIndex`. Overlays are portalled, and close on Esc and outside click unless noted.
- **Shortcuts** (N-KEYS) don't fire inside text inputs. Overlays stop the page's shortcuts while open.

## 2. Required components (spec section 2)

### Button
| Aspect | Spec |
|--------|------|
| Variants | **Primary** (white on `brand.primary`); **Default** (`text.primary` on `surface.hovered`); **Subtle** (transparent, hover fill). Added: **Danger** for destructive confirmations; **Icon** (square, subtle) for icon-only |
| Sizes | 32 px; 24 px compact. Radius 3 px. Padding 12 px |
| Extra states | **Selected** (`selectedBg`, `selectedText`); **Loading** (spinner replaces label, width held, `aria-busy`, blocks a second click) |
| Keyboard | Tab to focus; Enter or Space activates |
| Notes | One primary per area. "+ Create" in the top bar is primary (NV-01); "Complete sprint" is default or primary per DS-8 |

### Text field
| Aspect | Spec |
|--------|------|
| Variants | Single line, multi-line, search (leading `Search` icon, clear button), duration (TT-02 format with parsing error) |
| Anatomy | Label (`label` style) above; optional helper text below; red asterisk if required (WI-04) |
| Extra states | **Invalid** (danger border, message linked by `aria-describedby`, `aria-invalid`); **Read-only** (no border change on hover, as for a space key once items exist) |
| Keyboard | Standard. Esc clears a search field when it has text |
| Notes | 32 px, border `border.input`, radius 3 px. Validate on blur and submit, not while typing |

### Select and multi-select with search
| Aspect | Spec |
|--------|------|
| Variants | Single; multi (chosen values as removable tags); user picker (with avatars, includes "Unassigned" and "Assign to me" where relevant); async (server search) |
| Extra states | Open; loading options (spinner row); no results ("No matches" †); invalid; clearable |
| Keyboard | Combobox pattern: Down opens; Up and Down move; Enter selects; Esc closes; typing filters; Backspace removes the last tag in multi |
| Notes | Deactivated users can't be chosen (US-02) but still display as current values |

### Date picker
| Aspect | Spec |
|--------|------|
| Variants | Date only (due date: no time zone, N-TZ); date and time (Date started, TT-04, in the user's zone) |
| Extra states | Open; invalid text; today marked; selected day |
| Keyboard | Type directly into the field. Dialog grid: arrows move by day, PgUp and PgDn by month, Enter selects, Esc closes |

### Lozenge
| Aspect | Spec |
|--------|------|
| Variants | Status category: **to do**, **in progress**, **done**, with spec colours. Interactive form adds `ChevronDown` and opens a transition menu (SC-04, item view) |
| Anatomy | 11 px uppercase bold, radius 3 px, no wrap, truncate with tooltip past 200 px |
| Extra states | Interactive: hover and focus, loading during transition, error returns to the old status with a toast |
| Keyboard | Interactive form is a menu button: Enter or Down opens; arrows move; Enter applies |
| Notes | Colour comes only from status category (P-07). Menu lists transitions allowed to this user, by transition name (WF-04) |

### Avatar and avatar group
| Aspect | Spec |
|--------|------|
| Variants | Image; initials on a colour from `color.avatar.palette`, chosen by hash of the user id (US-03); unassigned (`UserRound` on grey); deactivated (greyed, "(Deactivated)" † in tooltip); deleted (`UserRound` on grey, name "Former user", not a link, P-29) |
| Sizes | 24, 32, 96 px |
| Group | Overlapping, with "+N" overflow (SC-01). As a filter, each avatar is a toggle with `aria-pressed` and a selected ring; "+N" opens a list |
| Keyboard | Group filter: Tab enters each toggle; Enter or Space toggles |
| Notes | Name in tooltip and `aria-label` |

### Tag
| Aspect | Spec |
|--------|------|
| Variants | Neutral (labels); removable (with `X`, in multi-select); epic tag (colour from the epic, SC-04, SC-12) |
| Extra states | Link form opens a search or the epic |
| Keyboard | Remove button is reachable; Backspace removes when in a multi-select |

### Tooltip
| Aspect | Spec |
|--------|------|
| Behaviour | `color.tooltip.bg` with `text.inverse`, 12 px, shows after 300 ms hover, immediately on focus; Esc dismisses (WCAG 1.4.13); hoverable |
| Notes | Never the only place for needed information. Not on disabled elements unless focusable |

### Dropdown menu
| Aspect | Spec |
|--------|------|
| Variants | Items with optional icon, description, checkmark, group heading, divider, destructive item (danger text), submenu |
| Extra states | Item hover, focus, disabled; loading (skeleton rows); empty |
| Keyboard | Menu pattern: Enter, Space or Down opens; arrows move; Home and End; typing jumps; Enter activates; Esc closes and returns focus to trigger |
| Notes | "…" menus use `Ellipsis` Icon button, labelled "More actions". The `.` shortcut opens the actions menu (N-KEYS) |

### Modal dialog
| Aspect | Spec |
|--------|------|
| Variants | 400, 600, 800 px; confirmation (danger button when destructive) |
| Anatomy | Title; scrolling body; footer with actions right-aligned, primary rightmost; optional footer-left content ("Create another", WI-05). 8 px radius, `overlay` backdrop |
| Extra states | Submitting (primary loading, fields locked); server error (message at top); unsaved changes (confirm on close) |
| Keyboard | Focus moves in on open, is trapped, returns to trigger on close. Esc cancels. Ctrl/Cmd+Enter submits † |
| Notes | `role="dialog"`, `aria-modal`, labelled by title |

### Inline edit
| Aspect | Spec |
|--------|------|
| Behaviour | Read view with hover fill. Click or Enter switches to the matching input with confirm and cancel buttons. Blur saves, except in rich text |
| Extra states | Empty ("Add…"); saving (spinner); invalid (message, stays open); failed (reverts with toast); no edit permission (plain text, no hover) |
| Keyboard | Enter edits; Enter saves single-line; Esc cancels and restores; focus returns to the read view |
| Notes | Used for summary and every Details field (spec section 6). Live updates (N-LIVE) don't overwrite an open editor; show them on close |

### Rich-text editor
| Aspect | Spec |
|--------|------|
| Features | Headings, bold, italic, lists, tables, code, images, @mentions, links to items (spec section 6); templates per work type |
| Variants | Full (description); compact (comment, work description) |
| Extra states | Collapsed placeholder ("Add a comment…" †) → editing; saving; upload in progress; failed upload; read-only rendering |
| Keyboard | Toolbar is a single Tab stop with arrow keys (toolbar pattern). Standard format shortcuts. `@` opens the user list as a combobox. Ctrl/Cmd+Enter saves † |
| Notes | Stored format is for BE and FE to agree. Pasted content is sanitized (N-SEC). The `M` shortcut focuses the comment editor |

### Tabs
| Aspect | Spec |
|--------|------|
| Variants | Page tabs (space tab bar with "More" overflow, SP-05, are links with URLs: NV-04); content tabs (Activity: All, Comments, History, Work log) |
| Extra states | Selected: 2 px `brand.primary` underline and medium weight |
| Keyboard | Page tabs: normal links in `nav`. Content tabs: tab pattern, arrows move, Home and End |
| Notes | User hide and reorder belongs to DS-2 (SP-05) |

### Breadcrumbs
| Aspect | Spec |
|--------|------|
| Behaviour | `Spaces / Space / Parent / Key`; current item isn't a link; middle items collapse to "…" menu when narrow |
| Keyboard | Links in `nav` with `aria-label="Breadcrumb"`; last has `aria-current="page"` |

### Table
| Aspect | Spec |
|--------|------|
| Variants | Data table (sortable, configurable columns, SE-02); selectable (checkbox column, WI-11); child items (spec section 6) |
| Anatomy | Rows 40 px; `label` style headers; `border.default` row lines; sticky header |
| Extra states | Row hover; row selected; sorted column with arrow and `aria-sort`; loading (skeleton rows); empty (empty state); error (message with Retry); inline edit in a cell |
| Keyboard | Headers sort on Enter. J and K move between rows on lists (N-KEYS). Shift-click and Ctrl/Cmd-click select |

### Empty state
| Aspect | Spec |
|--------|------|
| Anatomy | Lucide icon on a neutral circle (never an illustration from Atlassian, BR-03); title; one sentence; optional action |
| Variants | Page; compact (board column, as KB-03, with inline + Create); no results (with "Clear filters" †) |

### Flag and toast notification
| Aspect | Spec |
|--------|------|
| Variants | Success, information, warning, error, each with icon. Actions as links (WI-05's key) |
| Behaviour | Bottom left †, stacks to 3. Success and information dismiss after `motion.toastDismiss` (8 s); warning and error stay until closed. Pauses on hover or focus. Icons: `success.icon`, `information.icon`, `warning.icon`, `danger.default` |
| Keyboard | Close button reachable; `role="status"`, or `role="alert"` for errors; focus isn't moved |

### Progress bar
| Aspect | Spec |
|--------|------|
| Variants | Child items ("21 of 27 done"), counted by status category (P-07); time tracking (logged and remaining, original marked, TT-03; over-estimate state); segmented by category |
| Colours | `color.progress.*`: track, done, inProgress, over, marker. Height 6 px (`space.075`), `radius.control` |
| Notes | `role="progressbar"` with values and a text alternative. Text always accompanies colour. In a segmented bar, segments are separated by a 2 px `surface.default` gap, as done and in-progress fills are close in lightness (1.07:1) |

### Spinner and skeleton loaders
| Aspect | Spec |
|--------|------|
| Spinner | 16, 24 px. For actions and small regions. `role="status"` with hidden "Loading" text. Shows after 200 ms † to avoid flicker |
| Skeleton | For page, list and board loads; matches final layout to avoid shift. Static under reduced motion |

## 3. Supporting components

Not named in the spec's list, but needed by requirements that use them.

| Component | Needed by | Variants and states | Keyboard |
|-----------|-----------|---------------------|----------|
| Checkbox | WI-05, WI-03, table selection | Checked, unchecked, indeterminate, invalid | Space toggles |
| Radio group | SC-15 destination, Configure columns mode | Selected, unselected, invalid | Arrows move |
| Toggle switch | Settings on and off (SC-09, SC-20) | On, off, saving | Space toggles |
| Count badge | Bell unread count (NT-01), tab counts | Number, "99+" † | `aria-label` on the parent |
| Message banner | Dialog or page warnings, such as SC-16's blocked message | Information, warning, error, success, with optional action | Action reachable; `role="alert"` for errors |
| Side panel | Item view from boards (SC-13), notification panel | Open, resizing (item view only: `layout.itemPanelMinWidth` to `itemPanelMaxWidth`, default `itemPanelWidth`; notification panel fixed), loading, error | Focus moves in; Esc closes and returns focus to the card |
| Popover | Filter dropdowns, profile menu content | Open; can hold form controls | Esc closes and returns focus |
| Tree nav item | Sidebar spaces and boards (NV-02) | Expanded, collapsed, selected, starred | Tree pattern: Up, Down, Left, Right |
| Draggable item and drop zone | Boards, backlog (WF-09, SC-05) | Below | Below |

### Drag and drop (shared behaviour)

Built on dnd-kit, as in the spec's suggested stack. Screens add their own rules.

| State | Treatment |
|-------|-----------|
| Rest | `GripVertical` isn't shown on cards; the whole card is draggable |
| Dragging | Card follows pointer with `overlay` shadow; a placeholder holds its place |
| Valid target | Column shows a drop zone for each allowed status (WF-09) |
| Invalid target | Column greyed (WF-09) |
| Dropping | Optimistic move (under 300 ms, N-PERF); on failure, card returns and a toast explains |
| Touch | Long press starts the drag |

**Keyboard path (N-A11Y):** Space on a focused card lifts it. Arrow keys move it across columns or up and down. In a multi-status column, Space or Enter opens the status choice. Esc cancels. Each step is announced in a live region. A "Move to" option in the card's menu gives the same result without dragging.

## 4. Coverage check against the spec's list

Button, text field, select and multi-select, date picker, lozenge, avatar and group, tag, tooltip, dropdown menu, modal dialog, inline edit, rich-text editor, tabs, breadcrumbs, table, empty state, flag and toast, progress bar, spinner and skeleton: all 19 list entries are specified above.

## 5. Assumptions

Marked † above, or best effort as stated at the top. Those a reviewer is most likely to change: toast position and timing, tooltip delay, Ctrl/Cmd+Enter to submit, and the variants added to Button (Danger, Icon).

## 6. Chart components (DS-11)

Used by reports and dashboard gadgets. Rules for use, accessibility and states are in `screens/charts.md`; this is the inventory.

### Chart frame
| Aspect | Spec |
|--------|------|
| Anatomy | Title (`h2`), subtitle with unit and period, options row, optional Message banners, summary figures, plot, legend, collapsible data table |
| States | Loading (skeleton, spinner after 200 ms), refreshing (60% opacity, `aria-busy`), empty, error with Try again |
| Keyboard | Options and the Show data table button are in normal Tab order before the plot |

### Chart (plot)
| Aspect | Spec |
|--------|------|
| Role | One focus stop: `role="group"`, `aria-roledescription="chart"`, labelled by its title, described by a generated summary sentence |
| Keyboard | Left and Right move along the x axis, Up and Down between series, Home and End to the ends, Enter or Space drills, Esc hides the tooltip. A polite live region speaks each step |
| Marks | Lines 2 px, markers 8 px with a 2 px ring, bars at most 24 px with a 4 px rounded data end, 2 px gaps between touching marks, `color.chart.*` only |

### Chart tooltip
Card, not the dark Tooltip: `surface.default`, 1 px `border.default`, `shadow.overlay`, padding 8 px 12 px, max 280 px. Shows on hover and focus, hides on Esc, never the only place a value appears.

### Chart legend
Under the plot, `small`. A swatch or line sample, then the name. Entries may be toggle buttons (`aria-pressed`); hiding a series keeps it in the table. Required for two or more series.

### Stat tile
Number in `sectionTitle` (or `pageTitle` for a headline), label in `small`, unit always named. A link when it stands for work items, with `aria-label` "{value} {label}, show the work items". Hover `surface.hovered`.

### Drill-through panel
Side panel, `layout.drillPanelWidth`: header naming the segment and its count, a table of work items (key, summary, status, assignee, statistic), "Load more", optional "Open in search". Focus returns to the mark on close.

### Gadget card
`surface.default`, 1 px `border.default`, `radius.container`, header 40 px with `h2` title, Refresh and "More actions", body, optional footer link. States: loading, empty, error, unavailable. Detailed in `screens/dashboards.md` 3.4.
