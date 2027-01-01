import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  currentAdminStep,
  isAdmin,
  setAdminAutoRefresh,
  signInAdmin,
  signOutAdmin,
  startTotpEnrolment,
  verifyTotp,
  type TotpEnrolment,
} from '../admin/adminAuth';
import { groupSecret, normalizeTotpCode } from '../admin/adminFlow';
import { colors, radius } from '../theme';

interface Props {
  onClose: () => void;
}

type AdminView =
  | { kind: 'loading' }
  | { kind: 'signedOut' }
  | { kind: 'enroll'; enrolment: TotpEnrolment | null }
  | { kind: 'verify' }
  | { kind: 'panel' }
  | { kind: 'denied' }
  | { kind: 'offline' };

/**
 * Admin plan phase 4: sign-in with email, password and an authenticator code.
 * The button is visible to everyone; access is decided by the server only.
 * The panel content arrives in phase 5.
 */
export function AdminScreen({ onClose }: Props) {
  const [view, setView] = useState<AdminView>({ kind: 'loading' });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  // After aal2, only the server says whether this account may see the panel.
  const openPanel = useCallback(async () => {
    setView({ kind: 'loading' });
    if (await isAdmin()) {
      setView({ kind: 'panel' });
      return;
    }
    await signOutAdmin().catch(() => undefined);
    setView({ kind: 'denied' });
  }, []);

  const goTo = useCallback(
    async (step: Awaited<ReturnType<typeof currentAdminStep>>) => {
      setCode('');
      setMessage(null);
      if (step === 'ready') return openPanel();
      if (step === 'verify') return setView({ kind: 'verify' });
      if (step === 'signedOut') return setView({ kind: 'signedOut' });
      setView({ kind: 'enroll', enrolment: null });
      try {
        setView({ kind: 'enroll', enrolment: await startTotpEnrolment() });
      } catch {
        setView({ kind: 'offline' });
      }
    },
    [openPanel],
  );

  const load = useCallback(() => {
    setView({ kind: 'loading' });
    currentAdminStep()
      .then(goTo)
      .catch(() => setView({ kind: 'offline' }));
  }, [goTo]);

  useEffect(() => {
    setAdminAutoRefresh(true);
    load();
    return () => setAdminAutoRefresh(false);
  }, [load]);

  const submitPassword = async () => {
    if (busy || !email.trim() || !password) return;
    setBusy(true);
    setMessage(null);
    const result = await signInAdmin(email, password);
    setBusy(false);
    setPassword('');
    if (result.ok) return goTo(result.step);
    setMessage(result.reason === 'credentials' ? 'Accesso non riuscito. Controlla email e password.' : 'Nessuna connessione. Riprova tra poco.');
  };

  const submitCode = async (factorId?: string) => {
    const clean = normalizeTotpCode(code);
    if (busy) return;
    if (!clean) {
      setMessage('Scrivi le 6 cifre che vedi nell’app di autenticazione.');
      return;
    }
    setBusy(true);
    setMessage(null);
    const ok = await verifyTotp(clean, factorId).catch(() => false);
    setBusy(false);
    setCode('');
    if (ok) return openPanel();
    setMessage('Codice non valido o scaduto. Riprova con quello nuovo.');
  };

  const signOut = async () => {
    setBusy(true);
    await signOutAdmin().catch(() => undefined);
    setBusy(false);
    setEmail('');
    setView({ kind: 'signedOut' });
  };

  const codeField = (
    <TextInput
      style={styles.input}
      value={code}
      onChangeText={setCode}
      placeholder="123 456"
      placeholderTextColor={colors.muted}
      keyboardType="number-pad"
      textContentType="oneTimeCode"
      autoComplete="one-time-code"
      maxLength={7}
      accessibilityLabel="Codice a 6 cifre"
    />
  );

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <Text style={styles.title}>Amministrazione</Text>
        <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button">
          <Text style={styles.close}>Chiudi</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        {view.kind === 'loading' ? <ActivityIndicator color={colors.primary} style={styles.spinner} /> : null}

        {view.kind === 'signedOut' ? (
          <>
            <Text style={styles.intro}>Area riservata a chi gestisce Foodlance. Serve anche il codice dell’app di autenticazione.</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="Email"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="username"
              autoComplete="email"
            />
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              placeholder="Password"
              placeholderTextColor={colors.muted}
              secureTextEntry
              textContentType="password"
              autoComplete="current-password"
              onSubmitEditing={submitPassword}
            />
            <Primary label="Accedi" busy={busy} disabled={!email.trim() || !password} onPress={submitPassword} />
          </>
        ) : null}

        {view.kind === 'enroll' ? (
          view.enrolment ? (
            <>
              <Text style={styles.cardTitle}>Attiva la verifica in due passaggi</Text>
              <Text style={styles.intro}>
                Aggiungi Foodlance alla tua app di autenticazione, poi scrivi qui il codice a 6 cifre che mostra.
              </Text>
              <Pressable
                style={styles.secondary}
                onPress={() => void Linking.openURL(view.enrolment!.uri).catch(() => setMessage('Nessuna app di autenticazione trovata: usa la chiave qui sotto.'))}
                accessibilityRole="button"
              >
                <Text style={styles.secondaryText}>Apri l’app di autenticazione</Text>
              </Pressable>
              <Text style={styles.note}>Oppure inserisci a mano questa chiave (tipo: basata sul tempo):</Text>
              <Text style={styles.secret} selectable>
                {groupSecret(view.enrolment.secret)}
              </Text>
              {codeField}
              <Primary label="Verifica e continua" busy={busy} onPress={() => submitCode(view.enrolment!.factorId)} />
            </>
          ) : (
            <ActivityIndicator color={colors.primary} style={styles.spinner} />
          )
        ) : null}

        {view.kind === 'verify' ? (
          <>
            <Text style={styles.intro}>Scrivi il codice a 6 cifre della tua app di autenticazione.</Text>
            {codeField}
            <Primary label="Verifica" busy={busy} onPress={() => submitCode()} />
            <SignOut busy={busy} onPress={signOut} />
          </>
        ) : null}

        {view.kind === 'panel' ? (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Accesso verificato</Text>
              <Text style={styles.cardBody}>
                Feature flag e statistiche arriveranno qui. La sessione resta attiva su questo telefono al massimo 12 ore.
              </Text>
            </View>
            <SignOut busy={busy} onPress={signOut} />
          </>
        ) : null}

        {view.kind === 'denied' ? (
          <>
            <Text style={styles.intro}>Questo account non ha accesso all’area riservata.</Text>
            <Primary label="Torna indietro" onPress={onClose} />
          </>
        ) : null}

        {view.kind === 'offline' ? (
          <>
            <Text style={styles.intro}>Non riesco a contattare il server. Controlla la connessione.</Text>
            <Primary label="Riprova" onPress={load} />
          </>
        ) : null}

        {message ? <Text style={styles.warn}>{message}</Text> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Primary({ label, onPress, busy = false, disabled = false }: { label: string; onPress: () => void; busy?: boolean; disabled?: boolean }) {
  const off = busy || disabled;
  return (
    <Pressable
      style={[styles.primary, off && styles.primaryDisabled]}
      onPress={off ? undefined : onPress}
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
    >
      {busy ? <ActivityIndicator color={colors.white} /> : <Text style={styles.primaryText}>{label}</Text>}
    </Pressable>
  );
}

function SignOut({ busy, onPress }: { busy: boolean; onPress: () => void }) {
  return (
    <Pressable style={styles.signOut} onPress={busy ? undefined : onPress} accessibilityRole="button">
      <Text style={styles.signOutText}>Esci</Text>
    </Pressable>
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
  spinner: { marginTop: 32 },
  intro: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  input: {
    height: 48,
    borderRadius: radius.button,
    borderWidth: 1.5,
    borderColor: colors.line,
    paddingHorizontal: 12,
    color: colors.ink,
    fontSize: 17,
  },
  secret: { color: colors.ink, fontSize: 17, fontWeight: '600', letterSpacing: 1, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  warn: { color: colors.amberInk, fontSize: 15, lineHeight: 21 },
  note: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  card: { borderRadius: radius.card, padding: 16, gap: 6, backgroundColor: '#E4F0EA' },
  cardTitle: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  cardBody: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  primary: {
    height: 56,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryDisabled: { opacity: 0.5 },
  primaryText: { color: colors.white, fontSize: 17, fontWeight: '600' },
  secondary: {
    height: 48,
    borderRadius: radius.button,
    borderWidth: 1.5,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: colors.primary, fontSize: 16, fontWeight: '600' },
  signOut: { paddingVertical: 8, alignSelf: 'flex-start' },
  signOutText: { color: colors.amberInk, fontSize: 15, fontWeight: '600' },
});
