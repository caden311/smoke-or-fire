import React, { useEffect } from "react";
import { Linking, Platform, View } from "react-native";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { C } from "../constants/theme";
import { Body, Button, Display, Screen, TextButton } from "../src/components/ui";
import { useMultiplayer } from "../src/context/MultiplayerContext";
import { useScreen } from "../src/hooks/useScreen";

export default function Home() {
  const { isFirebaseReady, roomClosed, clearRoomClosed } = useMultiplayer();
  const { s, top, bottom, pad } = useScreen();

  useEffect(() => {
    if (Platform.OS !== "web") return;
    document.title = "Smoke or Fire - Free Card Drinking Game | Play Online";
    const meta = (name: string, content: string, property?: boolean) => {
      const attr = property ? "property" : "name";
      let el = document.querySelector(`meta[${attr}="${name}"]`) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, name);
        document.head.appendChild(el);
      }
      el.content = content;
    };
    meta("description", "Play the classic Smoke or Fire card drinking game online with friends. Guess smoke or fire, higher or lower, inside or outside, and the suit. Free multiplayer support.");
    meta("og:type", "website", true);
    meta("og:url", "https://smokeorfire.vientapps.com/", true);
    meta("og:title", "Smoke or Fire - Free Card Drinking Game", true);
    meta("og:description", "Play the classic Smoke or Fire card drinking game online with friends. Free multiplayer, no downloads required.", true);
    meta("og:site_name", "Smoke or Fire", true);
    meta("twitter:card", "summary");
    meta("twitter:title", "Smoke or Fire - Free Card Drinking Game");
    meta("twitter:description", "Play the classic Smoke or Fire card drinking game online with friends. Free multiplayer, no downloads required.");
    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = "https://smokeorfire.vientapps.com/";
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
        {isFirebaseReady && <Button title="Everyone on their own phone" kind="outline" onPress={() => open("/join")} />}
      </View>
      <View style={{ paddingBottom: Math.max(0, bottom - 16) }}>
        <TextButton title="Created by Vient" align="center" onPress={() => Linking.openURL("https://vient.org/")} />
      </View>
    </Screen>
  );
}
