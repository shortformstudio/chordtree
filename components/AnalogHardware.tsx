import { LinearGradient } from "expo-linear-gradient";
import React from "react";
import { Platform, StyleSheet, View, type ViewStyle } from "react-native";

/**
 * Heavyweight machined dark-metal analog palette + sparse pastel neon-tube accents.
 */
export const ANALOG = {
  metal0: "#3d4445",
  metal1: "#232b2e",
  metal2: "#141a1d",
  metal3: "#0f1318",
  keyTop: "#2f383b",
  keyMid: "#1b2226",
  keyDeep: "#11161a",
  well: "#0a0e13",
  wellBorder: "rgba(255,255,255,0.07)",
  rim: "#333842",
  rimStrong: "#46525a",
  bone: "#f2efe9",
  taupe: "#7a7065",
  screwDark: "#384344",
  ink: "#c9dde0",
  inkSoft: "#90afb4",
  inkMuted: "#58797c",

  /** Sparse pastel neon-tube highlights — luminous pale cores + soft colored bloom */
  neonIce: "#c4f5ff",
  neonIceGlow: "rgba(110, 231, 249, 0.72)",
  neonMint: "#bbf7d0",
  neonMintGlow: "rgba(110, 231, 183, 0.68)",
  neonPeach: "#fecdd3",
  neonPeachGlow: "rgba(251, 146, 160, 0.68)",
  neonButter: "#fef0b8",
  neonButterGlow: "rgba(250, 214, 105, 0.66)",
  neonLilac: "#e9d5ff",
  neonLilacGlow: "rgba(196, 167, 255, 0.66)",
} as const;

export function HardwareScrew({
  size = 9,
  style,
}: {
  size?: number;
  style?: ViewStyle;
}) {
  const webStyle =
    Platform.OS === "web"
      ? ({
          backgroundImage:
            "radial-gradient(circle at 35% 30%, #f2efe9, #7a7065 60%, #384344)",
          boxShadow: "inset 0 1px 2px rgba(0,0,0,0.85), 0 1px 1px rgba(0,0,0,0.45)",
        } as unknown as ViewStyle)
      : undefined;

  return (
    <View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          width: size,
          height: size,
          borderRadius: size / 2,
          overflow: "hidden",
          backgroundColor: ANALOG.taupe,
          zIndex: 3,
        },
        style,
        webStyle,
      ]}
    >
      {Platform.OS !== "web" ? (
        <LinearGradient
          colors={[ANALOG.bone, ANALOG.taupe, ANALOG.screwDark]}
          start={{ x: 0.25, y: 0.2 }}
          end={{ x: 0.85, y: 0.9 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <View
        style={{
          position: "absolute",
          left: 1,
          right: 1,
          top: Math.floor(size / 2) - 0.5,
          height: 1.4,
          backgroundColor: ANALOG.screwDark,
          transform: [{ rotate: "40deg" }],
        }}
      />
    </View>
  );
}

/**
 * Heavyweight brushed dark-metal faceplate background layers (drop inside any
 * `overflow: "hidden"` container).
 */
export function MetalFaceplate({
  screws = false,
  screwInset = 6,
  screwSize = 9,
  washOpacity = 0.22,
}: {
  screws?: boolean;
  screwInset?: number;
  screwSize?: number;
  washOpacity?: number;
}) {
  const webGrain =
    Platform.OS === "web"
      ? ({
          backgroundImage:
            "repeating-linear-gradient(90deg, rgba(255,255,255,0.022) 0 1px, transparent 1px 3px)",
        } as unknown as ViewStyle)
      : undefined;

  return (
    <>
      <LinearGradient
        pointerEvents="none"
        colors={[ANALOG.metal0, ANALOG.metal1, ANALOG.metal2, ANALOG.metal3]}
        locations={[0, 0.1, 0.36, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        pointerEvents="none"
        colors={[`rgba(14,59,110,${washOpacity})`, "rgba(14,59,110,0)"]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 0.45 }}
        style={StyleSheet.absoluteFill}
      />
      {Platform.OS === "web" ? (
        <View pointerEvents="none" style={[styles.grain, webGrain]} />
      ) : null}
      {screws ? (
        <>
          <HardwareScrew size={screwSize} style={{ left: screwInset, top: screwInset }} />
          <HardwareScrew size={screwSize} style={{ right: screwInset, top: screwInset }} />
          <HardwareScrew size={screwSize} style={{ left: screwInset, bottom: screwInset }} />
          <HardwareScrew size={screwSize} style={{ right: screwInset, bottom: screwInset }} />
        </>
      ) : null}
    </>
  );
}

/** Sparse glowing pastel neon-tube filament bar or pip. */
export function NeonTube({
  color,
  glow,
  width = 16,
  height = 2,
  active = true,
  style,
}: {
  color: string;
  glow: string;
  width?: number | `${number}%`;
  height?: number;
  active?: boolean;
  style?: ViewStyle;
}) {
  const webGlow =
    Platform.OS === "web" && active
      ? ({
          boxShadow: `0 0 6px ${color}, 0 0 14px ${glow}`,
        } as unknown as ViewStyle)
      : undefined;

  return (
    <View
      pointerEvents="none"
      style={[
        {
          width,
          height,
          borderRadius: height,
          backgroundColor: active ? color : "rgba(144,175,180,0.20)",
          opacity: active ? 1 : 0.55,
          shadowColor: color,
          shadowOpacity: active ? 0.9 : 0,
          shadowRadius: active ? 6 : 0,
          shadowOffset: { width: 0, height: 0 },
        },
        style,
        webGlow,
      ]}
    />
  );
}

export const analogShellWebShadow: ViewStyle =
  Platform.OS === "web"
    ? ({
        boxShadow:
          "inset 0 1px 0 rgba(242,239,233,0.16), inset 0 -1px 0 rgba(0,0,0,0.8), 0 10px 24px rgba(0,0,0,0.52)",
      } as unknown as ViewStyle)
    : {};

export const analogKeyWebShadow: ViewStyle =
  Platform.OS === "web"
    ? ({
        backgroundImage: "linear-gradient(180deg, #2f383b 0%, #1b2226 52%, #11161a 100%)",
        boxShadow:
          "inset 0 1px 0 rgba(242,239,233,0.18), inset 0 -2px 3px rgba(0,0,0,0.75), 0 3px 7px rgba(0,0,0,0.55)",
      } as unknown as ViewStyle)
    : {};

export const analogWellWebShadow: ViewStyle =
  Platform.OS === "web"
    ? ({
        boxShadow:
          "inset 0 2px 5px rgba(0,0,0,0.85), inset 0 -1px 0 rgba(255,255,255,0.06)",
      } as unknown as ViewStyle)
    : {};

const styles = StyleSheet.create({
  grain: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    opacity: 0.55,
  },
});
