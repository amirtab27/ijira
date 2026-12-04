# Email notifications: work item assigned to you (DS-12)

Status: **Ready**. Requirements: NT-02 (assigned event, in part), P-05, N-A11Y, N-I18N, N-TZ, N-SEC, P-14, P-53, BR-01, BR-03, A-02. Mockup: `docs/design/mockups/ds12-email.html` (both emails as production-style markup, with their plain-text versions). BE package for sending isn't in `PLAN.md` yet.

**Best effort (P-01).** There is no live Jira email to compare with. Layout, measures and † wording are the designer's, from general knowledge of transactional email and the iJIRA tokens.

**PO decisions (relayed by the PM, not yet in DECISIONS.md):**
- Email only. No preferences screen and no space notification settings in this build. NT-03 (per-user opt-out) and the spec's notification schemes are not built.
- The only event that emails by default is **assigned to me**.
- Emails go out at once, after a short delay that groups a burst of changes into one email.
- Emails go out through SMTP.

This spec covers what the recipient reads: subject lines, the single-assignment email, the grouped email, the plain-text version and the layout. When to send, the delay and SMTP set-up belong to BE; the rules that change what an email says are in section 7.

**Not in this build (P-02, D-02).** Other events (mentioned, commented, transitioned, work logged, resolved), Teams (NT-04), digests, "turn off emails" links and any settings screen. Nothing in the email may offer or mention a setting that doesn't exist.

## 1. When an email is sent, in terms of what it says

| Situation | Email |
|-----------|-------|
| One work item is assigned to a person, and nothing else is assigned to them during the delay | **Single-assignment email** (section 3) |
| Two or more work items are assigned to the same person within the delay | **One grouped email** (section 5), not several |
| Someone assigns a work item to themselves | **No email.** Same rule as the bell: nobody is told about their own action (`notification-panel.md` 4) |
| The assignee is deactivated, or has lost access to the space by send time | No email (P-14) |
| A work item is assigned and reassigned away before sending | Not listed. See section 7 |

The recipient is always the new assignee. There is no copy to the reporter, watchers or the previous assignee.

## 2. Subject lines

Subjects are plain text, sentence case, no trailing period, and written for a narrow inbox row, where the first 40 to 60 characters are what is read.

| Email | Pattern | Example |
|-------|---------|---------|
| Single | `[{productName}] {actor} assigned you {key}: {summary}` | "[iJIRA] Priya Nair assigned you PTB-61: Show the weekly total on the summary page" |
| Grouped, one assigner | `[{productName}] {actor} assigned you {n} work items` | "[iJIRA] Priya Nair assigned you 4 work items" |
| Grouped, several assigners | `[{productName}] {n} work items were assigned to you` | "[iJIRA] 6 work items were assigned to you" |

**Rules.**
- `{productName}` is the product name setting (P-16, BR-01), never typed into the template. The bracketed prefix lets people filter by it, and is the only place the subject names the product, as the sender name also carries it.
- The **summary** is cut so the whole subject is at most 90 characters †, ending in "…" (one character, not three dots) with no half word. Line breaks and runs of spaces in a summary become one space.
- A long **actor** name is cut at 40 characters with "…".
- A deleted or anonymised assigner reads "Former user" (P-29). If no assigner is known, the pattern becomes `[{productName}] {key} was assigned to you: {summary}`, and the grouped patterns use the several-assigners form.
- "1 work item" never occurs in a grouped subject; one item is a single email.
- Counts use the plural rule in `copy.md` section 4 ("work item", "work items").
- Subjects are encoded as UTF-8 (the summary can hold any character); the en dash and ellipsis are safe.

**Sender.** The From display name is `{productName}` (for example "iJIRA"). The address is set by whoever runs the SMTP service. The email carries no reply invitation: the footer says nothing about replying, and the message is a one-way notice (BE adds `Auto-Submitted: auto-generated` so auto-responders stay quiet).

## 3. Single-assignment email

### 3.1 Content, in reading order

| # | Part | Content |
|---|------|---------|
| 0 | Preheader (hidden preview text) | `{key} · {summary}`, cut at 90 characters. Not visible in the body |
| 1 | Brand bar | A 4 px `brand.primary` top border; below it the product name `{productName}` in `sectionTitle`, `text.primary`. Text only, no image (section 4.4) |
| 2 | Heading | `{actor} assigned {key} to you`, `dialogTitle` size (20/24, weight 600). Same words as the bell panel (`notification-panel.md` 4) |
| 3 | Work item | The **key** as a link, underlined, `body` weight 600, then the **summary** on the next line in 16/24, `text.primary`, up to 3 lines (cut at 200 characters with "…") |
| 4 | Details | Four label and value rows, section 3.2 |
| 5 | Button | "Open {key}", section 3.3 |
| 6 | Link line | The full URL as plain text, `small`, so it can be copied when the button doesn't show |
| 7 | Footer | `small`, `text.subtle`: the reason sentence, section 3.4 |

### 3.2 Detail rows

A two-column list, label 112 px (`email.labelWidth`) in `label` style, `text.subtle`; value in `body`, `text.primary`. Rows are 28 px apart. Values wrap under their own column; nothing is truncated.

| Label | Value | When empty |
|-------|-------|------------|
| Assigned by | The assigner's display name | "Former user" if anonymised; the row is left out when the assigner is unknown |
| Space | The space name, then the key in `small`: "Pilot Team Board (PTB)" | Never empty |
| Priority | The priority name as text: "High". No icon, as icons are images | "No priority" |
| Due date | `30 Oct`, or `30 Oct 2025` when not the current year (`copy.md` 4). If the date is today or earlier at send time: add " (overdue)" in `danger.default`, so it isn't colour alone | "No due date" |

Due dates are date-only and are never shifted by a time zone (N-TZ). The email carries **no timestamps**, so it needs no time zone.

The priority is text, not an icon or a coloured chip. The work type and status aren't shown; the page the link opens has them.

### 3.3 Button

"Open {key}", `text.inverse` on `brand.primary` (5.2:1), 40 px high (`email.buttonHeight`), 16 px side padding, weight 600, centred text. Built as a table cell with a background colour and a link inside, so it holds in clients that ignore rounded corners, padding on links and background images. It is left aligned under the details, 24 px below them. The target is `{baseUrl}/browse/{key}` (NV-04). `{baseUrl}` is a deployment setting; the email never builds a link from user text.

Under the button, 12 px below, the same URL as plain text in `small`, `text.link`, underlined.

### 3.4 Footer

`small`, `text.subtle`, centred or left to match the card (left), with 24 px above and a 1 px `border.default` rule:

"You received this email because a work item was assigned to you in {productName}."

No unsubscribe link, no settings link and no "manage notifications": none exists in this build. No address or legal block †.

## 4. Layout in mail clients

### 4.1 Structure

A single column of nested tables with `role="presentation"`, as mail clients don't reliably support flexbox, grid, CSS variables or external stylesheets. **All styles are inline.** A small `<style>` block holds only the media query and the dark-mode meta, and is allowed to be ignored.

| Part | Spec |
|------|------|
| Outer | Full-width table, background `surface.sunken` (`#F7F8F9`), set both as a `bgcolor` attribute and in a style |
| Container | A centred table, `width="600"` (`email.width`) with `max-width: 600px; width: 100%`, background `surface.default`, `radius.container` where supported (square in Outlook, which is acceptable) |
| Padding | `email.padding` (24 px) inside the card; 16 px below 480 px by media query |
| Gap | 16 px of outer background above and below the card |
| Document | `lang="en"`, `<meta name="viewport">`, `<meta name="color-scheme" content="light">` and `supported-color-schemes` |
| Title | `<title>` is the subject line |
| Outlook | A conditional (`<!--[if mso]>`) wrapper table fixes the width at 600, and the font stack is repeated for it |

### 4.2 Type

Mail clients don't support `system-ui`, so the email uses `font.familyEmail` (`-apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`). Sizes follow `font.style`: 20/24 for the heading, 16/24 for the summary, 14/20 body, 12/16 for labels, URLs and the footer. Nothing is smaller than 12 px. Line heights are set in pixels, not unitless, for Outlook.

### 4.3 Colours (hex copied from `tokens.json`; no tokens or variables in the email)

| Use | Token | Hex | Contrast on its ground |
|-----|-------|-----|------------------------|
| Page ground | `surface.sunken` | `#F7F8F9` | |
| Card | `surface.default` | `#FFFFFF` | |
| Headings, values | `text.primary` | `#172B4D` | 14.1:1 on white |
| Labels, footer | `text.subtle` | `#44546F` | 7.65:1 on white; 7.2:1 on the page ground |
| Links | `text.link` | `#0C66E4` | 5.2:1 on white; always underlined |
| Button | `brand.primary` with `text.inverse` | `#0C66E4`, `#FFFFFF` | 5.2:1 |
| Overdue | `danger.default` | `#C9372C` | 5.16:1 on white; the word "overdue" also appears |
| Rules | `border.default` | `#DCDFE4` | decorative |
| Brand bar | `brand.primary` | `#0C66E4` | decorative |

**Dark mode.** The email declares itself light only. Some clients still invert colours automatically (Gmail and Outlook apps); every foreground and background is set explicitly so an inversion keeps contrast. Dark theme is Phase 4 (PLAN 2.3), and the email gets no dark variant now.

### 4.4 No external images

The email holds **no images at all**: no logo, no tracking pixel, no icons, no remote fonts and no remote CSS. Many clients block remote images by default and show a broken-image box; the message is complete without them.

Brand is carried by the product name in text, the `brand.primary` bar and button, and the type. The Integra logo (BR-02) isn't in the email; see the DS-12 report's question. BR-03 holds: no Atlassian or Jira mark.

Priority and work type icons, the avatar and the overdue triangle are **not** drawn. Their meaning is in words.

### 4.5 Accessibility (N-A11Y)

- Real text throughout; the heading is a heading element, the rest are paragraphs and a presentation table. Detail rows are `role="presentation"` tables whose cells read in order "Assigned by, Priya Nair".
- Link text names its destination: "PTB-61" and "Open PTB-61", never "Click here". In the grouped email, each row's link text is the key and the summary.
- Colour is never the only cue: the overdue marker carries a word and links are underlined.
- Contrast is as section 4.3, all above 4.5:1 for text.
- The button's accessible name is its text. The plain URL under it is a second route.
- Focus and touch: the button is 40 px high, and each grouped row link covers the full line, so targets are at least 24 px.
- Reading order follows visual order; the preheader is hidden with `display:none` and zero size so screen readers skip it as the clients do †.

### 4.6 Clients to check, with images off

Gmail (web and Android), Outlook desktop (Word engine), Outlook on the web, Apple Mail and iOS Mail. Check at 320 px, 375 px and 600 px, with images blocked and with a dark-mode inversion, and with the plain-text part alone.

## 5. Grouped email (several assignments in a burst)

### 5.1 Content, in reading order

| # | Part | Content |
|---|------|---------|
| 0 | Preheader | "{n} work items assigned to you", then the first summary, cut at 90 characters |
| 1 | Brand bar | As the single email |
| 2 | Heading | One assigner: `{actor} assigned {n} work items to you`. Several: `{n} work items were assigned to you`. Same size as the single heading |
| 3 | Rows | One per work item, section 5.2, in the order they were assigned (oldest first †) |
| 4 | Over the limit | If there are more than 20 (`email.maxRows`): after the 20th, one line `and {n} more` linking to `{baseUrl}/for-you/assigned`, in `body`, underlined |
| 5 | Button | "View all assigned to me" → `{baseUrl}/for-you/assigned` (the Assigned to me tab, `for-you.md`; it excludes final-status items per P-34) |
| 6 | Link line | The URL as plain text |
| 7 | Footer | `You received this email because work items were assigned to you in {productName}.` |

### 5.2 Row

A block with a 1 px `border.default` rule under it, 12 px above and below.

```
PTB-61  Show the weekly total on the summary page          (link, one line of text, wraps)
Assigned by Priya Nair · Pilot Team Board · High priority · Due 4 Nov     (small, text.subtle)
```

| Part | Spec |
|------|------|
| Line 1 | One link, `{key}  {summary}` (two spaces after the key), key weight 600, summary regular, `text.link`, underlined, 14/20, up to 2 lines then "…" (cut at 120 characters) |
| Line 2 | `small`, `text.subtle`, parts separated by " · " (middle dot, as in the sprint header, `copy.md` 5), in this order: "Assigned by {actor}", the space name, "{priority} priority" ("No priority" when none), "Due {date}" ("No due date" when none, "Due {date} (overdue)" as in the single email) |

The assigner is repeated on every row, so rows stay accurate when assigners differ and a recipient reading one row alone isn't left guessing. The heading names the assigner only when all rows share one.

The same fields as the single email are present on every row: key, summary, assigner, space, priority, due date and a link.

### 5.3 Why rows, not a table

A multi-column table doesn't survive 320 px widths or mobile clients' text scaling, and it forces truncation. Stacked rows wrap.

## 6. Plain-text version

Every email is sent as **multipart/alternative**: the plain-text part first, then HTML, so clients that prefer or are limited to text show the first. The text part has the same facts in the same order. It uses no markup, no box drawing and no hard line wraps; URLs are on their own line so no client breaks them.

**Single:**

```
Priya Nair assigned PTB-61 to you

PTB-61
Show the weekly total on the summary page

Assigned by: Priya Nair
Space: Pilot Team Board (PTB)
Priority: High
Due date: 4 Nov

Open PTB-61:
https://ijira.example.com/browse/PTB-61

--
You received this email because a work item was assigned to you in iJIRA.
```

**Grouped:**

```
Priya Nair assigned 3 work items to you

1. PTB-61  Show the weekly total on the summary page
   Assigned by Priya Nair · Pilot Team Board · High priority · Due 4 Nov
   https://ijira.example.com/browse/PTB-61

2. PTB-64  Update the onboarding checklist
   Assigned by Priya Nair · Pilot Team Board · Medium priority · No due date
   https://ijira.example.com/browse/PTB-64

3. SD-12  Tidy the request categories
   Assigned by Priya Nair · Service Desk · Low priority · Due 6 Nov
   https://ijira.example.com/browse/SD-12

View all assigned to me:
https://ijira.example.com/for-you/assigned

--
You received this email because work items were assigned to you in iJIRA.
```

Rules: rows are numbered in the text version so a list reads without bullets; the middle dot is kept (it's a plain Unicode character; the part is `charset=utf-8`). Over 20, the text adds "and {n} more:" before the final link. The overdue note is "(overdue)" in words.

## 7. Rules that change what an email says

These are shown to BE so the copy stays true. None is a product decision beyond what the PO relayed; where one is, it is in the DS-12 report.

| Rule | Detail |
|------|--------|
| **State at send time** | Each row shows the work item as it is when the email is sent: its current key (a moved item has a new key, WI-02), summary, space, priority and due date |
| **Net of changes in the burst** | A work item assigned to the person, then assigned to someone else (or unassigned) before the email goes, is left out. A work item assigned, then changed in other fields, shows its latest values once |
| **Several assignments of one item** | Assigned, away and back in the burst is one row, with the last assigner |
| **Access** | Only work items the recipient can see at send time are listed (P-14, P-53). If none remain, no email is sent |
| **Escaping** | Summary, names and space names are plain text, escaped in HTML and never interpreted. A summary starting with `=`, `<` or similar is shown as written |
| **Links** | Built from the deployment's base URL and the key only. No tracking parameters |
| **Language** | English (US). Email strings are server-side resource files (N-I18N), not the client's `en-US.json`; section 8 lists them |
| **Anonymised user** | A name that has become "Former user" shows that (P-29) |
| **Over 20 items** | The subject and heading count all of them; only 20 are listed, then "and {n} more" |

## 8. Strings

Listed in `copy.md` section 12, under `email.assignment.*`. Quoted text above is exact.

## 9. Test fixtures for QA

Cases the email should be rendered for, with the plain-text version each time: single with every field; single with no due date and no priority; single overdue; single with a long summary (over 200 characters) and a name with an accent; grouped with one assigner (2 and 20 items); grouped with several assigners; grouped over 20; a summary containing `<b>`, `&` and a line break; a deleted assigner; a moved item. Use fictional data (P-15).
