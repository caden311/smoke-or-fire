import { useCallback } from "react";
import { router } from "expo-router";
import { useGame } from "../context/GameContext";
import { useMultiplayer } from "../context/MultiplayerContext";

/** Leaves the current game, online or not. Local players keep their names for next time. */
export function useQuit() {
  const { isMultiplayer, leaveGame } = useMultiplayer();
  const { dispatch } = useGame();

  return useCallback(async () => {
    dispatch({ type: "BACK_TO_SETUP" });
    router.replace("/");
    if (isMultiplayer) {
      await leaveGame().catch((error) => console.warn("[MP] Leave failed", error));
    }
  }, [dispatch, isMultiplayer, leaveGame]);
}
