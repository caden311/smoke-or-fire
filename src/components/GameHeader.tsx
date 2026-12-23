import React, { useState } from "react";
import { ScrollView, View } from "react-native";
import { C } from "../../constants/theme";
import { useMultiplayer } from "../context/MultiplayerContext";
import { useQuit } from "../hooks/useQuit";
import { useScreen } from "../hooks/useScreen";
import { GameState } from "../types";
import CardFace from "./CardFace";
import Sheet from "./Sheet";
import { Body, Button, TextButton } from "./ui";

/** Where you are on the left, everyone's cards and the way out on the right. */
export default function GameHeader({
  label,
  state,
  color = C.muted,
  hideCards,
}: {
  label: string;
  state: GameState;
  color?: string;
  /** While a card is turning over, so the list can't give it away. */
  hideCards?: boolean;
}) {
  const { isMultiplayer, isHost } = useMultiplayer();
  const { s, height } = useScreen();
  const quit = useQuit();
  const [open, setOpen] = useState<"cards" | "quit" | null>(null);
  const close = () => setOpen(null);
  const anyCards = !hideCards && state.playerCards.some((cards) => cards.length > 0);

  return (
    <View style={{ height: 44, flexDirection: "row", alignItems: "center", gap: 24 }}>
      <Body color={color} style={{ flex: 1 }}>
        {label}
      </Body>
      {anyCards && <TextButton title="Cards" color={color} align="center" onPress={() => setOpen("cards")} />}
      <TextButton title="Quit" color={color} align="center" onPress={() => setOpen("quit")} />

      <Sheet visible={open === "cards"} title="On the table" onClose={close}>
        <ScrollView style={{ maxHeight: height * 0.55 }} contentContainerStyle={{ gap: s(14) }}>
          {state.players.map((player, i) => (
            <View key={player.id} style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 66 }}>
              <Body bold size={19} style={{ flex: 1 }}>
                {player.name}
              </Body>
              {(state.playerCards[i] ?? []).map((card, n) => (
                <CardFace key={n} card={card} width={46} height={64} />
              ))}
            </View>
          ))}
        </ScrollView>
        <Button title="Back to the game" onPress={close} />
      </Sheet>

      <Sheet visible={open === "quit"} title="Quit the game?" onClose={close}>
        <Body color={C.muted}>
          {!isMultiplayer
            ? "This game ends. Your player names stay."
            : isHost
              ? "You are hosting, so this ends the game for everyone."
              : "Everyone else keeps playing without you."}
        </Body>
        <Button title="Keep playing" onPress={close} />
        <Button
          title="Quit"
          kind="outline"
          onPress={() => {
            close();
            quit();
          }}
        />
      </Sheet>
    </View>
  );
}
