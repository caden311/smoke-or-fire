import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { C } from "../constants/theme";
import ModePicker from "../src/components/ModePicker";
import { Body, Button, Display, PaddedScreen, TextButton } from "../src/components/ui";
import { dealGame, overLimitMessage } from "../src/context/GameContext";
import { useMultiplayer } from "../src/context/MultiplayerContext";
import { useRemoteGame } from "../src/context/RemoteGameContext";
import { useSettings } from "../src/context/SettingsContext";
import { routeFor } from "../src/hooks/usePhaseRoute";
import { useQuit } from "../src/hooks/useQuit";
import { useScreen } from "../src/hooks/useScreen";
import { shareText, SITE } from "../src/utils/share";

/** The lobby, for the host and everyone who joined. */
export default function Lobby() {
  const { roomCode, players, isHost, room, startMultiplayerGame } = useMultiplayer();
  const { state: remoteState } = useRemoteGame();
  const { settings } = useSettings();
  const { s } = useScreen();
  const leave = useQuit();
  const [copied, setCopied] = useState(false);
  const [starting, setStarting] = useState(false);

  // A dealt game, including one rejoined after a reload, goes wherever its phase says.
  useEffect(() => {
    const phase = remoteState?.phase;
    if (phase && phase !== "registration") router.replace(routeFor(phase));
  }, [remoteState?.phase]);

  // Host closed the room, or the page was reloaded and there is no room any more.
  useEffect(() => {
    if (!roomCode) router.replace("/");
  }, [roomCode]);

  const start = async () => {
    setStarting(true);
    try {
      await startMultiplayerGame(dealGame(players.map(({ id, name }) => ({ id, name })), settings));
    } catch (error) {
      console.warn("[HOST] Start failed", error);
      setStarting(false);
    }
  };

  const share = async () => {
    const result = await shareText(
      `Smoke or Fire is on. Tap to join, room code ${roomCode}.`,
      `${SITE}/join?room=${roomCode}`,
    );
    if (result !== "copied") return;
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  if (!roomCode) return <PaddedScreen>{null}</PaddedScreen>;
  const hostName = players.find((p) => p.id === room?.hostId)?.name ?? "the host";
  const overLimit = overLimitMessage(players.length);

  return (
    <PaddedScreen>
      <TextButton title={isHost ? "Close room" : "Leave"} onPress={leave} />
      <Body color={C.muted} style={{ marginTop: s(8) }}>
        Room code
      </Body>
      <Display heading size={s(120)} style={{ letterSpacing: 6 }}>
        {roomCode}
      </Display>
      <Button title={copied ? "Invite copied" : "Send an invite"} kind="outline" onPress={share} style={{ marginTop: s(8) }} />
      <Body color={C.muted} style={{ marginTop: s(20), marginBottom: s(8) }}>
        {players.length} in the room
      </Body>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.roster}>
        {players.map((p) => (
          <View key={p.id} style={styles.player}>
            <Body bold size={20}>
              {p.name}
            </Body>
            {p.id === room?.hostId && <Body color={C.muted}>host</Body>}
          </View>
        ))}
      </ScrollView>
      <View style={{ gap: s(14), marginTop: s(12) }}>
        {overLimit && <Body color={C.give}>{overLimit}</Body>}
        {isHost ? (
          <>
            <ModePicker from="host" />
            <Button
              title={players.length < 2 ? "Waiting for someone to join" : `Deal ${players.length} in`}
              disabled={players.length < 2 || !!overLimit || starting}
              onPress={start}
            />
          </>
        ) : (
          <Body size={19}>Waiting for {hostName} to deal.</Body>
        )}
      </View>
    </PaddedScreen>
  );
}

const styles = StyleSheet.create({
  roster: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  player: {
    height: 52,
    paddingHorizontal: 18,
    borderRadius: 6,
    backgroundColor: C.smoke,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
});
