import React, { createContext, useContext, useReducer } from "react";
import { GameState, GameAction, GameSettings, Player, TurnResult, PyramidMatch, PyramidRevealResult, PyramidPendingAssigner, DEFAULT_GAME_SETTINGS, MAX_PLAYERS } from "../types";
import { createDeck, shuffleDeck, drawCard, getCardNumericValue } from "../utils/deck";

export const PYRAMID_ROWS = [[0], [1, 2], [3, 4, 5], [6, 7], [8]];
export const PYRAMID_ROW_ACTIONS: ("give" | "take")[] = ["give", "take", "give", "take", "give"];

export const initialState: GameState = {
  players: [],
  deck: [],
  currentPlayerIndex: 0,
  roundNumber: 1,
  phase: "registration",
  turnResults: [],
  allResults: [],
  currentCard: null,
  currentGuess: null,
  roundType: "smoke_or_fire",
  playerCards: [],
  pyramidCards: [],
  pyramidRevealed: [],
  pyramidCurrentRow: 0,
  pyramidResults: [],
  pendingDrinkAssignments: [],
  pyramidPendingAssigners: [],
  settings: DEFAULT_GAME_SETTINGS,
};

let nextPlayerId = 0;

/** A freshly dealt game. Used for the first game and for "same crew, new deck". */
export function dealGame(players: Player[], settings: GameSettings): GameState {
  // 4 cards each plus 9 for the pyramid: 52 cards cover 10 players (issue #7).
  if (players.length > MAX_PLAYERS) throw new Error(`${MAX_PLAYERS} is the most one deck can deal, got ${players.length}`);
  return {
    ...initialState,
    players,
    deck: shuffleDeck(createDeck()),
    phase: "playing",
    playerCards: players.map(() => []),
    settings,
  };
}

/** What a room over the limit is told, or null when one deck can deal it. */
export function overLimitMessage(playerCount: number): string | null {
  const extra = playerCount - MAX_PLAYERS;
  if (extra <= 0) return null;
  return `${MAX_PLAYERS} is the most one deck can deal. ${extra} ${extra === 1 ? "has" : "have"} to leave.`;
}

const ROUND_TYPES: GameState["roundType"][] = [
  "smoke_or_fire",
  "higher_or_lower",
  "inside_or_outside",
  "guess_the_suit",
];

/** Moves play to the given seat, rolling over into the next round or the pyramid. */
function goToSeat(state: GameState, seat: number): GameState {
  const cleared = { ...state, currentCard: null, currentGuess: null };
  if (seat < state.players.length) return { ...cleared, currentPlayerIndex: seat };

  if (state.roundNumber < ROUND_TYPES.length) {
    return {
      ...cleared,
      currentPlayerIndex: 0,
      roundNumber: state.roundNumber + 1,
      roundType: ROUND_TYPES[state.roundNumber],
      turnResults: [],
    };
  }

  return {
    ...cleared,
    currentPlayerIndex: 0,
    turnResults: [],
    deck: state.deck.slice(9),
    pyramidCards: state.deck.slice(0, 9),
    pyramidRevealed: new Array(9).fill(false),
    pyramidCurrentRow: 0,
    pyramidResults: [],
    phase: "pyramid",
  };
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case "ADD_PLAYER": {
      const trimmed = action.name.trim();
      if (!trimmed || state.players.length >= MAX_PLAYERS) return state;
      const duplicate = state.players.some(
        (p) => p.name.toLowerCase() === trimmed.toLowerCase()
      );
      if (duplicate) return state;
      const newPlayer = { id: String(nextPlayerId++), name: trimmed };
      return { ...state, players: [...state.players, newPlayer] };
    }

    case "REMOVE_PLAYER":
      return {
        ...state,
        players: state.players.filter((p) => p.id !== action.id),
      };

    case "START_GAME":
      if (state.players.length < 2 || state.players.length > MAX_PLAYERS) return state;
      return dealGame(state.players, action.settings ?? state.settings);

    case "MAKE_GUESS": {
      console.log('[GC] MAKE_GUESS guard check', {
        phase: state.phase,
        currentCard: state.currentCard,
        currentPlayerIndex: state.currentPlayerIndex,
        roundType: state.roundType,
        playerCardsLengths: state.playerCards?.map(cards => cards.length),
      });

      // Use loose equality (!=) to catch both null AND undefined from Firebase
      if (state.phase !== "playing" || state.currentCard != null) {
        console.log('[GC] MAKE_GUESS guard FAILED - phase or currentCard');
        return state;
      }

      // Defensive guard for playerCards in rounds that need previous cards
      if (state.roundType === "higher_or_lower" || state.roundType === "inside_or_outside") {
        const prevCards = state.playerCards?.[state.currentPlayerIndex];
        if (!prevCards || prevCards.length === 0) {
          console.error('[GC] MAKE_GUESS: playerCards missing/empty for player', state.currentPlayerIndex, 'round type', state.roundType);
          console.error('[GC] Full playerCards:', JSON.stringify(state.playerCards));
          return state;
        }
      }

      const [card, remaining] = drawCard(state.deck);

      let isCorrect: boolean;
      if (state.roundType === "inside_or_outside") {
        const prevCards = state.playerCards[state.currentPlayerIndex];
        const val0 = getCardNumericValue(prevCards[0].value);
        const val1 = getCardNumericValue(prevCards[1].value);
        const low = Math.min(val0, val1);
        const high = Math.max(val0, val1);
        const drawnVal = getCardNumericValue(card.value);
        const isInside = drawnVal >= low && drawnVal <= high;
        const isOutside = drawnVal <= low || drawnVal >= high;
        isCorrect =
          (action.guess === "inside" && isInside) ||
          (action.guess === "outside" && isOutside);
      } else if (state.roundType === "guess_the_suit") {
        isCorrect = action.guess === card.suit;
      } else if (state.roundType === "higher_or_lower") {
        const prevCards = state.playerCards[state.currentPlayerIndex];
        const lastCard = prevCards[prevCards.length - 1];
        const drawnVal = getCardNumericValue(card.value);
        const lastVal = getCardNumericValue(lastCard.value);
        isCorrect =
          (action.guess === "higher" && drawnVal >= lastVal) ||
          (action.guess === "lower" && drawnVal <= lastVal);
      } else {
        isCorrect =
          (action.guess === "fire" && card.color === "red") ||
          (action.guess === "smoke" && card.color === "black");
      }

      const drinks = state.settings.roundDrinks[state.roundNumber - 1] ?? 1;
      const result: TurnResult = {
        player: state.players[state.currentPlayerIndex],
        guess: action.guess,
        card,
        correct: isCorrect,
        drinks,
      };

      const updatedPlayerCards = state.playerCards.map((cards, i) =>
        i === state.currentPlayerIndex ? [...cards, card] : cards
      );

      console.log('[GC] MAKE_GUESS', {
        drawnCard: `${card.value} of ${card.suit}`,
        isCorrect,
        playerIndex: state.currentPlayerIndex,
      });

      return {
        ...state,
        deck: remaining,
        currentCard: card,
        currentGuess: action.guess,
        turnResults: [...state.turnResults, result],
        allResults: [...state.allResults, result],
        playerCards: updatedPlayerCards,
      };
    }

    case "NEXT_TURN":
      // Needs a drawn card, so a double tap cannot skip the next player.
      if (state.phase !== "playing" || state.currentCard == null) return state;
      return goToSeat(state, state.currentPlayerIndex + 1);

    case "DROP_PLAYER": {
      const seat = state.players.findIndex((p) => p.id === action.id);
      if (seat === -1) return state;
      const dropped: GameState = {
        ...state,
        players: state.players.filter((_, i) => i !== seat),
        playerCards: state.playerCards.filter((_, i) => i !== seat),
        pyramidPendingAssigners: state.pyramidPendingAssigners.filter((a) => a.playerId !== action.id),
      };
      if (state.phase !== "playing" && state.phase !== "pyramid") return dropped;
      if (dropped.players.length < 2) return { ...dropped, phase: "pyramid-complete" };
      if (state.phase === "pyramid" || seat > state.currentPlayerIndex) return dropped;
      if (seat < state.currentPlayerIndex) {
        return { ...dropped, currentPlayerIndex: state.currentPlayerIndex - 1 };
      }
      // It was their turn. The next player has slid into their seat.
      return goToSeat(dropped, seat);
    }

    case "REVEAL_PYRAMID_ROW": {
      const row = state.pyramidCurrentRow;
      if (row >= PYRAMID_ROWS.length) return state;

      const currentRowIndices = PYRAMID_ROWS[row];
      const amount = state.settings.pyramidDrinks[row] ?? (row + 1);
      const rowAction = PYRAMID_ROW_ACTIONS[row];

      const newRevealed = [...state.pyramidRevealed];
      const newResults: PyramidRevealResult[] = [];

      for (const cardIndex of currentRowIndices) {
        newRevealed[cardIndex] = true;
        const revealedCard = state.pyramidCards[cardIndex];

        // Find matches across all players' cards from rounds 1-4
        const matches: PyramidMatch[] = [];
        for (let pi = 0; pi < state.players.length; pi++) {
          const cards = state.playerCards[pi] ?? [];
          const matchCount = cards.filter((c) => c.value === revealedCard.value).length;
          if (matchCount > 0) {
            matches.push({
              player: state.players[pi],
              matchCount,
              drinks: amount * matchCount,
              action: rowAction,
            });
          }
        }

        newResults.push({
          cardIndex,
          card: revealedCard,
          matches,
          row,
          action: rowAction,
          amount,
        });
      }

      const allResults = [...state.pyramidResults, ...newResults];
      const isLastRow = row === PYRAMID_ROWS.length - 1;

      // Build pending assigners list when last row is revealed
      let pyramidPendingAssigners: PyramidPendingAssigner[] = [];

      if (isLastRow) {
        // Calculate total "give" drinks per player across all pyramid results
        const playerGiveDrinks: Record<string, number> = {};
        for (const result of allResults) {
          for (const match of result.matches) {
            if (match.action === "give") {
              const playerId = match.player.id;
              playerGiveDrinks[playerId] = (playerGiveDrinks[playerId] || 0) + match.drinks;
            }
          }
        }

        // Build list of players with drinks to give (all can assign simultaneously)
        pyramidPendingAssigners = state.players
          .filter((player) => playerGiveDrinks[player.id] > 0)
          .map((player) => ({
            playerId: player.id,
            playerName: player.name,
            drinksToGive: playerGiveDrinks[player.id],
          }));

        console.log('[GC] REVEAL_PYRAMID_ROW: Built pending assigners', {
          count: pyramidPendingAssigners.length,
          assigners: pyramidPendingAssigners,
        });
      }

      return {
        ...state,
        pyramidRevealed: newRevealed,
        pyramidResults: allResults,
        pyramidCurrentRow: row + 1,
        pyramidPendingAssigners,
      };
    }

    case "ASSIGN_DRINKS": {
      let newState: GameState = {
        ...state,
        pendingDrinkAssignments: [...state.pendingDrinkAssignments, ...action.assignments],
      };

      // Assign and advance in one action, so a guest's second action cannot overwrite the first
      if (action.advanceTurn) {
        if (state.phase !== "playing" || state.currentCard == null) return state;
        newState = goToSeat(newState, state.currentPlayerIndex + 1);
      }

      // Remove completed player from pending assigners (parallel assignment)
      if (action.completePyramidAssignment) {
        newState = {
          ...newState,
          pyramidPendingAssigners: state.pyramidPendingAssigners.filter(
            (a) => a.playerId !== action.completePyramidAssignment
          ),
        };
        console.log('[GC] ASSIGN_DRINKS: Removed player from pending assigners', {
          removedPlayerId: action.completePyramidAssignment,
          remainingCount: newState.pyramidPendingAssigners.length,
        });
      }

      return newState;
    }

    case "COMPLETE_PYRAMID":
      return { ...state, phase: "pyramid-complete" };

    case "BACK_TO_SETUP":
      return { ...initialState, players: state.players, settings: state.settings };

    case "RESET":
      nextPlayerId = 0;
      return { ...initialState };

    case "SYNC_STATE":
      return { ...action.state };

    case "SET_SETTINGS":
      return { ...state, settings: action.settings };

    default:
      return state;
  }
}

interface GameContextValue {
  state: GameState;
  dispatch: React.Dispatch<GameAction>;
}

const GameContext = createContext<GameContextValue | null>(null);

export function GameProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(gameReducer, initialState);
  return (
    <GameContext.Provider value={{ state, dispatch }}>
      {children}
    </GameContext.Provider>
  );
}

export function useGame(): GameContextValue {
  const context = useContext(GameContext);
  if (!context) {
    throw new Error("useGame must be used within a GameProvider");
  }
  return context;
}
