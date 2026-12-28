import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";
import { GameState, GameAction, Player } from "../types";
import { gameReducer, initialState } from "./GameContext";
import { useMultiplayer } from "./MultiplayerContext";
import {
  subscribeToGameState,
  subscribeToPendingAction,
  updateGameState,
  submitAction,
  clearPendingAction,
  PendingAction,
} from "../services/multiplayer";
import { remove, ref, getDb } from "../services/firebase";
import { goneTooLong, isSeated, markAway } from "../utils/presence";

interface RemoteGameContextValue {
  // State from Firebase subscription
  state: GameState | null;
  isLoading: boolean;
  error: string | null;

  // Actions
  dispatchRemote: (action: GameAction) => Promise<void>;

  // Computed helpers
  isMyTurn: boolean;
  currentPlayer: Player | null;
}

const RemoteGameContext = createContext<RemoteGameContextValue | null>(null);

export function RemoteGameProvider({ children }: { children: React.ReactNode }) {
  const { isMultiplayer, isHost, roomCode, playerId, room } = useMultiplayer();

  const [state, setState] = useState<GameState | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Track last processed action to prevent duplicate processing
  const lastProcessedActionRef = useRef<number | null>(null);

  // Refs for unsubscribe functions
  const unsubscribeGameStateRef = useRef<(() => void) | null>(null);
  const unsubscribePendingActionRef = useRef<(() => void) | null>(null);

  // Subscribe to game state from Firebase
  useEffect(() => {
    if (!isMultiplayer || !roomCode) {
      setState(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);

    console.log('[RGC] Subscribing to gameState', { roomCode, isHost });

    unsubscribeGameStateRef.current = subscribeToGameState(roomCode, (gameState) => {
      console.log('[RGC] Game state received', {
        hasState: !!gameState,
        phase: gameState?.phase,
        currentCard: gameState?.currentCard ? `${gameState.currentCard.value} of ${gameState.currentCard.suit}` : null,
        playerCardsLengths: gameState?.playerCards?.map(cards => cards.length),
        roundNumber: gameState?.roundNumber,
      });

      setState(gameState);
      setIsLoading(false);
    });

    return () => {
      console.log('[RGC] Unsubscribing from gameState');
      unsubscribeGameStateRef.current?.();
      unsubscribeGameStateRef.current = null;
    };
  }, [isMultiplayer, roomCode, isHost]);

  // Host: Subscribe to pending actions and process them
  useEffect(() => {
    if (!isMultiplayer || !isHost || !roomCode) {
      return;
    }

    console.log('[RGC] Host subscribing to pendingAction', { roomCode });

    unsubscribePendingActionRef.current = subscribeToPendingAction(roomCode, async (pendingAction) => {
      if (!pendingAction) return;

      // Prevent processing the same action twice
      if (lastProcessedActionRef.current === pendingAction.timestamp) {
        console.log('[RGC] Skipping duplicate pending action');
        return;
      }
      lastProcessedActionRef.current = pendingAction.timestamp;

      console.log('[RGC] Host processing pending action', pendingAction.action);

      // Get current state from Firebase (source of truth)
      // We use our local state cache since it's subscribed to Firebase
      const currentState = state;
      if (!currentState) {
        console.error('[RGC] Cannot process action - no current state');
        await clearPendingAction(roomCode);
        return;
      }

      // Run the reducer to get new state
      const newState = gameReducer(currentState, pendingAction.action);

      // Write new state to Firebase
      await updateGameState(roomCode, newState);

      // Clear the pending action
      await clearPendingAction(roomCode);
    });

    return () => {
      console.log('[RGC] Host unsubscribing from pendingAction');
      unsubscribePendingActionRef.current?.();
      unsubscribePendingActionRef.current = null;
    };
  }, [isMultiplayer, isHost, roomCode, state]);

  // Host: when someone leaves mid-game, take them out so the table is not stuck on their turn
  useEffect(() => {
    if (!isHost || !roomCode || !state || room?.status !== "playing") return;
    if (state.phase !== "playing" && state.phase !== "pyramid") return;
    const gone = state.players.find((p) => !isSeated(room.players?.[p.id]));
    if (!gone) return;
    console.log('[RGC] Player left, dropping them', { id: gone.id });
    updateGameState(roomCode, gameReducer(state, { type: "DROP_PLAYER", id: gone.id }));
  }, [isHost, roomCode, room, state]);

  // Host: take a seat away from anyone gone past their grace period (longer for a phone that went to
  // the background first), in the lobby or mid-game.
  // The effect above then drops them from the game just as if they had tapped Quit.
  const roomLatest = useRef(room);
  roomLatest.current = room;
  useEffect(() => {
    if (!isHost || !roomCode) return;
    let awaySince: Record<string, number> = {};
    const removing = new Set<string>();
    const timer = setInterval(() => {
      const players = roomLatest.current?.players;
      const ids = Object.keys(players ?? {}).filter((id) => id !== playerId);
      const now = Date.now();
      awaySince = markAway(awaySince, players, ids, now);
      for (const id of goneTooLong(ids, awaySince, now, players)) {
        if (removing.has(id)) continue;
        removing.add(id);
        console.log('[RGC] Player gone too long, removing their seat', { id });
        remove(ref(getDb(), `rooms/${roomCode}/players/${id}`))
          .catch((error) => console.warn('[RGC] Could not remove a gone player', error))
          .finally(() => removing.delete(id));
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [isHost, roomCode, playerId]);

  // Unified dispatch function
  const dispatchRemote = useCallback(async (action: GameAction) => {
    if (!roomCode) {
      console.error('[RGC] Cannot dispatch - no room code');
      return;
    }

    console.log('[RGC] dispatchRemote', { action: action.type, isHost });

    if (isHost) {
      // Host: Run reducer locally and write to Firebase
      const currentState = state;
      if (!currentState) {
        console.error('[RGC] Cannot dispatch - no current state');
        return;
      }

      const newState = gameReducer(currentState, action);
      await updateGameState(roomCode, newState);
    } else {
      // Non-host: Send action as intent for host to process
      await submitAction(roomCode, playerId, action);
    }
  }, [isHost, roomCode, playerId, state]);

  // Compute isMyTurn
  const isMyTurn = state
    ? state.players[state.currentPlayerIndex]?.id === playerId
    : false;

  // Compute currentPlayer
  const currentPlayer = state
    ? state.players[state.currentPlayerIndex] ?? null
    : null;

  const value: RemoteGameContextValue = {
    state,
    isLoading,
    error,
    dispatchRemote,
    isMyTurn,
    currentPlayer,
  };

  return (
    <RemoteGameContext.Provider value={value}>
      {children}
    </RemoteGameContext.Provider>
  );
}

export function useRemoteGame(): RemoteGameContextValue {
  const context = useContext(RemoteGameContext);
  if (!context) {
    throw new Error("useRemoteGame must be used within a RemoteGameProvider");
  }
  return context;
}
