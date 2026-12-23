import { Platform, Share } from "react-native";

export const SITE = "https://smokeorfire.vientapps.com";

/** Opens the share menu, or copies where there isn't one. Says which, so the button can confirm a copy. */
export async function shareText(text: string, url: string): Promise<"shared" | "copied" | "failed"> {
  const message = `${text}\n${url}`;
  try {
    if (Platform.OS !== "web") {
      await Share.share({ message });
      return "shared";
    }
    // Desktop share menus are clumsy, so only phones and tablets get one.
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ text, url });
      return "shared";
    }
    await navigator.clipboard.writeText(message);
    return "copied";
  } catch (error) {
    // Closing the share menu lands here too.
    console.log("[SHARE]", error);
    return "failed";
  }
}
