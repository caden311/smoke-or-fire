import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { C } from "../../constants/theme";
import { useMultiplayer } from "../context/MultiplayerContext";
import { useRemoteGame } from "../context/RemoteGameContext";
import { useScreen } from "../hooks/useScreen";
import { errorHaptic } from "../utils/haptics";
import { Body, Button, Display } from "./ui";

/**
 * Online, tells you when someone hands you a drink.
 * A plain overlay, not a Modal: iOS cannot stack it over the pyramid's give sheet.
 */
export default function DrinkNotice() {
  const { isMultiplayer, playerId } = useMultiplayer();
  const { state } = useRemoteGame();
  const { width, s, bottom, pad } = useScreen();
  const seen = useRef(new Set<string>());
  const [owed, setOwed] = useState<{ from: string[]; amount: number } | null>(null);
  const assignments = isMultiplayer ? state?.pendingDrinkAssignments : undefined;

  useEffect(() => {
    if (!assignments) {
      seen.current.clear();
      setOwed(null);
      return;
    }
    const fresh = assignments.filter((a) => a.toPlayerId === playerId && !seen.current.has(a.id));
    if (fresh.length === 0) return;
    fresh.forEach((a) => seen.current.add(a.id));
    errorHaptic();
    setOwed((before) => ({
      from: [...new Set([...(before?.from ?? []), ...fresh.map((a) => a.fromPlayerName)])],
      amount: (before?.amount ?? 0) + fresh.reduce((sum, a) => sum + a.amount, 0),
    }));
  }, [assignments, playerId]);

  if (!owed) return null;
  const dares = state?.settings.gameMode === "challenge";
  return (
    <View style={styles.wrap}>
      <Animated.View
        entering={FadeIn.duration(180)}
        accessibilityLiveRegion="assertive"
        style={[styles.notice, { width, padding: pad, paddingBottom: bottom }]}
      >
        <Body size={19} color={C.ink}>
          From {owed.from.join(" and ")}
        </Body>
        <Display heading size={s(84)} color={C.ink}>
          {dares ? (owed.amount === 1 ? "Dare" : `${owed.amount} dares`) : `Drink ${owed.amount}`}
        </Display>
        <Button kind="ink" title="Done" onPress={() => setOwed(null)} style={{ marginTop: s(12) }} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "flex-end",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  notice: { backgroundColor: C.take, borderTopLeftRadius: 12, borderTopRightRadius: 12 },
});
