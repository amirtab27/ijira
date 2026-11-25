import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ApiError, FieldError } from '../common/api-error';
import { decodeCursor, encodeCursor } from '../common/pagination';
import { DATABASE, Database } from '../db/database.module';
import { FiltersService } from '../filters/filters.service';
import { FlowReportsService } from '../reports/flow-reports.service';
import { ReportDataService } from '../reports/report-data.service';
import { ScrumReportsService } from '../reports/scrum-reports.service';
import { SearchService } from '../search/search.service';
import { SUMMARY_COLUMNS, toSummary } from '../users/users.service';
import { CATALOGUE, GadgetType, normaliseSettings } from './gadget-settings';
import {
  ActivityGadgetDto, AddGadgetDto, BurndownGadgetDto, COLUMNS_OF, CopyDashboardDto, CreatedResolvedGadgetDto, CreateDashboardDto, DashboardDto, DashboardListDto, DashboardListQueryDto, DashboardSummaryDto,
  DefaultDashboardDto, GadgetCatalogueDto, GadgetDataDto, GadgetDto, LAYOUTS, MAX_GADGETS, PieGadgetDto, SaveLayoutDto, SetSharingDto, UpdateDashboardDto, UpdateGadgetDto,
} from './dashboards.dto';

type Layout = (typeof LAYOUTS)[number];
type Row = { id: number; owner_id: number; name: string; description: string | null; layout: Layout; is_default: boolean; sharing: string; share_space_id: number | null; share_group_id: number | null; created_at: Date; updated_at: Date };
type GadgetRow = { id: number; dashboard_id: number; type: GadgetType; title: string | null; settings: Record<string, unknown>; column_index: number; position: number };

const iso = (d: Date) => d.toISOString();
const nameTaken = () => new ApiError(409, 'NAME_TAKEN', 'You already have a dashboard with this name.', [{ field: 'name', message: 'You already have a dashboard with this name.' }]);
const unavailable = (e: unknown) => e instanceof ApiError && [403, 404].includes(e.getStatus());

/** RP-04, P-69, P-72, P-73. Personal dashboards of gadgets, shared view-only with one group or one space. */
@Injectable()
export class DashboardsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly filters: FiltersService,
    private readonly search: SearchService,
    private readonly data: ReportDataService,
    private readonly scrum: ScrumReportsService,
    private readonly flow: FlowReportsService,
  ) {}

  // ---------- Who may see what ----------

  /**
   * Yours, or shared with a space or group you belong to. Membership counts as such: a site admin who is not in the space
   * or group sees nothing of other people's dashboards (P-73).
   */
  private visible(user: AuthUser) {
    return sql<boolean>`(
      d.owner_id = ${user.id}::int
      OR (d.sharing = 'space' AND EXISTS (
        SELECT 1 FROM space_members m JOIN spaces s ON s.id = m.space_id
        JOIN space_permissions p ON p.space_id = m.space_id AND p.role_id = m.role_id AND p.permission = 'browse_space'
        WHERE m.space_id = d.share_space_id AND m.user_id = ${user.id}::int AND s.deleted_at IS NULL AND s.archived_at IS NULL))
      OR (d.sharing = 'group' AND EXISTS (
        SELECT 1 FROM user_group_members gm JOIN user_groups g ON g.id = gm.group_id
        WHERE gm.group_id = d.share_group_id AND gm.user_id = ${user.id}::int AND g.deleted_at IS NULL)))`;
  }

  private async load(id: number, user: AuthUser): Promise<Row> {
    const row = await this.db.selectFrom('dashboards as d').selectAll('d').where('d.id', '=', id).where('d.deleted_at', 'is', null).where(this.visible(user)).executeTakeFirst();
    if (!row) throw ApiError.notFound();
    return row as unknown as Row;
  }

  private async own(id: number, user: AuthUser): Promise<Row> {
    const row = await this.load(id, user);
    if (row.owner_id !== user.id) throw ApiError.forbidden('This dashboard is shared with you to view. Only its owner can change it.', 'DASHBOARD_VIEW_ONLY');
    return row;
  }

  // ---------- Presenting ----------

  private async summaries(rows: Row[], user: AuthUser): Promise<DashboardSummaryDto[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const owners = new Map((await this.db.selectFrom('users').select(SUMMARY_COLUMNS).where('id', 'in', [...new Set(rows.map((r) => r.owner_id))]).execute()).map((u) => [u.id, toSummary(u)]));
    const counts = new Map((await this.db.selectFrom('dashboard_gadgets').select(['dashboard_id', sql<number>`count(*)::int`.as('n')]).where('dashboard_id', 'in', ids).groupBy('dashboard_id').execute()).map((c) => [c.dashboard_id, c.n]));
    const views = new Map((await this.db.selectFrom('dashboard_views').select(['dashboard_id', 'viewed_at']).where('user_id', '=', user.id).where('dashboard_id', 'in', ids).execute()).map((v) => [v.dashboard_id, v.viewed_at]));
    const spaceIds = rows.flatMap((r) => (r.share_space_id ? [r.share_space_id] : []));
    const groupIds = rows.flatMap((r) => (r.share_group_id ? [r.share_group_id] : []));
    const spaces = new Map((spaceIds.length ? await this.db.selectFrom('spaces').select(['id', 'key', 'name']).where('id', 'in', spaceIds).execute() : []).map((s) => [s.id, s]));
    const groups = new Map((groupIds.length ? await this.db.selectFrom('user_groups').select(['id', 'name']).where('id', 'in', groupIds).execute() : []).map((g) => [g.id, g]));
    return rows.map((r) => {
      const space = r.share_space_id ? spaces.get(r.share_space_id) : undefined;
      const group = r.share_group_id ? groups.get(r.share_group_id) : undefined;
      return {
        id: r.id,
        name: r.name,
        description: r.description,
        layout: r.layout,
        isDefault: r.is_default && r.owner_id === user.id,
        owner: owners.get(r.owner_id)!,
        sharing: { level: r.sharing as 'private', spaceKey: space?.key ?? null, spaceName: space?.name ?? null, groupId: group?.id ?? null, groupName: group?.name ?? null },
        gadgetCount: counts.get(r.id) ?? 0,
        canEdit: r.owner_id === user.id,
        updatedAt: iso(r.updated_at),
        lastViewedAt: views.get(r.id) ? iso(views.get(r.id)!) : null,
      };
    });
  }

  private toGadget(g: GadgetRow, columns: number): GadgetDto {
    const { configured } = normaliseSettings(g.type, g.settings, true);
    return { id: g.id, type: g.type, title: g.title, settings: normaliseSettings(g.type, g.settings, true).settings, configured, column: Math.min(g.column_index, columns - 1), position: g.position };
  }

  private async detail(row: Row, user: AuthUser): Promise<DashboardDto> {
    const [summary] = await this.summaries([row], user);
    const columns = COLUMNS_OF[row.layout];
    const gadgets = (await this.db.selectFrom('dashboard_gadgets').selectAll().where('dashboard_id', '=', row.id).orderBy('column_index').orderBy('position').orderBy('id').execute()) as unknown as GadgetRow[];
    return { ...summary, columns, gadgets: gadgets.map((g) => this.toGadget(g, columns)) };
  }

  catalogue(): GadgetCatalogueDto {
    return { items: CATALOGUE, maxGadgets: MAX_GADGETS };
  }

  // ---------- Dashboards ----------

  async list(query: DashboardListQueryDto, user: AuthUser): Promise<DashboardListDto> {
    const shared = query.scope === 'shared';
    let q = this.db
      .selectFrom('dashboards as d')
      .leftJoin('dashboard_views as v', (j) => j.onRef('v.dashboard_id', '=', 'd.id').on('v.user_id', '=', user.id))
      .selectAll('d')
      .where('d.deleted_at', 'is', null)
      .where(this.visible(user))
      .where(shared ? sql<boolean>`d.owner_id <> ${user.id}::int` : sql<boolean>`d.owner_id = ${user.id}::int`);
    if (query.search) q = q.where('d.name', 'ilike', `%${query.search.replace(/[\\%_]/g, '\\$&')}%`);
    if (query.sort === 'recent') {
      // Yours: the default first. (A constant in ORDER BY is an error in Postgres, so shared has no such term.)
      const ordered = shared ? q : q.orderBy(sql`d.is_default DESC`);
      const rows = (await ordered.orderBy(sql`v.viewed_at DESC NULLS LAST`).orderBy(sql`lower(d.name)`).orderBy('d.id').limit(query.limit).execute()) as unknown as Row[];
      return { items: await this.summaries(rows, user), nextCursor: null };
    }
    if (query.cursor) {
      const c = decodeCursor<{ name: string; id: number }>(query.cursor);
      q = q.where(sql<boolean>`(lower(d.name), d.id) > (lower(${c.name}), ${c.id}::int)`);
    }
    const rows = (await q.orderBy(sql`lower(d.name)`).orderBy('d.id').limit(query.limit + 1).execute()) as unknown as Row[];
    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return { items: await this.summaries(page, user), nextCursor: rows.length > query.limit && last ? encodeCursor({ name: last.name, id: last.id }) : null };
  }

  async get(id: number, user: AuthUser): Promise<DashboardDto> {
    const row = await this.load(id, user);
    await this.db.insertInto('dashboard_views').values({ user_id: user.id, dashboard_id: id }).onConflict((oc) => oc.columns(['user_id', 'dashboard_id']).doUpdateSet({ viewed_at: sql`now()` })).execute();
    return this.detail(row, user);
  }

  async defaultOf(user: AuthUser): Promise<DefaultDashboardDto> {
    const row = await this.db.selectFrom('dashboards').selectAll().where('owner_id', '=', user.id).where('is_default', '=', true).where('deleted_at', 'is', null).executeTakeFirst();
    return { dashboard: row ? await this.detail(row as unknown as Row, user) : null };
  }

  private async assertName(db: Database, ownerId: number, name: string, exceptId: number | null) {
    let q = db.selectFrom('dashboards').select('id').where('owner_id', '=', ownerId).where('deleted_at', 'is', null).where(sql<boolean>`lower(name) = lower(${name})`);
    if (exceptId !== null) q = q.where('id', '!=', exceptId);
    if (await q.executeTakeFirst()) throw nameTaken();
  }

  async create(dto: CreateDashboardDto, user: AuthUser): Promise<DashboardDto> {
    const id = await this.db.transaction().execute(async (trx) => {
      await this.assertName(trx, user.id, dto.name, null);
      const row = await trx.insertInto('dashboards').values({ owner_id: user.id, name: dto.name, description: dto.description?.trim() || null, layout: dto.layout ?? 'two_equal' }).returning('id').executeTakeFirstOrThrow();
      await this.audit.record({ actorId: user.id, action: 'dashboard.create', entity: 'dashboard', entityId: row.id, detail: { name: dto.name } }, trx);
      return row.id;
    }).catch((e: { code?: string }) => {
      if (e.code === '23505') throw nameTaken();
      throw e;
    });
    return this.detail(await this.load(id, user), user);
  }

  private checkExpected(row: Row, expected: string | undefined) {
    if (expected && new Date(expected).getTime() !== row.updated_at.getTime()) throw ApiError.conflict('DASHBOARD_CHANGED', 'This dashboard changed elsewhere. Reload to see the latest.');
  }

  /** A layout with fewer columns folds the gadgets of the removed ones into the last, in their order; more columns move nothing. */
  private async refold(db: Database, id: number, layout: Layout) {
    const cols = COLUMNS_OF[layout];
    const gadgets = (await db.selectFrom('dashboard_gadgets').selectAll().where('dashboard_id', '=', id).orderBy('column_index').orderBy('position').orderBy('id').execute()) as unknown as GadgetRow[];
    const counts = new Array<number>(cols).fill(0);
    for (const g of gadgets) {
      const col = Math.min(g.column_index, cols - 1);
      const position = counts[col]++;
      if (col !== g.column_index || position !== g.position) await db.updateTable('dashboard_gadgets').set({ column_index: col, position }).where('id', '=', g.id).execute();
    }
  }

  async update(id: number, dto: UpdateDashboardDto, user: AuthUser): Promise<DashboardDto> {
    const row = await this.own(id, user);
    this.checkExpected(row, dto.expectedUpdatedAt);
    await this.db.transaction().execute(async (trx) => {
      if (dto.name !== undefined && dto.name.toLowerCase() !== row.name.toLowerCase()) await this.assertName(trx, user.id, dto.name, id);
      const set: Record<string, unknown> = { updated_at: sql`now()` };
      const changes: Record<string, unknown> = {};
      if (dto.name !== undefined && dto.name !== row.name) { set.name = dto.name; changes.name = { old: row.name, new: dto.name }; }
      if (dto.description !== undefined) { set.description = dto.description?.trim() || null; changes.description = true; }
      if (dto.layout !== undefined && dto.layout !== row.layout) { set.layout = dto.layout; changes.layout = { old: row.layout, new: dto.layout }; }
      await trx.updateTable('dashboards').set(set).where('id', '=', id).execute();
      if (dto.layout !== undefined) await this.refold(trx, id, dto.layout);
      if (Object.keys(changes).length) await this.audit.record({ actorId: user.id, action: 'dashboard.update', entity: 'dashboard', entityId: id, detail: { changes } }, trx);
    }).catch((e: { code?: string }) => {
      if (e.code === '23505') throw nameTaken();
      throw e;
    });
    return this.detail(await this.load(id, user), user);
  }

  async remove(id: number, user: AuthUser): Promise<void> {
    const row = await this.own(id, user);
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('dashboards').set({ deleted_at: sql`now()`, is_default: false, updated_at: sql`now()` }).where('id', '=', id).execute();
      await this.audit.record({ actorId: user.id, action: 'dashboard.delete', entity: 'dashboard', entityId: id, detail: { name: row.name, wasDefault: row.is_default, sharing: row.sharing } }, trx);
    });
  }

  async setSharing(id: number, dto: SetSharingDto, user: AuthUser): Promise<DashboardDto> {
    const row = await this.own(id, user);
    const errors: FieldError[] = [];
    let spaceId: number | null = null;
    let groupId: number | null = null;
    if (dto.level === 'space') {
      if (!dto.spaceKey) errors.push({ field: 'spaceKey', message: 'Choose a space.' });
      else {
        // Spaces you belong to: a site admin outside a space cannot share into it either.
        const space = await this.db.selectFrom('spaces as s').innerJoin('space_members as m', 'm.space_id', 's.id').select('s.id').where(sql<boolean>`upper(s.key) = upper(${dto.spaceKey})`).where('s.deleted_at', 'is', null).where('m.user_id', '=', user.id).executeTakeFirst();
        if (!space) errors.push({ field: 'spaceKey', message: 'Choose a space you belong to.' });
        else spaceId = space.id;
      }
    } else if (dto.level === 'group') {
      if (!dto.groupId) errors.push({ field: 'groupId', message: 'Choose a group.' });
      else if (!(await this.db.selectFrom('user_groups').select('id').where('id', '=', dto.groupId).where('deleted_at', 'is', null).executeTakeFirst())) errors.push({ field: 'groupId', message: 'Choose a group.' });
      else groupId = dto.groupId;
    }
    if (errors.length) throw ApiError.validation(errors);
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('dashboards').set({ sharing: dto.level, share_space_id: spaceId, share_group_id: groupId, updated_at: sql`now()` }).where('id', '=', id).execute();
      await this.audit.record({ actorId: user.id, action: 'dashboard.share', entity: 'dashboard', entityId: id, detail: { old: row.sharing, new: dto.level, spaceId, groupId } }, trx);
    });
    return this.detail(await this.load(id, user), user);
  }

  async setDefault(id: number, isDefault: boolean, user: AuthUser): Promise<DashboardDto> {
    const row = await this.load(id, user);
    if (row.owner_id !== user.id) throw ApiError.forbidden('Only the owner can make a dashboard their default, and only their own.', 'DASHBOARD_VIEW_ONLY');
    await this.db.transaction().execute(async (trx) => {
      if (isDefault) await trx.updateTable('dashboards').set({ is_default: false }).where('owner_id', '=', user.id).where('is_default', '=', true).where('id', '!=', id).execute();
      await trx.updateTable('dashboards').set({ is_default: isDefault }).where('id', '=', id).execute();
      await this.audit.record({ actorId: user.id, action: isDefault ? 'dashboard.set_default' : 'dashboard.clear_default', entity: 'dashboard', entityId: id }, trx);
    });
    return this.detail(await this.load(id, user), user);
  }

  /** Anyone who can see a dashboard may copy it into their own: private, not the default, same gadgets (P-73). */
  async copy(id: number, dto: CopyDashboardDto, user: AuthUser): Promise<DashboardDto> {
    const source = await this.load(id, user);
    const newId = await this.db.transaction().execute(async (trx) => {
      const base = dto.name ?? `${source.name} (copy)`;
      let name = base.slice(0, 80);
      for (let n = 2; await trx.selectFrom('dashboards').select('id').where('owner_id', '=', user.id).where('deleted_at', 'is', null).where(sql<boolean>`lower(name) = lower(${name})`).executeTakeFirst(); n++) {
        if (dto.name) throw nameTaken();
        name = `${base.slice(0, 80 - String(n).length - 3)} (${n})`.slice(0, 80);
      }
      const row = await trx.insertInto('dashboards').values({ owner_id: user.id, name, description: source.description, layout: source.layout }).returning('id').executeTakeFirstOrThrow();
      const gadgets = await trx.selectFrom('dashboard_gadgets').selectAll().where('dashboard_id', '=', id).execute();
      if (gadgets.length) await trx.insertInto('dashboard_gadgets').values(gadgets.map((g) => ({ dashboard_id: row.id, type: g.type, title: g.title, settings: JSON.stringify(g.settings), column_index: g.column_index, position: g.position }))).execute();
      await this.audit.record({ actorId: user.id, action: 'dashboard.copy', entity: 'dashboard', entityId: row.id, detail: { from: id, name } }, trx);
      return row.id;
    });
    return this.detail(await this.load(newId, user), user);
  }

  // ---------- Gadgets and layout ----------

  /** The filter or board a setting names must be one the owner can see now (P-14); the same message whether it is missing or hidden. */
  private async checkSources(type: GadgetType, settings: Record<string, unknown>, user: AuthUser): Promise<FieldError[]> {
    const errors: FieldError[] = [];
    const filterGone = (field: string, what: string) => errors.push({ field, message: `Choose ${what}.` });
    try {
      if (type === 'filter_results' && settings.filterId) await this.filters.visible(settings.filterId as number, user);
    } catch { filterGone('settings.filterId', 'a filter'); }
    try {
      if (type === 'sprint_burndown' && settings.boardId) {
        const ctx = await this.data.context(settings.boardId as number, user);
        if (ctx.boardType !== 'scrum') throw ApiError.notFound();
      }
    } catch { filterGone('settings.boardId', 'a Scrum board'); }
    const src = settings.source as { type: 'board' | 'filter'; id: number } | null | undefined;
    if ((type === 'created_vs_resolved' || type === 'pie_chart') && src) {
      try {
        if (src.type === 'board') await this.data.context(src.id, user);
        else await this.filters.visible(src.id, user);
      } catch { filterGone('settings.source', src.type === 'board' ? 'a board' : 'a saved filter'); }
    }
    return errors;
  }

  private touch(db: Database, id: number) {
    return db.updateTable('dashboards').set({ updated_at: sql`now()` }).where('id', '=', id).execute();
  }

  async addGadget(id: number, dto: AddGadgetDto, user: AuthUser): Promise<GadgetDto> {
    const row = await this.own(id, user);
    const { settings, errors, configured } = normaliseSettings(dto.type, dto.settings ?? {}, true);
    const all = [...errors, ...(await this.checkSources(dto.type, settings, user))];
    if (all.length) throw ApiError.validation(all);
    const gadgetId = await this.db.transaction().execute(async (trx) => {
      await trx.selectFrom('dashboards').select('id').where('id', '=', id).forUpdate().execute();
      const existing = await trx.selectFrom('dashboard_gadgets').select(['column_index']).where('dashboard_id', '=', id).execute();
      if (existing.length >= MAX_GADGETS) throw ApiError.conflict('TOO_MANY_GADGETS', `A dashboard can hold ${MAX_GADGETS} gadgets.`);
      const cols = COLUMNS_OF[row.layout];
      const counts = new Array<number>(cols).fill(0);
      for (const g of existing) counts[Math.min(g.column_index, cols - 1)]++;
      // The top of the column with the fewest gadgets, the first on a tie.
      const column = counts.indexOf(Math.min(...counts));
      await trx.updateTable('dashboard_gadgets').set({ position: sql`position + 1` }).where('dashboard_id', '=', id).where('column_index', '=', column).execute();
      const g = await trx.insertInto('dashboard_gadgets').values({ dashboard_id: id, type: dto.type, title: dto.title?.trim() || null, settings: JSON.stringify(settings), column_index: column, position: 0 }).returning('id').executeTakeFirstOrThrow();
      await this.touch(trx, id);
      await this.audit.record({ actorId: user.id, action: 'dashboard.gadget_add', entity: 'dashboard', entityId: id, detail: { gadgetId: g.id, type: dto.type } }, trx);
      return g.id;
    });
    void configured;
    return this.toGadget((await this.db.selectFrom('dashboard_gadgets').selectAll().where('id', '=', gadgetId).executeTakeFirstOrThrow()) as unknown as GadgetRow, COLUMNS_OF[row.layout]);
  }

  private async gadgetOf(dashboardId: number, gadgetId: number): Promise<GadgetRow> {
    const g = await this.db.selectFrom('dashboard_gadgets').selectAll().where('id', '=', gadgetId).where('dashboard_id', '=', dashboardId).executeTakeFirst();
    if (!g) throw ApiError.notFound();
    return g as unknown as GadgetRow;
  }

  async updateGadget(id: number, gadgetId: number, dto: UpdateGadgetDto, user: AuthUser): Promise<GadgetDto> {
    const row = await this.own(id, user);
    const g = await this.gadgetOf(id, gadgetId);
    const set: Record<string, unknown> = { updated_at: sql`now()` };
    if (dto.title !== undefined) set.title = dto.title?.trim() || null;
    if (dto.settings !== undefined) {
      const { settings, errors } = normaliseSettings(g.type, dto.settings, false);
      const all = [...errors, ...(errors.length ? [] : await this.checkSources(g.type, settings, user))];
      if (all.length) throw ApiError.validation(all);
      set.settings = JSON.stringify(settings);
    }
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('dashboard_gadgets').set(set).where('id', '=', gadgetId).execute();
      await this.touch(trx, id);
      await this.audit.record({ actorId: user.id, action: 'dashboard.gadget_update', entity: 'dashboard', entityId: id, detail: { gadgetId, type: g.type } }, trx);
    });
    return this.toGadget((await this.gadgetOf(id, gadgetId)) as GadgetRow, COLUMNS_OF[row.layout]);
  }

  async removeGadget(id: number, gadgetId: number, user: AuthUser): Promise<void> {
    const row = await this.own(id, user);
    const g = await this.gadgetOf(id, gadgetId);
    await this.db.transaction().execute(async (trx) => {
      await trx.deleteFrom('dashboard_gadgets').where('id', '=', gadgetId).execute();
      await this.refold(trx, id, row.layout);
      await this.touch(trx, id);
      await this.audit.record({ actorId: user.id, action: 'dashboard.gadget_remove', entity: 'dashboard', entityId: id, detail: { gadgetId, type: g.type } }, trx);
    });
  }

  /** Edit mode's Save: the layout and every gadget's column and position, together. */
  async saveLayout(id: number, dto: SaveLayoutDto, user: AuthUser): Promise<DashboardDto> {
    const row = await this.own(id, user);
    this.checkExpected(row, dto.expectedUpdatedAt);
    const gadgets = await this.db.selectFrom('dashboard_gadgets').select('id').where('dashboard_id', '=', id).execute();
    const have = new Set(gadgets.map((g) => g.id));
    const given = dto.columns.flat();
    const errors: FieldError[] = [];
    if (given.some((g) => !Number.isInteger(g))) errors.push({ field: 'columns', message: 'Gadget ids are whole numbers.' });
    else if (dto.columns.length !== COLUMNS_OF[dto.layout]) errors.push({ field: 'columns', message: `This layout has ${COLUMNS_OF[dto.layout]} column${COLUMNS_OF[dto.layout] === 1 ? '' : 's'}.` });
    else if (given.length !== have.size || new Set(given).size !== given.length || given.some((g) => !have.has(g))) errors.push({ field: 'columns', message: 'List every gadget of the dashboard exactly once.' });
    if (errors.length) throw ApiError.validation(errors);
    await this.db.transaction().execute(async (trx) => {
      for (const [c, list] of dto.columns.entries()) for (const [p, gid] of list.entries()) await trx.updateTable('dashboard_gadgets').set({ column_index: c, position: p }).where('id', '=', gid).execute();
      await trx.updateTable('dashboards').set({ layout: dto.layout, updated_at: sql`now()` }).where('id', '=', id).execute();
      await this.audit.record({ actorId: user.id, action: 'dashboard.layout', entity: 'dashboard', entityId: id, detail: { layout: dto.layout } }, trx);
    });
    return this.detail(await this.load(id, user), user);
  }

  // ---------- Gadget data: always the viewer's permissions and identity ----------

  async gadgetData(id: number, gadgetId: number, user: AuthUser): Promise<GadgetDataDto> {
    await this.load(id, user);
    const g = await this.gadgetOf(id, gadgetId);
    const { settings, configured } = normaliseSettings(g.type, g.settings, true);
    const base = { gadgetId, type: g.type };
    if (!configured) return { ...base, status: 'needs_setup', subtitle: null };
    try {
      switch (g.type) {
        case 'filter_results': return await this.filterResults(base, settings, user);
        case 'assigned_to_me': return { ...base, status: 'ok', subtitle: 'Assigned to you', assigned: { items: (await this.search.assigned({ limit: settings.rows as number } as never, user)).items } };
        case 'sprint_burndown': return await this.burndown(base, settings, user);
        case 'created_vs_resolved': return await this.createdVsResolved(base, settings, user);
        case 'pie_chart': return await this.pie(base, settings, user);
        case 'recent_activity': return await this.activity(base, settings, user);
      }
    } catch (e) {
      // A source that was deleted or is not the viewer's to see: one answer for both, so nothing leaks (P-14).
      if (unavailable(e)) return { ...base, status: 'unavailable', subtitle: null };
      // A filter that names something the viewer cannot see does not even parse for them: the same answer.
      if (e instanceof ApiError && e.getStatus() === 400 && (e as unknown as { code: string }).code === 'INVALID_FILTER') return { ...base, status: 'unavailable', subtitle: null };
      if (e instanceof ApiError && e.getStatus() === 409 && ['NOT_A_SCRUM_BOARD', 'SPRINT_NOT_STARTED'].includes((e as unknown as { code: string }).code)) return { ...base, status: 'unavailable', subtitle: null };
      throw e;
    }
  }

  private async filterResults(base: { gadgetId: number; type: GadgetType }, s: Record<string, unknown>, user: AuthUser): Promise<GadgetDataDto> {
    const filter = await this.filters.visible(s.filterId as number, user);
    const res = await this.search.query({ filterId: filter.id, limit: s.rows as number, offset: 0 } as never, user);
    return { ...base, status: 'ok', subtitle: filter.name, filterResults: { filterId: filter.id, filterName: filter.name, query: filter.query, total: res.total, columns: s.columns as string[], rows: res.items } };
  }

  private async burndown(base: { gadgetId: number; type: GadgetType }, s: Record<string, unknown>, user: AuthUser): Promise<GadgetDataDto> {
    const boardId = s.boardId as number;
    const ctx = await this.data.context(boardId, user);
    if (ctx.boardType !== 'scrum') throw ApiError.notFound();
    let sprintId = s.sprintMode === 'specific' ? (s.sprintId as number) : null;
    if (sprintId === null) {
      const active = await this.db.selectFrom('sprints as sp').select('sp.id').where('sp.deleted_at', 'is', null).where('sp.state', '=', 'active').where(sql<boolean>`(sp.board_id = ${boardId}::int OR EXISTS (SELECT 1 FROM sprint_boards sb WHERE sb.sprint_id = sp.id AND sb.board_id = ${boardId}::int))`).orderBy('sp.start_date').orderBy('sp.id').executeTakeFirst();
      if (!active) {
        const empty: BurndownGadgetDto = { boardId, boardName: ctx.boardName, sprintId: null, sprintName: null, unit: ctx.unit, remaining: null, daysLeft: null, points: [] };
        return { ...base, status: 'ok', subtitle: null, burndown: empty };
      }
      sprintId = active.id;
    }
    const series = await this.scrum.burndown(boardId, sprintId, user);
    const actual = series.points.filter((p) => p.actual);
    const today = actual[actual.length - 1];
    const daysLeft = series.sprint.state === 'active' ? series.points.filter((p) => p.working && (p.date >= (today?.date ?? '') )).length : null;
    const data: BurndownGadgetDto = {
      boardId, boardName: ctx.boardName, sprintId, sprintName: series.sprint.name, unit: series.meta.unit, remaining: today?.remaining ?? null, daysLeft,
      points: series.points.map((p) => ({ date: p.date, working: p.working, actual: p.actual, scope: p.scope, completed: p.completed, remaining: p.remaining, ideal: p.ideal, addedEstimate: p.addedEstimate, removedEstimate: p.removedEstimate })),
    };
    return { ...base, status: 'ok', subtitle: series.sprint.name, burndown: data };
  }

  private async sourceContext(source: { type: 'board' | 'filter'; id: number }, user: AuthUser) {
    if (source.type === 'board') {
      const ctx = await this.data.context(source.id, user);
      return { ctx, name: ctx.boardName, boardId: source.id as number | null, filterId: null as number | null };
    }
    const filter = await this.filters.visible(source.id, user);
    return { ctx: await this.data.contextForFilter(source.id, user), name: filter.name, boardId: null as number | null, filterId: filter.id as number | null };
  }

  private async createdVsResolved(base: { gadgetId: number; type: GadgetType }, s: Record<string, unknown>, user: AuthUser): Promise<GadgetDataDto> {
    const src = await this.sourceContext(s.source as { type: 'board' | 'filter'; id: number }, user);
    const res = await this.flow.createdVsResolvedFor(src.ctx, { days: s.days as number, groupBy: s.groupBy as 'day' } as never);
    let c = 0;
    let r = 0;
    const points = res.points.map((p) => {
      c += p.created;
      r += p.resolved;
      return { date: p.date, created: p.created, resolved: p.resolved, createdTotal: s.cumulative ? c : p.created, resolvedTotal: s.cumulative ? r : p.resolved };
    });
    const data: CreatedResolvedGadgetDto = { sourceName: src.name, boardId: src.boardId, filterId: src.filterId, totalCreated: c, totalResolved: r, points };
    return { ...base, status: 'ok', subtitle: src.name, createdVsResolved: data };
  }

  private async pie(base: { gadgetId: number; type: GadgetType }, s: Record<string, unknown>, user: AuthUser): Promise<GadgetDataDto> {
    const src = await this.sourceContext(s.source as { type: 'board' | 'filter'; id: number }, user);
    const res = await this.flow.pieFor(src.ctx, { by: s.by as 'status', scope: s.includeDone === false ? 'open' : 'all' });
    const top = res.segments.slice(0, 7).map((x) => ({ label: x.label, count: x.count, query: x.query }));
    const rest = res.segments.slice(7);
    if (rest.length) top.push({ label: 'Other', count: rest.reduce((n, x) => n + x.count, 0), query: null });
    const data: PieGadgetDto = { sourceName: src.name, boardId: src.boardId, by: res.by, total: res.total, segments: top };
    return { ...base, status: 'ok', subtitle: src.name, pie: data };
  }

  private async activity(base: { gadgetId: number; type: GadgetType }, s: Record<string, unknown>, user: AuthUser): Promise<GadgetDataDto> {
    const wanted = s.spaceKeys as string[];
    const keys = wanted.length
      ? wanted
      : (await this.db.selectFrom('space_members as m').innerJoin('spaces as sp', 'sp.id', 'm.space_id').select('sp.key').where('m.user_id', '=', user.id).where('sp.deleted_at', 'is', null).where('sp.archived_at', 'is', null).orderBy('sp.key').limit(20).execute()).map((k) => k.key);
    const rows = s.rows as number;
    const feeds = await Promise.all(keys.map((key) => this.search.activity(key, { limit: rows } as never, user).then((r) => r.items).catch((e) => { if (unavailable(e)) return []; throw e; })));
    const items = feeds.flat().sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, rows);
    const data: ActivityGadgetDto = { spaceCount: feeds.filter((f) => f.length > 0).length || keys.length, allSpaces: wanted.length === 0, items };
    return { ...base, status: 'ok', subtitle: wanted.length ? `${wanted.length} space${wanted.length === 1 ? '' : 's'}` : 'All your spaces', activity: data };
  }
}
