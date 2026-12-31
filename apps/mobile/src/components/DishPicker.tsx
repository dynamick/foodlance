import { useEffect, useMemo, useState } from 'react';
import {
  BackHandler,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors, radius } from '../theme';
import { allDishes, type DishOption } from '../vision/estimatePlate';

interface Props {
  onPick: (dish: DishOption) => void;
  onClose: () => void;
  /** Hide kcal figures (settings). */
  noNumbers?: boolean;
}

/** Lower case without accents, so "meta" finds "Metà" and "caffe" finds "Caffè". */
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Manual choice of the dish, when the photo is not enough: the whole kcal table,
 * searchable by name. Only dishes with kcal data can be picked, so no number is
 * ever made up for something the app does not know.
 */
export function DishPicker({ onPick, onClose, noNumbers = false }: Props) {
  const [query, setQuery] = useState('');
  const dishes = useMemo(allDishes, []);
  const shown = useMemo(() => {
    const q = normalize(query);
    return q ? dishes.filter((d) => normalize(d.name).includes(q)) : dishes;
  }, [dishes, query]);

  // Registered after the decision overlay's handler, so Back closes the list first.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  return (
    <KeyboardAvoidingView style={styles.layer} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.sheet}>
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            Scegli il piatto
          </Text>
          <Pressable accessibilityRole="button" hitSlop={10} onPress={onClose}>
            <Text style={styles.close}>Chiudi</Text>
          </Pressable>
        </View>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Cerca, per esempio pasta"
          placeholderTextColor={colors.muted}
          style={styles.search}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Cerca il piatto"
        />
        <FlatList
          data={shown}
          keyExtractor={(d) => d.key}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListEmptyComponent={
            <Text style={styles.empty}>
              Nessun piatto con questo nome. L'elenco per ora è breve: se non lo trovi, rifai la foto da più vicino.
            </Text>
          }
          renderItem={({ item }) => (
            <Pressable accessibilityRole="button" onPress={() => onPick(item)} style={styles.row}>
              <Text style={styles.rowName}>{item.name}</Text>
              {noNumbers ? null : (
                <Text style={styles.rowKcal}>
                  {item.kcal.min}–{item.kcal.max} kcal
                </Text>
              )}
            </Pressable>
          )}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    paddingTop: 56,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  sheet: {
    flex: 1,
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  title: { color: colors.ink, fontSize: 20, fontWeight: '600' },
  close: { color: colors.primary, fontSize: 16, fontWeight: '600' },
  search: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.button,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.ink,
    marginBottom: 8,
  },
  separator: { height: 1, backgroundColor: colors.line },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, gap: 12 },
  rowName: { color: colors.ink, fontSize: 16, flexShrink: 1 },
  rowKcal: { color: colors.muted, fontSize: 14 },
  empty: { color: colors.muted, fontSize: 15, lineHeight: 21, paddingVertical: 16 },
});
