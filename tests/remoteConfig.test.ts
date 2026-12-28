import assert from "node:assert/strict";
import { test } from "node:test";
import { ConfigTimeoutError, createConfigLoader, parseRemoteConfig, RemoteConfig } from "../src/services/remoteConfig";

const ON: RemoteConfig = { multiplayerEnabled: true, adsEnabled: false, defaultChallengeMode: false };

test("the loader does not fetch until load is called", async () => {
  let calls = 0;
  const loader = createConfigLoader(async () => {
    calls++;
    return ON;
  });
  assert.equal(calls, 0);
  assert.deepEqual(await loader.load(), ON);
  assert.equal(calls, 1);
});

test("concurrent and later loads share one fetch", async () => {
  let calls = 0;
  const loader = createConfigLoader(async () => {
    calls++;
    return ON;
  });
  const [a, b] = await Promise.all([loader.load(), loader.load()]);
  await loader.load();
  assert.equal(calls, 1);
  assert.equal(a, b);
});

test("a failed fetch is not cached, the next load retries", async () => {
  let calls = 0;
  const loader = createConfigLoader(async () => {
    calls++;
    if (calls === 1) throw new Error("offline");
    return ON;
  });
  await assert.rejects(loader.load(), /offline/);
  assert.deepEqual(await loader.load(), ON);
  assert.equal(calls, 2);
});

test("missing config means multiplayer on, ads and dares off", () => {
  assert.deepEqual(parseRemoteConfig(null), ON);
  assert.deepEqual(parseRemoteConfig(undefined), ON);
});

test("flags count as on only when true or the string \"true\"", () => {
  assert.deepEqual(parseRemoteConfig({ multiplayerEnabled: "true", adsEnabled: true, defaultChallengeMode: "false" }), {
    multiplayerEnabled: true,
    adsEnabled: true,
    defaultChallengeMode: false,
  });
  assert.deepEqual(parseRemoteConfig({ multiplayerEnabled: false }), {
    multiplayerEnabled: false,
    adsEnabled: false,
    defaultChallengeMode: false,
  });
});

test("a fetch that never settles times out, and the next load retries", async () => {
  let calls = 0;
  const loader = createConfigLoader(
    () => {
      calls++;
      return calls === 1 ? new Promise<RemoteConfig>(() => {}) : Promise.resolve(ON);
    },
    { timeoutMs: 20 }
  );
  await assert.rejects(loader.load(), (error: unknown) => error instanceof ConfigTimeoutError);
  assert.deepEqual(await loader.load(), ON);
  assert.equal(calls, 2);
});
