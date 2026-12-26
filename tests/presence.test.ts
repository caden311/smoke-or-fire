import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canRejoin,
  goneTooLong,
  isPresent,
  isSeated,
  markAway,
  PRESENCE_GRACE_MS,
  PresenceNode,
  seatedPlayers,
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

test("canRejoin: an existing seat may come back mid-game, an unknown id may not", () => {
  const room = { status: "playing", players: { a: here("a"), b: away("b") } };
  assert.equal(canRejoin(room, "b"), true);
  assert.equal(canRejoin(room, "c"), false);
  assert.equal(canRejoin({ players: { c: { connections: { k: true } } as PresenceNode } }, "c"), false);
  assert.equal(canRejoin(null, "b"), false);
});
