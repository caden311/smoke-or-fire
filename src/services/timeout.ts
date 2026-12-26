// Kept free of the Firebase SDK so it can be tested in node.

/** A room read or write did not answer in time, as when Firebase cannot be reached. */
export class RoomTimeoutError extends Error {
  constructor() {
    super("That didn't work. Try again");
    this.name = "RoomTimeoutError";
  }
}

/**
 * Settles with `promise` when it settles within `ms`, otherwise rejects with
 * RoomTimeoutError and calls `onTimeout` once. A Firebase read never settles
 * while the server is unreachable, so every room call needs a limit.
 */
export function withTimeout<T>(promise: Promise<T>, ms: number, onTimeout?: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      onTimeout?.();
      reject(new RoomTimeoutError());
    }, Math.max(0, ms));
  });
  return Promise.race([promise, expired]).finally(() => clearTimeout(timer));
}
