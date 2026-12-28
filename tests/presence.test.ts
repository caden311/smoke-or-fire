import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canRejoin,
  goneTooLong,
  graceFor,
  HIDDEN_GRACE_MS,
  isPresent,
  isSeated,
  markAway,
  parseSavedRoom,
  PRESENCE_GRACE_MS,
  RESTORE_MAX_AGE_MS,
  PresenceNode,
  seatedPlayers,
  shouldRestore,
  withHidden,
  joinBlocker,
} from "../src/utils/presence";

const seat = (id: string, extra: Partial<PresenceNode> = {}): PresenceNode => ({ id, name: id.toUpperCase(), ready: true, ...extra } as PresenceNode);
const here = (id: string) => seat(id, { presence: true, connections: { k1: true } });
const away = (id: string) => seat(id, { presence: true });

test("isPresent: an older client that never reports presence always counts as here", () => {
  assert.equal(isPresent(seat("a")), true);
});

test("isPresent: a client with an open connection is here, one with none is gone", () => {
  assert.equal(isPresent(here("a")), true);
  assert.equal(isPresent(away("a")), false);
  assert.equal(isPresent(seat("a", { presence: true, connections: {} })), false);
});

test("seatedPlayers drops a node that is only a stray connections key", () => {
  const players = { a: here("a"), ghost: { connections: { k: true } } as PresenceNode, b: seat("b") };
  assert.deepEqual(
    seatedPlayers(players).map((p) => p.id),
    ["a", "b"],
  );
  assert.deepEqual(seatedPlayers(undefined), []);
  assert.equal(isSeated({ id: "x" }), false);
});

test("goneTooLong: not at 29 seconds, yes at 30", () => {
  const players = { b: away("b") };
  const since = markAway({}, players, ["b"], 1_000);
  assert.deepEqual(goneTooLong(["b"], markAway(since, players, ["b"], 30_000), 30_000), []);
  assert.deepEqual(goneTooLong(["b"], markAway(since, players, ["b"], 31_000), 31_000), ["b"]);
  assert.equal(PRESENCE_GRACE_MS, 30_000);
});

test("goneTooLong: a player who comes back inside the grace starts over", () => {
  let since = markAway({}, { b: away("b") }, ["b"], 0);
  since = markAway(since, { b: here("b") }, ["b"], 20_000);
  assert.deepEqual(since, {});
  since = markAway(since, { b: away("b") }, ["b"], 25_000);
  assert.deepEqual(goneTooLong(["b"], since, 40_000), []);
  assert.deepEqual(goneTooLong(["b"], since, 55_000), ["b"]);
});

test("goneTooLong: an older client and a bad node are never dropped", () => {
  const players = { old: seat("old"), bad: { connections: {} } as PresenceNode };
  const since = markAway({}, players, ["old", "bad", "missing"], 0);
  assert.deepEqual(since, {});
  assert.deepEqual(goneTooLong(["old", "bad", "missing"], since, 10 * PRESENCE_GRACE_MS), []);
});

test("graceFor: a phone that went to the background gets 5 minutes, any other seat 30 seconds", () => {
  assert.equal(HIDDEN_GRACE_MS, 5 * 60_000);
  assert.equal(graceFor(away("b")), PRESENCE_GRACE_MS);
  assert.equal(graceFor(seat("b", { presence: true, hidden: false })), PRESENCE_GRACE_MS);
  assert.equal(graceFor(seat("b", { presence: true, hidden: true })), HIDDEN_GRACE_MS);
  assert.equal(graceFor(seat("b", { presence: true, hidden: "true" })), PRESENCE_GRACE_MS);
  assert.equal(graceFor(undefined), PRESENCE_GRACE_MS);
});

test("goneTooLong with the room's players: a locked phone stays for 5 minutes, a visible one goes at 30 seconds", () => {
  const players = {
    locked: seat("locked", { presence: true, hidden: true }),
    closed: seat("closed", { presence: true, hidden: false }),
    plain: away("plain"),
  };
  const ids = Object.keys(players);
  const since = markAway({}, players, ids, 0);
  assert.deepEqual(goneTooLong(ids, since, 29_999, players), []);
  assert.deepEqual(goneTooLong(ids, since, 30_000, players), ["closed", "plain"]);
  assert.deepEqual(goneTooLong(ids, since, HIDDEN_GRACE_MS - 1, players), ["closed", "plain"]);
  assert.deepEqual(goneTooLong(ids, since, HIDDEN_GRACE_MS, players), ids);
});

test("goneTooLong with the room's players: a locked phone that comes back starts over, an older client is never dropped", () => {
  const locked = seat("b", { presence: true, hidden: true });
  let since = markAway({}, { b: locked }, ["b"], 0);
  since = markAway(since, { b: { ...locked, hidden: false, connections: { k: true } } }, ["b"], 4 * 60_000);
  assert.deepEqual(since, {});
  const old = { o: seat("o", { hidden: true }) };
  assert.deepEqual(goneTooLong(["o"], markAway({}, old, ["o"], 0), 10 * HIDDEN_GRACE_MS, old), []);
  assert.deepEqual(goneTooLong(["gone"], { gone: 0 }, HIDDEN_GRACE_MS, null), ["gone"]);
});

test("canRejoin: an existing seat may come back mid-game, an unknown id may not", () => {
  const room = { status: "playing", players: { a: here("a"), b: away("b") } };
  assert.equal(canRejoin(room, "b"), true);
  assert.equal(canRejoin(room, "c"), false);
  assert.equal(canRejoin({ players: { c: { connections: { k: true } } as PresenceNode } }, "c"), false);
  assert.equal(canRejoin(null, "b"), false);
});

test("parseSavedRoom: reads a code with its time, refuses a bare older code and junk", () => {
  assert.deepEqual(parseSavedRoom(JSON.stringify({ code: "ABCD", savedAt: 5 })), { code: "ABCD", savedAt: 5 });
  assert.equal(parseSavedRoom("ABCD"), null);
  assert.equal(parseSavedRoom(JSON.stringify({ code: "ABCD" })), null);
  assert.equal(parseSavedRoom(JSON.stringify({ code: "", savedAt: 5 })), null);
  assert.equal(parseSavedRoom(null), null);
});

test("shouldRestore: a reload a moment ago takes the seat back", () => {
  const room = { players: { a: here("a"), b: away("b") } };
  assert.equal(shouldRestore({ code: "ABCD", savedAt: 0 }, room, "b", 20_000), true);
  assert.equal(shouldRestore({ code: "ABCD", savedAt: 0 }, room, "b", RESTORE_MAX_AGE_MS), true);
});

test("shouldRestore: a save older than the limit, or none, is not restored", () => {
  const room = { players: { a: here("a"), b: away("b") } };
  assert.equal(shouldRestore({ code: "ABCD", savedAt: 0 }, room, "b", RESTORE_MAX_AGE_MS + 1), false);
  assert.equal(shouldRestore({ code: "ABCD", savedAt: 0 }, room, "b", 24 * 60 * 60_000), false);
  assert.equal(shouldRestore(null, room, "b", 0), false);
});

test("shouldRestore: an abandoned table, or a seat that is gone, is not restored", () => {
  const saved = { code: "ABCD", savedAt: 0 };
  assert.equal(shouldRestore(saved, { players: { a: away("a"), b: away("b") } }, "b", 1_000), false);
  assert.equal(shouldRestore(saved, { players: { a: here("a") } }, "b", 1_000), false);
  assert.equal(shouldRestore(saved, null, "b", 1_000), false);
});

test("shouldRestore: a host alone in the lobby, or a table with an older client, still comes back", () => {
  const saved = { code: "ABCD", savedAt: 0 };
  assert.equal(shouldRestore(saved, { players: { a: away("a") } }, "a", 1_000), true);
  assert.equal(shouldRestore(saved, { players: { a: away("a"), old: seat("old") } }, "a", 1_000), true);
  assert.equal(
    shouldRestore(saved, { players: { a: away("a"), b: away("b"), ghost: { connections: {} } as PresenceNode } }, "a", 1_000),
    false,
  );
});

test("withHidden: sets the flag only on a real seat, so a late write never recreates half a player", () => {
  assert.deepEqual(withHidden(here("a"), true), { ...here("a"), hidden: true });
  assert.deepEqual(withHidden(seat("a", { hidden: true }), false), { ...seat("a"), hidden: false });
  assert.equal(withHidden(null, true), undefined);
  assert.equal(withHidden(undefined, false), undefined);
  assert.equal(withHidden({ hidden: true } as PresenceNode, true), undefined);
  assert.equal(withHidden({ connections: { k1: true } } as PresenceNode, true), undefined);
});

test("joinBlocker: a stray node takes no seat and has no name to clash with", () => {
  const players = {
    a: seat("a"),
    ghost: { hidden: true } as PresenceNode,
    stray: { connections: { k1: true } } as PresenceNode,
  };
  assert.equal(joinBlocker(players, "Bob", 2), null);
  assert.equal(joinBlocker(players, "a", 8), "Name already taken");
  assert.equal(joinBlocker({ a: seat("a"), b: seat("b") }, "Cy", 2), "That room is full");
  assert.equal(joinBlocker(undefined, "Cy", 2), null);
});
