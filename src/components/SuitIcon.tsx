import React from "react";
import Svg, { Path } from "react-native-svg";
import { Suit } from "../types";

// Drawn, not typed: some phones turn the suit characters into emoji.
const PATHS: Record<Suit, string> = {
  hearts: "M12 21C5 15.5 2 12 2 8.2 2 5.3 4.2 3 7 3c2 0 3.9 1.1 5 3 1.1-1.9 3-3 5-3 2.8 0 5 2.3 5 5.2 0 3.8-3 7.3-10 12.8z",
  diamonds: "M12 1.5L20 12l-8 10.5L4 12z",
  spades: "M12 2C7 7 3 10 3 14a4.5 4.5 0 0 0 7.8 3.1L9.5 22h5l-1.3-4.9A4.5 4.5 0 0 0 21 14c0-4-4-7-9-12z",
  clubs: "M12 2a4.5 4.5 0 0 0-4 6.6A4.5 4.5 0 1 0 10.7 16L9.5 22h5l-1.2-6A4.5 4.5 0 1 0 16 8.6 4.5 4.5 0 0 0 12 2z",
};

export default function SuitIcon({ suit, size, color }: { suit: Suit; size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={PATHS[suit]} fill={color} />
    </Svg>
  );
}
