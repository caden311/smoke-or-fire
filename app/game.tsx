import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";
import { C, F } from "../constants/theme";
import CardBack from "../src/components/CardBack";
import CardFace from "../src/components/CardFace";
import FlippableCard from "../src/components/FlippableCard";
import GameHeader from "../src/components/GameHeader";
import { assignTo } from "../src/components/GiveSheet";
import SuitIcon from "../src/components/SuitIcon";
import { Body, Button, Display, Screen } from "../src/components/ui";
import { useMultiplayer } from "../src/context/MultiplayerContext";
import { FLIP_MS } from "../src/hooks/useCardAnimation";
import { useGameActions } from "../src/hooks/useGameActions";
import { useGameState } from "../src/hooks/useGameState";
import { usePhaseRoute } from "../src/hooks/usePhaseRoute";
import { fitDisplay, useScreen } from "../src/hooks/useScreen";
import { Card, GameState, Guess, Player, RoundType, Suit, TurnResult } from "../src/types";
import { getCardNumericValue } from "../src/utils/deck";
import { errorHaptic, mediumHaptic, successHaptic } from "../src/utils/haptics";

interface Choice {
  guess: Guess;
  word: string;
  hint: string;
  bg: string;
  fg: string;
  suit?: Suit;
}

const smoke = { bg: C.smoke, fg: C.bone };
const pale = { bg: C.pale, fg: C.ink };

const CHOICES: Record<RoundType, Choice[]> = {
  smoke_or_fire: [
    { guess: "smoke", word: "Smoke", hint: "Black card", ...smoke },
    { guess: "fire", word: "Fire", hint: "Red card", bg: C.fire, fg: C.ink },
  ],
  higher_or_lower: [
    { guess: "lower", word: "Lower", hint: "A tie counts", ...smoke },
    { guess: "higher", word: "Higher", hint: "A tie counts", ...pale },
  ],
  inside_or_outside: [
    { guess: "inside", word: "Inside", hint: "A tie counts", ...smoke },
    { guess: "outside", word: "Outside", hint: "A tie counts", ...pale },
  ],
  guess_the_suit: [
    { guess: "spades", word: "Spade", hint: "Smoke", suit: "spades", ...smoke },
    { guess: "hearts", word: "Heart", hint: "Fire", suit: "hearts", bg: C.fire, fg: C.ink },
    { guess: "clubs", word: "Club", hint: "Smoke", suit: "clubs", bg: C.smokeLight, fg: C.bone },
    { guess: "diamonds", word: "Diamond", hint: "Fire", suit: "diamonds", bg: C.fireLight, fg: C.ink },
  ],
};

const QUESTIONS: Record<RoundType, string> = {
  smoke_or_fire: "What color is the next card?",
  higher_or_lower: "Next card against yours?",
  inside_or_outside: "Next card between yours, or not?",
  guess_the_suit: "Last one. What suit?",
};

/** If the host never answers a guest's call, give the buttons back so they can try again. */
const CALL_TIMEOUT_MS = 6000;

export default function GameScreen() {
  const { state, isLoading, isMyTurn, currentPlayer } = useGameState();
  const { isMultiplayer } = useMultiplayer();
  const { dispatch } = useGameActions();
  const reducedMotion = useReducedMotion();
  usePhaseRoute("/game", state, isLoading);

  const turnKey = state ? `${state.roundNumber}-${currentPlayer?.id}` : "";
  const card = state?.currentCard ?? null;
  const [pending, setPending] = useState<{ turn: string; guess: Guess } | null>(null);
  const [shownTurn, setShownTurn] = useState<string | null>(null);

  // The answer waits for the card to finish turning over.
  useEffect(() => {
    if (!card) {
      setShownTurn(null);
      return;
    }
    const timer = setTimeout(() => setShownTurn(turnKey), reducedMotion ? 0 : FLIP_MS + 40);
    return () => clearTimeout(timer);
  }, [card?.suit, card?.value, turnKey, reducedMotion]);

  useEffect(() => {
    if (!pending || card) return;
    const timer = setTimeout(() => setPending(null), CALL_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [pending, card]);

  const shown = !!card && shownTurn === turnKey;
  const lastResult = state?.turnResults[state.turnResults.length - 1] ?? null;

  useEffect(() => {
    if (!shown || !lastResult) return;
    if (lastResult.correct) successHaptic();
    else errorHaptic();
  }, [shown]);

  if (isLoading || !state) return <Waiting text="Dealing" />;
  if (state.phase === "round-complete") return <Waiting text="Waiting for the host" />;
  if (state.phase !== "playing" || !currentPlayer) return <Screen>{null}</Screen>;

  const choices = CHOICES[state.roundType];
  const calledGuess = state.currentGuess ?? (pending?.turn === turnKey ? pending.guess : null);
  const called = choices.find((c) => c.guess === calledGuess);

  if (called) {
    return (
      <Reveal
        state={state}
        player={currentPlayer}
        called={called}
        card={card}
        result={shown ? lastResult : null}
        canAct={isMyTurn}
        onNext={() => dispatch({ type: "NEXT_TURN" })}
        onGive={(to, amount) =>
          dispatch({
            type: "ASSIGN_DRINKS",
            assignments: [assignTo(currentPlayer, to, amount, state.roundNumber)],
            advanceTurn: true,
          })
        }
      />
    );
  }

  return (
    <Call
      state={state}
      player={currentPlayer}
      choices={choices}
      canAct={isMyTurn}
      online={isMultiplayer}
      onCall={(guess) => {
        mediumHaptic();
        setPending({ turn: turnKey, guess });
        dispatch({ type: "MAKE_GUESS", guess });
      }}
    />
  );
}

function Waiting({ text }: { text: string }) {
  const { s, width, pad } = useScreen();
  return (
    <Screen style={{ justifyContent: "center", padding: pad }}>
      <Display size={fitDisplay(text, s(56), width - pad * 2)}>{text}</Display>
    </Screen>
  );
}

/** The table splits into the possible answers, and the whole side is the button. */
function Call({
  state,
  player,
  choices,
  canAct,
  online,
  onCall,
}: {
  state: GameState;
  player: Player;
  choices: Choice[];
  canAct: boolean;
  online: boolean;
  onCall: (guess: Guess) => void;
}) {
  const { width, s, top, bottom, pad } = useScreen();
  const hand = state.playerCards[state.currentPlayerIndex] ?? [];
  const held: Card[] =
    state.roundType === "higher_or_lower"
      ? hand.slice(-1)
      : state.roundType === "inside_or_outside"
        ? hand.slice(0, 2).sort((a, b) => getCardNumericValue(a.value) - getCardNumericValue(b.value))
        : [];

  // Online, nobody else saw who the last drink went to.
  const lastTurn = state.allResults[state.allResults.length - 1];
  const gift = state.pendingDrinkAssignments[state.pendingDrinkAssignments.length - 1];
  const news =
    online && gift && lastTurn?.correct && gift.fromPlayerId === lastTurn.player.id
      ? `${gift.fromPlayerName} gave ${gift.toPlayerName} ${gift.amount}.`
      : null;

  const rows = choices.length > 2 ? [choices.slice(0, 2), choices.slice(2)] : [choices];
  const wordSize = Math.min(s(62), ...choices.map((c) => fitDisplay(c.word, s(62), width / 2 - 16)));

  return (
    <Screen>
      <StatusBar style="light" />
      <View style={{ paddingTop: top, paddingHorizontal: pad, paddingBottom: s(18) }}>
        <GameHeader label={`Round ${state.roundNumber} of 4`} state={state} />
        <Animated.View key={player.id} entering={FadeIn.duration(300)}>
          <Display heading size={fitDisplay(player.name, s(68), width - pad * 2)}>
            {player.name}
          </Display>
        </Animated.View>
        <Body size={19}>{canAct ? QUESTIONS[state.roundType] : `Waiting for ${player.name} to call it`}</Body>
        {news && <Body color={C.give}>{news}</Body>}
      </View>

      <View style={{ flex: 1 }}>
        {rows.map((row, i) => (
          <View key={i} style={styles.row}>
            {row.map((c) => (
              <Pressable
                key={c.guess}
                accessibilityRole="button"
                accessibilityLabel={`${c.word}, ${c.hint}`}
                accessibilityState={{ disabled: !canAct }}
                disabled={!canAct}
                onPress={() => onCall(c.guess)}
                style={({ pressed }) => [
                  styles.choice,
                  c.suit
                    ? { justifyContent: "center" }
                    : { justifyContent: "flex-end", paddingBottom: bottom + s(12) },
                  { backgroundColor: c.bg },
                  pressed && { opacity: 0.8 },
                ]}
              >
                {c.suit && <SuitIcon suit={c.suit} size={s(92)} color={c.fg} />}
                <Display size={c.suit ? s(34) : wordSize} color={c.fg}>
                  {c.word}
                </Display>
                <Body size={16} color={c.fg}>
                  {c.hint}
                </Body>
              </Pressable>
            ))}
          </View>
        ))}
        <View style={[styles.cards, { top: s(28), gap: s(30) }]} pointerEvents="none">
          {state.roundType === "smoke_or_fire" && <CardBack width={s(198)} height={s(284)} />}
          {held.map((card, i) => (
            <CardFace key={i} card={card} width={s(144)} height={s(206)} />
          ))}
        </View>
      </View>
    </Screen>
  );
}

function headline(result: TurnResult, dares: boolean) {
  const n = result.drinks;
  if (n === 0) return result.correct ? "Right" : "Wrong";
  if (!dares) return `${result.correct ? "Give" : "Drink"} ${n}`;
  const word = result.correct ? "Dare" : "Truth";
  return n === 1 ? word : `${n} ${word}s`;
}

/** Fills with the color they called while the card turns, then with yellow (give) or blue (take). */
function Reveal({
  state,
  player,
  called,
  card,
  result,
  canAct,
  onNext,
  onGive,
}: {
  state: GameState;
  player: Player;
  called: Choice;
  card: Card | null;
  /** Null until the card has turned over. */
  result: TurnResult | null;
  canAct: boolean;
  onNext: () => void;
  onGive: (to: Player, amount: number) => void;
}) {
  const { width, height, s, fs, top, bottom, pad } = useScreen();
  const dares = state.settings.gameMode === "challenge";
  const others = state.players.filter((p) => p.id !== player.id);
  const nextPlayer = state.players[state.currentPlayerIndex + 1];

  // Both answers reserve the same space, so the card's position never gives the result away.
  const longNames = others.some((p) => p.name.length > 9);
  const columns = Math.min(others.length, longNames || others.length === 4 ? 2 : 3);
  const gap = 8;
  const buttonHeight = Math.max(48, s(64));
  const buttonRows = Math.ceil(others.length / columns);
  const actionsHeight = buttonRows * buttonHeight + (buttonRows - 1) * gap;
  const headlineSize = s(84);
  const zone =
    height - top - 44 - Math.round(fs(19) * 1.3) - headlineSize * 1.05 - Math.round(fs(17) * 1.3) - s(24) - actionsHeight - bottom;
  const cardHeight = Math.max(110, Math.min(s(284), zone - s(24)));
  const cardWidth = Math.round(cardHeight * (198 / 284));

  const fg = result ? C.ink : called.fg;
  const said = called.suit ?? called.word.toLowerCase();
  const giving = !!result?.correct && result.drinks > 0;
  const note = !result
    ? " "
    : !canAct
      ? giving
        ? `${player.name} is choosing who gets it.`
        : `${player.name} plays on when ready.`
      : giving
        ? "Who gets it?"
        : result.correct || result.drinks === 0
          ? "On to the next."
          : dares
            ? "Answer, then pass it on."
            : "Drink up, then pass it on.";
  const nextLabel = nextPlayer
    ? `Done. Pass to ${nextPlayer.name}`
    : state.roundNumber < 4
      ? `Done. On to round ${state.roundNumber + 1}`
      : "Done. Build the pyramid";

  return (
    <Screen color={called.bg}>
      <StatusBar style={fg === C.ink ? "dark" : "light"} />
      {result && (
        <Animated.View
          entering={FadeIn.duration(180)}
          style={[StyleSheet.absoluteFill, { backgroundColor: result.correct ? C.give : C.take }]}
        />
      )}
      <View style={{ flex: 1, paddingTop: top, paddingBottom: bottom, paddingHorizontal: pad }}>
        <GameHeader label={`Round ${state.roundNumber} of 4`} state={state} color={fg} hideCards={!result} />
        <View style={styles.cardZone}>
          <View style={{ transform: [{ rotate: "-3deg" }] }}>
            <FlippableCard card={card} flipped={!!card} width={cardWidth} height={cardHeight} />
          </View>
        </View>
        <View accessibilityLiveRegion="polite">
          <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: fs(19), lineHeight: Math.round(fs(19) * 1.3), color: fg }}>
            {player.name} called {said}.{result ? (result.correct ? " Right." : " Wrong.") : ""}
          </Text>
          <Display heading size={headlineSize} color={fg}>
            {result ? headline(result, dares) : " "}
          </Display>
          <Body color={fg} style={{ marginTop: s(12), marginBottom: s(8) }}>
            {note}
          </Body>
        </View>
        <View style={{ height: actionsHeight, justifyContent: "flex-end" }}>
          {result && canAct && !giving && <Button kind="ink" title={nextLabel} onPress={onNext} />}
          {result && canAct && giving && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap }}>
              {others.map((p) => (
                <Button
                  key={p.id}
                  kind="ink"
                  title={p.name}
                  onPress={() => onGive(p, result.drinks)}
                  style={{ flexGrow: 1, width: Math.floor((width - pad * 2 - gap * (columns - 1)) / columns) - 1 }}
                />
              ))}
            </View>
          )}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: "row" },
  choice: { flex: 1, alignItems: "center", paddingHorizontal: 8 },
  cards: { position: "absolute", left: 0, right: 0, flexDirection: "row", justifyContent: "center" },
  cardZone: { flex: 1, alignItems: "center", justifyContent: "center" },
});
