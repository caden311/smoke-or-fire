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

/**
 * Fetches only when first asked, and every caller shares that one fetch.
 * A failed fetch is not kept, so the next load tries again.
 */
export function createConfigLoader(fetcher: () => Promise<RemoteConfig>) {
  let pending: Promise<RemoteConfig> | null = null;
  return {
    load(): Promise<RemoteConfig> {
      if (!pending) {
        pending = fetcher().catch((error) => {
          pending = null;
          throw error;
        });
      }
      return pending;
    },
  };
}
