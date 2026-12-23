import React from "react";
import { View, StyleSheet } from "react-native";
import { C } from "../../constants/theme";

/** Half fire, half smoke, the reverse of the table behind it so the edges stay clear. */
export default function CardBack({ width, height }: { width: number; height: number }) {
  return (
    <View style={[styles.back, { width, height, borderRadius: Math.max(6, width * 0.06), padding: width * 0.05 }]}>
      <View style={[styles.inner, { borderRadius: Math.max(3, width * 0.03) }]}>
        <View style={{ flex: 1, backgroundColor: C.fire }} />
        <View style={{ flex: 1, backgroundColor: C.smoke }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  back: { backgroundColor: C.bone },
  inner: { flex: 1, flexDirection: "row", overflow: "hidden" },
});
