import React, { useEffect } from "react";
import { View } from "react-native";
import Animated from "react-native-reanimated";
import CardFace from "./CardFace";
import CardBack from "./CardBack";
import { Card } from "../types";
import { useCardAnimation } from "../hooks/useCardAnimation";

interface FlippableCardProps {
  card: Card | null;
  flipped: boolean;
  width: number;
  height: number;
  /** Replaces the standard card back. */
  back?: React.ReactNode;
}

export default function FlippableCard({ card, flipped, width, height, back }: FlippableCardProps) {
  const { flip, reset, frontAnimatedStyle, backAnimatedStyle } = useCardAnimation();

  useEffect(() => {
    if (flipped) flip();
    else reset();
  }, [flipped, flip, reset]);

  const size = { width, height };
  return (
    <View style={size}>
      <Animated.View style={[size, backAnimatedStyle]}>{back ?? <CardBack {...size} />}</Animated.View>
      <Animated.View style={[size, frontAnimatedStyle]}>{card && flipped && <CardFace card={card} {...size} />}</Animated.View>
    </View>
  );
}
