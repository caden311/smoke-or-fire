import React, { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { C, F } from "../constants/theme";
import { Body, Button, Display, Field, PaddedScreen, TextButton } from "../src/components/ui";
import { useMultiplayer } from "../src/context/MultiplayerContext";
import { useScreen } from "../src/hooks/useScreen";

const cleanCode = (text: string) => text.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);

/** Join a room or start one. Invite links land here with ?room=CODE. */
export default function OwnPhones() {
  const { joinGame, hostGame, multiplayerStatus, checkMultiplayer } = useMultiplayer();
  const { s } = useScreen();
  const { room } = useLocalSearchParams<{ room?: string }>();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"join" | "host" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    checkMultiplayer();
  }, [checkMultiplayer]);

  useEffect(() => {
    if (typeof room === "string") setCode(cleanCode(room));
  }, [room]);

  const go = async (action: "join" | "host") => {
    const trimmed = name.trim();
    if (!trimmed) return setProblem("Add your name first.");
    if (action === "join" && code.length !== 4) return setProblem("Room codes are 4 letters.");
    setBusy(action);
    setProblem(null);
    try {
      if (action === "join") await joinGame(code, trimmed);
      else await hostGame(trimmed);
      router.replace("/host");
    } catch (error) {
      setProblem(error instanceof Error ? `${error.message}.` : "That didn't work. Try again.");
      setBusy(null);
    }
  };

  return (
    <PaddedScreen>
      <KeyboardAvoidingView style={{ flex: 1, gap: s(12) }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <TextButton title="Back" onPress={() => router.replace("/")} />
        <Display heading size={s(60)}>
          Own phones
        </Display>
        {multiplayerStatus === "unknown" || multiplayerStatus === "checking" ? (
          <Body color={C.muted}>Checking for online rooms</Body>
        ) : multiplayerStatus === "off" ? (
          <Body color={C.muted}>Online rooms aren't available right now. You can still pass one phone around.</Body>
        ) : (
          <>
            <Body color={C.muted}>Your name</Body>
            <Field
              label="Your name"
              value={name}
              maxLength={12}
              autoCapitalize="words"
              onChangeText={(text) => {
                setName(text);
                setProblem(null);
              }}
            />
            <Body color={C.muted} style={{ marginTop: s(8) }}>
              Got a room code?
            </Body>
            <Field
              label="Room code"
              placeholder="ABCD"
              value={code}
              autoCapitalize="characters"
              onChangeText={(text) => {
                setCode(cleanCode(text));
                setProblem(null);
              }}
              onSubmitEditing={() => go("join")}
              style={{
                height: s(92),
                fontFamily: F.display,
                fontSize: s(56),
                letterSpacing: 10,
                textAlign: "center",
              }}
            />
            {problem && <Body color={C.give}>{problem}</Body>}
            <Button title={busy === "join" ? "Joining" : "Join the room"} disabled={!!busy} onPress={() => go("join")} />
            <View style={{ flex: 1 }} />
            <Body color={C.muted}>First one here? Start a room and share the code.</Body>
            <Button
              title={busy === "host" ? "Starting" : "Start a room"}
              kind="outline"
              disabled={!!busy}
              onPress={() => go("host")}
            />
          </>
        )}
      </KeyboardAvoidingView>
    </PaddedScreen>
  );
}
