import React from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { C } from "../../constants/theme";
import { useSettings } from "../context/SettingsContext";
import { Body, TextButton, Toggle } from "./ui";

/** Drinks or dares, and the way to the amounts. `from` is where the amounts screen returns to. */
export default function ModePicker({ from }: { from: "players" | "host" }) {
  const { settings, updateSettings } = useSettings();
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Body color={C.muted}>Playing for</Body>
        <TextButton title="Set amounts" onPress={() => router.replace({ pathname: "/settings", params: { from } })} />
      </View>
      <Toggle
        value={settings.gameMode}
        onChange={(gameMode) => updateSettings({ gameMode })}
        options={[
          { value: "drink", label: "Drinks" },
          { value: "challenge", label: "Dares and truths" },
        ]}
      />
    </View>
  );
}
