import { LinearGradient } from "expo-linear-gradient";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ANALOG, analogKeyWebShadow, analogShellWebShadow, NeonTube } from "@/components/AnalogHardware";
import { ArmEarButton } from "@/components/ArmEarButton";
import { ChordTreeWindow } from "@/components/ChordTreeWindow";
import { InstrumentSelect } from "@/components/InstrumentSelect";
import { LoopLengthSelector } from "@/components/LoopLengthSelector";
import { LoopsBar } from "@/components/LoopsBar";
import { PitchLabels, PITCH_GUTTER } from "@/components/PitchLabels";
import { Playhead } from "@/components/Playhead";
import { ScratchBar } from "@/components/ScratchBar";
import { StaffGrid } from "@/components/StaffGrid";
import { StatusMarquee } from "@/components/StatusMarquee";
import { TimeArrowButton } from "@/components/TimeArrowButton";
import { TreeSoloSwitch } from "@/components/TreeSoloSwitch";
import { UndoRedo } from "@/components/UndoRedo";
import { FullTimelineIcon, VoiceKnobs } from "@/components/VoiceKnobs";
import { colors } from "@/constants/colors";
import { font, weight } from "@/constants/typography";
import { useChordtry } from "@/hooks/useChordtry";

/** Where the main grid sits on screen — the chordtree window parks its grid here. */
interface GridRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** First guess before the frame reports its real rect (portrait / landscape). */
function guessGridRect(width: number, height: number, landscape: boolean): GridRect {
  const gutter = landscape ? 10 : 14;
  const top = landscape ? 104 : 118;
  const bottom = landscape ? 96 : 116;
  return {
    x: gutter,
    y: top,
    width: Math.max(160, width - gutter * 2),
    height: Math.max(180, height - top - bottom),
  };
}

export default function ChordtryScreen() {
  const app = useChordtry();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const [libraryOpen, setLibraryOpen] = useState(false);
  /** pitch rows the grid settled on — the gutter and the hook follow it exactly */
  const [gridRows, setGridRows] = useState(13);
  /** live rect of the piano-roll frame, shared with the chordtree window */
  const [gridRect, setGridRect] = useState<GridRect>(() => guessGridRect(width, height, isLandscape));
  const gridFrameRef = useRef<React.ComponentRef<typeof View>>(null);

  const measureGrid = useCallback(() => {
    const node = gridFrameRef.current as unknown as {
      measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void;
    } | null;
    node?.measureInWindow?.((x, y, w, h) => {
      if (w > 80 && h > 80) setGridRect({ x, y, width: w, height: h });
    });
  }, []);

  useEffect(() => {
    measureGrid();
    const settle = setTimeout(measureGrid, 400);
    return () => clearTimeout(settle);
  }, [measureGrid, width, height, isLandscape, gridRows]);

  useEffect(() => {
    app.setWindowRows(gridRows);
  }, [app.setWindowRows, gridRows]);

  const highlight = app.chord ? app.chord.pitchClasses : [];

  const occupiedPitches = useMemo(() => {
    const s = new Set<number>();
    for (const n of app.pattern) s.add(n.pitch);
    for (const n of app.liveNotes) s.add(n.pitch);
    return s;
  }, [app.liveNotes, app.pattern]);

  const variations = app.harmonicTree.variations;
  const safeVarIndex = Math.min(Math.max(0, app.variationIndex), Math.max(0, variations.length - 1));
  const activeVar = variations[safeVarIndex] ?? variations[0];
  const showingVariationOnGrid = app.chordTreeOpen && safeVarIndex > 0 && !app.harmonicTree.empty;

  const stepLandscapeVariation = (delta: -1 | 1): void => {
    if (app.harmonicTree.empty || variations.length <= 1) return;
    app.setVariationIndex((safeVarIndex + delta + variations.length) % variations.length);
  };

  return (
    <View style={styles.screen}>
      <View style={styles.wash} pointerEvents="none">
        <LinearGradient
          colors={["rgba(111,180,206,0.14)", "rgba(111,180,206,0)"]}
          start={{ x: 1, y: 0 }}
          end={{ x: 0.1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={["rgba(12,124,102,0.12)", "rgba(12,124,102,0)"]}
          start={{ x: 0, y: 1 }}
          end={{ x: 0.7, y: 0.35 }}
          style={StyleSheet.absoluteFill}
        />
      </View>

      <SafeAreaView style={styles.safe} edges={["top", "bottom", "left", "right"]}>
        <View style={[styles.content, isLandscape && styles.contentLandscape]}>
          <View testID="app-header" style={styles.header}>
            <UndoRedo
              canUndo={app.canUndo}
              canRedo={app.canRedo}
              onUndo={app.undo}
              onRedo={app.redo}
            />

            <View style={styles.headerSpacer} />

            <Text testID="wordmark" style={styles.wordmark}>
              chordtree
            </Text>
          </View>

          <View testID="top-control-row" style={styles.topRow}>
            <StatusMarquee
              text={app.marqueeText}
              phase={app.marqueePhase}
              micState={app.analysisState}
              micLevel={app.analysisLevel}
            />

            <View style={styles.topControls}>
              <ArmEarButton
                armed={app.armed}
                transcribing={app.armed && app.running}
                level={app.analysisLevel}
                analysisState={app.analysisState}
                onPress={app.toggleArm}
              />

              <LoopLengthSelector beats={app.loopBeats} onChange={app.setLoopBeats} />
            </View>

            <Pressable
              testID="top-reorient-button"
              accessibilityRole="button"
              accessibilityLabel="view entire timeline"
              onPress={app.reorientFullTimeline}
              style={({ pressed }) => [
                styles.topFullGridBtn,
                analogKeyWebShadow,
                app.isFullTimeline && styles.topFullGridBtnOn,
                pressed && styles.pressed,
              ]}
            >
              <NeonTube
                color={ANALOG.neonIce}
                glow={ANALOG.neonIceGlow}
                width={16}
                height={2}
                active={app.isFullTimeline}
                style={styles.topFullGridFilament}
              />
              <FullTimelineIcon active={app.isFullTimeline} />
            </Pressable>
          </View>

          {/* Unified Logic Pro DAW Piano Roll assembly */}
          {/* the grid assembly bleeds past the content gutter to both screen edges */}
          <View style={[styles.pianoRollRegion, styles.bleedEdge, isLandscape && styles.bleedEdgeLandscape]}>
            <View style={styles.pianoRollTopRail}>
              <TimeArrowButton
                resolution={app.resolution}
                onCycle={app.cycleResolution}
                width={PITCH_GUTTER}
              />
              <View style={styles.scratchFlex}>
                <ScratchBar
                  viewStart={app.viewStart}
                  visible={app.visible}
                  steps={app.steps}
                  resolution={app.resolution}
                  onScrub={app.setViewStart}
                />
              </View>
            </View>

            <View
              ref={gridFrameRef}
              onLayout={measureGrid}
              style={[styles.pianoRollFrame, styles.frameFlush, analogShellWebShadow]}
            >
              <PitchLabels
                windowStart={app.windowStart}
                morph={0}
                occupiedPitches={occupiedPitches}
                rows={gridRows}
                onScroll={app.scrollWindow}
              />

              <View style={styles.stage}>
                <View style={StyleSheet.absoluteFill} pointerEvents="auto">
                  <StaffGrid
                    windowStart={app.windowStart}
                    pattern={app.pattern}
                    livePitch={app.activePitch}
                    variationNotes={isLandscape && app.chordTreeOpen ? app.variationNotes : []}
                    onRowsChange={setGridRows}
                    highlightPcs={highlight}
                    selected={app.selected}
                    defaultVolume={app.globalVolume}
                    interactive={!app.listening && !(isLandscape && app.chordTreeOpen)}
                    viewStart={app.viewStart}
                    visible={app.visible}
                    resolution={app.resolution}
                    steps={app.steps}
                    onToggle={app.toggleCell}
                    onTapNote={app.tapNoteBlock}
                    onSelect={app.selectNotes}
                    onHoldNote={app.focusNoteForEdit}
                    onResize={app.resizeNoteAt}
                    onMove={app.moveNoteAt}
                    onZoomAt={app.zoomAt}
                    onCancelTapToggle={app.cancelTapToggle}
                    onSeek={app.seekTo}
                    onClear={app.clearLoop}
                    canClear={app.pattern.length > 0}
                  />
                </View>

                <Playhead
                  cursor={app.timeline ?? app.cursor}
                  morph={0}
                  viewStart={app.viewStart}
                  visible={app.visible}
                  recording={app.listening}
                />

                {/* solo switches ride the very top of the grid */}
                <View style={styles.soloFloat}>
                  <TreeSoloSwitch
                    compact
                    soloOriginal={app.soloOriginal}
                    soloTree={app.soloTree}
                    onChangeOriginal={app.setSoloOriginal}
                    onChangeTree={app.setSoloTree}
                  />
                </View>
              </View>
            </View>
          </View>

          {isLandscape && app.chordTreeOpen ? (
            <View testID="landscape-chordtree-carousel" style={styles.landscapeCarousel}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="close chordtree carousel"
                onPress={app.closeChordTree}
                style={({ pressed }) => [styles.carouselBtn, pressed && styles.pressed]}
              >
                <Text style={styles.carouselGlyph}>←</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="previous harmony variation"
                onPress={() => stepLandscapeVariation(-1)}
                style={({ pressed }) => [styles.carouselBtn, pressed && styles.pressed]}
              >
                <Text style={styles.carouselGlyph}>‹</Text>
              </Pressable>

              <View style={styles.carouselCenter}>
                <Text
                  numberOfLines={1}
                  style={[styles.carouselTitle, showingVariationOnGrid && styles.carouselTitleWarm]}
                >
                  {app.harmonicTree.empty ? "place notes to grow tree" : activeVar.title}
                </Text>
                <Text numberOfLines={1} style={styles.carouselSub}>
                  {app.harmonicTree.empty ? "" : app.harmonicTree.keyLabel}
                </Text>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="next harmony variation"
                onPress={() => stepLandscapeVariation(1)}
                style={({ pressed }) => [styles.carouselBtn, pressed && styles.pressed]}
              >
                <Text style={styles.carouselGlyph}>›</Text>
              </Pressable>

              {showingVariationOnGrid ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="apply harmony variation"
                  onPress={app.commitVariation}
                  style={({ pressed }) => [styles.carouselApply, pressed && styles.pressed]}
                >
                  <Text style={styles.carouselApplyText}>apply</Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <>
              {/* Instrument selector with the effect knobs to its right */}
              <View style={styles.controlsRow}>
                <InstrumentSelect instrument={app.instrument} onChange={app.setInstrument} />
                <VoiceKnobs
                  attack={app.attack}
                  delay={app.delay}
                  volume={app.volume}
                  selectionCount={app.selected.length}
                  onChangeAttack={app.setAttack}
                  onChangeDelay={app.setDelay}
                  onChangeVolume={app.setVolume}
                />
              </View>

              {/* Bottom bar: bpm · metronome · play/pause · library · trees · save */}
              <LoopsBar
                loops={app.loops}
                canSave={app.pattern.length > 0}
                highlightTree={app.marqueePhase === "done"}
                bpm={app.bpm}
                onSetBpm={app.setBpm}
                metronomeOn={app.metronomeOn}
                onToggleMetronome={app.toggleMetronome}
                running={app.running}
                paused={app.paused}
                onTogglePlayPause={app.toggleLoop}
                onOpenLibrary={() => setLibraryOpen(true)}
                onSave={() => void app.saveLoop()}
                onLoad={app.loadLoop}
                onDelete={(id) => void app.deleteLoop(id)}
                onOpenChordTree={app.openChordTree}
              />
            </>
          )}
        </View>
      </SafeAreaView>

      {libraryOpen ? (
        <View testID="library-modal" style={styles.libraryOverlay}>
          <View style={styles.libraryCard}>
            <View style={styles.libraryHeader}>
              <Text style={styles.libraryTitle}>library</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="close library"
                onPress={() => setLibraryOpen(false)}
                style={({ pressed }) => [styles.carouselBtn, pressed && styles.pressed]}
              >
                <Text style={styles.carouselGlyph}>×</Text>
              </Pressable>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="save current set"
              disabled={app.pattern.length === 0}
              onPress={() => void app.saveLoop()}
              style={({ pressed }) => [
                styles.librarySaveBtn,
                app.pattern.length === 0 && { opacity: 0.45 },
                pressed && app.pattern.length > 0 && styles.pressed,
              ]}
            >
              <Text style={styles.librarySaveText}>+ save current set</Text>
            </Pressable>

            <ScrollView style={styles.libraryList} contentContainerStyle={{ gap: 6 }}>
              {app.loops.length === 0 ? (
                <Text style={styles.libraryEmpty}>no saved sets yet</Text>
              ) : (
                app.loops.map((entry) => (
                  <View key={entry.id} style={styles.libraryRow}>
                    <Pressable
                      onPress={() => {
                        app.loadLoop(entry.id);
                        setLibraryOpen(false);
                      }}
                      style={({ pressed }) => [styles.libraryLoadArea, pressed && styles.pressed]}
                    >
                      <Text style={styles.libraryItemSymbol}>{entry.symbol}</Text>
                      <Text style={styles.libraryItemMeta}>
                        {entry.bpm} bpm · {entry.notes.length} notes
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`delete ${entry.symbol}`}
                      onPress={() => void app.deleteLoop(entry.id)}
                      style={({ pressed }) => [styles.libraryDeleteBtn, pressed && styles.pressed]}
                    >
                      <Text style={styles.libraryDeleteText}>×</Text>
                    </Pressable>
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      ) : null}

      <ChordTreeWindow
        visible={!isLandscape && app.chordTreeOpen}
        tree={app.harmonicTree}
        pattern={app.pattern}
        variationNotes={app.variationNotes}
        variationIndex={app.variationIndex}
        windowStart={app.windowStart}
        resolution={app.resolution}
        steps={app.steps}
        running={app.running}
        timeline={app.timeline ?? app.cursor}
        soloOriginal={app.soloOriginal}
        soloTree={app.soloTree}
        onSoloOriginalChange={app.setSoloOriginal}
        onSoloTreeChange={app.setSoloTree}
        gridRect={gridRect}
        viewStart={app.viewStart}
        visibleColumns={app.visible}
        gridRows={gridRows}
        onScrub={app.setViewStart}
        onScrollWindow={app.scrollWindow}
        editing={{
          interactive: !app.listening,
          selected: app.selected,
          onToggle: app.toggleCell,
          onSelect: app.selectNotes,
          onHold: app.focusNoteForEdit,
          onResize: app.resizeNoteAt,
          onMove: app.moveNoteAt,
        }}
        onChangeVariation={app.setVariationIndex}
        onCommitVariation={app.commitVariation}
        onTogglePlay={app.toggleLoop}
        onClose={app.closeChordTree}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#090f18",
  },
  wash: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    overflow: "hidden",
  },
  safe: {
    flex: 1,
  },
  content: {
    flex: 1,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 8,
    gap: 5,
    justifyContent: "space-between",
  },
  header: {
    height: 42,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
    paddingHorizontal: 2,
  },
  headerSpacer: {
    flex: 1,
    minWidth: 0,
  },
  wordmark: {
    color: "#ffe9a8",
    fontSize: 34,
    lineHeight: 40,
    fontFamily: font.thin,
    fontWeight: weight.thin,
    letterSpacing: 1.6,
    textTransform: "lowercase",
  },
  topRow: {
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: 6,
  },
  topControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 0,
  },
  contentLandscape: {
    paddingHorizontal: 10,
    paddingTop: 4,
    paddingBottom: 6,
    gap: 4,
  },
  topFullGridBtn: {
    width: 44,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: ANALOG.rimStrong,
    backgroundColor: ANALOG.keyMid,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  topFullGridBtnOn: {
    borderColor: "rgba(184,245,255,0.68)",
  },
  topFullGridFilament: {
    position: "absolute",
    top: 3,
  },
  landscapeCarousel: {
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,184,51,0.34)",
    backgroundColor: "rgba(12,18,26,0.92)",
  },
  carouselBtn: {
    width: 34,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(196,245,255,0.22)",
    backgroundColor: ANALOG.keyMid,
    alignItems: "center",
    justifyContent: "center",
  },
  carouselGlyph: {
    color: ANALOG.bone,
    fontSize: 16,
    lineHeight: 18,
  },
  carouselCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  carouselTitle: {
    color: ANALOG.bone,
    fontFamily: font.medium,
    fontSize: 12,
    letterSpacing: 1.4,
    textTransform: "lowercase",
  },
  carouselTitleWarm: {
    color: "#ffc857",
  },
  carouselSub: {
    color: ANALOG.inkSoft,
    fontFamily: font.mono,
    fontSize: 8.5,
    letterSpacing: 0.8,
  },
  carouselApply: {
    height: 30,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,184,51,0.65)",
    backgroundColor: "rgba(255,176,32,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  carouselApplyText: {
    color: "#ffd166",
    fontFamily: font.mono,
    fontSize: 10,
    letterSpacing: 1.2,
    textTransform: "lowercase",
  },
  pressed: {
    opacity: 0.7,
  },
  libraryOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: "rgba(5,9,15,0.78)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    zIndex: 110,
  },
  libraryCard: {
    width: "100%",
    maxWidth: 360,
    maxHeight: "75%",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ANALOG.rimStrong,
    backgroundColor: "#111822",
    padding: 14,
    gap: 10,
  },
  libraryHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  libraryTitle: {
    color: colors.cream,
    fontFamily: font.thin,
    fontSize: 18,
    letterSpacing: 2,
    textTransform: "lowercase",
  },
  librarySaveBtn: {
    height: 36,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: "rgba(184,245,255,0.42)",
    backgroundColor: ANALOG.keyMid,
    alignItems: "center",
    justifyContent: "center",
  },
  librarySaveText: {
    color: ANALOG.neonIce,
    fontFamily: font.mono,
    fontSize: 11,
    letterSpacing: 1,
  },
  libraryList: {
    maxHeight: 260,
  },
  libraryEmpty: {
    color: ANALOG.inkSoft,
    fontFamily: font.mono,
    fontSize: 11,
    textAlign: "center",
    paddingVertical: 20,
  },
  libraryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: ANALOG.rim,
    backgroundColor: ANALOG.well,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  libraryLoadArea: {
    flex: 1,
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
  },
  libraryItemSymbol: {
    color: ANALOG.bone,
    fontFamily: font.medium,
    fontSize: 13,
  },
  libraryItemMeta: {
    color: ANALOG.inkSoft,
    fontFamily: font.mono,
    fontSize: 10,
  },
  libraryDeleteBtn: {
    width: 26,
    height: 26,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  libraryDeleteText: {
    color: ANALOG.inkSoft,
    fontSize: 16,
    lineHeight: 18,
  },
  pianoRollRegion: {
    flex: 1,
    minHeight: 190,
  },
  /** cancel the content gutter so the grid reaches the screen edges */
  bleedEdge: {
    marginLeft: -14,
    marginRight: -14,
  },
  bleedEdgeLandscape: {
    marginLeft: -10,
    marginRight: -10,
  },
  /** flush corners once the frame sits against the edges */
  frameFlush: {
    borderRadius: 0,
  },
  pianoRollTopRail: {
    flexDirection: "row",
    alignItems: "center",
    gap: 0,
  },
  scratchFlex: {
    flex: 1,
    marginLeft: 4,
  },
  pianoRollFrame: {
    flex: 1,
    flexDirection: "row",
    borderRadius: 7,
    borderWidth: 1,
    borderColor: ANALOG.rimStrong,
    overflow: "hidden",
    backgroundColor: "#141a21",
  },
  stage: {
    flex: 1,
    overflow: "hidden",
    backgroundColor: "#151c23",
  },
  soloFloat: {
    position: "absolute",
    top: 4,
    right: 8,
    zIndex: 36,
  },
  controlsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    zIndex: 40,
  },
});
