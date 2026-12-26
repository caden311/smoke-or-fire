import assert from "node:assert/strict";
import { before, test } from "node:test";
import { dealGame, gameReducer, initialState, overLimitMessage } from "../src/context/GameContext";
import { Card, GameSettings, GameState, Guess, MAX_PLAYERS, Suit, Value } from "../src/types";
import { rowCallouts, tallyNight } from "../src/utils/tally";

const SETTINGS: GameSettings = { roundDrinks: [1, 2, 3, 4], pyramidDrinks: [1, 2, 3, 4, 5], gameMode: "drink" };
const CALLS: Record<string, Guess[]> = {
  smoke_or_fire: ["smoke", "fire"],
  higher_or_lower: ["higher", "lower"],
  inside_or_outside: ["inside", "outside"],
  guess_the_suit: ["hearts", "diamonds", "clubs", "spades"],
};

/** Same shuffles every run, so a failure can be replayed from its seed. */
function seed(n: number) {
  Math.random = () => {
    n = (n + 0x6d2b79f5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];
const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
const card = (value: Value, suit: Suit): Card => ({
  value,
  suit,
  color: suit === "hearts" || suit === "diamonds" ? "red" : "black",
});

/** Settle a revealed card: hand the drink out if right, take it if wrong. */
function settle(state: GameState): GameState {
  const me = state.players[state.currentPlayerIndex];
  const result = state.turnResults[state.turnResults.length - 1];
  if (!result.correct || state.players.length < 2) return gameReducer(state, { type: "NEXT_TURN" });
  const to = pick(state.players.filter((p) => p.id !== me.id));
  return gameReducer(state, {
    type: "ASSIGN_DRINKS",
    advanceTurn: true,
    assignments: [
      {
        id: `${me.id}-${state.roundNumber}`,
        fromPlayerId: me.id,
        fromPlayerName: me.name,
        toPlayerId: to.id,
        toPlayerName: to.name,
        amount: result.drinks,
        timestamp: 1,
        roundNumber: state.roundNumber,
      },
    ],
  });
}

function playPyramid(state: GameState): GameState {
  for (let row = 0; row < 5; row++) state = gameReducer(state, { type: "REVEAL_PYRAMID_ROW" });
  return gameReducer(state, { type: "COMPLETE_PYRAMID" });
}

before(() => {
  console.log = () => {};
});

test("every table size plays through to the end with a full, unique deck", () => {
  for (let game = 0; game < 300; game++) {
    seed(game);
    const n = 2 + (game % (MAX_PLAYERS - 1));
    let state = dealGame(people(n), SETTINGS);
    let turns = 0;
    while (state.phase === "playing") {
      assert.ok(turns < n * 4, `seed ${game}: too many turns`);
      assert.equal(state.playerCards[state.currentPlayerIndex].length, state.roundNumber - 1, `seed ${game}`);
      state = settle(gameReducer(state, { type: "MAKE_GUESS", guess: pick(CALLS[state.roundType]) }));
      turns++;
    }
    assert.equal(turns, n * 4, `seed ${game}`);
    const cards = [...state.pyramidCards, ...state.deck, ...state.playerCards.flat()];
    assert.equal(new Set(cards.map((c) => c.value + c.suit)).size, 52, `seed ${game}`);
    state = playPyramid(state);
    assert.equal(state.phase, "pyramid-complete", `seed ${game}`);
  }
});

test("the final score counts the rounds, the pyramid and drinks handed to you", () => {
  for (let game = 0; game < 100; game++) {
    seed(game);
    let state = dealGame(people(4), SETTINGS);
    while (state.phase === "playing") {
      state = settle(gameReducer(state, { type: "MAKE_GUESS", guess: pick(CALLS[state.roundType]) }));
    }
    state = playPyramid(state);
    const rounds = state.allResults.reduce((sum, r) => sum + r.drinks, 0);
    const taken = state.pyramidResults
      .filter((r) => r.action === "take")
      .flatMap((r) => r.matches)
      .reduce((sum, m) => sum + m.drinks, 0);
    assert.equal(state.allResults.length, 16);
    // Every round drink lands on someone: the caller if wrong, whoever they picked if right.
    assert.equal(tallyNight(state).reduce((sum, t) => sum + t.took, 0), rounds + taken, `seed ${game}`);
  }
});

test("someone leaving at any moment never stalls the game", () => {
  for (let game = 0; game < 300; game++) {
    seed(game);
    let state = dealGame(people(2 + (game % 9)), SETTINGS);
    for (let step = 0; state.phase === "playing"; step++) {
      assert.ok(step < 200, `seed ${game}: stuck`);
      if (Math.random() < 0.05) {
        state = gameReducer(state, { type: "DROP_PLAYER", id: pick(state.players).id });
        assert.equal(state.playerCards.length, state.players.length, `seed ${game}`);
        continue;
      }
      assert.ok(state.players[state.currentPlayerIndex], `seed ${game}: nobody's turn`);
      state = state.currentCard
        ? settle(state)
        : gameReducer(state, { type: "MAKE_GUESS", guess: pick(CALLS[state.roundType]) });
    }
    if (state.phase === "pyramid") state = playPyramid(state);
    assert.equal(state.phase, "pyramid-complete", `seed ${game}`);
  }
});

/** One player holding `hand`, about to be dealt `next`. */
function called(hand: Card[], next: Card, guess: Guess): boolean {
  const dealt = dealGame(people(2), SETTINGS);
  const types = ["smoke_or_fire", "higher_or_lower", "inside_or_outside", "guess_the_suit"] as const;
  const state = gameReducer(
    {
      ...dealt,
      deck: [next, ...dealt.deck],
      playerCards: [hand, []],
      roundNumber: hand.length + 1,
      roundType: types[hand.length],
    },
    { type: "MAKE_GUESS", guess },
  );
  return state.turnResults[0].correct;
}

// public/rules.html tells players these. Change both together.
test("the rules match what the rules page says", () => {
  const nine = card("9", "clubs");
  assert.ok(called([], card("2", "hearts"), "fire") && !called([], card("2", "hearts"), "smoke"), "fire is red");
  assert.ok(called([nine], card("A", "hearts"), "higher"), "aces are high");
  for (const guess of ["higher", "lower"] as const) assert.ok(called([nine], card("9", "hearts"), guess), "ties win");
  const hand = [card("4", "hearts"), card("J", "spades")];
  assert.ok(called(hand, nine, "inside") && !called(hand, nine, "outside"));
  assert.ok(called(hand, card("K", "clubs"), "outside") && !called(hand, card("K", "clubs"), "inside"));
  for (const guess of ["inside", "outside"] as const) assert.ok(called(hand, card("J", "clubs"), guess), "ends win");
  const pair = [nine, card("9", "hearts")];
  for (const value of ["2", "9", "A"] as const) assert.ok(called(pair, card(value, "spades"), "outside"), "pair");
});

test("holding two of a pyramid card counts twice", () => {
  const dealt = dealGame(people(2), SETTINGS);
  const state = gameReducer(
    {
      ...dealt,
      phase: "pyramid",
      playerCards: [[card("9", "clubs"), card("9", "hearts")], [card("2", "clubs")]],
      pyramidCards: [card("9", "spades"), ...dealt.deck.filter((c) => c.value === "K" || c.value === "Q")],
      pyramidRevealed: Array(9).fill(false),
      pyramidCurrentRow: 0,
    },
    { type: "REVEAL_PYRAMID_ROW" },
  );
  assert.deepEqual(rowCallouts(state, 0).map((c) => [c.player.id, c.amount]), [["p0", 2]]);
});

test("a second tap changes nothing", () => {
  seed(1);
  const dealt = dealGame(people(3), SETTINGS);
  assert.equal(gameReducer(dealt, { type: "NEXT_TURN" }), dealt, "no skipping before a card");
  const guessed = gameReducer(dealt, { type: "MAKE_GUESS", guess: "fire" });
  assert.equal(gameReducer(guessed, { type: "MAKE_GUESS", guess: "smoke" }), guessed, "no second guess");
});

test("tables stop at the limit, and names survive going back to setup", () => {
  let state = initialState;
  for (let i = 0; i < MAX_PLAYERS + 3; i++) state = gameReducer(state, { type: "ADD_PLAYER", name: `P${i}` });
  assert.equal(state.players.length, MAX_PLAYERS);
  state = gameReducer(state, { type: "START_GAME", settings: SETTINGS });
  assert.equal(gameReducer(state, { type: "BACK_TO_SETUP" }).players.length, MAX_PLAYERS);
});

test("one deck never deals more than the limit", () => {
  assert.throws(() => dealGame(people(MAX_PLAYERS + 1), SETTINGS), /most one deck can deal/);
  // An online room can get past the join check (two joins at once, old builds).
  const crowded: GameState = { ...initialState, players: people(MAX_PLAYERS + 1) };
  assert.equal(gameReducer(crowded, { type: "START_GAME", settings: SETTINGS }), crowded);
});

test("a full table of the limit gets a whole pyramid and finishes", () => {
  for (let game = 0; game < 50; game++) {
    seed(1000 + game);
    let state = dealGame(people(MAX_PLAYERS), SETTINGS);
    while (state.phase === "playing") {
      state = settle(gameReducer(state, { type: "MAKE_GUESS", guess: pick(CALLS[state.roundType]) }));
    }
    assert.equal(state.phase, "pyramid", `seed ${game}`);
    assert.equal(state.pyramidCards.length, 9, `seed ${game}`);
    assert.ok(state.pyramidCards.every(Boolean), `seed ${game}`);
    assert.equal(playPyramid(state).phase, "pyramid-complete", `seed ${game}`);
  }
});

test("a room over the limit is told how many have to leave", () => {
  assert.equal(overLimitMessage(MAX_PLAYERS), null);
  assert.equal(overLimitMessage(2), null);
  assert.equal(overLimitMessage(MAX_PLAYERS + 1), `${MAX_PLAYERS} is the most one deck can deal. 1 has to leave.`);
  assert.equal(overLimitMessage(MAX_PLAYERS + 3), `${MAX_PLAYERS} is the most one deck can deal. 3 have to leave.`);
});
