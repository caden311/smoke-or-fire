import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { isFirebaseConfigured, loadRemoteConfig } from "../services/firebase";
import { ConfigTimeoutError } from "../services/remoteConfig";
import {
  Room,
  RoomPlayer,
  createRoom,
  joinRoom,
  leaveRoom,
  deleteRoom,
  getRoom,
  startGame as startGameService,
  reportHidden,
  subscribeToRoom,
  watchPresence,
} from "../services/multiplayer";
import { GameState } from "../types";
import {
  goneTooLong,
  isSeated,
  markAway,
  parseSavedRoom,
  SavedRoom,
  seatedPlayers,
  shouldRestore,
} from "../utils/presence";

const PLAYER_ID_KEY = "@smoke_or_fire_player_id";
/** The room this phone is in, so a reload can take its seat back. */
const ROOM_KEY = "@smoke_or_fire_room";

/** Why this phone was sent home from an online room. */
export type ClosedReason = "host-left" | "dropped";

const saveRoomCode = (code: string | null) =>
  (code
    ? AsyncStorage.setItem(ROOM_KEY, JSON.stringify({ code, savedAt: Date.now() } satisfies SavedRoom))
    : AsyncStorage.removeItem(ROOM_KEY)
  ).catch((error) =>
    console.warn("[MP] Could not save the room code", error),
  );

function generatePlayerId(): string {
  return "player_" + Math.random().toString(36).substring(2, 15);
}

/** Made only when someone starts or joins a room, then kept by this device. */
async function getOrCreatePlayerId(): Promise<string> {
  try {
    let id = await AsyncStorage.getItem(PLAYER_ID_KEY);
    if (!id) {
      id = generatePlayerId();
      await AsyncStorage.setItem(PLAYER_ID_KEY, id);
    }
    return id;
  } catch {
    return generatePlayerId();
  }
}

/** Whether online rooms are switched on. "unknown" until checkMultiplayer() runs. */
export type MultiplayerStatus = "unknown" | "checking" | "on" | "off";

interface MultiplayerContextValue {
  // Connection state
  isMultiplayer: boolean;
  multiplayerStatus: MultiplayerStatus;
  /** Reads the remote switch. Only online play calls it, so one-phone visits never reach Firebase. */
  checkMultiplayer: () => void;
  roomCode: string | null;
  playerId: string;
  isHost: boolean;

  /** Why the room went away while we were in it: the host left, or we were gone too long. */
  closedReason: ClosedReason | null;
  clearClosedReason: () => void;
  /** Still checking whether a saved room can be rejoined after a reload. */
  restoring: boolean;

  // Room state
  room: Room | null;
  players: RoomPlayer[];
  connectionStatus: "disconnected" | "connecting" | "connected";

  // Actions
  hostGame: (playerName: string) => Promise<string>;
  joinGame: (roomCode: string, playerName: string) => Promise<void>;
  leaveGame: () => Promise<void>;
  startMultiplayerGame: (initialState: GameState) => Promise<void>;

  // Get current player info
  getCurrentPlayer: () => RoomPlayer | null;
}

const MultiplayerContext = createContext<MultiplayerContextValue | null>(null);

export function MultiplayerProvider({ children }: { children: React.ReactNode }) {
  const [playerId, setPlayerId] = useState<string>("");
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [isHost, setIsHost] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<"disconnected" | "connecting" | "connected">("disconnected");
  const [closedReason, setClosedReason] = useState<ClosedReason | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [multiplayerStatus, setMultiplayerStatus] = useState<MultiplayerStatus>(
    isFirebaseConfigured() ? "unknown" : "off"
  );

  const unsubscribeRoomRef = useRef<(() => void) | null>(null);
  const isHostRef = useRef(false);
  isHostRef.current = isHost;

  const isMultiplayer = roomCode !== null;

  const checkMultiplayer = useCallback(() => {
    if (!isFirebaseConfigured()) return;
    setMultiplayerStatus((status) => (status === "unknown" ? "checking" : status));
    loadRemoteConfig()
      .then((config) => {
        console.log("[MP] Remote config fetched", config);
        setMultiplayerStatus(config.multiplayerEnabled ? "on" : "off");
      })
      .catch((error) => {
        // No answer means Firebase is out of reach, so rooms would not work either
        if (error instanceof ConfigTimeoutError) {
          console.warn("[MP] Remote config timed out, rooms unavailable", error);
          setMultiplayerStatus("off");
          return;
        }
        console.warn("[MP] Failed to fetch remote config, defaulting to enabled", error);
        setMultiplayerStatus("on");
      });
  }, []);

  // Cleanup subscription when leaving room
  const cleanupSubscription = useCallback(() => {
    unsubscribeRoomRef.current?.();
    unsubscribeRoomRef.current = null;
  }, []);

  /** Leaves the room on this phone only, and says why. */
  const sendHome = useCallback((reason: ClosedReason) => {
    cleanupSubscription();
    setRoom(null);
    setRoomCode(null);
    setIsHost(false);
    setClosedReason(reason);
    setConnectionStatus("disconnected");
    saveRoomCode(null);
  }, [cleanupSubscription]);

  // Subscribe to room changes
  const subscribeToRoomChanges = useCallback((code: string, myId: string) => {
    cleanupSubscription();

    setConnectionStatus("connecting");

    unsubscribeRoomRef.current = subscribeToRoom(code, (roomData) => {
      console.log('[MP] Room update', { roomCode: code, status: roomData?.status, hostId: roomData?.hostId });
      if (!roomData) {
        // A host whose room vanished without them closing it was gone long enough for the guests to close it.
        sendHome(isHostRef.current ? "dropped" : "host-left");
      } else if (!isSeated(roomData.players?.[myId])) {
        console.log('[MP] Our seat is gone, we were dropped', { roomCode: code, playerId: myId });
        sendHome("dropped");
      } else {
        setRoom(roomData);
        setConnectionStatus("connected");
        setIsHost(roomData.hostId === myId);
      }
    });
  }, [cleanupSubscription, sendHome]);

  // Reuse an id from an earlier online game, but never make one here (issue #5),
  // then after a reload take our seat back if the saved room still has it.
  // A device with no saved id never played online, so it never reaches Firebase here.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const id = await AsyncStorage.getItem(PLAYER_ID_KEY);
        if (cancelled || !id) return;
        setPlayerId((current) => current || id);
        const raw = await AsyncStorage.getItem(ROOM_KEY);
        if (!raw || !isFirebaseConfigured()) return;
        const stored = parseSavedRoom(raw);
        const code = stored?.code;
        const saved = code ? await getRoom(code) : null;
        if (cancelled) return;
        if (!code || !saved || !shouldRestore(stored, saved, id, Date.now())) {
          console.log('[MP] Saved room is old, gone, has no seat for us or nobody else is there', { code });
          saveRoomCode(null);
          return;
        }
        console.log('[MP] Restoring room after reload', { code, isHost: saved.hostId === id });
        setRoomCode(code);
        setIsHost(saved.hostId === id);
        subscribeToRoomChanges(code, id);
      } catch (error) {
        console.warn("[MP] Could not restore the saved room", error);
      } finally {
        if (!cancelled) setRestoring(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Once on mount: a later join or leave must not re-run the restore.
  }, []);

  const roomLatest = useRef(room);
  roomLatest.current = room;

  // Tell the room this phone is here while it is in one.
  useEffect(() => {
    if (!roomCode || !playerId) return;
    return watchPresence(roomCode, playerId);
  }, [roomCode, playerId]);

  // Tell the room when this phone goes to the background, so a locked phone gets the longer grace.
  // Starts once our seat shows up, which also clears a flag left by the page before a reload.
  const seated = !!playerId && isSeated(room?.players?.[playerId]);
  useEffect(() => {
    if (!roomCode || !playerId || !seated) return;
    let last: boolean | null = null;
    const report = (appState: string) => {
      const hidden = appState !== "active";
      if (hidden === last) return;
      if (!isSeated(roomLatest.current?.players?.[playerId])) return;
      last = hidden;
      console.log('[MP] App state changed, reporting', { hidden });
      reportHidden(roomCode, playerId, hidden);
    };
    report(AppState.currentState);
    const sub = AppState.addEventListener("change", report);
    return () => sub.remove();
  }, [roomCode, playerId, seated]);

  // Keep the saved room fresh while in it, so only a recent reload or app switch takes the seat back.
  useEffect(() => {
    if (!roomCode) return;
    const refresh = () => saveRoomCode(roomCode);
    const timer = setInterval(refresh, 15_000);
    const sub = AppState.addEventListener("change", refresh);
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [roomCode]);

  // Guests: a host who stays gone past the grace period ends the game. The first guest to notice closes the room.
  const hostId = !isHost && roomCode ? room?.hostId ?? null : null;
  useEffect(() => {
    if (!hostId || !roomCode) return;
    let awaySince: Record<string, number> = {};
    const timer = setInterval(() => {
      const now = Date.now();
      awaySince = markAway(awaySince, roomLatest.current?.players, [hostId], now);
      if (goneTooLong([hostId], awaySince, now, roomLatest.current?.players).length === 0) return;
      clearInterval(timer);
      console.log('[MP] Host has been gone too long, closing the room', { roomCode, hostId });
      deleteRoom(roomCode)
        .catch((error) => console.warn("[MP] Could not close the room, leaving anyway", error))
        .finally(() => sendHome("host-left"));
    }, 1000);
    return () => clearInterval(timer);
  }, [hostId, roomCode, sendHome]);

  const hostGame = useCallback(async (playerName: string): Promise<string> => {
    const id = await getOrCreatePlayerId();
    setPlayerId(id);

    const code = await createRoom(id, playerName);
    setRoomCode(code);
    setIsHost(true);
    setClosedReason(null);
    saveRoomCode(code);
    subscribeToRoomChanges(code, id);
    return code;
  }, [subscribeToRoomChanges]);

  const joinGame = useCallback(async (code: string, playerName: string): Promise<void> => {
    const id = await getOrCreatePlayerId();
    setPlayerId(id);

    const roomData = await joinRoom(code.toUpperCase(), id, playerName);
    if (!roomData) {
      throw new Error("Room not found");
    }

    setRoomCode(code.toUpperCase());
    setIsHost(roomData.hostId === id);
    setClosedReason(null);
    saveRoomCode(code.toUpperCase());
    subscribeToRoomChanges(code.toUpperCase(), id);
  }, [subscribeToRoomChanges]);

  const leaveGame = useCallback(async (): Promise<void> => {
    // Unsubscribe first, or a host closing their own room reads as "the host left"
    cleanupSubscription();
    const code = roomCode;
    setRoomCode(null);
    setRoom(null);
    setIsHost(false);
    setConnectionStatus("disconnected");
    saveRoomCode(null);
    if (code && playerId) {
      await leaveRoom(code, playerId);
    }
  }, [roomCode, playerId, cleanupSubscription]);

  const clearClosedReason = useCallback(() => setClosedReason(null), []);

  const startMultiplayerGame = useCallback(async (initialState: GameState): Promise<void> => {
    console.log('[MP] startMultiplayerGame called', { roomCode, isHost, statePhase: initialState.phase });
    if (!roomCode || !isHost) {
      throw new Error("Only host can start the game");
    }
    await startGameService(roomCode, playerId, initialState);
  }, [roomCode, isHost, playerId]);

  const getCurrentPlayer = useCallback((): RoomPlayer | null => {
    if (!room || !playerId) return null;
    return room.players[playerId] || null;
  }, [room, playerId]);

  const players = seatedPlayers(room?.players);

  const value: MultiplayerContextValue = {
    isMultiplayer,
    multiplayerStatus,
    checkMultiplayer,
    roomCode,
    playerId,
    isHost,
    closedReason,
    clearClosedReason,
    restoring,
    room,
    players,
    connectionStatus,
    hostGame,
    joinGame,
    leaveGame,
    startMultiplayerGame,
    getCurrentPlayer,
  };

  return (
    <MultiplayerContext.Provider value={value}>
      {children}
    </MultiplayerContext.Provider>
  );
}

export function useMultiplayer(): MultiplayerContextValue {
  const context = useContext(MultiplayerContext);
  if (!context) {
    throw new Error("useMultiplayer must be used within a MultiplayerProvider");
  }
  return context;
}
