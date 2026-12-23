import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import Svg, { Path } from "react-native-svg";
import { C, F } from "../constants/theme";
import ModePicker from "../src/components/ModePicker";
import { Body, Button, Display, Field, PaddedScreen, TextButton } from "../src/components/ui";
import { useGame } from "../src/context/GameContext";
import { useSettings } from "../src/context/SettingsContext";
import { useScreen } from "../src/hooks/useScreen";
import { MAX_PLAYERS } from "../src/types";
import { lightHaptic } from "../src/utils/haptics";

export default function Players() {
  const { state, dispatch } = useGame();
  const { settings } = useSettings();
  const { s, fs } = useScreen();
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const { players } = state;
  const full = players.length >= MAX_PLAYERS;

  const add = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (players.some((p) => p.name.toLowerCase() === trimmed.toLowerCase())) {
      setProblem(`${trimmed} is already in.`);
      return;
    }
    lightHaptic();
    dispatch({ type: "ADD_PLAYER", name: trimmed });
    setName("");
    setProblem(null);
  };

  const start = () => {
    dispatch({ type: "START_GAME", settings });
    router.replace("/game");
  };

  return (
    <PaddedScreen>
      <KeyboardAvoidingView style={{ flex: 1, gap: s(14) }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <TextButton title="Back" onPress={() => router.replace("/")} />
        <Display heading size={s(60)}>
          Who's in?
        </Display>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Field
            label="Player name"
            placeholder={full ? "Table is full" : "Add a name"}
            value={name}
            editable={!full}
            maxLength={12}
            autoCapitalize="words"
            returnKeyType="done"
            submitBehavior="submit"
            onChangeText={(text) => {
              setName(text);
              setProblem(null);
            }}
            onSubmitEditing={add}
            style={{ flex: 1, minWidth: 0 }}
          />
          <Button title="Add" onPress={add} disabled={!name.trim() || full} style={{ width: s(84), height: Math.max(48, s(56)) }} />
        </View>
        {(problem || full) && <Body color={C.give}>{problem ?? `${MAX_PLAYERS} is the most one deck can deal.`}</Body>}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.roster} keyboardShouldPersistTaps="handled">
          {players.map((p) => (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${p.name}`}
              onPress={() => {
                lightHaptic();
                dispatch({ type: "REMOVE_PLAYER", id: p.id });
              }}
              style={({ pressed }) => [styles.player, pressed && { opacity: 0.75 }]}
            >
              <Text style={{ fontFamily: F.bold, fontSize: fs(20), color: C.bone }}>{p.name}</Text>
              <Svg width={14} height={14} viewBox="0 0 14 14">
                <Path d="M2 2l10 10M12 2L2 12" stroke={C.muted} strokeWidth={2} />
              </Svg>
            </Pressable>
          ))}
        </ScrollView>
        <ModePicker from="players" />
        <Button
          title={players.length < 2 ? "Add at least 2 players" : `Deal ${players.length} in`}
          disabled={players.length < 2}
          onPress={start}
        />
      </KeyboardAvoidingView>
    </PaddedScreen>
  );
}

const styles = StyleSheet.create({
  roster: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  player: {
    height: 52,
    paddingLeft: 18,
    paddingRight: 14,
    borderRadius: 6,
    backgroundColor: C.smoke,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
});
