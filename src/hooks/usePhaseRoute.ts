import { useEffect } from "react";
import { router } from "expo-router";
import { GamePhase, GameState } from "../types";

type GameRoute = "/" | "/game" | "/pyramid" | "/pyramid-complete";

const ROUTES: Record<GamePhase, GameRoute> = {
  registration: "/",
  playing: "/game",
  "round-complete": "/game",
  pyramid: "/pyramid",
  "pyramid-complete": "/pyramid-complete",
};

export const routeFor = (phase: GamePhase): GameRoute => ROUTES[phase];

/** Keeps a game screen in step with the game: moves on when the phase does, home when it is gone. */
export function usePhaseRoute(here: GameRoute, state: GameState | null, isLoading: boolean) {
  const phase = state?.phase;
  useEffect(() => {
    if (isLoading || !phase) return;
    if (ROUTES[phase] !== here) router.replace(ROUTES[phase]);
  }, [phase, here, isLoading]);
}
