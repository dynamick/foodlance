import { useEffect, useState } from 'react';
import {
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  goalDailyKcal,
  goalIssues,
  minHealthyWeightKg,
  PACE_KG_PER_WEEK,
  type Activity,
  type BodyProfile,
  type GoalIssue,
  type Pace,
  type Sex,
} from '@foodlance/budget-engine';
import { formatKg, goalTargetKcal, localDay, parseNumber } from '../goal';
import { useSettings } from '../state/settingsStore';
import { useWeightStore } from '../state/weightStore';
import { useUsage } from '../state/usageStore';
import { colors, radius } from '../theme';

interface Props {
  onClose: () => void;
}

const SEX_CHOICES: { value: Sex; label: string }[] = [
  { value: 'female', label: 'Donna' },
  { value: 'male', label: 'Uomo' },
  { value: 'unspecified', label: 'Preferisco non dirlo' },
];

const ACTIVITY_CHOICES: { value: Activity; label: string; hint: string }[] = [
  { value: 'sedentary', label: 'Sedentaria', hint: 'Lavoro seduto, poco movimento' },
  { value: 'light', label: 'Leggera', hint: 'Cammino o sport 1–3 volte a settimana' },
  { value: 'moderate', label: 'Moderata', hint: 'Sport 3–5 volte a settimana' },
  { value: 'active', label: 'Intensa', hint: 'Sport quasi tutti i giorni o lavoro fisico' },
];

const PACE_CHOICES: { value: Pace; label: string }[] = [
  { value: 'slow', label: `Tranquillo · circa ${String(PACE_KG_PER_WEEK.slow).replace('.', ',')} kg a settimana` },
  { value: 'normal', label: `Normale · circa ${String(PACE_KG_PER_WEEK.normal).replace('.', ',')} kg a settimana` },
];

function issueText(issue: GoalIssue, heightCm: number): string {
  switch (issue) {
    case 'minor':
      return 'Sotto i 18 anni l’obiettivo di peso va definito con un professionista: l’app resta un diario.';
    case 'age':
      return 'Controlla l’età (tra 18 e 100 anni).';
    case 'height':
      return 'Controlla l’altezza, in centimetri (tra 120 e 230).';
    case 'weight':
      return 'Controlla il peso attuale, in kg.';
    case 'targetWeight':
      return 'Controlla il peso obiettivo, in kg.';
    case 'targetBelowHealthy':
      return `Il peso obiettivo è sotto la soglia di normopeso per la tua altezza: il minimo accettato è ${formatKg(minHealthyWeightKg(heightCm))}.`;
  }
}

function Chips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.chips} accessibilityRole="radiogroup">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={[styles.chip, selected && styles.chipSelected]}
          >
            <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function NumberField({
  label,
  unit,
  value,
  onChange,
}: {
  label: string;
  unit: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={onChange}
          keyboardType="decimal-pad"
          accessibilityLabel={`${label} in ${unit}`}
          maxLength={5}
        />
        <Text style={styles.unit}>{unit}</Text>
      </View>
    </View>
  );
}

/**
 * Figma 09 · Obiettivo di peso (guide phase 2). Computes the daily target from body
 * data and the target weight, within safety limits. Opened from Settings and "Oggi".
 */
export function GoalScreen({ onClose }: Props) {
  const { settings, setSetting } = useSettings();
  const { weighIns, addWeighIn, deleteWeighIns } = useWeightStore();
  const usage = useUsage();
  const p = settings.profile;
  const g = settings.weightGoal;
  const latestKg = weighIns[0]?.kg ?? g?.startKg;

  const [consent, setConsent] = useState(settings.healthConsent);
  const [excluded, setExcluded] = useState(false);
  const [sex, setSex] = useState<Sex | null>(p?.sex ?? null);
  const [age, setAge] = useState(p ? String(p.age) : '');
  const [height, setHeight] = useState(p ? String(p.heightCm) : '');
  const [weight, setWeight] = useState(latestKg ? String(latestKg).replace('.', ',') : '');
  const [target, setTarget] = useState(g ? String(g.targetKg).replace('.', ',') : '');
  const [activity, setActivity] = useState<Activity | null>(p?.activity ?? null);
  const [pace, setPace] = useState<Pace>(g?.pace ?? 'slow');

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  const profile: BodyProfile | null =
    sex && activity ? { sex, activity, age: parseNumber(age), heightCm: parseNumber(height) } : null;
  const currentKg = parseNumber(weight);
  const targetKg = parseNumber(target);
  const complete = !!profile && age !== '' && height !== '' && weight !== '' && target !== '';
  const issues = profile && complete ? goalIssues(profile, currentKg, targetKg) : [];
  const preview = profile && complete && issues.length === 0 ? goalDailyKcal(profile, currentKg, { targetKg, pace }) : null;
  const canSave = consent && !excluded && !!preview;

  const save = () => {
    if (!profile || !preview) return;
    const today = localDay(new Date());
    // A new target weight restarts the expected trend from today; same target keeps the start.
    const goal =
      g && g.targetKg === targetKg && g.pace === pace ? g : { startKg: currentKg, targetKg, pace, startDay: today };
    setSetting('healthConsent', true);
    setSetting('profile', profile);
    setSetting('weightGoal', goal);
    setSetting('dailyTargetKcal', goalTargetKcal(profile, goal, currentKg));
    addWeighIn({ day: today, kg: currentKg });
    usage.track('goal_set');
    onClose();
  };

  const remove = () => {
    Alert.alert(
      'Togliere l’obiettivo di peso?',
      'Verranno cancellati dal telefono peso, altezza, età e tutte le pesate. L’obiettivo di kcal resta quello attuale e potrai cambiarlo a mano.',
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Togli e cancella',
          style: 'destructive',
          onPress: () => {
            setSetting('weightGoal', null);
            setSetting('profile', null);
            setSetting('healthConsent', false);
            deleteWeighIns();
            onClose();
          },
        },
      ],
    );
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          Obiettivo di peso
        </Text>
        <Pressable accessibilityRole="button" hitSlop={12} onPress={onClose}>
          <Text style={styles.close}>Chiudi</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        <Text style={styles.intro}>
          Dai tuoi dati stimo quante kcal ti servono al giorno e quante prenderne per arrivare al peso che vuoi, con
          calma e senza scendere sotto limiti di sicurezza.
        </Text>

        <View style={styles.switchRow}>
          <Text style={styles.switchText}>
            Acconsento all’uso di peso, altezza ed età per calcolare l’obiettivo. Restano cifrati su questo telefono e
            non vengono inviati a nessuno.
          </Text>
          <Switch
            value={consent}
            onValueChange={setConsent}
            trackColor={{ true: colors.primary, false: colors.line }}
            accessibilityLabel="Consenso all’uso dei dati del peso"
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.switchText}>Sono in gravidanza o allatto, oppure ho o ho avuto un disturbo alimentare</Text>
          <Switch
            value={excluded}
            onValueChange={setExcluded}
            trackColor={{ true: colors.amber, false: colors.line }}
            accessibilityLabel="Gravidanza, allattamento o disturbo alimentare"
          />
        </View>
        {excluded ? (
          <Text style={styles.warn}>
            In questi casi l’obiettivo va definito con un medico o un professionista della nutrizione. Puoi usare l’app
            come diario e impostare le kcal a mano nelle Impostazioni.
          </Text>
        ) : null}

        <Text style={styles.label}>Sesso (serve solo per la stima)</Text>
        <Chips options={SEX_CHOICES} value={sex} onChange={setSex} />

        <View style={styles.fields}>
          <NumberField label="Età" unit="anni" value={age} onChange={setAge} />
          <NumberField label="Altezza" unit="cm" value={height} onChange={setHeight} />
        </View>
        <View style={styles.fields}>
          <NumberField label="Peso attuale" unit="kg" value={weight} onChange={setWeight} />
          <NumberField label="Peso obiettivo" unit="kg" value={target} onChange={setTarget} />
        </View>

        <Text style={styles.label}>Attività fisica</Text>
        <Chips options={ACTIVITY_CHOICES} value={activity} onChange={setActivity} />
        {activity ? <Text style={styles.hint}>{ACTIVITY_CHOICES.find((a) => a.value === activity)?.hint}</Text> : null}

        <Text style={styles.label}>Ritmo</Text>
        <Chips options={PACE_CHOICES} value={pace} onChange={setPace} />

        {issues.map((i) => (
          <Text key={i} style={styles.warn}>
            {issueText(i, parseNumber(height))}
          </Text>
        ))}

        {preview && !excluded ? (
          <View style={styles.card} accessibilityLiveRegion="polite">
            <Text style={styles.cardTitle}>Circa {preview.targetKcal} kcal al giorno</Text>
            <Text style={styles.cardBody}>
              {preview.maintaining
                ? `Sei già al peso obiettivo: è il tuo fabbisogno stimato, per mantenerlo.`
                : `Fabbisogno stimato circa ${preview.needKcal} kcal, meno circa ${preview.deficitKcal} kcal per il ritmo scelto.`}
              {preview.limitedBy === 'maxDeficit' ? ' Ho ridotto il taglio per non scendere troppo rispetto al fabbisogno.' : ''}
              {preview.limitedBy === 'minimum' ? ' Non scendo sotto 1200 kcal al giorno: il ritmo sarà più lento.' : ''}
            </Text>
          </View>
        ) : null}

        <Text style={styles.note}>
          Stima indicativa (formula di Mifflin-St Jeor e fattori di attività comuni): non sostituisce il parere di un
          medico o di un professionista della nutrizione.
        </Text>

        {g ? (
          <Pressable accessibilityRole="button" onPress={remove} style={styles.removeButton}>
            <Text style={styles.removeText}>Togli l’obiettivo e cancella i dati del peso</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      <Pressable
        style={[styles.primary, !canSave && styles.primaryDisabled]}
        accessibilityRole="button"
        accessibilityState={{ disabled: !canSave }}
        disabled={!canSave}
        onPress={save}
      >
        <Text style={styles.primaryText}>{consent ? 'Salva l’obiettivo' : 'Serve il consenso per salvare'}</Text>
      </Pressable>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.white,
    paddingHorizontal: 24,
    paddingTop: 72,
    paddingBottom: 32,
  },
  header: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 16 },
  title: { color: colors.ink, fontSize: 28, fontWeight: '700' },
  close: { color: colors.primary, fontSize: 16, fontWeight: '600' },
  list: { gap: 14, paddingBottom: 24 },
  intro: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  switchText: { color: colors.ink, fontSize: 15, lineHeight: 21, flex: 1 },
  label: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  hint: { color: colors.muted, fontSize: 14, marginTop: -6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colors.line },
  chipSelected: { backgroundColor: colors.primary },
  chipText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  chipTextSelected: { color: colors.white },
  fields: { flexDirection: 'row', gap: 12 },
  field: { flex: 1, gap: 6 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1,
    height: 48,
    borderRadius: radius.button,
    borderWidth: 1.5,
    borderColor: colors.line,
    paddingHorizontal: 12,
    color: colors.ink,
    fontSize: 17,
  },
  unit: { color: colors.muted, fontSize: 15 },
  warn: { color: colors.amberInk, fontSize: 15, lineHeight: 21 },
  card: { borderRadius: radius.card, padding: 16, gap: 6, backgroundColor: '#E4F0EA' },
  cardTitle: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  cardBody: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  note: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  removeButton: { paddingVertical: 8 },
  removeText: { color: colors.amberInk, fontSize: 15, fontWeight: '600' },
  primary: {
    height: 56,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryDisabled: { opacity: 0.5 },
  primaryText: { color: colors.white, fontSize: 17, fontWeight: '600' },
});
