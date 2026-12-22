// Fixtures for spaces, statuses and workflows (PLAN.md 7.1). Everything is made through the API except work items,
// which have no API until BE-4: those are inserted straight into the QA database, as the server's own tests do.
import { expect, type APIRequestContext } from '@playwright/test';
import { admin, newSignedInUser, unique } from './api';
import { query } from './db';

let keyCounter = 0;
/** Two to ten uppercase letters, unique per run. */
export function spaceKey(): string {
  const letters = (Date.now() + ++keyCounter * 7919).toString(26).toUpperCase().replace(/[0-9]/g, (d) => 'QRSTUVWXYZ'[Number(d)]);
  return `Q${letters.slice(-7)}`;
}

export type Person = { id: number; username: string; ctx: APIRequestContext };

export async function person(extra: Record<string, unknown> = {}): Promise<Person> {
  const { user, ctx } = await newSignedInUser(extra);
  return { id: user.id, username: user.username, ctx };
}

export async function createSpace(leadId?: number, extra: Record<string, unknown> = {}) {
  const key = spaceKey();
  const res = await (await admin()).post('/api/v1/spaces', {
    data: { template: 'kanban', name: `Space ${key}`, key, ...(leadId ? { leadId } : {}), ...extra },
  });
  expect(res.status(), await res.text()).toBe(201);
  // The lead holds the Administrator role, so specs that use the lead to delete or archive need the P-93 grants back.
  if (leadId) await grantLegacyAdministrator(key);
  return { key, body: await res.json() };
}

export async function roleId(key: string, name: string): Promise<number> {
  const roles = (await (await (await admin()).get(`/api/v1/spaces/${key}/roles`)).json()).items as { id: number; name: string }[];
  return roles.find((r) => r.name === name)!.id;
}

/** A new person added to the space with the named role. */
/**
 * P-93: a space Administrator no longer holds Delete work items or Edit all work logs (Integra's Jira keeps those with site admins).
 * Specs that use an Administrator as a convenient person who may delete, archive or correct others' work grant them back here.
 * be2-spaces.spec.ts checks the real defaults and never goes through this.
 */
const legacyGranted = new Set<string>();
async function grantLegacyAdministrator(key: string): Promise<void> {
  if (legacyGranted.has(key)) return;
  const a = await admin();
  const scheme = (await (await a.get(`/api/v1/spaces/${key}/permissions`)).json()) as { roles: { id: number; name: string }[]; grants: { permission: string; roleIds: number[] }[] };
  const administrator = scheme.roles.find((r) => r.name === 'Administrator')!;
  const grants = scheme.grants.map((g) => (['delete_items', 'edit_all_worklogs'].includes(g.permission) ? { ...g, roleIds: [...new Set([...g.roleIds, administrator.id])] } : g));
  const res = await a.put(`/api/v1/spaces/${key}/permissions`, { data: { grants } });
  expect(res.status(), await res.text()).toBe(200);
  legacyGranted.add(key);
}

export async function member(key: string, role: string, opts: { pristine?: boolean } = {}): Promise<Person> {
  if (role === 'Administrator' && !opts.pristine) await grantLegacyAdministrator(key);
  const p = await person();
  const res = await (await admin()).post(`/api/v1/spaces/${key}/members`, { data: { userIds: [p.id], roleId: await roleId(key, role) } });
  expect(res.status(), await res.text()).toBe(204);
  return p;
}

export type Status = { id: number; name: string; category: string; isFinal: boolean };

export async function createStatus(category: 'todo' | 'in_progress' | 'done', isFinal = false, name = unique('St')): Promise<Status> {
  const res = await (await admin()).post('/api/v1/statuses', { data: { name, category, isFinal } });
  expect(res.status(), await res.text()).toBe(201);
  return res.json();
}

export async function defaultStatuses(): Promise<Record<string, Status>> {
  const items = (await (await (await admin()).get('/api/v1/statuses', { params: { limit: 200 } })).json()).items as Status[];
  return Object.fromEntries(items.filter((s) => ['To Do', 'In Progress', 'Done'].includes(s.name)).map((s) => [s.name, s]));
}

export async function resolutions(): Promise<Record<string, number>> {
  const items = (await (await (await admin()).get('/api/v1/resolutions')).json()).items as { id: number; name: string }[];
  return Object.fromEntries(items.map((r) => [r.name, r.id]));
}

export async function defaultWorkflowId(): Promise<number> {
  const items = (await (await (await admin()).get('/api/v1/workflows')).json()).items as { id: number; isTemplate: boolean }[];
  return items.find((w) => w.isTemplate)!.id;
}

/** A published workflow from a definition, through create, draft and publish. */
export async function publishedWorkflow(
  statuses: { statusId: number; isInitial?: boolean }[],
  transitions: Record<string, unknown>[],
): Promise<number> {
  const a = await admin();
  const created = await (await a.post('/api/v1/workflows', { data: { name: unique('W') } })).json();
  const draft = await a.put(`/api/v1/workflows/${created.id}/draft`, { data: { baseVersion: 0, statuses, transitions } });
  expect(draft.status(), await draft.text()).toBe(200);
  const pub = await a.post(`/api/v1/workflows/${created.id}/publish`, { data: {} });
  expect(pub.status(), await pub.text()).toBe(200);
  return created.id;
}

export async function workTypeId(key: string, name: string): Promise<number> {
  const types = (await (await (await admin()).get(`/api/v1/spaces/${key}/work-types`)).json()).items as { id: number; name: string }[];
  return types.find((t) => t.name === name)!.id;
}

export async function useWorkflow(key: string, typeName: string, workflowId: number) {
  const res = await (await admin()).put(`/api/v1/spaces/${key}/work-types/${await workTypeId(key, typeName)}/workflow`, { data: { workflowId } });
  expect(res.status(), await res.text()).toBe(204);
}

let itemCounter = 0;
export async function insertItem(spaceKeyValue: string, typeName: string, statusName: string, extra: { assigneeId?: number } = {}) {
  const [space] = await query<{ id: number }>('SELECT id FROM spaces WHERE key = $1', [spaceKeyValue]);
  const [type] = await query<{ id: number }>('SELECT id FROM work_types WHERE space_id = $1 AND name = $2 AND deleted_at IS NULL', [space.id, typeName]);
  const [status] = await query<{ id: number; is_final: boolean }>('SELECT id, is_final FROM statuses WHERE name = $1 AND deleted_at IS NULL', [statusName]);
  const [res] = await query<{ id: number }>('SELECT id FROM resolutions ORDER BY position LIMIT 1');
  const number = 1000 + ++itemCounter + Math.floor(Math.random() * 1e6);
  const key = `${spaceKeyValue}-${number}`;
  const [row] = await query<{ id: number }>(
    `INSERT INTO work_items (space_id, number, key, type_id, status_id, summary, rank, resolution_id, resolved_at, assignee_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
    [space.id, number, key, type.id, status.id, `Item ${number}`, `a${number}`, status.is_final ? res.id : null, status.is_final ? new Date() : null, extra.assigneeId ?? null],
  );
  return { id: row.id, key };
}

export async function itemRow(id: number) {
  const [row] = await query<{ status_id: number; resolution_id: number | null; resolved_at: Date | null }>(
    'SELECT status_id, resolution_id, resolved_at FROM work_items WHERE id = $1', [id]);
  return row;
}

/** Creates a work item through the API (BE-4). */
export async function createItem(
  ctx: APIRequestContext, key: string, typeName: string, extra: Record<string, unknown> = {},
): Promise<{ key: string; id: number; [k: string]: any }> {
  const res = await ctx.post(`/api/v1/spaces/${key}/work-items`, { data: { workTypeId: await workTypeId(key, typeName), summary: unique(typeName), ...extra } });
  expect(res.status(), await res.text()).toBe(201);
  return res.json();
}

/** Moves an item to the named status through its available transitions, as the given session. */
export async function moveItem(ctx: APIRequestContext, itemKey: string, toStatus: string) {
  const list = (await (await ctx.get(`/api/v1/work-items/${itemKey}/transitions`)).json()).items as { transitionId: number; toStatusName: string }[];
  const t = list.find((x) => x.toStatusName === toStatus);
  expect(t, `no transition to ${toStatus} for ${itemKey}`).toBeTruthy();
  const r = await ctx.post(`/api/v1/work-items/${itemKey}/transitions`, { data: { transitionId: t!.transitionId } });
  expect(r.status(), await r.text()).toBe(200);
}

/** A space of the given template with an Administrator, a Member and a Viewer; the first board's id. */
export async function boardSpace(template: 'kanban' | 'scrum' = 'kanban') {
  const { key, body } = await createSpace(undefined, { template });
  const boss = await member(key, 'Administrator');
  const dev = await member(key, 'Member');
  const viewer = await member(key, 'Viewer');
  const boardId = body.boards[0].id as number;
  const create = (typeName = 'Task', extra: Record<string, unknown> = {}) => createItem(dev.ctx, key, typeName, extra);
  const data = async (who: Person = dev, id = boardId, params: Record<string, unknown> = {}) =>
    (await (await who.ctx.get(`/api/v1/boards/${id}/data`, { params: params as any })).json()) as any;
  return { key, boardId, boss, dev, viewer, create, data };
}

export async function runQuery(ctx: APIRequestContext, query: string, extra: Record<string, unknown> = {}) {
  return ctx.post('/api/v1/work-items/search', { data: { query, ...extra } });
}
export async function keysFor(ctx: APIRequestContext, query: string): Promise<string[]> {
  const res = await runQuery(ctx, query, { limit: 100 });
  expect(res.status(), `${query}: ${await res.text()}`).toBe(200);
  return ((await res.json()).items as any[]).map((i) => i.key);
}
export async function validate(ctx: APIRequestContext, query: string) {
  const r = await ctx.post('/api/v1/iql/validate', { data: { query } });
  expect(r.status()).toBe(200);
  return r.json() as Promise<{ valid: boolean; errors: { line: number; column: number; message: string; text?: string }[] }>;
}
