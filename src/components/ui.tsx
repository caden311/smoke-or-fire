import React from "react";
import {
  Linking,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from "react-native";
import { C, F } from "../../constants/theme";
import { useScreen } from "../hooks/useScreen";
import { lightHaptic } from "../utils/haptics";
import { SITE } from "../utils/share";

export function Screen({
  children,
  color = C.soot,
  style,
}: {
  children: React.ReactNode;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { width } = useScreen();
  return (
    <View style={[styles.page, { backgroundColor: C.soot }]}>
      <View style={[styles.column, { width, backgroundColor: color }, style]}>{children}</View>
    </View>
  );
}

/** Screen with the standard edges, for setup and result pages. */
export function PaddedScreen({ children }: { children: React.ReactNode }) {
  const { top, bottom, pad } = useScreen();
  return (
    <Screen style={{ paddingTop: top, paddingBottom: bottom, paddingHorizontal: pad }}>{children}</Screen>
  );
}

export function Display({
  children,
  size,
  color = C.bone,
  style,
  heading,
}: {
  children: React.ReactNode;
  size: number;
  color?: string;
  style?: StyleProp<TextStyle>;
  heading?: boolean;
}) {
  return (
    <Text
      accessibilityRole={heading ? "header" : undefined}
      numberOfLines={1}
      style={[
        { fontFamily: F.display, fontSize: size, lineHeight: Math.round(size * 1.05), color, textTransform: "uppercase" },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export function Body({
  children,
  size = 17,
  color = C.bone,
  bold,
  style,
}: {
  children: React.ReactNode;
  size?: number;
  color?: string;
  bold?: boolean;
  style?: StyleProp<TextStyle>;
}) {
  const { fs } = useScreen();
  const fontSize = fs(size);
  return (
    <Text style={[{ fontFamily: bold ? F.bold : F.body, fontSize, lineHeight: Math.round(fontSize * 1.3), color }, style]}>
      {children}
    </Text>
  );
}

const KINDS = {
  bone: { bg: C.bone, fg: C.ink, border: C.bone },
  ink: { bg: C.ink, fg: C.bone, border: C.ink },
  outline: { bg: C.soot, fg: C.bone, border: C.outline },
};

export function Button({
  title,
  onPress,
  kind = "bone",
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  kind?: keyof typeof KINDS;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { s, fs } = useScreen();
  const k = KINDS[kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={() => {
        lightHaptic();
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        { height: Math.max(48, s(64)), backgroundColor: k.bg, borderColor: k.border },
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: fs(19), color: k.fg }}>
        {title}
      </Text>
    </Pressable>
  );
}

export function TextButton({
  title,
  onPress,
  color = C.muted,
  align = "flex-start",
}: {
  title: string;
  onPress: () => void;
  color?: string;
  align?: "flex-start" | "center" | "flex-end";
}) {
  const { fs } = useScreen();
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={8}
      onPress={() => {
        lightHaptic();
        onPress();
      }}
      style={({ pressed }) => [styles.textButton, { alignSelf: align }, pressed && styles.pressed]}
    >
      <Text style={{ fontFamily: F.body, fontSize: fs(17), color }}>{title}</Text>
    </Pressable>
  );
}

/** A link to a page of the site. On the web it is a real anchor, so search engines can follow it. */
export function WebLink({ title, label, href }: { title: string; label?: string; href: string }) {
  const { fs } = useScreen();
  // On our own site, stay on it: previews and localhost should not jump to production.
  const target = href.startsWith(SITE) ? href.slice(SITE.length) : href;
  const web = Platform.OS === "web" ? { href: target } : { onPress: () => Linking.openURL(href) };
  return (
    <Text
      accessibilityRole="link"
      accessibilityLabel={label}
      style={{ fontFamily: F.body, fontSize: fs(16), lineHeight: 44, color: C.muted }}
      {...web}
    >
      {title}
    </Text>
  );
}

export function Field({ label, style, ...props }: TextInputProps & { label: string }) {
  const { s, fs } = useScreen();
  return (
    <TextInput
      accessibilityLabel={label}
      placeholderTextColor="#9AA1A9"
      autoCorrect={false}
      style={[styles.field, { height: Math.max(48, s(56)), fontSize: fs(20) }, style]}
      {...props}
    />
  );
}

/** Two options side by side, one of them chosen. */
export function Toggle<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const { s, fs } = useScreen();
  return (
    <View style={styles.toggle} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            aria-checked={on}
            onPress={() => {
              lightHaptic();
              onChange(o.value);
            }}
            style={[styles.toggleOption, { height: Math.max(48, s(56)), borderColor: on ? C.bone : C.sootRaised }]}
          >
            <Text style={{ fontFamily: F.bold, fontSize: fs(17), color: on ? C.bone : C.muted }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Stepper({
  label,
  value,
  onChange,
  min = 0,
  max = 10,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
}) {
  const { s } = useScreen();
  const step = (by: number, sign: string, name: string) => {
    const off = by < 0 ? value <= min : value >= max;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${label}`}
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={() => {
          lightHaptic();
          onChange(value + by);
        }}
        style={({ pressed }) => [styles.step, pressed && styles.pressed, off && styles.disabled]}
      >
        <Text style={styles.stepText}>{sign}</Text>
      </Pressable>
    );
  };
  return (
    <View style={styles.stepper}>
      <Body bold size={19} style={{ flex: 1 }}>
        {label}
      </Body>
      {step(-1, "\u2212", "Less")}
      <Display size={s(34)} style={{ width: 48, textAlign: "center" }}>
        {value}
      </Display>
      {step(1, "+", "More")}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: "center" },
  column: { flex: 1, overflow: "hidden" },
  button: {
    borderRadius: 6,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.4 },
  textButton: { minHeight: 44, justifyContent: "center" },
  field: {
    borderWidth: 2,
    borderColor: C.outline,
    borderRadius: 6,
    backgroundColor: C.sootRaised,
    color: C.bone,
    fontFamily: F.body,
    paddingHorizontal: 16,
  },
  toggle: { flexDirection: "row", gap: 8 },
  toggleOption: {
    flex: 1,
    borderWidth: 2,
    borderRadius: 6,
    backgroundColor: C.sootRaised,
    alignItems: "center",
    justifyContent: "center",
  },
  stepper: { flexDirection: "row", alignItems: "center", minHeight: 56 },
  step: {
    width: 44,
    height: 44,
    borderRadius: 6,
    backgroundColor: C.smoke,
    alignItems: "center",
    justifyContent: "center",
  },
  stepText: { fontFamily: F.bold, fontSize: 22, color: C.bone },
});
