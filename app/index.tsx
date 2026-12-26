import React, { useEffect } from "react";
import { Platform, View } from "react-native";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { C } from "../constants/theme";
import { Body, Button, Display, Screen, WebLink } from "../src/components/ui";
import { useMultiplayer } from "../src/context/MultiplayerContext";
import { isFirebaseConfigured } from "../src/services/firebase";
import { useScreen } from "../src/hooks/useScreen";
import { SITE } from "../src/utils/share";

export default function Home() {
  const { roomClosed, clearRoomClosed } = useMultiplayer();
  const { s, top, bottom, pad } = useScreen();

  // The rest of the page's head is in public/index.html.
  useEffect(() => {
    if (Platform.OS === "web") document.title = "Smoke or Fire: Free Online Card Drinking Game";
  }, []);

  const open = (route: "/players" | "/join") => {
    clearRoomClosed();
    router.replace(route);
  };

  return (
    <Screen>
      <StatusBar style="light" />
      <View accessible accessibilityRole="header" accessibilityLabel="Smoke or Fire">
        <View style={{ height: top + s(205), backgroundColor: C.smoke, justifyContent: "flex-end", paddingHorizontal: pad }}>
          <Display size={s(128)}>Smoke</Display>
        </View>
        <View
          style={{
            height: s(230),
            backgroundColor: C.fire,
            flexDirection: "row",
            justifyContent: "space-between",
            paddingHorizontal: pad,
            paddingTop: s(6),
          }}
        >
          <Display size={s(44)} color={C.ink} style={{ marginTop: s(8) }}>
            or
          </Display>
          <Display size={s(128)} color={C.ink}>
            Fire
          </Display>
        </View>
      </View>
      <View style={{ flex: 1, justifyContent: "flex-end", gap: s(12), paddingHorizontal: pad, paddingBottom: s(4) }}>
        <Body color={roomClosed ? C.give : C.muted}>
          {roomClosed ? "The host ended that game." : "Call the card. Get it right and someone else drinks."}
        </Body>
        <Button title="Pass one phone around" onPress={() => open("/players")} />
        {isFirebaseConfigured() && <Button title="Everyone on their own phone" kind="outline" onPress={() => open("/join")} />}
      </View>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          paddingHorizontal: pad,
          paddingBottom: Math.max(0, bottom - 16),
        }}
      >
        <WebLink title="How to play" href={`${SITE}/rules`} />
        <WebLink title="Ride the Bus" href={`${SITE}/ride-the-bus`} />
        <WebLink title="Privacy" href={`${SITE}/privacy`} />
        <WebLink title="Vient" label="Created by Vient" href="https://vient.org/" />
      </View>
    </Screen>
  );
}
