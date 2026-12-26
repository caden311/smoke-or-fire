import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { isFirebaseConfigured, loadRemoteConfig } from "../services/firebase";
import { ConfigTimeoutError } from "../services/remoteConfig";
import {
  Room,
  RoomPlayer,
  createRoom,
  joinRoom,
  leaveRoom,
  startGame as startGameService,
  subscribeToRoom,
} from "../services/multiplayer";
import { GameState } from "../types";

const PLAYER_ID_KEY = "@smoke_or_fire_player_id";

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

  /** The host closed the room while we were in it. */
  roomClosed: boolean;
  clearRoomClosed: () => void;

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
  const [roomClosed, setRoomClosed] = useState(false);
  const [multiplayerStatus, setMultiplayerStatus] = useState<MultiplayerStatus>(
    isFirebaseConfigured() ? "unknown" : "off"
  );

  const unsubscribeRoomRef = useRef<(() => void) | null>(null);

  const isMultiplayer = roomCode !== null;

  // Reuse an id from an earlier online game, but never make one here (issue #5)
  useEffect(() => {
    AsyncStorage.getItem(PLAYER_ID_KEY)
      .then((id) => {
        if (id) setPlayerId((current) => current || id);
      })
      .catch(() => {});
  }, []);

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

  // Subscribe to room changes
  const subscribeToRoomChanges = useCallback((code: string, myId: string) => {
    cleanupSubscription();

    setConnectionStatus("connecting");

    unsubscribeRoomRef.current = subscribeToRoom(code, (roomData) => {
      console.log('[MP] Room update', { roomCode: code, status: roomData?.status, hostId: roomData?.hostId });
      if (roomData) {
        setRoom(roomData);
        setConnectionStatus("connected");
        setIsHost(roomData.hostId === myId);
      } else {
        // Room was deleted
        setRoom(null);
        setRoomCode(null);
        setIsHost(false);
        setRoomClosed(true);
        setConnectionStatus("disconnected");
        cleanupSubscription();
      }
    });
  }, [cleanupSubscription]);

  const hostGame = useCallback(async (playerName: string): Promise<string> => {
    const id = await getOrCreatePlayerId();
    setPlayerId(id);

    const code = await createRoom(id, playerName);
    setRoomCode(code);
    setIsHost(true);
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
    setIsHost(false);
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
    if (code && playerId) {
      await leaveRoom(code, playerId);
    }
  }, [roomCode, playerId, cleanupSubscription]);

  const clearRoomClosed = useCallback(() => setRoomClosed(false), []);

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

  const players = room ? Object.values(room.players) : [];

  const value: MultiplayerContextValue = {
    isMultiplayer,
    multiplayerStatus,
    checkMultiplayer,
    roomCode,
    playerId,
    isHost,
    roomClosed,
    clearRoomClosed,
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
