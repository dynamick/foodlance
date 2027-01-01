import { useEffect, useState, type ReactNode } from 'react';
import { Alert, BackHandler, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { ensureReminderPermission, EVENING_HOUR, remindersAvailable, WEIGH_IN_HOUR } from '../notifications';
import {
  DAILY_TARGET_MAX,
  DAILY_TARGET_MIN,
  DAILY_TARGET_STEP,
  useSettings,
} from '../state/settingsStore';
import { colors, radius } from '../theme';
import { useUsage } from '../state/usageStore';
import { adminAvailable, hasStoredAdminSession } from '../admin/adminAuth';
import { prepareAds, showAdPrivacyOptions } from '../ads/ads';
import { useFlag } from '../state/flagsStore';

interface Props {
  onClose: () => void;
  /** Deletes every dish, setting and the database key. */
  onEraseData: () => Promise<void>;
  /** Opens Figma 09 · Obiettivo di peso. */
  onOpenGoal: () => void;
  /** Opens the admin sign-in (admin plan phase 4). */
  onOpenAdmin: () => void;
}

type Open = 'goal' | 'privacy' | null;

/** Full privacy policy on the project site. */
const PRIVACY_URL = 'https://dynamick.it/foodlance/privacy.html';

function Row({
  label,
  value,
  onPress,
  right,
  expanded,
  children,
}: {
  label: string;
  value?: string;
  onPress?: () => void;
  right?: ReactNode;
  expanded?: boolean;
  children?: ReactNode;
}) {
  return (
    <View style={styles.rowWrap}>
      <Pressable
        style={styles.row}
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityState={onPress ? { expanded: !!expanded } : undefined}
      >
        <Text style={styles.rowLabel}>{label}</Text>
        {right ?? <Text style={[styles.rowValue, onPress && styles.rowAction]}>{value}</Text>}
      </Pressable>
      {expanded ? <View style={styles.panel}>{children}</View> : null}
    </View>
  );
}

/**
 * Figma 08 · Impostazioni: few, idiot-proof settings. Opened from "Oggi".
 */
export function SettingsScreen({ onClose, onEraseData, onOpenGoal, onOpenAdmin }: Props) {
  const { settings, setSetting } = useSettings();
  const usage = useUsage();
  const [open, setOpen] = useState<Open>(null);
  const [erasing, setErasing] = useState(false);
  // Google requires a way back to the ad consent form; only when banners are on.
  const adsOn = useFlag('ads_banner');
  const [adChoices, setAdChoices] = useState(false);
  useEffect(() => {
    if (!adsOn) return;
    let cancelled = false;
    void prepareAds().then((s) => !cancelled && setAdChoices(s.privacyOptionsRequired));
    return () => {
      cancelled = true;
    };
  }, [adsOn]);

  // Local check only (no network): a valid admin session turns the row into a shortcut.
  const [adminSession, setAdminSession] = useState(false);
  useEffect(() => {
    let cancelled = false;
    if (adminAvailable()) void hasStoredAdminSession().then((v) => !cancelled && setAdminSession(v));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  const toggle = (which: Exclude<Open, null>) => setOpen((o) => (o === which ? null : which));
  const target = settings.dailyTargetKcal;

  // Turning a reminder on asks the system permission first; off needs nothing.
  const setReminder = (key: 'eveningReminder' | 'weighInReminder', on: boolean) => {
    if (!on) {
      setSetting(key, false);
      return;
    }
    ensureReminderPermission()
      .then((granted) => {
        if (granted) {
          setSetting(key, true);
          usage.track('reminder_enabled');
          return;
        }
        Alert.alert('Notifiche disattivate', 'Puoi attivarle dalle Impostazioni del telefono.', [
          { text: 'Annulla', style: 'cancel' },
          { text: 'Apri Impostazioni', onPress: () => void Linking.openSettings() },
        ]);
      })
      .catch(() => Alert.alert('Promemoria non disponibili', 'Aggiorna l’app all’ultima versione per usarli.'));
  };

  // Turning the statistics off also asks the server to delete what it received.
  const setStats = (on: boolean) => {
    if (on) {
      usage.setConsent(true);
      return;
    }
    Alert.alert(
      'Disattivare le statistiche anonime?',
      'Smettiamo di raccoglierle e chiediamo al server di cancellare quelle già ricevute da questo telefono.',
      [
        { text: 'Annulla', style: 'cancel' },
        { text: 'Disattiva', onPress: () => usage.setConsent(false) },
      ],
    );
  };

  const confirmErase = () => {
    Alert.alert(
      'Cancellare tutti i dati?',
      'Verranno eliminati dal telefono tutti i pasti registrati e le impostazioni. Se hai attivato le statistiche anonime, chiediamo anche al server di cancellarle. L’operazione non si può annullare.',
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Cancella tutto',
          style: 'destructive',
          onPress: () => {
            setErasing(true);
            onEraseData()
              .then(() => Alert.alert('Dati cancellati', 'Sul telefono non resta nessun pasto registrato.'))
              .catch(() => Alert.alert('Non è stato possibile cancellare i dati', 'Riprova tra poco.'))
              .finally(() => setErasing(false));
          },
        },
      ],
    );
  };

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          Impostazioni
        </Text>
        <Pressable accessibilityRole="button" hitSlop={12} onPress={onClose}>
          <Text style={styles.close}>Chiudi</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        <Row
          label="Obiettivo"
          value={settings.noNumbers ? 'Modifica' : `${target} kcal al giorno`}
          onPress={() => toggle('goal')}
          expanded={open === 'goal'}
        >
          {settings.weightGoal ? (
            <>
              <Text style={styles.panelText}>Calcolato dal tuo obiettivo di peso e aggiornato a ogni pesata.</Text>
              <Pressable style={styles.goalButton} accessibilityRole="button" onPress={onOpenGoal}>
                <Text style={styles.goalButtonText}>Modifica l’obiettivo di peso</Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.stepper}>
                <Pressable
                  style={styles.stepButton}
                  accessibilityRole="button"
                  accessibilityLabel="Diminuisci l’obiettivo"
                  disabled={target <= DAILY_TARGET_MIN}
                  onPress={() => setSetting('dailyTargetKcal', target - DAILY_TARGET_STEP)}
                >
                  <Text style={styles.stepText}>−</Text>
                </Pressable>
                <Text style={styles.stepValue} accessibilityLiveRegion="polite">
                  {target} kcal
                </Text>
                <Pressable
                  style={styles.stepButton}
                  accessibilityRole="button"
                  accessibilityLabel="Aumenta l’obiettivo"
                  disabled={target >= DAILY_TARGET_MAX}
                  onPress={() => setSetting('dailyTargetKcal', target + DAILY_TARGET_STEP)}
                >
                  <Text style={styles.stepText}>+</Text>
                </Pressable>
              </View>
              <Text style={styles.panelText}>
                È il totale della giornata, diviso tra i pasti. Se non sai quale valore scegliere, chiedi a un
                professionista della nutrizione.
              </Text>
              <Pressable style={styles.goalButton} accessibilityRole="button" onPress={onOpenGoal}>
                <Text style={styles.goalButtonText}>Calcolalo dal peso che vuoi raggiungere</Text>
              </Pressable>
            </>
          )}
        </Row>

        <Row
          label="Modalità senza numeri"
          right={
            <Switch
              value={settings.noNumbers}
              onValueChange={(v) => setSetting('noNumbers', v)}
              trackColor={{ true: colors.primary, false: colors.line }}
              accessibilityLabel="Modalità senza numeri"
            />
          }
        />
        <Text style={styles.hint}>Nasconde le calorie: restano il semaforo, la porzione e le parole.</Text>

        <Row
          label={`Riepilogo serale · ore ${EVENING_HOUR}`}
          right={
            <Switch
              value={settings.eveningReminder}
              disabled={!remindersAvailable}
              onValueChange={(v) => setReminder('eveningReminder', v)}
              trackColor={{ true: colors.primary, false: colors.line }}
              accessibilityLabel="Riepilogo serale"
            />
          }
        />
        <Row
          label={`Promemoria pesata · ore ${WEIGH_IN_HOUR}`}
          right={
            <Switch
              value={settings.weighInReminder && !!settings.weightGoal}
              disabled={!remindersAvailable || !settings.weightGoal}
              onValueChange={(v) => setReminder('weighInReminder', v)}
              trackColor={{ true: colors.primary, false: colors.line }}
              accessibilityLabel="Promemoria della pesata"
            />
          }
        />
        <Text style={styles.hint}>
          {settings.weightGoal
            ? 'Una volta a settimana, nello stesso giorno in cui hai impostato l’obiettivo. Le notifiche non mostrano kcal né peso.'
            : 'Il promemoria della pesata si attiva con l’obiettivo di peso. Le notifiche non mostrano kcal né peso.'}
        </Text>

        {usage.available ? (
          <>
            <Row
              label="Statistiche anonime"
              right={
                <Switch
                  value={settings.statsConsent}
                  onValueChange={setStats}
                  trackColor={{ true: colors.primary, false: colors.line }}
                  accessibilityLabel="Statistiche anonime"
                />
              }
            />
            <Text style={styles.hint}>
              Facoltative e spente finché non le attivi. Ci dicono solo quante persone usano l’app e quali funzioni: mai
              piatti, kcal, peso o foto. Puoi spegnerle quando vuoi.
            </Text>
          </>
        ) : null}

        <Row label="Foto e privacy" value="Gestisci" onPress={() => toggle('privacy')} expanded={open === 'privacy'}>
          <Text style={styles.panelText}>
            Le foto non vengono mai salvate: restano in memoria solo mentre decidi la porzione, poi
            vengono scartate.
          </Text>
          <Text style={styles.panelText}>
            I pasti registrati restano sul telefono, in un archivio cifrato con una chiave che non lascia il
            dispositivo. Non vengono inviati a nessun server.
          </Text>
          <Text style={styles.panelText}>
            Solo se attivi le statistiche anonime, l’app invia un codice casuale (non legato a te) e conteggi come
            “app aperta” o “piatto registrato” con il giorno, la versione dell’app e del sistema e la lingua. Niente
            piatti, kcal, peso o foto. Spegnendole o cancellando i dati, chiediamo al server di cancellarle.
          </Text>
          <Text style={styles.panelText}>
            Peso, altezza ed età servono solo per l’obiettivo di peso, con il tuo consenso, e restano nello stesso
            archivio cifrato. Togliendo l’obiettivo vengono cancellati.
          </Text>
          {adsOn ? (
            <Text style={styles.panelText}>
              In fondo a “Oggi” e ad “Andamento” può comparire un banner di Google AdMob, dopo il consenso richiesto da
              Google. Chiediamo solo annunci non personalizzati; Google tratta dati del dispositivo come l’indirizzo IP.
              A Google non arrivano pasti, peso o altri dati dell’app.
            </Text>
          ) : null}
          <Pressable onPress={() => void Linking.openURL(PRIVACY_URL)} accessibilityRole="link" hitSlop={8}>
            <Text style={styles.link}>Leggi l’informativa completa</Text>
          </Pressable>
        </Row>

        {adsOn && adChoices ? (
          <Row
            label="Preferenze annunci"
            value="Apri"
            onPress={() =>
              void showAdPrivacyOptions().then((ok) => {
                if (!ok) Alert.alert('Non disponibile', 'Riprova tra poco.');
              })
            }
          />
        ) : null}

        <Row label="Cancella i miei dati" value={erasing ? 'In corso…' : 'Apri'} onPress={erasing ? undefined : confirmErase} />

        {adminAvailable() ? (
          <Row label={adminSession ? 'Pannello amministratore' : 'Amministrazione'} value="Apri" onPress={onOpenAdmin} />
        ) : null}
      </ScrollView>

      <Text style={styles.note}>Le stime sono indicative e non sostituiscono il parere di un professionista.</Text>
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
    backgroundColor: colors.white,
    paddingHorizontal: 24,
    paddingTop: 72,
    paddingBottom: 32,
  },
  header: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 16 },
  title: { color: colors.ink, fontSize: 28, fontWeight: '700' },
  close: { color: colors.primary, fontSize: 16, fontWeight: '600' },
  list: { paddingBottom: 24 },
  rowWrap: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 56, gap: 12 },
  rowLabel: { color: colors.ink, fontSize: 17, flexShrink: 1 },
  rowValue: { color: colors.muted, fontSize: 16 },
  rowAction: { color: colors.primary, fontWeight: '600' },
  panel: { paddingBottom: 16, gap: 10 },
  panelText: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  link: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  hint: { color: colors.muted, fontSize: 14, marginTop: -6, marginBottom: 4, paddingBottom: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 20 },
  stepButton: {
    width: 48,
    height: 48,
    borderRadius: radius.button,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { color: colors.ink, fontSize: 24, fontWeight: '600' },
  stepValue: { color: colors.ink, fontSize: 22, fontWeight: '700', minWidth: 120, textAlign: 'center' },
  note: { color: colors.muted, fontSize: 14 },
  goalButton: { paddingVertical: 6 },
  goalButtonText: { color: colors.primary, fontSize: 16, fontWeight: '600' },
});
