import React, { useEffect, useState } from "react";
import { ScrollView } from "react-native";
import { C } from "../../constants/theme";
import { useScreen } from "../hooks/useScreen";
import { DrinkAssignment, Player } from "../types";
import { mediumHaptic } from "../utils/haptics";
import Sheet from "./Sheet";
import { Body, Button, Stepper } from "./ui";

export function assignTo(from: Player, to: Player, amount: number, roundNumber: number): DrinkAssignment {
  const timestamp = Date.now();
  return {
    id: `${from.id}-${to.id}-${timestamp}`,
    fromPlayerId: from.id,
    fromPlayerName: from.name,
    toPlayerId: to.id,
    toPlayerName: to.name,
    amount,
    timestamp,
    roundNumber,
  };
}

/** Splits a pile of drinks between the other players. Online only, after the pyramid. */
export default function GiveSheet({
  visible,
  total,
  from,
  others,
  roundNumber,
  dares,
  onConfirm,
}: {
  visible: boolean;
  total: number;
  from: Player;
  others: Player[];
  roundNumber: number;
  dares: boolean;
  onConfirm: (assignments: DrinkAssignment[]) => void;
}) {
  const { height } = useScreen();
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    if (visible) setCounts({});
  }, [visible]);

  const left = total - others.reduce((sum, p) => sum + (counts[p.id] ?? 0), 0);

  return (
    <Sheet visible={visible} title={`Give ${total}`}>
      <Body color={C.give}>
        {left > 0 ? `${left} ${dares ? "dare" : "drink"}${left === 1 ? "" : "s"} left to hand out` : "All handed out"}
      </Body>
      <ScrollView style={{ maxHeight: height * 0.45 }}>
        {others.map((p) => (
          <Stepper
            key={p.id}
            label={p.name}
            value={counts[p.id] ?? 0}
            max={(counts[p.id] ?? 0) + left}
            onChange={(n) => {
              mediumHaptic();
              setCounts((c) => ({ ...c, [p.id]: n }));
            }}
          />
        ))}
      </ScrollView>
      <Button
        title="Send them"
        disabled={left !== 0}
        onPress={() =>
          onConfirm(others.filter((p) => counts[p.id] > 0).map((p) => assignTo(from, p, counts[p.id], roundNumber)))
        }
      />
    </Sheet>
  );
}
