import {
  roomRef,
  playersRef,
  gameStateRef,
  pendingActionRef,
  set,
  get,
  onValue,
  remove,
  update,
  off,
  push,
  onDisconnect,
  isFirebaseConfigured,
  getDb,
  ref,
} from "./firebase";
import { canRejoin } from "../utils/presence";
import { GameState, GameAction, Player, Card, DEFAULT_GAME_SETTINGS, GameSettings, MAX_PLAYERS } from "../types";
import type { DatabaseReference } from "firebase/database";
import { withTimeout } from "./timeout";

/** The whole of a room start or join, shared by all its reads and writes (issue #11). */
export const ROOM_TIMEOUT_MS = 8000;

const timeLeft = (deadline: number) => deadline - Date.now();

/**
 * A timed-out write stays queued and is sent when the connection returns, so
 * queue a remove after it to undo it then.
 */
const undoLater = (path: DatabaseReference) => () => {
  remove(path).catch((error) => console.warn("[FB] Could not undo a timed-out write", path.toString(), error));
};

// Firebase doesn't store empty arrays - they come back as undefined
// Firebase may also convert arrays to objects with numeric keys
// This function ensures all array fields have proper defaults
function normalizeGameState(state: GameState | null): GameState | null {
  if (!state) return null;

  // Firebase may return objects instead of arrays (e.g., {0: val, 1: val})
  const toArray = <T>(val: T[] | Record<string, T> | null | undefined): T[] => {
    if (!val) return [];
    if (Array.isArray(val)) return val;
    // Convert object with numeric keys back to array
    return Object.values(val);
  };

  // Normalize players first so we know how many playerCards arrays we need
  const players = toArray(state.players);
  const rawPlayerCards = toArray(state.playerCards);
  // Ensure we have one array per player, even if Firebase deleted empty arrays
  const normalizedPlayerCards = players.map((_, index) =>
    toArray(rawPlayerCards[index])
  );

  console.log('[FB] normalizeGameState', {
    rawPlayerCards: typeof state.playerCards,
    rawPlayerCardsKeys: state.playerCards ? Object.keys(state.playerCards) : null,
    playerCount: players.length,
    normalizedLengths: normalizedPlayerCards.map(cards => cards.length),
  });

  // Normalize settings
  const rawSettings = state.settings ?? DEFAULT_GAME_SETTINGS;
  const normalizedSettings: GameSettings = {
    roundDrinks: (toArray(rawSettings.roundDrinks).length === 4
      ? toArray(rawSettings.roundDrinks)
      : DEFAULT_GAME_SETTINGS.roundDrinks) as GameSettings["roundDrinks"],
    pyramidDrinks: (toArray(rawSettings.pyramidDrinks).length === 5
      ? toArray(rawSettings.pyramidDrinks)
      : DEFAULT_GAME_SETTINGS.pyramidDrinks) as GameSettings["pyramidDrinks"],
    gameMode: rawSettings.gameMode ?? DEFAULT_GAME_SETTINGS.gameMode,
  };

  return {
    ...state,
    // Normalize currentCard/currentGuess to null (Firebase can return undefined)
    currentCard: state.currentCard ?? null,
    currentGuess: state.currentGuess ?? null,
    players: toArray(state.players),
    deck: toArray(state.deck),
    turnResults: toArray(state.turnResults),
    allResults: toArray(state.allResults),
    playerCards: normalizedPlayerCards,
    pyramidCards: toArray(state.pyramidCards),
    pyramidRevealed: toArray(state.pyramidRevealed),
    pyramidResults: toArray(state.pyramidResults).map(result => ({
      ...result,
      matches: toArray(result.matches),
    })),
    pendingDrinkAssignments: toArray(state.pendingDrinkAssignments),
    pyramidPendingAssigners: toArray(state.pyramidPendingAssigners),
    settings: normalizedSettings,
  };
}

export interface RoomPlayer {
  id: string;
  name: string;
  ready: boolean;
  /** Set by clients that report presence, so an empty `connections` means gone, not an older app. */
  presence?: boolean;
  /** True while this phone's app or tab is in the background, which earns a longer grace. */
  hidden?: boolean;
  /** One key per open connection, removed by Firebase when that connection drops. */
  connections?: Record<string, true>;
}

export interface Room {
  hostId: string;
  status: "waiting" | "playing" | "finished";
  gameState?: GameState;
  players: Record<string, RoomPlayer>;
  createdAt: number;
}

export interface PendingAction {
  playerId: string;
  action: GameAction;
  timestamp: number;
}

// Generate a 4-letter room code
function generateRoomCode(): string {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // Exclude I and O to avoid confusion
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += letters.charAt(Math.floor(Math.random() * letters.length));
  }
  return code;
}

// Check if a room exists
export async function roomExists(roomCode: string, timeoutMs = ROOM_TIMEOUT_MS): Promise<boolean> {
  if (!isFirebaseConfigured()) return false;
  const snapshot = await withTimeout(get(roomRef(roomCode)), timeoutMs);
  return snapshot.exists();
}

// Create a new room
export async function createRoom(hostId: string, hostName: string): Promise<string> {
  if (!isFirebaseConfigured()) {
    throw new Error("Firebase not configured");
  }
  const deadline = Date.now() + ROOM_TIMEOUT_MS;

  // Generate unique room code
  let roomCode = generateRoomCode();
  let attempts = 0;
  while (await roomExists(roomCode, timeLeft(deadline)) && attempts < 10) {
    roomCode = generateRoomCode();
    attempts++;
  }

  const room: Room = {
    hostId,
    status: "waiting",
    players: {
      [hostId]: {
        id: hostId,
        name: hostName,
        ready: true,
        presence: true,
      },
    },
    createdAt: Date.now(),
  };

  const newRoomRef = roomRef(roomCode);
  await withTimeout(set(newRoomRef, room), timeLeft(deadline), undoLater(newRoomRef));
  return roomCode;
}

// Join an existing room
export async function joinRoom(
  roomCode: string,
  playerId: string,
  playerName: string
): Promise<Room | null> {
  if (!isFirebaseConfigured()) {
    throw new Error("Firebase not configured");
  }
  const deadline = Date.now() + ROOM_TIMEOUT_MS;

  const snapshot = await withTimeout(get(roomRef(roomCode)), timeLeft(deadline));
  if (!snapshot.exists()) {
    return null;
  }

  const room = snapshot.val() as Room;
  // Your own seat is still yours after a reload, whatever the room is doing.
  if (canRejoin(room, playerId)) {
    console.log('[FB] joinRoom rejoining own seat', { roomCode, playerId });
    return room;
  }

  if (room.status !== "waiting") {
    throw new Error("Game already in progress");
  }

  if (Object.keys(room.players || {}).length >= MAX_PLAYERS) {
    throw new Error("That room is full");
  }

  // Check for duplicate names
  const existingNames = Object.values(room.players || {}).map((p) =>
    p.name.toLowerCase()
  );
  if (existingNames.includes(playerName.toLowerCase())) {
    throw new Error("Name already taken");
  }

  // Add player
  const playerRef = ref(getDb(), `rooms/${roomCode}/players/${playerId}`);
  await withTimeout(
    set(playerRef, { id: playerId, name: playerName, ready: true, presence: true }),
    timeLeft(deadline),
    undoLater(playerRef)
  );

  return room;
}

/**
 * Reports this phone as connected to its seat while the returned cleanup is not called, using
 * Firebase's presence pattern: one key per connection, removed by the server when it drops.
 * Writes nothing once the seat is gone, so a dropped phone never recreates half a player.
 */
export function watchPresence(roomCode: string, playerId: string): () => void {
  if (!isFirebaseConfigured()) return () => {};

  const db = getDb();
  const connectedRef = ref(db, ".info/connected");
  const seatPath = `rooms/${roomCode}/players/${playerId}`;
  let stopped = false;
  let current: ReturnType<typeof push> | null = null;

  const announce = async () => {
    try {
      const name = await get(ref(db, `${seatPath}/name`));
      if (stopped || !name.exists()) {
        console.log('[FB] watchPresence: no seat, not reporting', { roomCode, playerId });
        return;
      }
      const key = push(ref(db, `${seatPath}/connections`));
      await onDisconnect(key).remove();
      if (stopped) {
        await onDisconnect(key).cancel();
        return;
      }
      current = key;
      await set(key, true);
      console.log('[FB] watchPresence: connected', { roomCode, playerId, key: key.key });
    } catch (error) {
      console.warn('[FB] watchPresence failed', error);
    }
  };

  const unsubscribe = onValue(connectedRef, (snapshot) => {
    if (snapshot.val() === true) announce();
  });

  return () => {
    stopped = true;
    unsubscribe();
    const key = current;
    current = null;
    if (key) {
      onDisconnect(key).cancel().catch(() => {});
      remove(key).catch(() => {});
    }
  };
}

/**
 * Tells the room whether this phone's app or tab is in the background. Going hidden writes at once,
 * with no read first, because the phone may be suspended a moment later; the caller checks its seat
 * is in the room it last saw. Coming back reads the seat first, since a phone that was asleep may
 * have lost it, so a dropped phone never recreates half a player.
 */
export async function reportHidden(roomCode: string, playerId: string, hidden: boolean): Promise<void> {
  if (!isFirebaseConfigured()) return;
  const db = getDb();
  const seatPath = `rooms/${roomCode}/players/${playerId}`;
  try {
    if (!hidden && !(await get(ref(db, `${seatPath}/name`))).exists()) return;
    await set(ref(db, `${seatPath}/hidden`), hidden);
  } catch (error) {
    console.warn('[FB] reportHidden failed', error);
  }
}

// Leave a room
export async function leaveRoom(roomCode: string, playerId: string): Promise<void> {
  if (!isFirebaseConfigured()) return;

  const snapshot = await get(roomRef(roomCode));
  if (!snapshot.exists()) return;

  const room = snapshot.val() as Room;

  // If host leaves, delete the room
  if (room.hostId === playerId) {
    await remove(roomRef(roomCode));
  } else {
    // Otherwise just remove the player
    await remove(ref(getDb(), `rooms/${roomCode}/players/${playerId}`));
  }
}

// Start the game (host only)
export async function startGame(
  roomCode: string,
  hostId: string,
  initialGameState: GameState
): Promise<void> {
  console.log('[FB] startGame', { roomCode, hostId, phase: initialGameState.phase });
  if (!isFirebaseConfigured()) {
    throw new Error("Firebase not configured");
  }

  const snapshot = await get(roomRef(roomCode));
  if (!snapshot.exists()) {
    throw new Error("Room not found");
  }

  const room = snapshot.val() as Room;
  if (room.hostId !== hostId) {
    throw new Error("Only host can start the game");
  }

  await update(roomRef(roomCode), {
    status: "playing",
    gameState: initialGameState,
  });
}

// Update game state (host only)
export async function updateGameState(
  roomCode: string,
  gameState: GameState
): Promise<void> {
  console.log('[FB] updateGameState', {
    roomCode,
    phase: gameState.phase,
    currentCard: gameState.currentCard ? `${gameState.currentCard.value} of ${gameState.currentCard.suit}` : null,
    playerCardsLengths: gameState.playerCards?.map(cards => cards.length),
    roundNumber: gameState.roundNumber,
  });
  if (!isFirebaseConfigured()) return;
  await set(gameStateRef(roomCode), gameState);
}

// Submit an action (non-host players)
export async function submitAction(
  roomCode: string,
  playerId: string,
  action: GameAction
): Promise<void> {
  console.log('[FB] submitAction', { roomCode, playerId, action });
  if (!isFirebaseConfigured()) return;
  await set(pendingActionRef(roomCode), {
    playerId,
    action,
    timestamp: Date.now(),
  } as PendingAction);
}

// Clear pending action (host)
export async function clearPendingAction(roomCode: string): Promise<void> {
  if (!isFirebaseConfigured()) return;
  await remove(pendingActionRef(roomCode));
}

// Subscribe to room changes
export function subscribeToRoom(
  roomCode: string,
  callback: (room: Room | null) => void
): () => void {
  if (!isFirebaseConfigured()) {
    callback(null);
    return () => {};
  }

  const unsubscribe = onValue(roomRef(roomCode), (snapshot) => {
    if (snapshot.exists()) {
      callback(snapshot.val() as Room);
    } else {
      callback(null);
    }
  });

  return () => off(roomRef(roomCode));
}

// Subscribe to game state changes
export function subscribeToGameState(
  roomCode: string,
  callback: (state: GameState | null) => void
): () => void {
  if (!isFirebaseConfigured()) {
    callback(null);
    return () => {};
  }

  const unsubscribe = onValue(gameStateRef(roomCode), (snapshot) => {
    console.log('[FB] gameState listener fired', {
      exists: snapshot.exists(),
      currentCard: snapshot.exists() && snapshot.val()?.currentCard
        ? `${snapshot.val().currentCard.value} of ${snapshot.val().currentCard.suit}`
        : null,
    });
    if (snapshot.exists()) {
      callback(normalizeGameState(snapshot.val() as GameState));
    } else {
      callback(null);
    }
  });

  return () => off(gameStateRef(roomCode));
}

// Subscribe to pending actions (host only)
export function subscribeToPendingAction(
  roomCode: string,
  callback: (action: PendingAction | null) => void
): () => void {
  if (!isFirebaseConfigured()) {
    callback(null);
    return () => {};
  }

  const unsubscribe = onValue(pendingActionRef(roomCode), (snapshot) => {
    if (snapshot.exists()) {
      callback(snapshot.val() as PendingAction);
    } else {
      callback(null);
    }
  });

  return () => off(pendingActionRef(roomCode));
}

// End game and cleanup
export async function endGame(roomCode: string): Promise<void> {
  if (!isFirebaseConfigured()) return;
  await update(roomRef(roomCode), { status: "finished" });
}

// Delete room
export async function deleteRoom(roomCode: string): Promise<void> {
  if (!isFirebaseConfigured()) return;
  await remove(roomRef(roomCode));
}

// Get room data once
export async function getRoom(roomCode: string): Promise<Room | null> {
  if (!isFirebaseConfigured()) return null;
  const snapshot = await get(roomRef(roomCode));
  if (snapshot.exists()) {
    return snapshot.val() as Room;
  }
  return null;
}
