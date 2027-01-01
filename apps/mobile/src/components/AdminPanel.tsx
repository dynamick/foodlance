import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { currentUserId, fetchAdminStats, fetchFlagHistory, fetchFlagRows, setFlagEnabled } from '../admin/adminAuth';
import {
  EVENT_LABELS,
  RECOGNITION_LABELS,
  authorLabel,
  barScale,
  eventTotals,
  formatCount,
  formatInt,
  formatSum,
  recognitionRate,
  shortDateTime,
  shortDay,
  type AdminStats,
  type Count,
  type FlagChange,
  type FlagRow,
  type Retention,
} from '../admin/panelData';
import { FLAG_DEFINITIONS } from '../flags';
import { useFlags } from '../state/flagsStore';
import { colors, radius } from '../theme';

interface Props {
  busy: boolean;
  onSignOut: () => void;
}

type Tab = 'flags' | 'users' | 'usage';
const TABS: { key: Tab; label: string }[] = [
  { key: 'flags', label: 'Flag' },
  { key: 'users', label: 'Utenti' },
  { key: 'usage', label: 'Utilizzo' },
];
const RANGES = [7, 30, 90] as const;

interface Data {
  stats: AdminStats;
  flags: FlagRow[];
  history: FlagChange[];
  me: string | null;
}

function flagLabel(key: string): string {
  return key in FLAG_DEFINITIONS ? FLAG_DEFINITIONS[key as keyof typeof FLAG_DEFINITIONS].label : key;
}

/** Admin plan phase 5: feature flags, users and usage, read from the server. */
export function AdminPanel({ busy, onSignOut }: Props) {
  const { refresh: refreshAppFlags } = useFlags();
  const [tab, setTab] = useState<Tab>('flags');
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [switching, setSwitching] = useState<string | null>(null);

  const load = useCallback(async (range: number) => {
    setFailed(false);
    try {
      const [stats, flags, history, me] = await Promise.all([
        fetchAdminStats(range),
        fetchFlagRows(),
        fetchFlagHistory(20),
        currentUserId(),
      ]);
      setData({ stats, flags, history, me });
    } catch {
      // Only the kind of failure: no data in logs.
      console.warn('[admin] load failed');
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void load(days).finally(() => setLoading(false));
  }, [days, load]);

  const onRefresh = () => {
    setRefreshing(true);
    void load(days).finally(() => setRefreshing(false));
  };

  // Every switch is confirmed: a flag changes the app for every install.
  const askSwitch = (flag: FlagRow, enabled: boolean) => {
    const label = flagLabel(flag.key);
    Alert.alert(
      enabled ? `Attivare “${label}”?` : `Disattivare “${label}”?`,
      'Vale per tutte le installazioni. Le app lo applicano entro 15 minuti, o alla prossima apertura.',
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: enabled ? 'Attiva' : 'Disattiva',
          onPress: () => {
            setSwitching(flag.key);
            void setFlagEnabled(flag.key, enabled)
              .then(async (ok) => {
                if (!ok) Alert.alert('Modifica non salvata', 'Il server non l’ha confermata. Riprova tra poco.');
                await load(days);
                if (ok) await refreshAppFlags();
              })
              .finally(() => setSwitching(null));
          },
        },
      ],
    );
  };

  return (
    <ScrollView
      contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />}
    >
      <View style={styles.chips} accessibilityRole="tablist">
        {TABS.map((t) => (
          <Chip key={t.key} label={t.label} selected={tab === t.key} onPress={() => setTab(t.key)} role="tab" />
        ))}
      </View>

      {tab !== 'flags' ? (
        <View style={styles.chips}>
          {RANGES.map((r) => (
            <Chip key={r} label={`${r} giorni`} selected={days === r} onPress={() => setDays(r)} small />
          ))}
        </View>
      ) : null}

      {loading && !data ? <ActivityIndicator color={colors.primary} style={styles.spinner} /> : null}

      {failed ? (
        <View style={styles.cardAmber}>
          <Text style={styles.cardBody}>Non riesco a caricare i dati. Controlla la connessione e trascina in basso per riprovare.</Text>
        </View>
      ) : null}

      {data && tab === 'flags' ? (
        <FlagsSection data={data} switching={switching} onSwitch={askSwitch} />
      ) : null}
      {data && tab === 'users' ? <UsersSection stats={data.stats} days={days} /> : null}
      {data && tab === 'usage' ? <UsageSection stats={data.stats} days={days} /> : null}

      {data && tab !== 'flags' ? (
        <Text style={styles.note}>
          Solo le installazioni che hanno attivato le statistiche anonime. I valori da 1 a 4 sono nascosti (“meno di 5”). I
          dati per giorno si aggiornano ogni notte; questi sono di {shortDateTime(data.stats.generatedAt)}.
        </Text>
      ) : null}

      <Pressable style={styles.signOut} onPress={busy ? undefined : onSignOut} accessibilityRole="button">
        <Text style={styles.signOutText}>Esci</Text>
      </Pressable>
    </ScrollView>
  );
}

function FlagsSection({
  data,
  switching,
  onSwitch,
}: {
  data: Data;
  switching: string | null;
  onSwitch: (flag: FlagRow, enabled: boolean) => void;
}) {
  return (
    <>
      {data.flags.length === 0 ? <Text style={styles.intro}>Nessun flag sul server.</Text> : null}
      {data.flags.map((f) => (
        <View key={f.key} style={styles.card}>
          <View style={styles.flagRow}>
            <Text style={styles.cardTitle}>{flagLabel(f.key)}</Text>
            {switching === f.key ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <Switch
                value={f.enabled}
                onValueChange={(v) => onSwitch(f, v)}
                disabled={switching !== null}
                trackColor={{ true: colors.primary, false: colors.line }}
                accessibilityLabel={flagLabel(f.key)}
              />
            )}
          </View>
          {f.description ? <Text style={styles.cardBody}>{f.description}</Text> : null}
          {!(f.key in FLAG_DEFINITIONS) ? <Text style={styles.note}>Non usato da questa versione dell’app.</Text> : null}
          <Text style={styles.note}>
            Ultima modifica: {shortDateTime(f.updatedAt)} · {authorLabel(f.updatedBy, data.me)}
          </Text>
        </View>
      ))}

      <Text style={styles.sectionTitle}>Ultime modifiche</Text>
      {data.history.length === 0 ? <Text style={styles.intro}>Nessuna modifica finora.</Text> : null}
      {data.history.map((h, i) => (
        <Text key={`${h.changedAt}-${i}`} style={styles.historyRow}>
          {shortDateTime(h.changedAt)} · {flagLabel(h.flagKey)}: {h.newEnabled ? 'attivato' : 'disattivato'} ·{' '}
          {authorLabel(h.changedBy, data.me)}
        </Text>
      ))}
    </>
  );
}

function UsersSection({ stats, days }: { stats: AdminStats; days: number }) {
  const rows = stats.daily;
  return (
    <>
      <View style={styles.tiles}>
        <Tile label="Attivi oggi" value={formatCount(stats.active.day)} />
        <Tile label="Ultimi 7 giorni" value={formatCount(stats.active.week)} />
        <Tile label="Ultimi 30 giorni" value={formatCount(stats.active.month)} />
      </View>
      <Tile label="Installazioni che condividono le statistiche" value={formatCount(stats.installsTotal)} wide />

      <Text style={styles.sectionTitle}>Attivi al giorno · {days} giorni</Text>
      <Bars days={rows.map((r) => r.day)} values={rows.map((r) => r.active)} />
      <Text style={styles.cardBody}>Nuove installazioni nel periodo: {formatSum(rows.map((r) => r.newInstalls))}</Text>

      <Text style={styles.sectionTitle}>Ritorno</Text>
      <RetentionRow label="Dopo 1 giorno" value={stats.retention.d1} />
      <RetentionRow label="Dopo 7 giorni" value={stats.retention.d7} />
      <RetentionRow label="Dopo 30 giorni" value={stats.retention.d30} />

      <Text style={styles.sectionTitle}>Sistemi · ultimi 30 giorni</Text>
      <Breakdown values={stats.platforms} labels={{ android: 'Android', ios: 'iOS', unknown: 'Non indicato' }} />
      <Text style={styles.sectionTitle}>Versioni dell’app · ultimi 30 giorni</Text>
      <Breakdown values={stats.versions} labels={{ unknown: 'Non indicata' }} />
    </>
  );
}

function UsageSection({ stats, days }: { stats: AdminStats; days: number }) {
  const rows = stats.daily;
  const totals = eventTotals(rows);
  const rate = recognitionRate(rows);
  const recognition: Record<string, Count> = {};
  for (const r of rows) {
    for (const [k, v] of Object.entries(r.recognition)) {
      recognition[k] = v === null || recognition[k] === null ? null : (recognition[k] ?? 0) + v;
    }
  }
  return (
    <>
      <Text style={styles.sectionTitle}>Piatti registrati al giorno · {days} giorni</Text>
      <Bars days={rows.map((r) => r.day)} values={rows.map((r) => ('dish_logged' in r.events ? r.events.dish_logged! : 0))} />

      <Text style={styles.sectionTitle}>Funzioni usate</Text>
      {Object.keys(EVENT_LABELS).map((name) => {
        const t = totals[name];
        const value = !t ? '0' : t.partial && t.total === 0 ? 'meno di 5 al giorno' : t.partial ? `almeno ${formatInt(t.total)}` : formatInt(t.total);
        return <Line key={name} label={EVENT_LABELS[name]!} value={value} />;
      })}

      <Text style={styles.sectionTitle}>Riconoscimento dei piatti</Text>
      <Tile
        label="Riconosciuti dai modelli"
        value={rate === null ? 'dati insufficienti' : `${rate}%`}
        wide
      />
      <Breakdown values={recognition} labels={RECOGNITION_LABELS} />
    </>
  );
}

function Bars({ days, values }: { days: string[]; values: Count[] }) {
  if (values.length === 0) return <Text style={styles.intro}>Ancora nessun giorno elaborato: i dati arrivano dopo la prima notte.</Text>;
  const bars = barScale(values);
  return (
    <View>
      <View style={styles.bars} accessible accessibilityLabel={`Grafico di ${values.length} giorni`}>
        {bars.map((b, i) => (
          <View key={days[i]} style={styles.barSlot}>
            <View
              style={[
                styles.bar,
                b.hidden ? styles.barHidden : { height: `${Math.max(b.ratio * 100, b.ratio > 0 ? 4 : 1)}%` },
              ]}
            />
          </View>
        ))}
      </View>
      <View style={styles.barAxis}>
        <Text style={styles.note}>{shortDay(days[0] ?? '')}</Text>
        <Text style={styles.note}>{shortDay(days[days.length - 1] ?? '')}</Text>
      </View>
      {bars.some((b) => b.hidden) ? <Text style={styles.note}>Barre chiare: meno di 5.</Text> : null}
    </View>
  );
}

function RetentionRow({ label, value }: { label: string; value: Retention }) {
  const text =
    value.returnedPct === null || value.cohort === null
      ? 'dati insufficienti'
      : `${value.returnedPct}% di ${formatInt(value.cohort)} installazioni`;
  return <Line label={label} value={text} />;
}

function Breakdown({ values, labels }: { values: Record<string, Count>; labels: Record<string, string> }) {
  const entries = Object.entries(values).sort(([, a], [, b]) => (b ?? 0) - (a ?? 0));
  if (entries.length === 0) return <Text style={styles.intro}>Nessun dato.</Text>;
  return (
    <>
      {entries.map(([k, v]) => (
        <Line key={k} label={labels[k] ?? k} value={formatCount(v)} />
      ))}
    </>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.line}>
      <Text style={styles.lineLabel}>{label}</Text>
      <Text style={styles.lineValue}>{value}</Text>
    </View>
  );
}

function Tile({ label, value, wide = false }: { label: string; value: string; wide?: boolean }) {
  return (
    <View style={[styles.tile, wide && styles.tileWide]}>
      <Text style={styles.tileValue}>{value}</Text>
      <Text style={styles.tileLabel}>{label}</Text>
    </View>
  );
}

function Chip({
  label,
  selected,
  onPress,
  small = false,
  role = 'button',
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  small?: boolean;
  role?: 'button' | 'tab';
}): ReactNode {
  return (
    <Pressable
      style={[styles.chip, small && styles.chipSmall, selected && styles.chipSelected]}
      onPress={onPress}
      accessibilityRole={role}
      accessibilityState={{ selected }}
    >
      <Text style={[styles.chipText, small && styles.chipTextSmall, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { gap: 14, paddingBottom: 32 },
  spinner: { marginTop: 32 },
  intro: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  note: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  sectionTitle: { color: colors.ink, fontSize: 17, fontWeight: '700', marginTop: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 9, backgroundColor: colors.line },
  chipSmall: { paddingHorizontal: 12, paddingVertical: 6 },
  chipSelected: { backgroundColor: colors.primary },
  chipText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  chipTextSmall: { fontSize: 13 },
  chipTextSelected: { color: colors.white },
  card: { borderRadius: radius.card, padding: 16, gap: 6, backgroundColor: colors.background },
  cardAmber: { borderRadius: radius.card, padding: 16, backgroundColor: colors.amberLight },
  cardTitle: { color: colors.ink, fontSize: 17, fontWeight: '700', flex: 1 },
  cardBody: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  flagRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  historyRow: { color: colors.ink, fontSize: 14, lineHeight: 20 },
  tiles: { flexDirection: 'row', gap: 8 },
  tile: { flex: 1, borderRadius: radius.button, padding: 12, gap: 2, backgroundColor: colors.background },
  tileWide: { flex: 0 },
  tileValue: { color: colors.ink, fontSize: 20, fontWeight: '700' },
  tileLabel: { color: colors.muted, fontSize: 13, lineHeight: 17 },
  bars: { height: 96, flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { backgroundColor: colors.primary, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  barHidden: { height: 6, backgroundColor: colors.line },
  barAxis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 4 },
  lineLabel: { color: colors.ink, fontSize: 15, flex: 1 },
  lineValue: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  signOut: { paddingVertical: 8, alignSelf: 'flex-start', marginTop: 8 },
  signOutText: { color: colors.amberInk, fontSize: 15, fontWeight: '600' },
});
