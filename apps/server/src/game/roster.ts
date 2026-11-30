import { z } from 'zod';
import { sanitizeDisplayName } from '@halay/shared';
import type { RosterSnapshot } from './participants';

/** Bu sureden eski kayitli kadro geri yuklenmez (yayin bitmis, yenisi baslamis sayilir) */
export const ROSTER_MAX_AGE_MS = 30 * 60_000;

const id = z.string().min(1).max(128);
const source = z.enum(['tiktok', 'simulation', 'test']);
const time = z.number().finite();
const name = z.string().max(200).transform((s) => sanitizeDisplayName(s) || 'Misafir');
const avatar = z.string().max(2048).optional();

const participant = z.object({
  userId: id,
  uniqueId: z.string().max(128),
  displayName: name,
  avatarUrl: avatar,
  seed: z.number().int(),
  joinedAt: time,
  lastActiveAt: time,
  giftValue: z.number().finite().min(0),
  source,
});

const queued = z.object({
  userId: id,
  displayName: name,
  enqueuedAt: time,
  priority: z.number().finite(),
  info: z.object({
    userId: id,
    uniqueId: z.string().max(128),
    displayName: name,
    avatarUrl: avatar,
    source,
    giftValue: z.number().finite().min(0),
  }),
});

const count = z.number().int().min(0).max(1_000_000);
const takiSchema = z.object({ ceyrek: count, yarim: count, tam: count, bilezik: count });

const boardEntry = z.object({
  userId: id,
  displayName: name,
  avatarUrl: avatar,
  coins: z.number().finite().min(0),
  at: time,
});

const rosterSchema = z.object({
  v: z.literal(1),
  savedAt: time,
  chain: z.array(participant).max(5000),
  queue: z.array(queued).max(10000),
  leaderId: id.nullable(),
  taki: takiSchema.optional(),
  board: z.array(boardEntry).max(500).optional(),
  boardRoom: z.string().min(1).max(64).optional(),
});

/**
 * Diskten okunan kadroyu dogrular. Bozuk, eski bicimli ya da cok eski kayit icin null doner;
 * tek tek bozuk kayitlar yuzunden tum kadro kaybolmasin diye satir bazinda ayiklar.
 */
export function parseRoster(raw: unknown, now: number, maxAgeMs = ROSTER_MAX_AGE_MS): RosterSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1 || typeof r.savedAt !== 'number') return null;
  if (now - r.savedAt > maxAgeMs || r.savedAt - now > 60_000) return null;
  const chain = Array.isArray(r.chain) ? r.chain.flatMap((p) => okOrNone(participant, p)) : [];
  const queue = Array.isArray(r.queue) ? r.queue.flatMap((q) => okOrNone(queued, q)) : [];
  const taki = takiSchema.safeParse(r.taki);
  const board = Array.isArray(r.board) ? r.board.flatMap((b) => okOrNone(boardEntry, b)) : undefined;
  const parsed = rosterSchema.safeParse({
    v: 1,
    savedAt: r.savedAt,
    chain,
    queue,
    leaderId: typeof r.leaderId === 'string' ? r.leaderId : null,
    taki: taki.success ? taki.data : undefined,
    board,
    boardRoom: typeof r.boardRoom === 'string' && r.boardRoom ? r.boardRoom : undefined,
  });
  return parsed.success ? (parsed.data as RosterSnapshot) : null;
}

function okOrNone<T>(schema: z.ZodType<T>, v: unknown): T[] {
  const p = schema.safeParse(v);
  return p.success ? [p.data] : [];
}
