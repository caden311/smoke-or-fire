import React from "react";
import { ScrollView, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { C } from "../constants/theme";
import { Body, Button, Display, PaddedScreen, Stepper, TextButton } from "../src/components/ui";
import { useSettings } from "../src/context/SettingsContext";
import { useScreen } from "../src/hooks/useScreen";
import { GameSettings } from "../src/types";

const ROUNDS = ["Smoke or fire", "Higher or lower", "Inside or outside", "Guess the suit"];
const ROWS = ["Row 1, give", "Row 2, take", "Row 3, give", "Row 4, take", "Row 5, give"];

export default function Amounts() {
  const { settings, updateSettings } = useSettings();
  const { s } = useScreen();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const unit = settings.gameMode === "challenge" ? "dares and truths" : "drinks";

  const setRound = (index: number, value: number) =>
    updateSettings({
      roundDrinks: settings.roundDrinks.map((n, i) => (i === index ? value : n)) as GameSettings["roundDrinks"],
    });
  const setRow = (index: number, value: number) =>
    updateSettings({
      pyramidDrinks: settings.pyramidDrinks.map((n, i) => (i === index ? value : n)) as GameSettings["pyramidDrinks"],
    });

  return (
    <PaddedScreen>
      <Display heading size={s(60)} style={{ marginTop: s(20) }}>
        Amounts
      </Display>
      <Body color={C.muted}>How many {unit} each one is worth.</Body>
      <ScrollView style={{ flex: 1, marginVertical: s(16) }}>
        <Display size={s(30)}>Rounds</Display>
        {ROUNDS.map((label, i) => (
          <Stepper key={label} label={label} value={settings.roundDrinks[i]} onChange={(n) => setRound(i, n)} />
        ))}
        <Display size={s(30)} style={{ marginTop: s(20) }}>
          Pyramid
        </Display>
        {ROWS.map((label, i) => (
          <Stepper key={label} label={label} value={settings.pyramidDrinks[i]} onChange={(n) => setRow(i, n)} />
        ))}
      </ScrollView>
      <View style={{ gap: s(4) }}>
        <Button title="Done" onPress={() => router.replace(from === "host" ? "/host" : "/players")} />
        <TextButton
          title="Reset amounts"
          align="center"
          onPress={() => updateSettings({ roundDrinks: [1, 1, 1, 1], pyramidDrinks: [1, 2, 3, 4, 5] })}
        />
      </View>
    </PaddedScreen>
  );
}
