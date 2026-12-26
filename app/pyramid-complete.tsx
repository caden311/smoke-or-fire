import React, { useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { C } from "../constants/theme";
import { Body, Button, Display, PaddedScreen, Screen, TextButton } from "../src/components/ui";
import { useAds } from "../src/context/AdContext";
import { dealGame, overLimitMessage } from "../src/context/GameContext";
import { useMultiplayer } from "../src/context/MultiplayerContext";
import { useSettings } from "../src/context/SettingsContext";
import { useGameActions } from "../src/hooks/useGameActions";
import { useGameState } from "../src/hooks/useGameState";
import { usePhaseRoute } from "../src/hooks/usePhaseRoute";
import { useQuit } from "../src/hooks/useQuit";
import { fitDisplay, useScreen } from "../src/hooks/useScreen";
import { shareText, SITE } from "../src/utils/share";
import { tallyNight } from "../src/utils/tally";

export default function FinalScreen() {
  const { state, isLoading } = useGameState();
  const { isMultiplayer, isHost, players: roomPlayers, startMultiplayerGame } = useMultiplayer();
  const { dispatch } = useGameActions();
  const { settings } = useSettings();
  const { showInterstitialAd } = useAds();
  const { width, s, pad } = useScreen();
  const quit = useQuit();
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const leavingRef = useRef(false);
  usePhaseRoute("/pyramid-complete", state, isLoading || leavingRef.current);

  if (isLoading || !state || state.phase !== "pyramid-complete") return <Screen>{null}</Screen>;

  const dares = state.settings.gameMode === "challenge";
  const standings = tallyNight(state);
  const most = standings[0]?.took ?? 0;
  const losers = standings.filter((t) => t.took === most);
  const title = most === 0 ? "Nobody" : losers.length > 2 ? "A tie" : losers.map((t) => t.player.name).join(" + ");
  const row = s(standings.length > 5 ? 40 : 58);
  // On one phone the pyramid's gives are called out loud, so the app can't know who took them.
  const looseGives = !isMultiplayer && state.pyramidResults.some((r) => r.action === "give" && r.matches.length > 0);

  const afterAd = async (next: () => void | Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await showInterstitialAd();
      await next();
    } catch (error) {
      console.warn("[FINAL] Could not continue", error);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const again = () =>
    afterAd(async () => {
      if (isMultiplayer) await startMultiplayerGame(dealGame(roomPlayers.map(({ id, name }) => ({ id, name })), settings));
      else await dispatch({ type: "START_GAME", settings });
    });

  const changePlayers = () =>
    afterAd(async () => {
      leavingRef.current = true;
      router.replace("/players");
      await dispatch({ type: "BACK_TO_SETUP" });
    });

  const shareDamage = async () => {
    const unit = dares ? (most === 1 ? "truth" : "truths") : most === 1 ? "drink" : "drinks";
    const headline =
      most === 0
        ? "Nobody took a thing."
        : losers.length > 2
          ? `A ${losers.length}-way tie at ${most} ${unit} each.`
          : `${losers.map((t) => t.player.name).join(" and ")} took ${most} ${unit}${losers.length > 1 ? " each" : ""}.`;
    const result = await shareText(`Smoke or Fire: ${headline} Think you can call it better?`, `${SITE}/`);
    if (result !== "copied") return;
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const overLimit = isMultiplayer ? overLimitMessage(roomPlayers.length) : null;
  const canDeal = !isMultiplayer || (isHost && roomPlayers.length >= 2 && !overLimit);

  return (
    <PaddedScreen>
      <StatusBar style="light" />
      <Body size={19} color={C.muted} style={{ marginTop: s(24) }}>
        {dares ? "Told the most truths" : "Drank the most tonight"}
      </Body>
      <Display heading size={fitDisplay(title, s(96), width - pad * 2)} color={C.take}>
        {title}
      </Display>
      <View style={[styles.row, { marginTop: s(16) }]}>
        <View style={{ flex: 1 }} />
        <Body color={C.muted} style={styles.number}>
          Took
        </Body>
        <Body color={C.muted} style={styles.number}>
          Gave
        </Body>
      </View>
      <ScrollView style={{ flex: 1 }}>
        {standings.map((t) => (
          <View key={t.player.id} style={[styles.row, styles.standing, { height: row }]} accessible>
            <Body bold size={21} style={{ flex: 1 }}>
              {t.player.name}
            </Body>
            <Display size={row * 0.7} color={C.take} style={styles.number}>
              {t.took}
            </Display>
            <Display size={row * 0.7} color={C.give} style={styles.number}>
              {t.gave}
            </Display>
          </View>
        ))}
        {looseGives && (
          <Body size={15} color={C.muted} style={{ marginTop: s(10) }}>
            Pyramid drinks were handed out aloud, so they only count under Gave.
          </Body>
        )}
      </ScrollView>
      <View style={{ gap: s(4), marginTop: s(12) }}>
        {canDeal ? (
          <Button title="Same crew, new deck" onPress={again} disabled={busy} />
        ) : (
          <Body color={overLimit ? C.give : undefined} style={{ marginBottom: s(8) }}>
            {overLimit ?? (isHost ? "Everyone else has left." : "Stay here to play again. The host deals.")}
          </Body>
        )}
        <Button title={copied ? "Copied" : "Share the damage"} kind="outline" onPress={shareDamage} style={{ marginTop: 6 }} />
        {isMultiplayer ? (
          <TextButton title={isHost ? "Close room" : "Leave"} color={C.bone} align="center" onPress={() => afterAd(quit)} />
        ) : (
          <TextButton title="Change players" color={C.bone} align="center" onPress={changePlayers} />
        )}
      </View>
    </PaddedScreen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  standing: { borderTopWidth: 1, borderTopColor: C.line },
  number: { width: 72, textAlign: "right" },
});
