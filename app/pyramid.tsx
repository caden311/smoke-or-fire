import React, { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useReducedMotion } from "react-native-reanimated";
import { C } from "../constants/theme";
import FlippableCard from "../src/components/FlippableCard";
import GameHeader from "../src/components/GameHeader";
import GiveSheet from "../src/components/GiveSheet";
import { Body, Button, Display, Screen } from "../src/components/ui";
import { PYRAMID_ROWS, PYRAMID_ROW_ACTIONS } from "../src/context/GameContext";
import { useMultiplayer } from "../src/context/MultiplayerContext";
import { FLIP_MS } from "../src/hooks/useCardAnimation";
import { useGameActions } from "../src/hooks/useGameActions";
import { useGameState } from "../src/hooks/useGameState";
import { usePhaseRoute } from "../src/hooks/usePhaseRoute";
import { fitDisplay, useScreen } from "../src/hooks/useScreen";
import { mediumHaptic } from "../src/utils/haptics";
import { rowCallouts } from "../src/utils/tally";

export default function PyramidScreen() {
  const { state, isLoading } = useGameState();
  const { isMultiplayer, isHost, playerId } = useMultiplayer();
  const { dispatch } = useGameActions();
  const { width, height, s, top, bottom, pad } = useScreen();
  const reducedMotion = useReducedMotion();
  usePhaseRoute("/pyramid", state, isLoading);

  const flippedRows = state?.pyramidCurrentRow ?? 0;
  const [calledRows, setCalledRows] = useState(0);
  const [sent, setSent] = useState(false);

  // Who drinks waits for the row to finish turning over.
  useEffect(() => {
    if (flippedRows === 0) return;
    const timer = setTimeout(() => setCalledRows(flippedRows), reducedMotion ? 0 : FLIP_MS + 40);
    return () => clearTimeout(timer);
  }, [flippedRows, reducedMotion]);

  if (isLoading || !state || state.phase !== "pyramid") return <Screen>{null}</Screen>;

  const settled = calledRows === flippedRows;
  const dares = state.settings.gameMode === "challenge";
  const canFlip = !isMultiplayer || isHost;
  const done = flippedRows >= PYRAMID_ROWS.length;
  const nextRow = settled ? flippedRows : flippedRows - 1;

  // Online, everyone with drinks to give hands them out on their own phone once all rows are up.
  const assigners = isMultiplayer ? state.pyramidPendingAssigners : [];
  const mine = assigners.find((a) => a.playerId === playerId);
  const me = state.players.find((p) => p.id === playerId);

  const last = flippedRows - 1;
  const callouts = settled && last >= 0 ? rowCallouts(state, last) : [];
  const giving = PYRAMID_ROW_ACTIONS[last] === "give";
  const panel = callouts.length === 0 ? C.sootRaised : giving ? C.give : C.take;
  const fg = callouts.length === 0 ? C.bone : C.ink;
  const verb = giving ? "gives" : dares ? "tells" : "takes";

  const lines =
    last < 0
      ? ["Match a card", "to give or take"]
      : !settled
        ? []
        : callouts.length > 0
          ? callouts.map((c) => `${c.player.name} ${verb} ${c.amount}`)
          : ["Nobody. Lucky."];
  const twoColumns = lines.length > 4;
  const lineWidth = twoColumns ? (width - pad * 2 - 12) / 2 : width - pad * 2;
  const lineMax = s(twoColumns ? 24 : lines.length === 4 ? 32 : lines.length === 3 ? 38 : 48);
  const lineSize = Math.min(lineMax, ...lines.map((l) => fitDisplay(l, lineMax, lineWidth)));

  const waitingOn = assigners.map((a) => a.playerName).join(", ");
  const cardHeight = Math.min(s(78), Math.floor((height * 0.52) / 5.6));
  const cardWidth = Math.round(cardHeight * (56 / 78));

  const flipRow = () => {
    if (!settled) return;
    mediumHaptic();
    dispatch({ type: "REVEAL_PYRAMID_ROW" });
  };

  return (
    <Screen>
      <StatusBar style="light" />
      <View style={{ paddingTop: top, paddingHorizontal: pad }}>
        <GameHeader label="The pyramid" state={state} />
        <View style={{ gap: s(8), paddingTop: s(6) }}>
          {PYRAMID_ROWS.map((cards, row) => {
            const action = PYRAMID_ROW_ACTIONS[row];
            const amount = state.settings.pyramidDrinks[row] ?? row + 1;
            return (
              <View key={row} style={[styles.row, { height: cardHeight, gap: s(8) }]}>
                <View style={styles.label}>
                  <Display size={s(26)} color={action === "give" ? C.give : C.take}>
                    {action} {amount}
                  </Display>
                </View>
                {cards.map((i) => (
                  <FlippableCard
                    key={i}
                    card={state.pyramidCards[i]}
                    flipped={!!state.pyramidRevealed[i]}
                    width={cardWidth}
                    height={cardHeight}
                    back={
                      <View
                        style={[styles.back, { borderColor: row === nextRow ? C.bone : C.smoke }]}
                      />
                    }
                  />
                ))}
              </View>
            );
          })}
        </View>
      </View>

      <View style={[styles.panel, { backgroundColor: panel, marginTop: s(16), padding: pad, paddingTop: s(16), paddingBottom: bottom }]}>
        <View style={styles.lines} accessibilityLiveRegion="polite">
          <Body color={fg} style={{ width: "100%" }}>
            {last < 0 ? "Your four cards are still live." : `Row ${flippedRows}`}
          </Body>
          {lines.map((line) => (
            <Display key={line} size={lineSize} color={fg} style={{ width: lineWidth }}>
              {line}
            </Display>
          ))}
        </View>
        {settled &&
          (done && waitingOn ? (
            <Body color={fg}>Waiting for {waitingOn} to hand theirs out.</Body>
          ) : !canFlip ? (
            <Body color={fg}>{done ? "The host shows the results next." : `The host flips row ${flippedRows + 1}.`}</Body>
          ) : (
            <Button
              kind={callouts.length ? "ink" : "bone"}
              title={done ? "See the damage" : `Flip row ${flippedRows + 1}`}
              onPress={done ? () => dispatch({ type: "COMPLETE_PYRAMID" }) : flipRow}
            />
          ))}
      </View>

      {me && mine && (
        <GiveSheet
          visible={done && settled && !sent}
          total={mine.drinksToGive}
          from={me}
          others={state.players.filter((p) => p.id !== me.id)}
          roundNumber={5}
          dares={dares}
          onConfirm={(assignments) => {
            // If the host missed it we are still on their list, so ask again.
            setSent(true);
            setTimeout(() => setSent(false), 5000);
            dispatch({ type: "ASSIGN_DRINKS", assignments, completePyramidAssignment: me.id });
          }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "center" },
  label: { position: "absolute", left: 0, top: 0, bottom: 0, justifyContent: "center" },
  back: { flex: 1, borderRadius: 6, borderWidth: 3, backgroundColor: C.smoke },
  panel: { flex: 1, justifyContent: "space-between", gap: 10 },
  lines: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 2 },
});
