# Piano di sviluppo: pannello di amministrazione

_Stato: proposta, nessuna riga di codice scritta. Le stime di durata sono ipotesi._

## 1. Obiettivo

Un'area dell'app riservata al solo amministratore per:

1. **Feature flag:** accendere e spegnere funzioni da remoto, senza una nuova build (per esempio i banner pubblicitari).
2. **Statistiche di utilizzo:** quanto e come viene usata l'app.
3. **Numero di utenti:** quante persone la usano.

## 2. Punto di partenza e vincolo principale

Oggi Foodlance **non ha server né account**: tutto resta sul telefono, e il sito pubblico lo promette ("senza server e senza account"). Il pannello richiede invece:

- un **backend** che conservi i flag e riceva i dati di utilizzo;
- un **invio di dati dal telefono** per contare utenti e utilizzo;
- un **login dell'amministratore**.

Per un'app legata al peso, anche il semplice fatto che una persona la usi può essere considerato un dato relativo alla salute. Per questo il piano parte dalle decisioni di privacy (fase 0) e tiene le statistiche **anonime, aggregate e su consenso**. Servono la DPIA già prevista e il parere di Legal/Compliance prima del rilascio, e vanno aggiornati informativa privacy, sito e testi dell'onboarding.

## 3. Architettura proposta

```
App (utente)                       Supabase (regione UE)                 App (admin)
─────────────                      ─────────────────────                 ───────────
legge i flag all'avvio  ───────►   feature_flags (lettura pubblica)  ◄── modifica (solo admin, RLS)
  cache locale, default spento
invia eventi minimi     ───────►   Edge Function "ingest"
  solo con consenso                  rate limit, nessun IP salvato
  ID di installazione casuale        ▼
                                   usage_events (90 giorni)
                                     ▼  job notturno
                                   usage_daily (aggregati, 13 mesi) ◄── viste/RPC solo admin
```

- **Backend:** Supabase, già scelto nell'architettura (Postgres, Auth, RLS, Edge Functions), progetto in UE.
- **Chi è l'amministratore:** un utente Supabase Auth con `app_metadata.role = 'admin'`, assegnato solo con la service key (mai dall'app). Iscrizioni pubbliche disattivate, login con magic link o passkey e MFA.
- **La sicurezza sta sul server:** l'accesso nascosto nell'app (per esempio 7 tocchi sulla versione nelle Impostazioni) è solo una scorciatoia. Ogni lettura delle statistiche e ogni modifica dei flag è autorizzata dalle policy RLS che controllano il ruolo. Niente password o elenchi di email nel codice dell'app.

## 4. Cosa si misura (e cosa no)

| Si misura | Non si misura mai |
|---|---|
| Installazione attiva nel giorno (ping giornaliero) | kcal, peso, obiettivo, nomi dei piatti |
| Eventi di funzione: `app_open`, `dish_logged`, `eaten_updated`, `goal_set`, `weigh_in`, `reminder_enabled` (solo il conteggio) | foto, testo, posizione |
| Versione app, sistema operativo, lingua | ID pubblicitario, ID del dispositivo, email |
| Esito del riconoscimento: riconosciuto / alternativa scelta / scelto dalla lista / non è cibo | IP (non salvato) |

- **"Utenti"** = installazioni attive, perché non ci sono account. L'ID è un UUID casuale generato all'attivazione del consenso, salvato nel portachiavi del telefono e rigenerato da "Cancella i miei dati".
- **Statistiche mostrate:** installazioni attive DAU/WAU/MAU, nuove installazioni, ritenzione a 1, 7 e 30 giorni, uso delle funzioni, piatti registrati al giorno (totale aggregato), tasso di riconoscimento, versioni dell'app in uso.
- **Effetto dell'opt-in:** i numeri contano solo chi ha acceso le statistiche, quindi sottostimano gli utenti reali. Il pannello lo dichiara ("installazioni che condividono le statistiche").
- **Soglia minima:** i valori sotto 5 installazioni sono mostrati come "< 5", per non poter risalire a una persona.

## 5. Fasi

### Fase 0 · Decisioni (prima di scrivere codice)
- ~~Consenso alle statistiche~~ **Deciso il 31/12/2026: opt-in, interruttore spento di default.** Nessun dato di utilizzo parte finché l'utente non lo accende; chi non risponde non viene contato.
- ~~Dove vive il pannello~~ **Deciso: nell'app.** Un pulsante nelle Impostazioni apre una scheda riservata all'amministratore (vedi fase 4).
- ~~Banner pubblicitari~~ **Deciso: Google AdMob**, con i vincoli di §6.
- Parere di Legal/Compliance e DPIA; aggiornamento dell'informativa.

### Fase 1 · Backend (circa 2–3 giorni) · **applicata il 01/01/2027** al progetto `foodlance` (eu-west-1)
- Fatto: migrazione `supabase/migrations/20261231120000_admin_panel.sql`, job notturno `20261231120100_usage_cron.sql`, Edge Function `supabase/functions/ingest`, test della validazione (`npm run test:functions`) e delle regole d'accesso su Postgres in Docker (`npm run test:db`).
- Scelte rispetto alla bozza: gli admin sono in una tabella `private.admins` letta a ogni richiesta (togliere una riga vale subito) e l'accesso richiede la verifica in due passaggi (`aal2` nel token); le statistiche escono solo da funzioni che controllano l'admin; la chiave pubblicabile va solo nell'header `apikey`; per le tabelle nuove i permessi sono dati in modo esplicito (dal 2026 Supabase non le espone più in automatico).
- Sul progetto: migrazioni applicate, funzione `ingest` pubblicata senza verifica JWT, job `foodlance-usage-nightly` attivo (02:15 UTC). Verificato con la chiave pubblicabile: `ads_banner` leggibile e spento, statistiche e funzioni di raccolta negate (42501), modifica dei flag negata (401), la funzione rifiuta chiavi e corpi non validi e cancella un'installazione (204). Gli advisor di Supabase segnalano solo 7 avvisi di prestazioni sulle tabelle della migrazione iniziale, oggi inutilizzate.
- Restano da fare a mano: chiudere le iscrizioni dalla dashboard, creare l'utente admin e inserirlo in `private.admins`. `supabase config push` non va usato: porterebbe sul progetto i valori di sviluppo locale di `config.jsonc`.
- Bozza originale:
- Progetto Supabase UE (operazione remota, da confermare) e chiavi solo in variabili d'ambiente.
- Migrazione: `feature_flags` (key, enabled, payload JSON, aggiornato da, quando), `usage_events`, `usage_daily`, `admin_audit` (chi ha cambiato quale flag).
- Policy RLS: flag in sola lettura per tutti, scrittura solo admin; statistiche leggibili solo dall'admin tramite RPC.
- Edge Function `ingest`: valida lo schema degli eventi, limita la frequenza, scarta campi sconosciuti, non salva l'IP.
- Job notturno di aggregazione e cancellazione degli eventi grezzi dopo 90 giorni.
- Test delle policy: un utente anonimo non legge le statistiche né modifica i flag.

### Fase 2 · Feature flag nell'app (circa 1–2 giorni) · **fatta**
- Implementata in `apps/mobile/src/flags.ts` e `src/state/flagsStore.tsx`. Senza `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (vedi `apps/mobile/.env.example`) l'app non fa nessuna richiesta di rete e usa i default.
- Contratto con la fase 1: tabella `feature_flags` con colonne `key text primary key` e `enabled boolean`, letta con la chiave pubblicabile (publishable key, solo nell'header `apikey`) via REST. Chiavi sconosciute e valori non booleani vengono scartati.
- Lettura all'avvio e al ritorno in primo piano, al massimo ogni 15 minuti; cache valida 7 giorni, poi si torna ai default.
- `useFlag('ads_banner')`: legge i flag all'avvio e al ritorno in primo piano, con cache nelle impostazioni cifrate.
- Valori di default nel codice, **spenti**: senza rete o con un errore l'app funziona come oggi.
- Primo flag: `ads_banner`; poi i flag per le funzioni in prova.

### Fase 3 · Statistiche con consenso (circa 2–3 giorni) · **fatta**
- Interruttore "Statistiche anonime" nelle Impostazioni, spento di default; compare solo se la build ha URL e chiave publishable di Supabase. La schermata di consenso dopo l'onboarding è rimandata: per ora nessuna richiesta attiva, solo l'interruttore.
- Coda locale degli eventi (al massimo 200, nel database cifrato) con invio a gruppi di 50: all'avvio, quando l'app va in background e a 20 eventi in coda. Nulla parte senza consenso. Eventi: `app_open` (una volta al giorno), `dish_logged` (con come è stato identificato: riconosciuto, candidato, lista), `eaten_updated`, `goal_set`, `weigh_in`, `reminder_enabled`.
- Revoca: stop immediato, coda svuotata e richiesta di cancellazione per quell'ID (ritentata finché non va a buon fine); alla riattivazione nasce un nuovo ID. "Cancella i miei dati" fa lo stesso.
- Test automatici (`apps/mobile/src/usage.test.ts`): la coda accetta solo nomi evento e giorni, nessun altro campo; solo l'header `apikey`.

### Fase 4 · Accesso amministratore (circa 1–2 giorni) · **fatta** (da provare sul telefono)
- In fondo alle Impostazioni una riga discreta "Amministrazione", visibile a tutti quando la build ha URL e chiave publishable: la protezione non dipende dal nasconderla, ma dal login e dalle regole sul server (`private.is_admin`: utente in `private.admins` e sessione `aal2`).
- Accesso con email e password (scelta del 01/01/2027, al posto di magic link o passkey: nessuna modifica remota e nessun deep link) e poi codice TOTP di un'app di autenticazione. Al primo accesso l'app attiva il TOTP: pulsante che apre l'app di autenticazione (link `otpauth://`) o chiave da inserire a mano. Con una sessione valida la riga diventa "Pannello amministratore".
- Libreria `@supabase/supabase-js` 2.121.0 (MIT), caricata solo quando si apre la schermata: per gli altri utenti nessun client, timer o richiesta. Rinnovo del token solo a schermata aperta.
- Sessione nel database cifrato (tabella `auth_storage`, schema v5; chiave nel portachiavi sicuro) invece che direttamente in SecureStore, che ha un limite di dimensione. Durata massima sul telefono 12 ore dall'accesso (scelta di prodotto), poi si rientra. "Esci" chiude la sessione sul server se raggiungibile e sempre sul telefono; "Cancella i miei dati" la elimina con il database.
- Se l'account non è admin: messaggio neutro, uscita e nessun dato. Errori di login con un solo messaggio, che non dice se l'account esiste.
- Test (`apps/mobile/src/admin/adminFlow.test.ts`): passaggi del login, scadenza, formato del codice.

### Fase 5 · Schermate del pannello (circa 3–4 giorni) · **fatta** (da provare sul telefono)
- **Flag:** elenco con interruttori, conferma prima di ogni modifica (vale per tutte le installazioni), data e autore dell'ultima modifica ("tu", "un altro admin", mai l'id), ultime 20 modifiche. Dopo una modifica l'app dell'admin ricarica subito i propri flag; le altre entro 15 minuti.
- **Utenti:** attivi oggi, 7 e 30 giorni, installazioni, attivi al giorno in barre semplici, nuove installazioni, ritorno dopo 1, 7 e 30 giorni, sistemi e versioni.
- **Utilizzo:** piatti registrati al giorno, funzioni usate nel periodo, quota di piatti riconosciuti dai modelli e dettaglio (riconosciuti, proposte, lista).
- Periodo 7, 30 o 90 giorni; aggiornamento trascinando in basso; stati vuoti ed errore di rete. I valori da 1 a 4 arrivano nascosti dal server e si leggono "meno di 5"; le somme con giorni nascosti diventano "almeno N" e la quota di riconoscimento non viene calcolata se manca una parte.
- Dati letti da `admin_stats`, `admin_flag_history` e `feature_flags` (modifica solo di `enabled`, consentita dal server solo agli admin con `aal2`). I dati per giorno arrivano dall'aggregazione notturna: il giorno in corso compare il mattino dopo.
- Test (`apps/mobile/src/admin/panelData.test.ts`): lettura difensiva dei dati, valori nascosti, somme, barre.

### Fase 6 · Banner AdMob (circa 3–5 giorni) · **fatta** (provata il 01/01/2027 su Android con la build di sviluppo e annunci di test; flag da tenere spento fino al rilascio)
- Libreria `react-native-google-mobile-ads` 17.6.1 (Apache-2.0; dipendenze Apache-2.0 e MIT) con il suo config plugin. Nella build scarica il Google Mobile Ads SDK nativo, con licenza e termini di Google.
- ID dell'app in `app.json` (plugin `react-native-google-mobile-ads`): Android con l'ID reale dell'app AdMob (01/01/2027); iOS ancora con quello di test di Google, da sostituire quando l'app iOS sarà registrata in AdMob. Unità banner reali in `EXPO_PUBLIC_ADMOB_BANNER_ANDROID` / `EXPO_PUBLIC_ADMOB_BANNER_IOS` (anche come variabili d'ambiente EAS: `.env` non viene caricato). Le build di sviluppo usano sempre l'unità di test di Google.
- Tutto spento finché `ads_banner` è spento: la libreria non viene nemmeno caricata. Con il flag acceso: prima il consenso di Google (UMP, modulo mostrato solo dove la legge lo richiede), poi l'avvio dell'SDK. Voce "Preferenze annunci" nelle Impostazioni quando Google la richiede.
- Solo annunci non personalizzati (scelta di prodotto per un'app sul peso) e classificazione massima PG. Niente richiesta ATT su iOS: senza personalizzazione l'IDFA non serve.
- Posizione: un banner 320×50 con la scritta "Pubblicità" in fondo a "Oggi" e ad "Andamento", dentro la pagina. Mai su fotocamera, decisione, pannello del pasto, obiettivo, pesata o pannello admin. Se non arriva un annuncio lo spazio sparisce.
- Una build senza il modulo nativo (quella di sviluppo attuale) non mostra banner e non si blocca.
- Console AdMob: messaggio GDPR per l'UMP pubblicato per l'app Android (senza, Google risponde "no form(s) configured" e non arriva nessun annuncio); informativa su https://dynamick.it/foodlance/privacy.html. Ancora da fare (tu): bloccare le categorie sensibili (perdita di peso, diete, integratori; valutare cibo e bevande) e pubblicare `app-ads.txt` sul sito.
- Prima di accendere il flag per tutti: aggiungere gli annunci e i dati raccolti da Google al sito, al pannello "Foto e privacy" e all'informativa (oggi non ne parlano) e le dichiarazioni sui dati per gli store.

### Fase 7 · Rilascio · **documenti fatti** (restano build, revisioni e moduli degli store)
- Fatto: informativa su https://dynamick.it/foodlance/privacy.html, collegata da sito, primo avvio e Impostazioni; testo sugli annunci nel pannello "Foto e privacy"; sezione Privacy del sito; nota sullo stato attuale nel documento di architettura; `THIRD_PARTY_NOTICES.md` con Supabase, AdMob e SDK di Google.
- Bozza delle dichiarazioni sui dati per Google Play (Data safety) e App Store, con la checklist di rilascio, in [`rilascio.md`](rilascio.md).
- Restano: revisione Legal, DPIA, DPA, nutrizionista, categorie bloccate in AdMob, app iOS in AdMob, build `preview` e `production`, moduli degli store.

**Totale indicativo:** 2–3 settimane di lavoro senza i banner, 3–4 con i banner.

## 6. Banner AdMob: vincoli

- **Coerenza con il prodotto:** in un'app per il peso gli annunci potrebbero proporre cibo, diete o integratori a chi sta cercando di controllarsi. Nella console AdMob vanno bloccate le categorie sensibili (perdita di peso, diete, integratori e simili; elenco da verificare nella console) e valutato il blocco di cibo e bevande.
- **Privacy:** gli SDK pubblicitari raccolgono dati del dispositivo; contrasta con "nessun server, nessun account" del sito e richiede consenso esplicito.
- **Store:** Apple e Google hanno regole più strette per le app di salute; da verificare con le policy correnti.
- **Licenza:** il codice è Apache 2.0 con Commons Clause. Monetizzare la propria app è possibile, ma conviene confermarlo con Legal.
- **Dati per gli store:** con AdMob vanno dichiarati la raccolta dell'ID pubblicitario e i dati del dispositivo (Data safety su Google Play, etichetta privacy su App Store).
- **Sito e onboarding:** la frase "senza server e senza account" va riscritta prima di accendere i banner.

## 7. Rischi

| Rischio | Mitigazione |
|---|---|
| Statistiche che rivelano dati di salute | Eventi minimi, aggregati, soglia "< 5", consenso opt-in, DPIA |
| Accesso admin rubato | Ruolo sul server, MFA, iscrizioni chiuse, audit dei cambi |
| Flag che rompono l'app | Default spenti nel codice, cache, conferma prima di ogni cambio |
| Promessa "senza server" non più vera | Aggiornare sito, onboarding e informativa prima del rilascio |
| Costi del backend | Piano gratuito Supabase finché i volumi sono bassi; aggregazione notturna |
