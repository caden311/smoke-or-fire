import assert from "node:assert/strict";
import { test } from "node:test";
import { RoomTimeoutError, withTimeout } from "../src/services/timeout";

test("resolves with the value when the promise settles first", async () => {
  let timedOut = 0;
  const value = await withTimeout(Promise.resolve(7), 20, () => timedOut++);
  assert.equal(value, 7);
  assert.equal(timedOut, 0);
});

test("passes a rejection through when the promise settles first", async () => {
  let timedOut = 0;
  await assert.rejects(
    withTimeout(Promise.reject(new Error("Room not found")), 20, () => timedOut++),
    /Room not found/
  );
  assert.equal(timedOut, 0);
});

test("a promise that never settles rejects with RoomTimeoutError and calls onTimeout once", async () => {
  let timedOut = 0;
  const started = Date.now();
  await assert.rejects(withTimeout(new Promise(() => {}), 20, () => timedOut++), (error: unknown) => {
    assert.ok(error instanceof RoomTimeoutError);
    assert.equal((error as Error).message, "That didn't work. Try again");
    return true;
  });
  assert.ok(Date.now() - started >= 15);
  assert.equal(timedOut, 1);
});

test("a limit of zero or less times out at once", async () => {
  await assert.rejects(withTimeout(new Promise(() => {}), -5), RoomTimeoutError);
});

test("a promise that settles first leaves no timer behind", async () => {
  // A long limit: if its timer were not cleared, it would hold the process open.
  const value = await withTimeout(Promise.resolve("ok"), 60_000);
  assert.equal(value, "ok");
  await assert.rejects(withTimeout(Promise.reject(new Error("no")), 60_000), /no/);
});
