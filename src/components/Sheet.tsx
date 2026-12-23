import React from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { C } from "../../constants/theme";
import { useScreen } from "../hooks/useScreen";
import { Display } from "./ui";

/** Slides up over the game. Without onClose it has to be answered. */
export default function Sheet({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose?: () => void;
  children: React.ReactNode;
}) {
  const { width, height, s, bottom, pad } = useScreen();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => onClose?.()}>
      <View style={styles.wrap}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          disabled={!onClose}
          accessibilityLabel="Close"
          accessible={!!onClose}
        />
        <View style={[styles.sheet, { width, maxHeight: height * 0.85, padding: pad, paddingBottom: bottom, gap: s(12) }]}>
          <Display heading size={s(44)}>
            {title}
          </Display>
          {children}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: "flex-end", alignItems: "center", backgroundColor: "rgba(0,0,0,0.6)" },
  sheet: { backgroundColor: C.sootRaised, borderTopLeftRadius: 12, borderTopRightRadius: 12 },
});
