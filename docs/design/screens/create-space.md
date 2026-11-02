# Create space (DS-3)

Status: **Ready**. Requirements: SP-01, SP-02, A-03, P-03, DA-06. BE-2 contract isn't published yet.

**Best effort (P-01).**

**Opens from:** "Create space" in the directory, and `Plus` in the sidebar's Spaces heading. **Site admins only** (A-03); both triggers are absent for others. Modal dialog, 600 px, title "Create space".

| Order | Field | Control | Rule |
|-------|-------|---------|------|
| 1 | Template* | Phase 1: static text "Kanban", with the sentence "Creates a Kanban board." Phase 2: Radio group, Kanban (default) and Scrum | Picks the first board only (P-03). No hidden Scrum option in Phase 1 (P-02) |
| 2 | Name* | Text | 1 to 120 † |
| 3 | Key* | Text, 160 px, shown in uppercase | Exactly 2 to 10 uppercase letters, unique. Suggested from the name: initials, or the first letters for one word. Stops following the name once edited. Helper: "Used as the prefix for work items, such as {key}-1." |
| 4 | Lead* | User picker, default the creator | Active users only |
| 5 | Category | Combobox, choose or type a new one † | Optional. Values feed the directory filter |
| 6 | Description | Multi-line | Optional |
| 7 | Icon | Radio grid of 12 icons, 32 px cells, default `FolderKanban` | Set below. Selected: `brand.selectedBg`, 2 px `brand.primary` border |

**Icon set (DA-06), Lucide:** `FolderKanban`, `Rocket`, `Code`, `Wrench`, `Bug`, `Users`, `Briefcase`, `Package`, `Database`, `Globe`, `Shield`, `Target`.

**Validation.** On blur and submit. Key: "Use 2 to 10 uppercase letters." Taken: "This key is already in use." Keys of deleted and trashed spaces stay taken †, as item keys never get reused (WI-02).

**Submit.** Cancel, Create space. On success, close and go to the new board, `/spaces/KEY/boards/ID`; toast "{name} has been created". The new space has a board, the default workflow, work types and permission scheme (SP-02); the creator's lead role is applied by BE. Unsaved changes confirm on close, per Modal dialog.

**States.** Submitting per Modal dialog. Server failure: message at top, values kept. Empty and permission-denied don't apply.
