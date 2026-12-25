import { Platform } from "react-native";

/**
 * chordtry typography — ultra-light editorial.
 * Avenir Next Ultra Light on iOS and on the web; metal fallbacks elsewhere.
 */
export const font = {
  thin:
    Platform.OS === "ios"
      ? "AvenirNext-UltraLight"
      : Platform.OS === "web"
        ? '"Avenir Next", Avenir, "Helvetica Neue", sans-serif'
        : "sans-serif-thin",
  light:
    Platform.OS === "ios"
      ? "AvenirNext-Regular"
      : Platform.OS === "web"
        ? '"Avenir Next", Avenir, "Helvetica Neue", sans-serif'
        : "sans-serif-light",
  medium:
    Platform.OS === "ios"
      ? "AvenirNext-Medium"
      : Platform.OS === "web"
        ? '"Avenir Next", Avenir, "Helvetica Neue", sans-serif'
        : "sans-serif-medium",
  mono: Platform.OS === "ios" ? "Menlo" : "monospace",
};

/** Weight each family should use so web lands on the right cut. */
export const weight = {
  thin: "100" as const,
  light: "400" as const,
  medium: "500" as const,
};

export const tracking = {
  wide: 3.2,
  normal: 0.8,
  tight: -0.4,
};
