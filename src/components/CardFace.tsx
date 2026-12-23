import React from "react";
import { View, StyleSheet } from "react-native";
import { C } from "../../constants/theme";
import { Card } from "../types";
import SuitIcon from "./SuitIcon";
import { Display } from "./ui";

export function cardLabel(card: Card) {
  return `${card.value} of ${card.suit}`;
}

/** A face-up card. Small ones (under 90 wide) stack the value over the suit. */
export default function CardFace({ card, width, height }: { card: Card; width: number; height: number }) {
  const color = card.color === "red" ? C.redSuit : C.ink;
  const small = width < 90;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={cardLabel(card)}
      style={[
        styles.face,
        small ? styles.small : styles.large,
        { width, height, borderRadius: Math.max(6, width * 0.06) },
        !small && { paddingHorizontal: width * 0.09, paddingVertical: width * 0.04 },
      ]}
    >
      <Display size={Math.round(width * 0.56)} color={color}>
        {card.value}
      </Display>
      <View style={!small && { alignSelf: "flex-end", marginBottom: width * 0.05 }}>
        <SuitIcon suit={card.suit} size={Math.round(width * (small ? 0.42 : 0.52))} color={color} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  face: { backgroundColor: C.card },
  large: { justifyContent: "space-between" },
  small: { alignItems: "center", justifyContent: "center" },
});
