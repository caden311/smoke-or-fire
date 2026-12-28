/**
 * Who is still at the table in an online room. Pure, so the rules can be tested without Firebase.
 *
 * Each phone that reports presence writes `presence: true` on its own player node and keeps one
 * key per open connection under `connections`. Firebase removes a key when that connection drops,
 * and removes `connections` itself once it is empty.
 */

/** How long a player can be gone before the table moves on without them (issue #6). */
export const PRESENCE_GRACE_MS = 30_000;

/**
 * The grace for a phone whose app or tab went to the background before it went quiet. A locked
 * phone drops its connection too, so it gets far longer to come back (issue #6, owner option 1).
 * A closed tab usually goes hidden first, so it takes this long to drop as well.
 */
export const HIDDEN_GRACE_MS = 5 * 60_000;

export interface PresenceNode {
  id?: unknown;
  name?: unknown;
  presence?: unknown;
  /** Written by the phone: true while its app or tab is in the background. */
  hidden?: unknown;
  connections?: Record<string, unknown> | null;
}

/** A real seat: a node with an id and a name, not a stray `connections` key on its own. */
export function isSeated(p: PresenceNode | null | undefined): boolean {
  return !!p && typeof p.id === "string" && typeof p.name === "string";
}

/** Older app versions never write `presence`, so they always count as here. */
export function isPresent(p: PresenceNode | null | undefined): boolean {
  if (!p || p.presence !== true) return true;
  return !!p.connections && Object.keys(p.connections).length > 0;
}

/** The room's real seats, in the order Firebase lists them. */
export function seatedPlayers<T extends PresenceNode>(players: Record<string, T> | null | undefined): T[] {
  return Object.values(players ?? {}).filter(isSeated);
}

/**
 * Notes when each of `ids` was first seen gone and forgets anyone who is back.
 * A seat that no longer exists is forgotten too: there is nothing left to drop.
 */
export function markAway(
  awaySince: Record<string, number>,
  players: Record<string, PresenceNode> | null | undefined,
  ids: string[],
  now: number,
): Record<string, number> {
  const next: Record<string, number> = {};
  for (const id of ids) {
    const p = players?.[id];
    if (!isSeated(p) || isPresent(p)) continue;
    next[id] = awaySince[id] ?? now;
  }
  return next;
}

/** How long this player may be gone: longer when their phone said it went to the background. */
export function graceFor(p: PresenceNode | null | undefined): number {
  return p?.hidden === true ? HIDDEN_GRACE_MS : PRESENCE_GRACE_MS;
}

/**
 * The ids that have been gone for the whole grace period. Pass the room's players to give each
 * their own grace (`graceFor`), or a fixed number of milliseconds.
 */
export function goneTooLong(
  ids: string[],
  awaySince: Record<string, number>,
  now: number,
  grace: number | Record<string, PresenceNode> | null | undefined = PRESENCE_GRACE_MS,
): string[] {
  const limit = (id: string) => (typeof grace === "number" ? grace : graceFor(grace?.[id]));
  return ids.filter((id) => awaySince[id] !== undefined && now - awaySince[id] >= limit(id));
}

/**
 * Whether `playerId` may come back into this room through the join screen whatever its status:
 * only when their seat is still there. Anyone else goes through the usual checks.
 */
export function canRejoin(room: { players?: Record<string, PresenceNode> | null } | null | undefined, playerId: string): boolean {
  return !!playerId && isSeated(room?.players?.[playerId]);
}

/**
 * How long a saved room code stays good. The phone refreshes it every few seconds while in the room
 * and when it goes to the background, so this only has to cover a reload or an app switch.
 */
export const RESTORE_MAX_AGE_MS = 5 * 60_000;

export interface SavedRoom {
  code: string;
  savedAt: number;
}

/** Reads the stored room. A bare code from before it carried a time has no age, so it is never restored. */
export function parseSavedRoom(raw: string | null | undefined): SavedRoom | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (value && typeof value.code === "string" && value.code && typeof value.savedAt === "number") {
      return { code: value.code, savedAt: value.savedAt };
    }
  } catch {
    // Not JSON: an older bare code.
  }
  return null;
}

/**
 * Whether a phone that reloaded should take its seat back in the saved room: only a recent save,
 * a seat that is still there, and a table someone else is still at (or nobody else ever sat at).
 */
export function shouldRestore(
  saved: SavedRoom | null,
  room: { players?: Record<string, PresenceNode> | null } | null | undefined,
  playerId: string,
  now: number,
  maxAge: number = RESTORE_MAX_AGE_MS,
): boolean {
  if (!saved || now - saved.savedAt > maxAge || now < saved.savedAt - maxAge) return false;
  if (!canRejoin(room, playerId)) return false;
  const others = Object.entries(room?.players ?? {})
    .filter(([id, p]) => id !== playerId && isSeated(p))
    .map(([, p]) => p);
  return others.length === 0 || others.some(isPresent);
}

/**
 * The seat with its background flag set, or `undefined` to abort when there is no real seat.
 * Run as a transaction on the seat, so a write sent late (queued offline, or replayed after the
 * phone slept) is checked against the server's copy and never recreates half a player.
 */
export function withHidden<T extends PresenceNode>(p: T | null | undefined, hidden: boolean): (T & { hidden: boolean }) | undefined {
  if (!isSeated(p)) return undefined;
  return { ...(p as T), hidden };
}

/** Why a new player cannot take a seat in a waiting room, or null. Only real seats count. */
export function joinBlocker(
  players: Record<string, PresenceNode> | null | undefined,
  name: string,
  maxPlayers: number,
): string | null {
  const seats = seatedPlayers(players);
  if (seats.length >= maxPlayers) return "That room is full";
  const wanted = name.toLowerCase();
  if (seats.some((p) => (p.name as string).toLowerCase() === wanted)) return "Name already taken";
  return null;
}
