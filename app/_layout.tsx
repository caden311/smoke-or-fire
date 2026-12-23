import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { Platform } from "react-native";
import { useFonts } from "expo-font";
// Kept in the repo: Cloudflare Pages drops anything built under a node_modules path.
import Barlow_600SemiBold from "../assets/fonts/Barlow_600SemiBold.ttf";
import Barlow_700Bold from "../assets/fonts/Barlow_700Bold.ttf";
import BigShouldersDisplay_900Black from "../assets/fonts/BigShouldersDisplay_900Black.ttf";
import { C } from "../constants/theme";
import DrinkNotice from "../src/components/DrinkNotice";
import { SettingsProvider } from "../src/context/SettingsContext";
import { GameProvider } from "../src/context/GameContext";
import { MultiplayerProvider } from "../src/context/MultiplayerContext";
import { RemoteGameProvider } from "../src/context/RemoteGameContext";
import { AdProvider } from "../src/context/AdContext";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({ Barlow_600SemiBold, Barlow_700Bold, BigShouldersDisplay_900Black });
  const ready = loaded || !!error;

  useEffect(() => {
    if (!ready) return;
    SplashScreen.hideAsync();
    // The plain HTML home screen from public/index.html.
    if (Platform.OS === "web") document.getElementById("first")?.remove();
  }, [ready]);

  if (!ready) return null;

  return (
    <SettingsProvider>
      <AdProvider>
        <MultiplayerProvider>
          <GameProvider>
            <RemoteGameProvider>
              <StatusBar style="light" />
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: C.soot },
                  // The color change is the transition. Sliding would drag the split screen sideways.
                  animation: "fade",
                }}
              />
              <DrinkNotice />
            </RemoteGameProvider>
          </GameProvider>
        </MultiplayerProvider>
      </AdProvider>
    </SettingsProvider>
  );
}
