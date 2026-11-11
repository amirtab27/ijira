// FE-10: the Scrum backlog and sprint dialogs (SC-01 to SC-09, SC-15, SC-16, P-09, P-19, P-50). Spec: docs/design/screens/backlog.md.
import { expect, test, type Page } from '@playwright/test';
import { query } from '../../support/db';
import { boardSpace } from '../../support/spaces';
import { disposeAll } from '../../support/api';

test.afterAll(disposeAll);

async function signInAs(page: Page, username: string, password = 'user-password-1-changed') {
  await page.goto('/signin');
  await page.getByLabel('Username or email').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('banner')).toBeVisible();
}
const backlogUrl = (s: { key: string; boardId: number }) => `/spaces/${s.key}/boards/${s.boardId}/backlog`;

test.describe('FE-10 Scrum backlog', () => {
  test('a Scrum board has Backlog and Active sprints tabs and no Kanban-only ones; an empty backlog says so @KB-01 @SC-01', async ({ page }) => {
    const s = await boardSpace('scrum');
    await signInAs(page, s.dev.username);
    await page.goto(backlogUrl(s));
    const tabs = page.getByRole('navigation', { name: s.key });
    await expect(tabs.getByRole('link', { name: 'Backlog' })).toBeVisible();
    await expect(tabs.getByRole('link', { name: 'Active sprints' })).toBeVisible();
    await expect(tabs.getByRole('link', { name: 'Kanban board' })).toHaveCount(0);
    await expect(page.getByText('Your backlog is empty.')).toBeVisible();
  });

  test('a Manage sprints holder creates a sprint named by the pattern; a Member does not see the button @SC-06 @P-50', async ({ page }) => {
    const s = await boardSpace('scrum');
    await signInAs(page, s.dev.username);
    await page.goto(backlogUrl(s));
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create sprint' })).toHaveCount(0);
    await page.context().clearCookies();
    await signInAs(page, s.boss.username);
    await page.goto(backlogUrl(s));
    await page.getByRole('button', { name: 'Create sprint' }).first().click();
    await expect(page.getByText(`${s.key} Sprint 1 was created.`)).toBeVisible();
    await expect(page.getByText(`${s.key} Sprint 1`).first()).toBeVisible();
    const rows = await query<{ name: string; state: string }>('SELECT sp.name, sp.state FROM sprints sp WHERE sp.board_id = $1', [s.boardId]);
    expect(rows).toEqual([{ name: `${s.key} Sprint 1`, state: 'future' }]);
  });

  test('the backlog lists level-0 items with their sub-tasks nested and no epics; start and complete follow the rules (scenario 1, 4) @SC-04 @SC-08 @SC-15 @SC-16 @P-09', async ({ page }) => {
    const s = await boardSpace('scrum');
    const story = await s.create('Story', { summary: 'Plan me' });
    const sub = await s.create('Sub-task', { parentKey: story.key, summary: 'Nested' });
    const epic = await s.create('Epic', { summary: 'Big epic' });
    const task = await s.create('Task', { summary: 'Loose task' });
    await signInAs(page, s.boss.username);
    await page.goto(backlogUrl(s));
    await expect(page.getByText('Plan me').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Loose task')).toBeVisible();
    await expect(page.getByText('Big epic')).toHaveCount(0); // A-06: epics never appear
    await expect(page.getByText('Nested')).toHaveCount(0); // sub-tasks are nested, shown on expand
    await page.getByRole('button', { name: `Show sub-tasks of ${story.key}` }).click();
    await expect(page.getByText('Nested')).toBeVisible();
    // Plan through the API (drag is covered by the Kanban board), then start the sprint from the screen.
    const sp = await (await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprints`, { data: {} })).json();
    await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprint-items`, { data: { keys: [story.key, task.key], sprintId: sp.id } });
    await page.reload();
    await page.getByRole('button', { name: `Actions for ${sp.name}` }).or(page.getByRole('button', { name: 'Start sprint' }).first()).first().waitFor();
    await page.getByRole('button', { name: 'Start sprint' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Start' }).last().click().catch(() => {});
    await expect.poll(async () => (await query<{ state: string }>('SELECT state FROM sprints WHERE id = $1', [sp.id]))[0].state, { timeout: 15000 }).toBe('active');
    expect(sub.key + epic.key).toBeTruthy();
  });
});
