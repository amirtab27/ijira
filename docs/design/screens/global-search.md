# Global search (DS-6)

Status: **Ready**. Requirements: SE-01, P-14, N-KEYS, N-PERF. Mockup: `docs/design/mockups/ds6.html#search`. BE-7 contract isn't published yet.

**Best effort (P-01).**

## 1. Field

In the top bar per `shell.md`. `/` focuses it. Focus or typing opens the results Popover below it, left-aligned, 560 px wide (or the viewport less 24 px), max height 70% of viewport, `shadow.overlay`, `zIndex.menu`. Combobox pattern: `role="combobox"`, results `role="listbox"` with groups.

## 2. Content

**Empty query, on focus:** group "Recent work items" (8, from recents), then "Recent boards" (4) and "Recent spaces" (4). Nothing viewed: "Search for work items, spaces, boards and people."

**Typing:** queries 200 ms † after the last key, at 1 character or more; the previous results stay, with a Spinner at the field's right, until new ones come. Target under 1 s (N-PERF).

| Group, in order | Up to | Row |
|-----------------|-------|-----|
| (Key jump) | 1 | When the text matches a key pattern such as `PTB-60` and that item exists: first row "Go to PTB-60" with tile and summary |
| Work items | 6 | Tile, key, summary with the match in `bodyStrong`; space name and status lozenge at right. Matches by key, summary, description. **Recently viewed matches first** (SE-01), then relevance |
| Spaces | 3 | Icon, name, key |
| Boards | 3 | `SquareKanban`, board name, space name |
| Filters | 3 | Phase 2 only (DS-10) |
| People | 3 | 24 px avatar, display name, email. Active users only |

Empty groups are left out. Everything is limited to what the user may see (P-14): no items, boards or spaces from spaces they aren't in.

**Footer:** Phase 2 adds "View all work items" to the search page. Absent in Phase 1 (P-02).

## 3. Behaviour

| Input | Result |
|-------|--------|
| Enter on a highlighted row | Goes to it: `/browse/KEY`, `/spaces/KEY`, board, filter |
| Enter with nothing highlighted, text an existing key | Jumps to it (SE-01) |
| Enter otherwise | Highlights the first row; Phase 2 opens `/search` instead, with the text prefilled (`search.md`) |
| Person row | Opens a Popover profile card (P-45): avatar 32 px, name, email, time zone, and "Assigned work items" in Phase 2. There is no profile page for other users (P-45) |
| Up, Down | Move through rows across groups |
| Esc | Closes; a second Esc clears the text |
| Click away | Closes, keeping the text |

Key matching ignores case: "ptb-60" finds PTB-60. A key the user can't see gives no row and no hint (P-14).

## 4. States

| State | Treatment |
|-------|-----------|
| No results | "No results for "{query}"". `SearchX` compact |
| Error | "Couldn't search. Try again." with Try again |
| Slow | Spinner after 200 ms (`components.md`) |
| Tablet | Field keeps its 200 px minimum; popover width as above |

Live region: "{n} results" after each query.
