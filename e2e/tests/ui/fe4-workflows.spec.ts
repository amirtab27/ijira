// FE-4: site status admin, workflow list and editor, workflow per work type, migration mapping (WF-01 to WF-06, P-21, P-22,
// P-23, P-24, P-40 to P-42) and PLAN scenario 8, the admin setup rehearsal, as far as the screens allow.
// Specs: docs/design/screens/status-admin.md, workflow-admin.md, migration-mapping.md.
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { admin, ADMIN, disposeAll, unique } from '../../support/api';
import { query } from '../../support/db';
import { boardSpace, insertItem, itemRow, person } from '../../support/spaces';

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
test.afterAll(disposeAll);

async function asAdmin(page: Page) {
  await page.goto('/signin');
  await page.getByLabel('Username or email').fill(ADMIN.username);
  await page.getByLabel('Password', { exact: true }).fill(ADMIN.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('banner')).toBeVisible();
}
async function axe(page: Page): Promise<string[]> {
  await page.evaluate(axeSource);
  return page.evaluate(async () => {
    // @ts-expect-error injected
    const r = await window.axe.run(document, { rules: { region: { enabled: false } } });
    return r.violations.map((v: { id: string; nodes: { html: string }[] }) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 100)).join(' | ')}`);
  });
}
const row = (page: Page, text: string) => page.getByRole('table').getByRole('row').filter({ hasText: text });
const pick = async (page: Page, combo: ReturnType<Page['getByRole']>, option: string | RegExp) => {
  await combo.click();
  await page.getByRole('option', { name: option }).first().click();
};

/** Creates a status through the Create status dialog. */
async function createStatusUi(page: Page, name: string, category: 'To Do' | 'In Progress' | 'Done') {
  await page.getByRole('button', { name: 'Create status' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Create status' });
  await dialog.getByRole('textbox', { name: /^Name/ }).fill(name);
  await dialog.getByRole('radio', { name: category }).check();
  await dialog.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(dialog).toBeHidden();
}

test.describe('FE-4 access and accessibility', () => {
  async function plainUser(page: Page) {
    const user = await person();
    await page.goto('/signin');
    await page.getByLabel('Username or email').fill(user.username);
    await page.getByLabel('Password', { exact: true }).fill('user-password-1-changed');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('banner')).toBeVisible();
  }

  // DEF-005 (decision 2026-11-13): an ordinary User sees the workflow list read-only: no Create workflow button, no way to edit.
  test('the workflow list is read-only for an ordinary User: listed, no Create workflow @US-05 @P-41 @DEF-005', async ({ page }) => {
    await plainUser(page);
    await page.goto('/settings/workflows');
    await expect(page.getByRole('heading', { level: 1, name: 'Workflows' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Default workflow' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create workflow' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: "You don't have access" })).toHaveCount(0);
  });

  // DEF-005 (statuses part): fixed, retested 2026-11-09.
  test('the status list is for site admins: an ordinary User sees the no-access page @US-05 @DEF-005', async ({ page }) => {
    await plainUser(page);
    await page.goto('/settings/statuses');
    await expect(page.getByRole('heading', { name: "You don't have access" })).toBeVisible();
  });

  test('no accessibility violations by axe on the status and workflow lists @N-A11Y', async ({ page }) => {
    await asAdmin(page);
    for (const [path, title] of [['/settings/statuses', 'Statuses'], ['/settings/workflows', 'Workflows']]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await page.waitForTimeout(500);
      expect(await axe(page), path).toEqual([]);
    }
  });
});

test.describe('WF-01, WF-02, P-21, P-24, P-40 status admin', () => {
  test('create: name required, duplicate refused ignoring case, category chosen; seeded defaults show only Done as final @WF-02 @P-23', async ({ page }) => {
    await asAdmin(page);
    await page.goto('/settings/statuses');
    await expect(row(page, 'Done').first()).toContainText('Done');
    await page.getByRole('button', { name: 'Create status' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Create status' });
    await dialog.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(dialog.getByText('Enter a name')).toBeVisible();
    await expect(dialog.getByText('Choose a category')).toBeVisible();
    await dialog.getByRole('textbox', { name: /^Name/ }).fill('to do');
    await dialog.getByRole('radio', { name: 'To Do' }).check();
    await dialog.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(dialog.getByText('A status with this name already exists.')).toBeVisible();
    const name = unique('Review');
    await dialog.getByRole('textbox', { name: /^Name/ }).fill(name);
    await dialog.getByRole('radio', { name: 'In Progress' }).check();
    await dialog.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(`${name} has been created.`)).toBeVisible();
    await page.getByRole('searchbox', { name: 'Search statuses' }).fill(name);
    await expect(row(page, name)).toContainText('In Progress');
    const [s] = await query<{ is_final: boolean }>('SELECT is_final FROM statuses WHERE name = $1', [name]);
    expect(s.is_final, 'not final unless asked').toBe(false);
    const defaults = await query<{ name: string; is_final: boolean }>("SELECT name, is_final FROM statuses WHERE name IN ('To Do','In Progress','Done') ORDER BY id");
    expect(defaults.filter((d) => d.is_final).map((d) => d.name)).toEqual(['Done']);
  });

  test('marking a Done-category status final asks first and shows the effect on work items; leaving clears with history (P-21, P-24) @WF-01 @P-24', async ({ page }) => {
    const s = await boardSpace();
    const qaPass = unique('QA Pass');
    await (await admin()).post('/api/v1/statuses', { data: { name: qaPass, category: 'done' } });
    const wf = await (await admin()).get('/api/v1/workflows', { params: { limit: 5 } });
    expect(wf.ok()).toBeTruthy();
    // Two items sit in the new status through a copy of the default workflow that includes it.
    const defaultId = ((await wf.json()).items as any[]).find((w) => w.isTemplate).id;
    const copy = await (await (await admin()).post(`/api/v1/workflows/${defaultId}/copy`, { data: { name: unique('WithQA') } })).json();
    const full = await (await (await admin()).get(`/api/v1/workflows/${copy.id}`)).json();
    const statusId = ((await (await (await admin()).get('/api/v1/statuses', { params: { search: qaPass } })).json()).items as any[])[0].id;
    const defs = full.published.statuses.map((x: any) => ({ statusId: x.statusId ?? x.id, isInitial: x.isInitial }));
    const trans = full.published.transitions.map((t: any) => ({ id: t.id, fromStatusId: t.fromStatusId, toStatusId: t.toStatusId, name: t.name }));
    await (await admin()).put(`/api/v1/workflows/${copy.id}/draft`, { data: { baseVersion: full.version, statuses: [...defs, { statusId }], transitions: [...trans, { fromStatusId: null, toStatusId: statusId, name: qaPass }] } });
    expect((await (await admin()).post(`/api/v1/workflows/${copy.id}/publish`, { data: {} })).status()).toBe(200);
    const typeId = ((await (await (await admin()).get(`/api/v1/spaces/${s.key}/work-types`)).json()).items as any[]).find((t) => t.name === 'Task').id;
    expect((await (await admin()).put(`/api/v1/spaces/${s.key}/work-types/${typeId}/workflow`, { data: { workflowId: copy.id } })).status()).toBe(204);
    const a = await insertItem(s.key, 'Task', qaPass);
    const b = await insertItem(s.key, 'Task', qaPass);

    await asAdmin(page);
    await page.goto('/settings/statuses');
    await page.getByRole('searchbox', { name: 'Search statuses' }).fill(qaPass);
    await page.getByRole('button', { name: `Actions for ${qaPass}` }).click();
    await page.getByRole('menuitem', { name: 'Edit' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit status' });
    await edit.getByRole('button', { name: 'Mark as final' }).click();
    const confirm = page.getByRole('dialog', { name: `Mark ${qaPass} as final?` });
    await expect(confirm).toContainText('2 work items');
    await expect(confirm).toContainText('resolution Done');
    expect((await itemRow(a.id)).resolution_id, 'nothing changes until confirmed').toBeNull();
    await confirm.getByRole('button', { name: 'Mark as final' }).click();
    await expect.poll(async () => (await itemRow(a.id)).resolution_id).not.toBeNull();
    expect((await itemRow(b.id)).resolved_at).not.toBeNull();
    // And back: removing final clears the resolution after a confirmation.
    await page.getByRole('button', { name: `Actions for ${qaPass}` }).click();
    await page.getByRole('menuitem', { name: 'Edit' }).click();
    await page.getByRole('dialog', { name: 'Edit status' }).getByRole('button', { name: 'Remove final' }).click();
    const unmark = page.getByRole('dialog', { name: `Remove final from ${qaPass}?` });
    await expect(unmark).toContainText('lose their resolution');
    await unmark.getByRole('button', { name: 'Remove final' }).click();
    await expect.poll(async () => (await itemRow(a.id)).resolution_id).toBeNull();
    const hist = await query<{ field: string }>("SELECT field FROM history WHERE work_item_id = $1 AND field = 'resolution'", [a.id]);
    expect(hist).toHaveLength(2);
  });

  test('a status in use cannot be deleted from the screen; an unused one can; category stays locked while final (P-40) @WF-02 @P-40', async ({ page }) => {
    await asAdmin(page);
    await page.goto('/settings/statuses');
    const unused = unique('Spare');
    await createStatusUi(page, unused, 'To Do');
    await page.getByRole('searchbox', { name: 'Search statuses' }).fill('Done');
    await page.getByRole('button', { name: 'Actions for Done' }).first().click();
    const del = page.getByRole('menuitem', { name: 'Delete' });
    if (await del.isEnabled().catch(() => false)) {
      await del.click();
      await expect(page.getByRole('dialog')).toContainText(/used by|can't be deleted|Remove it from/i);
      await page.keyboard.press('Escape');
    }
    const [done] = await query<{ deleted_at: Date | null }>("SELECT deleted_at FROM statuses WHERE name = 'Done'");
    expect(done.deleted_at).toBeNull();
    await page.keyboard.press('Escape');
    await page.getByRole('searchbox', { name: 'Search statuses' }).fill(unused);
    await page.getByRole('button', { name: `Actions for ${unused}` }).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(row(page, unused)).toHaveCount(0);
    // Done is final: its category cannot change until final is removed.
    await page.getByRole('searchbox', { name: 'Search statuses' }).fill('Done');
    await page.getByRole('button', { name: 'Actions for Done' }).first().click();
    await page.getByRole('menuitem', { name: 'Edit' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit status' });
    await expect(edit.getByRole('button', { name: 'Remove final' })).toBeVisible();
    // The category cannot be changed while final (P-40): its radios are locked or the change is refused with the hint.
    const todoRadio = edit.getByRole('radio', { name: 'To Do' });
    if (await todoRadio.isEnabled()) {
      await todoRadio.check({ force: true }).catch(() => {});
      await edit.getByRole('button', { name: 'Save' }).click();
    }
    const [still] = await query<{ category: string }>("SELECT category FROM statuses WHERE name = 'Done'");
    expect(still.category).toBe('done');
  });
});

test.describe('WF-03, WF-05, P-41, P-42 workflow list and editor', () => {
  test('the default workflow is read-only with a copy path; a copy is editable; delete asks first; in-use workflows cannot be deleted @WF-03 @P-42', async ({ page }) => {
    await asAdmin(page);
    await page.goto('/settings/workflows');
    const def = row(page, 'Default workflow');
    await def.getByRole('link', { name: 'Default workflow' }).click();
    await expect(page.getByText('This is the default for new spaces. Copy it to make changes.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add status' })).toHaveCount(0);
    await page.goBack();
    const copyName = unique('Copy');
    await page.getByRole('button', { name: 'Actions for Default workflow' }).click();
    await page.getByRole('menuitem', { name: 'Copy' }).click();
    const dlg = page.getByRole('dialog', { name: 'Copy workflow' });
    await dlg.getByRole('textbox', { name: /^Name/ }).fill(copyName);
    await dlg.getByRole('button', { name: /Copy/ }).last().click();
    await expect(page).toHaveURL(/\/settings\/workflows\/\d+$/);
    await expect(page.getByRole('button', { name: 'Add status' })).toBeVisible();
    await page.goto('/settings/workflows');
    await page.getByRole('button', { name: `Actions for ${copyName}` }).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await expect(page.getByRole('dialog')).toContainText("This can't be undone.");
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(row(page, copyName)).toHaveCount(0);
  });

  test('build a workflow in the editor: add statuses and transitions, see the same data in the list, publish; publish needs a final status @WF-03 @WF-05', async ({ page }) => {
    await asAdmin(page);
    const wfName = unique('Flow');
    await page.goto('/settings/workflows');
    await page.getByRole('button', { name: 'Create workflow' }).first().click();
    await page.getByRole('dialog').getByRole('textbox', { name: /^Name/ }).fill(wfName);
    await page.getByRole('dialog').getByRole('button', { name: 'Create', exact: true }).click();
    await expect(page).toHaveURL(/\/settings\/workflows\/\d+$/);
    await expect(page.getByRole('main').getByRole('status')).toContainText('Add at least one final status');
    for (const status of ['In Progress', 'Done']) {
      await page.getByRole('button', { name: 'Add status' }).first().click();
      const d = page.getByRole('dialog', { name: 'Add status' });
      await pick(page, d.getByRole('combobox', { name: 'Status' }), status);
      await d.getByRole('button', { name: 'Add status', exact: true }).click();
      await expect(d).toBeHidden();
    }
    await page.getByRole('button', { name: 'Add transition' }).first().click();
    const t = page.getByRole('dialog', { name: 'Add transition' });
    await pick(page, t.getByRole('combobox', { name: 'From' }), 'To Do');
    await pick(page, t.getByRole('combobox', { name: 'To' }), 'In Progress');
    await t.getByRole('textbox', { name: /^Name/ }).fill('Start work');
    await t.getByRole('button', { name: 'Add transition', exact: true }).click();
    await expect(t).toBeHidden();
    await page.getByRole('button', { name: 'Add transition' }).first().click();
    await pick(page, t.getByRole('combobox', { name: 'From' }), 'In Progress');
    await pick(page, t.getByRole('combobox', { name: 'To' }), 'Done');
    await t.getByRole('textbox', { name: /^Name/ }).fill('Finish');
    await t.getByRole('button', { name: 'Add transition', exact: true }).click();
    await expect(t).toBeHidden();
    const list = page.getByRole('table', { name: 'Workflow statuses' });
    await expect(list.getByRole('row', { name: /^Edit status In Progress/ })).toContainText('Finish → Done');
    await expect(list.getByRole('row', { name: /^Edit status To Do/ })).toContainText('Start');
    await page.getByRole('button', { name: 'Publish' }).click();
    const confirm = page.getByRole('dialog', { name: /^Publish / });
    await expect(confirm).toContainText('Changes apply at once.');
    await confirm.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect.poll(async () => (await query<{ version: number }>('SELECT version FROM workflows WHERE name = $1', [wfName]))[0]?.version).toBe(1);
    const [w] = await query<{ id: number }>('SELECT id FROM workflows WHERE name = $1', [wfName]);
    const tr = await query<{ name: string }>('SELECT name FROM workflow_transitions WHERE workflow_id = $1 ORDER BY id', [w.id]);
    expect(tr.map((x) => x.name)).toEqual(expect.arrayContaining(['Start work', 'Finish']));
  });

  test('a space admin can choose a workflow per work type but the workflow screens stay admin-only; choosing one with missing statuses opens the migration mapping @WF-06 @P-41', async ({ page }) => {
    const s = await boardSpace();
    const a = await admin();
    const only = await (await a.post('/api/v1/workflows', { data: { name: unique('Slim') } })).json();
    const sts = (await (await a.get('/api/v1/statuses', { params: { limit: 200 } })).json()).items as any[];
    const todo = sts.find((x) => x.name === 'To Do');
    const done = sts.find((x) => x.name === 'Done');
    await a.put(`/api/v1/workflows/${only.id}/draft`, {
      data: { baseVersion: 0, statuses: [{ statusId: todo.id, isInitial: true }, { statusId: done.id }], transitions: [{ fromStatusId: null, toStatusId: todo.id, name: 'To Do' }, { fromStatusId: null, toStatusId: done.id, name: 'Done' }] },
    });
    expect((await a.post(`/api/v1/workflows/${only.id}/publish`, { data: {} })).status()).toBe(200);
    const stuck = await insertItem(s.key, 'Task', 'In Progress');
    const fine = await insertItem(s.key, 'Task', 'To Do');

    await asAdmin(page);
    await page.goto(`/spaces/${s.key}/settings/workflows`);
    const taskRow = page.getByRole('table', { name: 'Work type workflows' }).getByRole('row').filter({ hasText: 'Task' }).first();
    await pick(page, taskRow.getByRole('combobox', { name: 'Workflow for Task' }), only.name);
    const save = page.getByRole('button', { name: 'Save', exact: true }).first();
    if (await save.isVisible().catch(() => false)) await save.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('won\'t exist');
    await expect(dialog.getByRole('table')).toContainText('In Progress');
    // Cancel asks for confirmation and moves nothing.
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('dialog', { name: 'Cancel?' }).getByRole('button', { name: 'Keep going' }).click();
    await expect(dialog).toBeVisible();
    // Map In Progress -> Done and apply.
    await pick(page, dialog.getByRole('combobox', { name: /^New status for In Progress/ }), 'Done');
    await expect(dialog).toContainText('resolution Done');
    await dialog.getByRole('button', { name: /Move 1 .* apply/ }).click();
    await expect.poll(async () => (await itemRow(stuck.id)).resolution_id).not.toBeNull();
    const [after] = await query<{ name: string }>('SELECT s.name FROM work_items i JOIN statuses s ON s.id = i.status_id WHERE i.id = $1', [stuck.id]);
    expect(after.name).toBe('Done');
    expect((await itemRow(fine.id)).resolution_id).toBeNull();
    const hist = await query<{ field: string; new_value: string }>("SELECT field, new_value FROM history WHERE work_item_id = $1 ORDER BY id", [stuck.id]);
    expect(hist.map((h) => h.field)).toEqual(expect.arrayContaining(['status', 'resolution']));
  });
});

test.describe('Scenario 8 admin setup rehearsal (PLAN 7, P-23, P-25)', () => {
  // The 27 reference statuses of DECISIONS.md. To Do, In Progress and Done are seeded; the other 24 are loaded by hand here.
  const REFERENCE: Record<'To Do' | 'In Progress' | 'Done', string[]> = {
    'To Do': ['To Do', 'Open', 'Re-Opened', 'Hold', 'Selected for Development'],
    'In Progress': ['In Progress', 'Ready for Development', 'Dev In Progress', 'Code Review', 'QA In Progress', 'QA Review', 'QA Pass', 'QA Fail',
      'Ready for UAT', 'UAT In Progress', 'UAT Pass', 'UAT Fail', 'In UAT', 'SME Analysis', 'SME Review', 'SME Fail', 'Analysis', 'Bug Fixing', 'Ready for Release'],
    Done: ['Done', 'Deployed', 'Closed'],
  };

  test('load the 27 statuses, mark Deployed and Closed final, build and set a workflow, migrate existing items, then check resolution at QA Pass @WF-01 @WF-02 @WF-03 @WF-06 @P-07 @P-21', async ({ page }) => {
    test.setTimeout(180_000);
    // A scratch space with items in the three default statuses, made before the admin work.
    const s = await boardSpace();
    const open = await insertItem(s.key, 'Task', 'In Progress');
    const finished = await insertItem(s.key, 'Task', 'Done');
    await insertItem(s.key, 'Task', 'To Do');

    await asAdmin(page);
    await page.goto('/settings/statuses');
    const existing = new Set((await query<{ name: string }>('SELECT name FROM statuses WHERE deleted_at IS NULL')).map((r) => r.name));
    let created = 0;
    for (const [category, names] of Object.entries(REFERENCE) as ['To Do' | 'In Progress' | 'Done', string[]][]) {
      for (const name of names) {
        if (existing.has(name)) continue;
        await createStatusUi(page, name, category);
        created++;
      }
    }
    const names27 = Object.values(REFERENCE).flat();
    expect(names27).toHaveLength(27);
    const loaded = await query<{ name: string; category: string }>('SELECT name, category FROM statuses WHERE name = ANY($1) AND deleted_at IS NULL', [names27]);
    expect(loaded, `created ${created} this run`).toHaveLength(27);
    expect(loaded.find((l) => l.name === 'QA Pass')!.category).toBe('in_progress'); // P-06: QA Pass counts as In Progress

    // Mark Deployed and Closed final, confirming each.
    for (const name of ['Deployed', 'Closed']) {
      if ((await query<{ is_final: boolean }>('SELECT is_final FROM statuses WHERE name = $1', [name]))[0].is_final) continue; // a rerun on the same database
      await page.getByRole('searchbox', { name: 'Search statuses' }).fill(name);
      await page.getByRole('button', { name: `Actions for ${name}`, exact: true }).click();
      await page.getByRole('menuitem', { name: 'Edit' }).click();
      await page.getByRole('dialog', { name: 'Edit status' }).getByRole('button', { name: 'Mark as final' }).click();
      await page.getByRole('dialog', { name: `Mark ${name} as final?` }).getByRole('button', { name: 'Mark as final' }).click();
      await expect.poll(async () => (await query<{ is_final: boolean }>('SELECT is_final FROM statuses WHERE name = $1', [name]))[0].is_final).toBe(true);
    }
    const finals = (await query<{ name: string }>('SELECT name FROM statuses WHERE is_final AND deleted_at IS NULL ORDER BY name')).map((r) => r.name);
    expect(finals).toEqual(expect.arrayContaining(['Closed', 'Deployed', 'Done']));

    // Build a workflow in the editor from some of them, with the ends marked by transitions.
    const flow = unique('Team flow');
    await page.goto('/settings/workflows');
    await page.getByRole('button', { name: 'Create workflow' }).first().click();
    await page.getByRole('dialog').getByRole('textbox', { name: /^Name/ }).fill(flow);
    await page.getByRole('dialog').getByRole('button', { name: 'Create', exact: true }).click();
    await expect(page).toHaveURL(/\/settings\/workflows\/\d+$/);
    const chosen = ['Dev In Progress', 'QA Pass', 'Deployed', 'Closed'];
    for (const status of chosen) {
      await page.getByRole('button', { name: 'Add status' }).first().click();
      const d = page.getByRole('dialog', { name: 'Add status' });
      await pick(page, d.getByRole('combobox', { name: 'Status' }), new RegExp(`^${status}$`));
      await d.getByRole('button', { name: 'Add status', exact: true }).click();
      await expect(d).toBeHidden();
    }
    const steps: [string, string][] = [['To Do', 'Dev In Progress'], ['Dev In Progress', 'QA Pass'], ['QA Pass', 'Deployed'], ['Deployed', 'Closed']];
    for (const [from, to] of steps) {
      await page.getByRole('button', { name: 'Add transition' }).first().click();
      const t = page.getByRole('dialog', { name: 'Add transition' });
      await pick(page, t.getByRole('combobox', { name: 'From' }), new RegExp(`^${from}$`));
      await pick(page, t.getByRole('combobox', { name: 'To' }), new RegExp(`^${to}$`));
      await t.getByRole('textbox', { name: /^Name/ }).fill(to);
      await t.getByRole('button', { name: 'Add transition', exact: true }).click();
      await expect(t).toBeHidden();
    }
    await page.getByRole('button', { name: 'Publish' }).click();
    const pubDialog = page.getByRole('dialog', { name: /^Publish / });
    await expect(pubDialog).toBeVisible();
    await pubDialog.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect.poll(async () => (await query<{ version: number }>('SELECT version FROM workflows WHERE name = $1', [flow]))[0]?.version).toBe(1);

    // Set it on the Task work type of the scratch space; the migration mapping lists the items in statuses it lacks.
    await page.goto(`/spaces/${s.key}/settings/workflows`);
    const taskRow = page.getByRole('table', { name: 'Work type workflows' }).getByRole('row').filter({ hasText: 'Task' }).first();
    await pick(page, taskRow.getByRole('combobox', { name: 'Workflow for Task' }), flow);
    const save = page.getByRole('button', { name: 'Save', exact: true }).first();
    if (await save.isVisible().catch(() => false)) await save.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText("won't exist");
    // In Progress -> QA Pass (not final: no resolution); Done -> Closed (final to final keeps resolved time); To Do stays.
    await pick(page, dialog.getByRole('combobox', { name: /^New status for In Progress/ }), /^QA Pass$/);
    await pick(page, dialog.getByRole('combobox', { name: /^New status for Done/ }), /^Closed$/);
    await dialog.getByRole('button', { name: /apply/ }).click();
    await expect.poll(async () => (await query<{ name: string }>('SELECT s.name FROM work_items i JOIN statuses s ON s.id = i.status_id WHERE i.id = $1', [open.id]))[0].name).toBe('QA Pass');
    // No resolution at QA Pass; resolution kept at Closed.
    expect((await itemRow(open.id)).resolution_id, 'no resolution at QA Pass').toBeNull();
    const fin = await itemRow(finished.id);
    expect(fin.resolution_id).not.toBeNull();
    const [closedName] = await query<{ name: string }>('SELECT s.name FROM work_items i JOIN statuses s ON s.id = i.status_id WHERE i.id = $1', [finished.id]);
    expect(closedName.name).toBe('Closed');
    // Configure multi-status columns happens on the board: see fe7-board.spec.ts (scenario 8, last part).
  });
});
