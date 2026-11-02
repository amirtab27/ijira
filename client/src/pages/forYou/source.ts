import type { AvatarUser, PriorityIconKey, StatusCategory, WorkTypeIconKey } from '../../components';

/**
 * View models for For you. BE-7 (lists) and BE-5 (stars) aren't in the contract yet
 * (for-you.md, Data); when they land, the real source maps generated types onto these,
 * and nothing in the page changes.
 */
export interface ForYouItem {
  key: string;
  typeName: string;
  typeIcon: WorkTypeIconKey;
  summary: string;
  spaceName: string;
  statusName: string;
  statusCategory: StatusCategory;
  /** P-07: decides the overdue warning (P-17). */
  statusFinal: boolean;
  priorityName: string;
  priorityIcon: PriorityIconKey;
  assignee: AvatarUser | null;
  /** YYYY-MM-DD. */
  dueDate: string | null;
  viewedAt?: string;
  updatedAt: string;
}

export type ForYouList = 'assigned' | 'recent' | 'watching';

export interface ForYouPage {
  items: ForYouItem[];
  nextCursor: string | null;
}

export interface StarredBoard { id: string; name: string; spaceKey: string; spaceName: string }
export interface StarredSpace { key: string; name: string }
export interface StarredData { boards: StarredBoard[]; spaces: StarredSpace[] }

export interface ForYouSource {
  list(list: ForYouList, cursor: string | null): Promise<ForYouPage>;
  starred(): Promise<StarredData>;
  setStar(target: { kind: 'board'; id: string } | { kind: 'space'; key: string }, starred: boolean): Promise<void>;
}

/** 25 rows a page (for-you.md). */
export const PAGE_SIZE = 25;

/** Until BE-7 and BE-5 publish their endpoints there is nothing real to call. */
export const unavailableSource: ForYouSource = {
  list: () => Promise.reject(new Error('For you lists need BE-7')),
  starred: () => Promise.reject(new Error('Stars need BE-5')),
  setStar: () => Promise.reject(new Error('Stars need BE-5')),
};
