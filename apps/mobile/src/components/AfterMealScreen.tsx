import { useEffect } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { kcalMidpoint } from '@foodlance/budget-engine';
import type { Dish } from '../state/mealStore';
import { colors, radius } from '../theme';

interface Props {
  dish: Dish;
  /** True when the encrypted database is unavailable and the dish lives in memory only. */
  notSaved?: boolean;
  /** Hide kcal figures (settings). */
  noNumbers?: boolean;
  /** Opens the camera on the leftovers to reconcile what was actually eaten. */
  onReopenCamera: () => void;
  onDone: () => void;
  onUndo: () => void;
}

/**
 * State 3 confirmation (Figma 06 · Dopo il pasto): the meal is logged, with a calm
 * summary and the way back to the camera for the leftovers. No celebration, no
 * reproach (design doc §2).
 */
export function AfterMealScreen({ dish, notSaved = false, noNumbers = false, onReopenCamera, onDone, onUndo }: Props) {
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onDone();
      return true;
    });
    return () => sub.remove();
  }, [onDone]);

  return (
    <View style={styles.screen}>
      <View style={styles.header} accessibilityLiveRegion="polite">
        <View style={styles.okIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Text style={styles.okText}>✓</Text>
        </View>
        <Text style={styles.title} accessibilityRole="header">
          Pasto registrato
        </Text>
        <Text style={styles.subtitle}>
          Hai lasciato qualcosa nel piatto? Riapri la fotocamera e lo calcoliamo insieme.
        </Text>
      </View>

      <View style={styles.card}>
        {noNumbers ? (
          <Text style={styles.muted}>La porzione è stata aggiunta al pasto.</Text>
        ) : (
          <>
            <Text style={styles.muted}>Stimato per questo pasto</Text>
            <Text style={styles.kcal}>circa {kcalMidpoint(dish.kcal)} kcal</Text>
            {dish.served ? (
              <Text style={styles.muted}>Su un piatto da circa {kcalMidpoint(dish.served)} kcal</Text>
            ) : null}
          </>
        )}
        {notSaved ? <Text style={styles.warning}>Non salvato: resta solo finché l’app è aperta</Text> : null}
      </View>

      <View style={styles.actions}>
        {dish.served ? (
          <Pressable style={styles.secondary} accessibilityRole="button" onPress={onReopenCamera}>
            <Text style={styles.secondaryText}>Riapri fotocamera</Text>
          </Pressable>
        ) : null}
        <Pressable style={styles.primary} accessibilityRole="button" onPress={onDone}>
          <Text style={styles.primaryText}>Ho finito</Text>
        </Pressable>
        <Pressable style={styles.link} accessibilityRole="button" hitSlop={8} onPress={onUndo}>
          <Text style={styles.linkText}>Annulla registrazione</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.background,
    paddingHorizontal: 24,
    paddingTop: 110,
    paddingBottom: 32,
  },
  header: { alignItems: 'center', gap: 12 },
  okIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  okText: { color: colors.white, fontSize: 32, fontWeight: '700' },
  title: { color: colors.ink, fontSize: 28, fontWeight: '700', textAlign: 'center' },
  subtitle: { color: colors.muted, fontSize: 16, textAlign: 'center', lineHeight: 22 },
  card: { marginTop: 40, backgroundColor: colors.white, borderRadius: radius.card, padding: 20, gap: 6 },
  muted: { color: colors.muted, fontSize: 15 },
  kcal: { color: colors.ink, fontSize: 26, fontWeight: '700' },
  warning: { color: colors.amberInk, fontSize: 14 },
  actions: { marginTop: 'auto', gap: 10 },
  secondary: {
    height: 56,
    borderRadius: radius.button,
    borderWidth: 1.5,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: colors.primary, fontSize: 17, fontWeight: '600' },
  primary: {
    height: 56,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: colors.white, fontSize: 17, fontWeight: '600' },
  link: { alignSelf: 'center', paddingVertical: 6 },
  linkText: { color: colors.muted, fontSize: 15, fontWeight: '600' },
});
