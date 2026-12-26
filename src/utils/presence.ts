/**
 * Who is still at the table in an online room. Pure, so the rules can be tested without Firebase.
 *
 * Each phone that reports presence writes `presence: true` on its own player node and keeps one
 * key per open connection under `connections`. Firebase removes a key when that connection drops,
 * and removes `connections` itself once it is empty.
 */

/** How long a player can be gone before the table moves on without them (issue #6). */
export const PRESENCE_GRACE_MS = 30_000;

export interface PresenceNode {
  id?: unknown;
  name?: unknown;
  presence?: unknown;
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

/** The ids that have been gone for the whole grace period. */
export function goneTooLong(
  ids: string[],
  awaySince: Record<string, number>,
  now: number,
  grace: number = PRESENCE_GRACE_MS,
): string[] {
  return ids.filter((id) => awaySince[id] !== undefined && now - awaySince[id] >= grace);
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
