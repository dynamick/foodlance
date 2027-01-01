# Foodlance

_La porzione in equilibrio._

App mobile AI-first per il controllo del peso e delle porzioni: un **decision engine in tempo reale prima del morso**. Si inquadra il piatto, si parla liberamente, e l'app suggerisce quanto mangiarne in base al budget del pasto, con un tono non giudicante.

Design e architettura: [`docs/design-app-controllo-porzioni.md`](docs/design-app-controllo-porzioni.md) · [`docs/architettura-app-controllo-porzioni.md`](docs/architettura-app-controllo-porzioni.md) · Rilascio: [`docs/rilascio.md`](docs/rilascio.md) · Informativa: https://dynamick.it/foodlance/privacy.html

## Struttura

```
apps/mobile               App React Native + Expo (iOS e Android)
packages/budget-engine    Logica condivisa: budget per pasto, porzione, fasce orarie, avanzamento
services/api              API Node.js + TypeScript (Fastify)
supabase/migrations       Schema Postgres con row level security
docs/                     Documenti di design e architettura
site/                     Mini-sito statico pubblicato su GitHub Pages (workflow .github/workflows/pages.yml)
```

## Requisiti

- Node.js 22 (vedi `.nvmrc`)
- npm 10+
- Per l'app: una **development build** (Expo Go non include VisionCamera). Serve Xcode per iOS o Android Studio per Android, oppure una build cloud con EAS.
- Per provare la camera serve un **telefono reale**: il simulatore iOS non ha fotocamera e l'app mostra "Fotocamera non disponibile".

## Comandi

```bash
npm install          # installa tutte le dipendenze dei workspace
npm run mobile       # avvia Metro (da usare con la development build installata)
npm run api:dev      # avvia l'API in watch mode su http://localhost:3000
npm run typecheck    # controllo dei tipi su tutti i workspace
npm test             # test (budget-engine e API)
```

Development build locale (genera `ios/` e `android/`, che non vanno committati):

```bash
cd apps/mobile && npx expo run:ios --device       # iPhone collegato, richiede Xcode
cd apps/mobile && npx expo run:android --device   # telefono Android collegato
```

## Build cloud con EAS

La configurazione è in [`apps/mobile/eas.json`](apps/mobile/eas.json). I comandi si lanciano da `apps/mobile`.

| Profilo | A cosa serve | Comando |
|---|---|---|
| `development` | Development build per telefono (APK su Android, ad hoc su iOS) | `npm run eas:dev:android` / `npm run eas:dev:ios` |
| `development-simulator` | Development build per il simulatore iOS (senza camera) | `npm run eas:dev:ios-sim` |
| `preview` | Build di prova da distribuire ai tester, senza dev client | `npm run eas:preview` |
| `production` | Build per gli store, con numero di build incrementato in automatico | `npm run eas:production` |

Prima configurazione (una volta sola):

1. Crea un account su expo.dev e fai il login con `npx eas-cli@latest login`.
2. Collega il progetto con `npx eas-cli@latest init`: crea il progetto su Expo e aggiunge il `projectId` in `app.json`.
3. Android: alla prima build EAS può generare il keystore di firma e conservarlo sui suoi server.
4. iOS su dispositivo: serve un account Apple Developer a pagamento e la registrazione dell'iPhone con `npx eas-cli@latest device:create`. Le credenziali Apple si inseriscono solo nel terminale, mai in file del repository.

Dopo la build, installa l'app dal link o dal QR code che EAS mostra, poi avvia Metro con `npm run mobile`.

## Camera

- Libreria: `react-native-vision-camera` v5 (basata su Nitro Modules).
- Permessi: la richiesta di sistema compare solo dopo il tocco su "Consenti fotocamera". Se l'utente nega l'accesso, l'app propone di aprire le Impostazioni: senza fotocamera non si registrano piatti.
- Ciclo di vita: lo stream si ferma quando l'app va in background e dopo 30 secondi senza interazione. Un tocco lo riattiva.
- Permessi Android dichiarati: `CAMERA`; `expo-notifications` aggiunge `POST_NOTIFICATIONS` (chiesto solo quando si attiva un promemoria) e `RECEIVE_BOOT_COMPLETED` (per riprogrammare i promemoria dopo il riavvio). `RECORD_AUDIO` e l'accesso allo storage sono bloccati finché non servono (il microfono andrà sbloccato quando si aggiunge la voce).

## Dati locali

- I piatti registrati sono salvati in `foodlance.db`, un database SQLite cifrato con SQLCipher (`expo-sqlite` con `useSQLCipher`).
- La chiave è di 256 bit casuali, generata al primo avvio e conservata in Keystore (Android) o Keychain (iOS) tramite `expo-secure-store`. È leggibile solo a telefono sbloccato e non lascia mai il dispositivo.
- Il backup automatico di Android è disattivato (`allowBackup: false`). Su iOS il file può finire nel backup, ma senza la chiave non è leggibile: in quel caso l'app lo scarta e ne crea uno nuovo.
- Se la build non include SQLCipher l'app si rifiuta di salvare in chiaro: i piatti restano solo in memoria e la conferma lo segnala.
- Serve una development build nuova (moduli nativi aggiunti): `npm run eas:dev:android -w @foodlance/mobile`.

## Stato attuale

- `budget-engine`: implementato e testato (budget per pasto, porzione consigliata, semaforo verde/ambra, fasce orarie, avanzamento per pasto, riepilogo del pasto, riconciliazione Prima vs Dopo). Pesi e fasce sono ipotesi da calibrare.
- `apps/mobile`: al primo avvio l'onboarding (Figma 01 Benvenuto, 02 Privacy) e poi la richiesta della fotocamera come passo 3; la scelta resta salvata e "Cancella i miei dati" lo ripropone. Schermata principale con camera reale (VisionCamera), schermata di richiesta permesso, pillola del pasto con i totali reali. Prima di ogni piatto la sequenza è in due passi numerati sullo schermo: Passo 1 "Fotografa" riconosce il piatto sul telefono con due modelli (Google AIY food per 2023 piatti, MobileNet V3 per frutta, pane, vino, caffè; nessuna foto inviata o salvata); Passo 2 (Figma 05) mostra nome del piatto, alternative da toccare se il riconoscimento è incerto, stima, porzione consigliata, semaforo e una domanda veloce, e "Registra il piatto" salva la porzione consigliata nel pasto in corso insieme al piatto servito, poi torna subito alla fotocamera con una conferma e "Annulla". La porzione consigliata è detta come frazione pratica da servire a occhio (quasi tutto, tre quarti, due terzi, metà, un terzo, un quarto, arrotondata per difetto) con un consiglio su come farlo, per esempio mettere da parte il resto prima di iniziare per un altro pasto; la conferma ripete la frazione. Il passo 3 è facoltativo: "Ne hai mangiato meno?" nel pannello del pasto chiede quanto ne hai mangiato (tutto, tre quarti, metà, un quarto) e le kcal diventano servito × quota mangiata; se non rispondi resta la porzione consigliata; i piatti sono salvati nel database cifrato. Toccando la pillola si apre il pannello del pasto (Figma 04b) con barra e ultimi piatti; "Vedi tutti" lo porta a tutta altezza (04c) con elenco completo, eliminazione con Annulla e totale. "Ho finito" in alto a destra sulla fotocamera, o "Vedi la giornata" nel pannello, apre "Oggi" (Figma 07): una barra per pasto con mangiato, previsto e stato neutro. In cima a "Oggi" la riga "Pasto in corso" mostra il pasto scelto in base all'orario e permette di cambiarlo con un tocco (per esempio un pranzo tardi che l'orario chiama merenda): i piatti già registrati nel pasto in corso passano a quello scelto, con Annulla; la scelta resta salvata finché l'orario non passa a un altro pasto. La guida (fase 1) dà un giudizio su ogni pasto (👍 se in linea, altrimenti di quanto è sopra e quanto resta per il pasto dopo) nella conferma dopo la registrazione e nel pannello del pasto, e una valutazione della giornata in cima a "Oggi" (in linea, un po' sopra, mangiato poco, spazio in più dopo pasti leggeri); le soglie sono ipotesi di prodotto da validare con un professionista. La guida (fase 2) aggiunge l'obiettivo di peso (Figma 09): con il consenso esplicito, da sesso, età, altezza, peso attuale e obiettivo, attività e ritmo calcola le kcal giornaliere (Mifflin-St Jeor, fattori di attività, circa 7700 kcal per kg) entro limiti di sicurezza (niente obiettivo per minori, gravidanza, allattamento o disturbi alimentari; peso obiettivo non sotto IMC 18,5; deficit massimo 25% e mai sotto 1200 kcal); in "Oggi" la scheda del peso mostra ultima pesata, andamento rispetto al previsto e quanto manca, e invita alla pesata settimanale, che ricalcola l'obiettivo. Dati del peso nel database cifrato (schema v4, tabella `weigh_ins`), cancellati togliendo l'obiettivo. La guida (fase 3) aggiunge in "Oggi" la settimana (ultimi 7 giorni, giorni in linea) con un recupero lento di un eccesso (al massimo 100 kcal in meno al giorno, mai sotto 1200) e, con almeno 3 settimane di pesate, la proposta di alzare o abbassare l'obiettivo di 100 kcal se il peso scende molto più piano o più in fretta del previsto (entro ±200 kcal, sempre da confermare). La schermata "Andamento", aperta da "Oggi", mostra il percorso verso il peso obiettivo (percentuale fatta, confronto con il ritmo scelto, mese di arrivo stimato), il peso settimana per settimana e le ultime 12 settimane con giorni in linea, media kcal e variazione di peso. Icona: il piatto visto dall'alto con la porzione consigliata, dentro gli angoli del mirino; varianti iOS chiara, scura e colorata dal sistema, icona adattiva Android con livello monocromatico, favicon; l'icona principale è l'artwork approvato `docs/icon-master.png`, le altre varianti sono ridisegnate con la stessa geometria da `apps/mobile/scripts/gen-icons.py` (anteprima in `docs/icon-preview.png`). Promemoria locali (nelle Impostazioni, spenti di default): riepilogo serale alle 21 e, con l'obiettivo di peso, promemoria della pesata alle 8 nel giorno della settimana in cui è stato impostato; nessun server, testi generici senza kcal né peso perché visibili a schermo bloccato; toccandoli si apre "Oggi". Richiedono una build con `expo-notifications`. Da "Oggi" si aprono le Impostazioni (Figma 08): obiettivo giornaliero (1200–4000 kcal, passo 50), modalità senza numeri, informazioni su foto e privacy, cancellazione completa dei dati (database e chiave). Feature flag (fase 2 di `docs/piano-pannello-admin.md`): `useFlag('ads_banner')` legge i flag da Supabase all'avvio e al ritorno in primo piano (al massimo ogni 15 minuti), con cache di 7 giorni nelle impostazioni cifrate; ogni flag è spento di default e, senza `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, l'app non fa richieste di rete. Se il riconoscimento non è sicuro o nella foto non c'è cibo (nessun piatto della tabella plausibile, oppure lo sfondo prevale nel modello dei piatti) l'app non mostra nessuna stima: dice "Non vedo cibo in questa foto" o "Non riesco a capire che piatto è", propone le alternative da toccare e "Scegli dalla lista", l'elenco dei piatti della tabella da cercare per nome; la stima generica di 300–700 kcal è stata tolta. L'interazione vocale non è prevista per ora: il pulsante "Parla" e la modalità solo voce sono stati tolti.
- `services/api`: endpoint `/health`, `/v1/budget/preview`, `/v1/meals/classify`. **Nessuna autenticazione ancora**: non esporre in rete con dati reali.
- `supabase/migrations`: schema iniziale, non ancora applicato a nessun progetto.

## Prossimi passi

1. Analisi dei frame (frame output) per riconoscere il piatto e misurare la stabilità dell'inquadratura.
2. Coda di sincronizzazione offline-first verso Supabase (il database locale cifrato c'è già).
3. Autenticazione Supabase e verifica JWT nell'API.
4. Riconoscimento del piatto: misurare l'accuratezza su piatti reali e tarare la soglia di confidenza; ampliare la tabella delle kcal (oggi 42 voci, valori USDA FNDDS, vedi `THIRD_PARTY_NOTICES.md`); far valutare a Legal l'uso di MobileNet addestrato su ImageNet.
5. Permessi runtime e consensi granulari (es. salvataggio delle foto, oggi sempre disattivato).
6. Configurazione EAS (firma, profili di build). Il bundle identifier è `it.dynamick.foodlance`: diventa definitivo al primo caricamento sugli store.

## Backend Supabase (pannello di amministrazione)

Fase 1 di [`docs/piano-pannello-admin.md`](docs/piano-pannello-admin.md), applicata al progetto Supabase `foodlance` (regione eu-west-1). Comandi: `supabase db push --remote` e `supabase functions deploy ingest --no-verify-jwt --use-api`. Non usare `supabase config push`: `config.jsonc` contiene valori per lo sviluppo locale.

- `supabase/migrations/20261231120000_admin_panel.sql`: feature flag (lettura pubblica, modifica solo admin con verifica in due passaggi, audit), statistiche di utilizzo anonime e su consenso nello schema `private` (eventi 90 giorni, aggregati 13 mesi, valori sotto 5 nascosti), funzioni `ingest_usage`/`forget_install` solo per la chiave segreta, `admin_stats`/`admin_flag_history`/`am_i_admin` per l'app.
- `supabase/migrations/20261231120100_usage_cron.sql`: aggregazione e pulizia ogni notte con pg_cron.
- `supabase/functions/ingest`: riceve le statistiche dall'app; da pubblicare con `supabase functions deploy ingest --no-verify-jwt`. Nessun log di contenuti, IP o identificativi.
- App: interruttore "Statistiche anonime" nelle Impostazioni, spento di default (`src/usage.ts`, `src/state/usageStore.tsx`). Invia solo conteggi di eventi con giorno, versione, sistema e lingua; mai piatti, kcal, peso o foto. Spegnerlo o cancellare i dati chiede al server di cancellare quell'ID.
- App, accesso amministratore: riga "Amministrazione" nelle Impostazioni, email e password più codice TOTP (`src/admin/`, `src/components/AdminScreen.tsx`, libreria `@supabase/supabase-js`). Dopo l'accesso, il pannello (`src/components/AdminPanel.tsx`) mostra e modifica i feature flag, con conferma e storico, e le statistiche di utenti e utilizzo. L'accesso lo decide il server; la sessione sta nel database cifrato per al massimo 12 ore.
- App, banner AdMob: `src/ads/ads.ts` e `src/components/AdBanner.tsx`, solo con il flag `ads_banner` acceso, dopo il consenso di Google, annunci non personalizzati; unità di test in sviluppo. ID dell'app AdMob in `app.json`, unità banner in `EXPO_PUBLIC_ADMOB_BANNER_*`. Richiede una build nativa.
- Test: `npm run test:functions` (validazione, coda delle statistiche, passaggi del login admin, dati del pannello) e `npm run test:db` (migrazioni e regole d'accesso su un Postgres temporaneo in Docker, immagine `postgres:17-alpine`).

## Note

- Nessun dato di salute va nei log, nelle analytics o nei repository.
- Le stime calorie sono indicative e non sostituiscono il parere di un professionista.

## Licenza

Il codice è distribuito con la licenza **Apache 2.0 con la condizione Commons Clause** (vedi [`LICENSE`](LICENSE)).

- Puoi usare, studiare, modificare e ridistribuire il codice alle condizioni della Apache 2.0.
- Non puoi **vendere** il software: non è permesso offrire a terzi, a pagamento, un prodotto o servizio il cui valore derivi interamente o in modo sostanziale dalle funzionalità di Foodlance (inclusi hosting e consulenza a pagamento legati al software).

Questa combinazione non è una licenza open source secondo la definizione dell'Open Source Initiative: è una licenza *source-available*. Per usi commerciali contatta l'autore.
