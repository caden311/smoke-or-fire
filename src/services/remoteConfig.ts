// Kept free of the Firebase SDK so it can be tested in node.

export interface RemoteConfig {
  multiplayerEnabled: boolean;
  adsEnabled: boolean;
  defaultChallengeMode: boolean;
}

/** The Firebase console can store flags as the strings "true" and "false". */
const isOn = (value: unknown) => value === true || value === "true";

export function parseRemoteConfig(val: unknown): RemoteConfig {
  if (!val || typeof val !== "object") {
    return { multiplayerEnabled: true, adsEnabled: false, defaultChallengeMode: false };
  }
  const raw = val as Record<string, unknown>;
  return {
    multiplayerEnabled: isOn(raw.multiplayerEnabled),
    adsEnabled: isOn(raw.adsEnabled),
    defaultChallengeMode: isOn(raw.defaultChallengeMode),
  };
}

/** The config read did not answer in time, as when Firebase cannot be reached. */
export class ConfigTimeoutError extends Error {
  constructor(ms: number) {
    super(`Remote config did not load within ${ms} ms`);
    this.name = "ConfigTimeoutError";
  }
}

/**
 * Fetches only when first asked, and every caller shares that one fetch.
 * A failed fetch is not kept, so the next load tries again. A Firebase read
 * never settles while the server is unreachable, so a fetch slower than
 * `timeoutMs` fails with ConfigTimeoutError.
 */
export function createConfigLoader(
  fetcher: () => Promise<RemoteConfig>,
  { timeoutMs }: { timeoutMs?: number } = {}
) {
  let pending: Promise<RemoteConfig> | null = null;
  return {
    load(): Promise<RemoteConfig> {
      if (!pending) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const fetched = fetcher();
        const raced =
          timeoutMs === undefined
            ? fetched
            : Promise.race([
                fetched,
                new Promise<never>((_, reject) => {
                  timer = setTimeout(() => reject(new ConfigTimeoutError(timeoutMs)), timeoutMs);
                }),
              ]);
        pending = raced
          .finally(() => clearTimeout(timer))
          .catch((error) => {
            pending = null;
            throw error;
          });
      }
      return pending;
    },
  };
}
