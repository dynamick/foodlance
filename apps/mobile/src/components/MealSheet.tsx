import { useEffect, useRef } from 'react';
import { Animated, BackHandler, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { kcalMidpoint, type DayGuidance, type MealSummary } from '@foodlance/budget-engine';
import { dishCountLabel, formatTime, MEAL_LABELS, mealGuideText, mealSlotLabel, mealStatusText } from '../meals';
import type { Dish } from '../state/mealStore';
import { colors, radius } from '../theme';

// Collapsed sheet (Figma 04b) shows only the most recent dishes.
const PREVIEW_COUNT = 3;
// Drag distance that closes the sheet.
const CLOSE_DRAG_PX = 80;

interface Props {
  summary: MealSummary;
  /** Next meal with a budget, for the advice after an over meal. */
  next: DayGuidance['next'];
  /** Dishes of the current meal, newest first. */
  dishes: Dish[];
  expanded: boolean;
  onExpand: () => void;
  onCollapse: () => void;
  onClose: () => void;
  onDelete: (dish: Dish) => void;
  /** Reconcile with the leftovers; offered for dishes with a served snapshot. */
  onLeftovers: (dish: Dish) => void;
  /** Opens the whole-day view (Figma 07 · Oggi). */
  onOpenDay: () => void;
  /** Hide every kcal figure (settings). */
  noNumbers?: boolean;
}

/**
 * Meal panel over the camera. Collapsed (04b): meal, bar and the last dishes.
 * Expanded (04c): every dish of the meal, removable, with the meal total.
 */
export function MealSheet({ summary, next, dishes, expanded, onExpand, onCollapse, onClose, onDelete, onLeftovers, onOpenDay, noNumbers = false }: Props) {
  const slide = useRef(new Animated.Value(400)).current;
  const drag = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.spring(slide, { toValue: 0, useNativeDriver: true, bounciness: 0, speed: 18 }).start();
  }, [slide]);

  // Android back: collapse first, then close.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (expanded) onCollapse();
      else onClose();
      return true;
    });
    return () => sub.remove();
  }, [expanded, onCollapse, onClose]);

  // The responder is created once; it reads the latest callback through a ref.
  // Dragging down collapses the expanded sheet, or closes the collapsed one.
  const onDragDownRef = useRef(onClose);
  onDragDownRef.current = expanded ? onCollapse : onClose;

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > CLOSE_DRAG_PX) onDragDownRef.current();
        Animated.spring(drag, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
      },
    }),
  ).current;

  const progress = summary.progress;
  const guide = mealGuideText(summary.meal, summary.eatenKcal, summary.plannedKcal, next, noNumbers);
  const visible = expanded ? dishes : dishes.slice(0, PREVIEW_COUNT);
  const hidden = dishes.length - visible.length;
  const barColor = progress?.light === 'green' ? colors.green : colors.amber;

  return (
    <>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Chiudi il pannello del pasto" />
      <Animated.View
        style={[styles.sheet, expanded && styles.sheetExpanded, { transform: [{ translateY: Animated.add(slide, drag) }] }]}
        accessibilityViewIsModal
      >
        <View {...pan.panHandlers} style={styles.header}>
          <View style={styles.handle} />
          <View style={styles.titleRow}>
            <Text style={styles.title}>{MEAL_LABELS[summary.meal]}</Text>
            <Text style={styles.muted}>{mealSlotLabel(summary.meal)}</Text>
          </View>

          <View
            style={styles.bar}
            accessibilityRole="progressbar"
            accessibilityLabel={noNumbers ? mealStatusText(summary, true) : `${summary.eatenKcal} kcal su ${summary.plannedKcal} previste`}
          >
            <View style={[styles.barFill, { width: `${(progress?.fillRatio ?? 1) * 100}%`, backgroundColor: barColor }]} />
            {progress ? <View style={[styles.tick, { left: `${progress.plannedTickRatio * 100}%` }]} /> : null}
          </View>
          <View style={styles.titleRow}>
            <Text style={styles.body}>
              {noNumbers ? '' : `${summary.eatenKcal} / ${summary.plannedKcal} kcal`}
            </Text>
            <Text style={styles.muted}>{mealStatusText(summary, noNumbers)}</Text>
          </View>
          {guide ? (
            <Text style={[styles.guide, guide.tone === 'amber' && styles.guideAmber]} accessibilityLiveRegion="polite">
              {guide.text}
            </Text>
          ) : null}
        </View>

        <ScrollView style={expanded ? styles.listExpanded : undefined} scrollEnabled={expanded}>
          {visible.length === 0 ? (
            <Text style={[styles.muted, styles.empty]}>Prima di mangiare: fotografa il piatto e registralo.</Text>
          ) : (
            visible.map((dish) => (
              <View key={dish.id} style={styles.row}>
                <View style={styles.rowText}>
                  <Text style={styles.body} numberOfLines={1}>
                    {dish.name}
                  </Text>
                  <Text style={styles.muted}>{formatTime(dish.eatenAt)}</Text>
                </View>
                {noNumbers ? null : <Text style={styles.kcal}>{kcalMidpoint(dish.kcal)} kcal</Text>}
                {dish.served && !dish.reconciledAt ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Quanto hai mangiato di ${dish.name}?`}
                    hitSlop={10}
                    onPress={() => onLeftovers(dish)}
                    style={styles.delete}
                  >
                    <Text style={styles.leftoversText}>Ne hai mangiato meno?</Text>
                  </Pressable>
                ) : null}
                {expanded ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Elimina ${dish.name}`}
                    hitSlop={10}
                    onPress={() => onDelete(dish)}
                    style={styles.delete}
                  >
                    <Text style={styles.deleteText}>Elimina</Text>
                  </Pressable>
                ) : null}
              </View>
            ))
          )}
        </ScrollView>

        {expanded ? (
          <View style={styles.footer}>
            <View style={styles.titleRow}>
              <Text style={styles.body}>Totale {MEAL_LABELS[summary.meal].toLowerCase()}</Text>
              <Text style={styles.total}>{summary.eatenKcal} kcal</Text>
            </View>
            <Pressable style={styles.primary} accessibilityRole="button" onPress={onClose}>
              <Text style={styles.primaryText}>Torna alla camera</Text>
            </Pressable>
          </View>
        ) : hidden > 0 ? (
          <Pressable style={styles.more} accessibilityRole="button" onPress={onExpand}>
            <Text style={styles.moreText}>Vedi tutti ({dishCountLabel(dishes.length)})</Text>
          </Pressable>
        ) : dishes.length > 0 ? (
          <Pressable style={styles.more} accessibilityRole="button" onPress={onExpand}>
            <Text style={styles.moreText}>Modifica</Text>
          </Pressable>
        ) : null}
        <Pressable style={styles.dayLink} accessibilityRole="button" onPress={onOpenDay}>
          <Text style={styles.dayLinkText}>Vedi la giornata</Text>
        </Pressable>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  guide: { color: colors.primary, fontSize: 15, fontWeight: '600', marginTop: 4 },
  guideAmber: { color: colors.amberInk },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    paddingHorizontal: 24,
    paddingBottom: 32,
  },
  sheetExpanded: { top: 56 },
  header: { paddingTop: 10, paddingBottom: 8, gap: 10 },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.line, marginBottom: 6 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  title: { color: colors.ink, fontSize: 22, fontWeight: '700' },
  body: { color: colors.ink, fontSize: 16 },
  muted: { color: colors.muted, fontSize: 14, flexShrink: 1, textAlign: 'right' },
  bar: { height: 10, borderRadius: 5, backgroundColor: colors.line, overflow: 'visible' },
  barFill: { height: 10, borderRadius: 5 },
  tick: { position: 'absolute', top: -4, width: 2, height: 18, backgroundColor: colors.ink },
  listExpanded: { flex: 1 },
  empty: { textAlign: 'left', paddingVertical: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  rowText: { flex: 1, gap: 2, alignItems: 'flex-start' },
  kcal: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  delete: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.button, backgroundColor: colors.background },
  deleteText: { color: colors.amberInk, fontSize: 14, fontWeight: '600' },
  leftoversText: { color: colors.primary, fontSize: 14, fontWeight: '600' },
  more: { alignSelf: 'center', paddingVertical: 12 },
  moreText: { color: colors.primary, fontSize: 16, fontWeight: '600' },
  dayLink: { alignSelf: 'center', paddingVertical: 10 },
  dayLinkText: { color: colors.muted, fontSize: 15, fontWeight: '600' },
  footer: { gap: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  total: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  primary: {
    height: 56,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: colors.white, fontSize: 17, fontWeight: '600' },
});
