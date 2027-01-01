# Architettura tecnica: app controllo peso e porzioni

> Documento di architettura v0.1, complementare a `design-app-controllo-porzioni.md`. Le scelte sono raccomandazioni da validare con il team. Le cifre (dimensioni, costi, latenze) sono obiettivi da misurare, non dati.

> **Stato attuale (gennaio 2027).** Questo documento descrive l'architettura di arrivo. La versione oggi nel repository è più semplice: niente account né sincronizzazione, tutti i dati dell'utente restano sul telefono in un database cifrato. Il backend Supabase (UE) serve solo a feature flag, statistiche anonime su consenso e accesso dell'amministratore; gli annunci sono di Google AdMob, spenti di default. Dettagli in [`piano-pannello-admin.md`](piano-pannello-admin.md) e [`rilascio.md`](rilascio.md).

## 1. Scelte in sintesi

| Area | Scelta raccomandata | Alternativa |
|---|---|---|
| Client mobile | **React Native + Expo** (development build, EAS Build/Submit/Update) | Flutter |
| Camera | `react-native-vision-camera` con frame processor | Moduli nativi CameraX / AVFoundation |
| Overlay AR/SVG | `react-native-skia` | Layer nativi |
| Inferenza on-device | **Core ML** (iOS), **LiteRT** (Android), esposti con un modulo nativo | ONNX Runtime Mobile |
| Voce on-device | **whisper.rn** (whisper.cpp) per coerenza tra piattaforme | Speech framework (iOS) e SpeechRecognizer on-device (Android) |
| Database locale | **SQLite cifrato** (SQLCipher) con `op-sqlite` | `expo-sqlite` con cifratura a livello app |
| Segreti locali | Keychain (iOS) e Keystore (Android) | — |
| Logica del budget | Pacchetto TypeScript condiviso, eseguito sul client e sul server | — |
| Backend dati | **Supabase** (Postgres, Auth, Storage, RLS) in regione UE | Postgres gestito su AWS o Render |
| API e orchestrazione | **Node.js + TypeScript** (Fastify) in container, regione UE | Edge Functions di Supabase per i casi semplici |
| Notifiche push | Expo Notifications, con APNs e FCM | Librerie native |
| Crash e performance | Sentry con scrubbing dei dati personali | Firebase Crashlytics |
| CI/CD | GitHub Actions + EAS | — |

**Perché React Native + Expo.** L'app ha una sola schermata complessa (camera e overlay), con logica di stima condivisa e funzioni native mirate. React Native offre un unico codebase, un ecosistema maturo per la camera e un percorso di pubblicazione automatizzato con EAS. Il punto critico è la latenza del frame processor: va misurato su dispositivi di fascia media fin dal primo prototipo. Se le misure non rientrano nel budget (vedi §8), Flutter è la scelta di ripiego, con gli stessi moduli ML nativi.

## 2. Architettura complessiva

```
┌──────────────────────── Dispositivo ────────────────────────┐
│  UI (React Native)                                          │
│   ├─ Camera + overlay (VisionCamera, Skia)                  │
│   ├─ Inferenza visiva (Core ML / LiteRT)                    │
│   ├─ Voce (whisper.rn, on-device)                           │
│   ├─ Motore budget (TypeScript condiviso)                   │
│   └─ Store locale cifrato (SQLite) + coda di sincronizzazione│
└───────────────┬─────────────────────────────────────────────┘
                │ HTTPS/TLS, solo dati derivati (nessuna foto di default)
┌───────────────▼──────────── Backend (regione UE) ───────────┐
│  API Gateway / API (Fastify)                                │
│   ├─ Auth e sessioni (Supabase Auth)                        │
│   ├─ Profilo, obiettivi, fasce pasto                        │
│   ├─ Pasti e piatti (sync, risoluzione conflitti)           │
│   ├─ Catalogo alimenti (versionato)                         │
│   ├─ Consensi (versionati, con storico)                     │
│   ├─ Gateway AI (cloud, solo su consenso, con redazione)    │
│   ├─ Notifiche                                              │
│   └─ Export e cancellazione dati (GDPR)                     │
│  Postgres (RLS attivo)  ·  Object storage (solo se opt-in)  │
│  Audit log  ·  Secret manager  ·  KMS                       │
└─────────────────────────────────────────────────────────────┘
```

**Principio di base: il dispositivo è la fonte primaria.** La stima, il budget e la riconciliazione funzionano senza rete. Il backend serve a sincronizzare tra dispositivi, a fornire il catalogo, a gestire account e consensi, e a fare da tramite per il cloud AI quando l'utente lo autorizza.

## 3. Servizi

| Servizio | Responsabilità | Dati trattati | Esecuzione |
|---|---|---|---|
| **Auth** | Registrazione, login, sessioni, cancellazione account | Identità minime | Supabase Auth |
| **Profilo e obiettivi** | Obiettivo, fasce orarie dei pasti, preferenze di tono (es. "senza numeri") | Dati sulla salute (art. 9 GDPR) | API + DB, cifrato |
| **Budget** | Calcolo del budget per pasto e della porzione consigliata | Derivati | Pacchetto condiviso (client e server) |
| **Pasti e piatti** | Registrazione, modifica, cronologia, riconciliazione Prima vs Dopo | Stime, kcal, orari | API + DB, sync offline-first |
| **Sincronizzazione** | Coda di modifiche, risoluzione conflitti (ultimo aggiornamento vince, con log) | Come sopra | API |
| **Catalogo alimenti** | Ricerca, composizione nutrizionale, versioni dei dati | Dati pubblici | API + cache CDN |
| **Gateway AI** | Richieste a modelli cloud solo se l'utente ha dato consenso; redazione, limiti di frequenza, nessun uso dei dati per addestrare | Testo e dati minimi | API |
| **Consensi** | Registro dei consensi con versione del testo e data | Consensi | API + DB |
| **Notifiche** | Promemoria per fasce pasto, solo su richiesta | Token push | API + Expo/APNs/FCM |
| **Privacy e dati** | Export, cancellazione, retention automatica | Tutti | Job pianificati |
| **Osservabilità** | Errori, latenze, metriche di prodotto senza dati personali | Metriche | Sentry, dashboard |

## 4. Modello dati (sintesi)

- `users` (id, creato_il, paese, versione_termini)
- `consents` (id, user_id, tipo, versione, concesso, data)
- `goals` (user_id, obiettivo, target_kcal, valido_dal)
- `meal_slots` (user_id, tipo: colazione | spuntino | pranzo | merenda | cena, inizio, fine)
- `meals` (id, user_id, tipo, data_ora, stato, budget_previsto_kcal, creato_da)
- `dishes` (id, meal_id, nome, kcal_min, kcal_max, confidenza, fonte: visione | voce | manuale, creato_il)
- `reconciliations` (id, dish_id, frazione_residua, confidenza, confermata_da_utente)
- `food_catalog` (id, nome, kcal_per_100g, versione_dataset, licenza)
- `audit_log` (id, user_id, azione, data, senza dati di salute nel payload)

Regole:
- Nessuna foto nel DB. Se l'utente attiva il salvataggio, le immagini vanno in object storage cifrato, con scadenza automatica.
- Ogni dato di salute ha `user_id` e politica RLS: solo il proprietario legge e scrive.
- Gli orari si salvano in UTC con il fuso dell'utente, per ricalcolare le fasce quando l'utente cambia paese.

## 5. Flussi principali

**Registrazione di un pasto (offline).** La camera stima il piatto, l'utente conferma, l'app scrive nel DB locale e mette l'evento in coda. Quando c'è rete, la coda si svuota. Nessuna attesa dal server.

**Riconciliazione Prima vs Dopo.** Lo snapshot di riferimento resta sul dispositivo. Solo il risultato (frazione residua, confidenza) viene sincronizzato.

**Richiesta di cloud AI (solo con consenso).**
1. Il client invia testo ed estratti minimi, mai l'immagine per impostazione predefinita.
2. Il gateway rimuove identificativi diretti e limita la frequenza.
3. Il modello risponde; il gateway non conserva il contenuto oltre la richiesta.
4. Il risultato torna al client, che lo mostra come stima.

**Cancellazione account.** Richiesta in app, cancellazione in cascata entro un termine dichiarato, log di conferma senza dati personali. Serve anche per Apple e Google (vedi §7).

## 6. Sicurezza e privacy

- **Crittografia:** TLS 1.2+ in transito; cifratura a riposo dei DB e dello storage; SQLCipher sul dispositivo; chiavi in KMS.
- **Accesso:** RLS su tutte le tabelle con dati di salute; ruoli minimi per i servizi; nessun accesso umano ai dati di produzione senza ticket e log.
- **Segreti:** nessun segreto nel codice né nel bundle JS; variabili d'ambiente gestite dal secret manager.
- **Minimizzazione:** il backend riceve solo ciò che serve. Le analytics non includono kcal, peso, obiettivi né testo dei pasti.
- **Consensi granulari:** salute, salvataggio foto, AI cloud, notifiche. Ogni consenso è revocabile e registrato con versione.
- **Fornitori:** DPA firmato con ogni fornitore (Supabase, provider AI, Sentry, Expo). Verificare la residenza dei dati e le politiche di retention dei modelli cloud.
- **Test:** test di penetrazione prima del rilascio; revisione di sicurezza dell'API; test automatici che verificano l'assenza di frame o dati di salute nei log.
- **Compliance:** DPIA prima del rilascio; valutazione AI Act con il team Compliance (vedi documento di design §8.3).

## 7. Requisiti per gli store

**Apple App Store**
- Account Apple Developer e certificati gestiti con EAS.
- `PrivacyInfo.xcprivacy` con le API dichiarate e le etichette privacy complete.
- Descrizioni d'uso chiare per camera, microfono e riconoscimento vocale.
- Cancellazione dell'account avviabile dentro l'app.
- Se si integra HealthKit: linee guida specifiche sui dati di salute.
- Test su iOS minimo supportato (da decidere; proposta: iOS 16+).

**Google Play**
- Account Google Play e App Signing.
- Modulo Data safety compilato in modo coerente con il comportamento reale.
- Permessi CAMERA e RECORD_AUDIO giustificati; Health Connect solo se usato.
- Link web per la cancellazione dell'account, oltre a quella in app.
- Test su Android minimo supportato (proposta: API 29, Android 10+).

**Entrambi:** questionario IARC; contenuti AI dichiarati; informativa privacy pubblica e raggiungibile dall'app.

## 8. Requisiti non funzionali (obiettivi da misurare)

| Metrica | Obiettivo iniziale |
|---|---|
| Tracking del frame | feedback sotto 100 ms |
| Overlay dopo inquadratura stabile | circa 1,5 s |
| Conferma vocale "Fatto" | sotto 300 ms |
| Frame rate in stato di attesa | 1–2 fps |
| Uso batteria in una sessione di 2 minuti | da misurare su fascia media |
| Funzionamento offline del flusso base | sì, completo |
| Disponibilità API | da definire con il business |

## 9. Ambienti e rilascio

- **Tre ambienti separati** (sviluppo, staging, produzione), ognuno con il proprio progetto Supabase e le proprie chiavi.
- **Build nativa** con EAS Build; **OTA** con EAS Update solo per modifiche JavaScript, mai per codice nativo o cambi di permessi (le regole degli store lo vietano per le modifiche di funzionalità).
- **Dati di test:** solo dati sintetici, mai dati reali nello staging.
- **Migrazioni DB** versionate, con piano di rollback.
- **Rilascio graduale** sugli store (rollout percentuale), con monitoraggio dei crash.

## 10. Stima dei costi e del team (da validare)

- **Team minimo:** un ingegnere mobile, un backend, un ML engineer (per i modelli on-device), un designer, con supporto da Compliance e Legal.
- **Costi ricorrenti principali:** hosting e DB in regione UE, provider AI solo per il cloud opzionale, account store (una tantum per Apple e Google), strumenti di crash reporting.
- Non è stato stimato un importo: dipende da volumi, scelte di hosting e modelli. Richiede una stima dedicata.

## 11. Rischi principali

| Rischio | Impatto | Mitigazione |
|---|---|---|
| Latenza del frame processor su fascia media | Esperienza scadente | Prototipo di misura in fase 0; fallback su Flutter |
| Accuratezza dei modelli on-device | Stime errate | Dataset di pasti pesati; intervalli e conferma utente |
| Modelli con licenze incompatibili | Rischio legale | Verifica licenze prima dell'uso (policy interna) |
| Dati di salute esposti | Danno grave | Cifratura, RLS, minimizzazione, audit |
| Rifiuto degli store | Ritardi | Checklist store in §7; revisione anticipata con Compliance |
| Linguaggio sanitario percepito come diagnosi | Rischio regolatorio | Tono neutro, disclaimer, nessuna promessa clinica |

## 12. Decisioni da prendere

1. Versione minima di iOS e Android.
2. Regione di hosting (proposta: UE).
3. Fornitore di database e backend (Supabase o AWS/Render).
4. Se il cloud AI è previsto nella prima release o solo dalla fase 3.
5. Quale tabella di composizione alimentare usare, verificandone la licenza d'uso.
6. Se integrare HealthKit o Health Connect nella prima release.
