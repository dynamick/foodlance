# Foodlance · Preparazione al rilascio

Fase 7 di [`piano-pannello-admin.md`](piano-pannello-admin.md). Stato al 1 gennaio 2027.

Le dichiarazioni per gli store qui sotto sono una **bozza** ricavata dal codice. Vanno confrontate con i moduli e le guide correnti di Google Play e App Store, e con la guida di Google sui dati raccolti da AdMob, prima di inviarle. Richiedono revisione umana critica e validazione di Marketing, R&D o Legal.

## 1. Cosa esce dal telefono

| Flusso | Quando | Dati | Destinatario |
|---|---|---|---|
| Feature flag | A ogni avvio, al massimo ogni 15 minuti | Nessun dato personale: solo la richiesta con la chiave publishable | Supabase (UE) |
| Statistiche anonime | Solo con l'interruttore acceso | Codice casuale dell'installazione; nome dell'evento e giorno; per i piatti solo "riconosciuto / proposta / lista"; sistema, versioni, lingua | Supabase (UE) |
| Cancellazione statistiche | Spegnendo l'interruttore o con "Cancella i miei dati" | Codice casuale da cancellare | Supabase (UE) |
| Annunci | Solo con `ads_banner` acceso e dopo il consenso UMP | Quello che raccoglie l'SDK di Google (indirizzo IP, identificativo pubblicitario, dati del dispositivo e dell'app, interazioni con l'annuncio) | Google AdMob |
| Accesso amministratore | Solo per l'admin | Email, password, codice TOTP | Supabase Auth |

Non escono mai: foto, pasti, kcal, peso, altezza, età, obiettivi, orari.

## 2. Google Play · Data safety (bozza)

**Dati raccolti** (cioè inviati fuori dal telefono):

| Tipo di dato (categoria Play) | Da chi | Obbligatorio? | Scopo | Condiviso? |
|---|---|---|---|---|
| Attività nell'app → Interazioni con l'app | Statistiche anonime | Facoltativo | Analisi | No |
| ID dispositivo o altri ID (codice casuale dell'installazione) | Statistiche anonime | Facoltativo | Analisi | No |
| ID dispositivo o altri ID (identificativo pubblicitario) | SDK AdMob | Solo con annunci attivi | Pubblicità, prevenzione frodi | Sì, con Google |
| Posizione approssimativa (derivata dall'IP) | SDK AdMob | Solo con annunci attivi | Pubblicità, prevenzione frodi | Sì, con Google |
| Attività nell'app / Informazioni e prestazioni dell'app | SDK AdMob | Solo con annunci attivi | Pubblicità, analisi, diagnostica | Sì, con Google |

Da verificare sulla guida "Data disclosure" di AdMob: l'elenco esatto dei tipi di dati che l'SDK raccoglie nella versione usata.

**Dati non raccolti:** salute e fitness (peso, calorie, pasti restano sul telefono), foto, informazioni personali, posizione precisa.

**Pratiche di sicurezza:**
- Dati crittografati in transito: sì (HTTPS).
- Possibilità di chiedere la cancellazione: sì, dall'app ("Statistiche anonime" spento o "Cancella i miei dati") e via email.
- Account: l'app non ha account utente, quindi non serve un URL per la cancellazione dell'account.

**Altri moduli della Play Console:**
- Informativa privacy: https://dynamick.it/foodlance/privacy.html
- Sito dello sviluppatore: https://dynamick.it (per `app-ads.txt`, già pubblicato).
- Contiene annunci: sì, se `ads_banner` sarà acceso al rilascio.
- Dichiarazione per le app di salute: da compilare; l'app stima calorie e gestisce un obiettivo di peso, ma non è un dispositivo medico (da confermare con Legal, anche rispetto al regolamento MDR).
- Pubblico di destinazione ed età: da decidere. Per un'app sul peso è prudente escludere i minori; non è ancora indicato nell'informativa.
- Classificazione dei contenuti: questionario IARC.

## 3. App Store · Privacy (bozza)

| Tipo di dato Apple | Da chi | Collegato all'identità? | Usato per tracciare? | Scopo |
|---|---|---|---|---|
| Utilizzo → Interazione con il prodotto | Statistiche anonime | No | No | Analisi |
| Identificatori → ID del dispositivo (codice casuale) | Statistiche anonime | No | No | Analisi |
| Identificatori → ID del dispositivo | SDK AdMob | Da verificare | Da verificare | Pubblicità di terze parti |
| Posizione approssimativa, dati di utilizzo e diagnostica | SDK AdMob | Da verificare | Da verificare | Pubblicità di terze parti, analisi |

Note iOS:
- L'app non chiede il permesso ATT e chiede solo annunci non personalizzati: senza ATT l'IDFA non è disponibile. Va confermato con la guida di Google per l'App Store se l'SDK richiede comunque di dichiarare il tracciamento.
- L'ID dell'app AdMob per iOS in `app.json` è ancora quello di test di Google: va sostituito registrando l'app iOS in AdMob, con il relativo messaggio GDPR.
- Va incluso il privacy manifest dell'SDK di Google (lo fornisce l'SDK; da controllare nella build).

## 4. Checklist di rilascio

**Prodotto e legale**
- [ ] Revisione Legal: informativa, Commons Clause rispetto alla monetizzazione con AdMob, MobileNet/ImageNet per uso commerciale, inquadramento MDR.
- [ ] DPIA: dati sul peso (sul telefono), statistiche opt-in, annunci.
- [ ] DPA con Supabase, Google (AdMob) ed Expo.
- [ ] Validazione dei valori e delle soglie da parte di un nutrizionista (oggi sono ipotesi di prodotto).
- [ ] Età minima e pubblico di destinazione decisi e riportati nell'informativa.

**Backend**
- [x] Iscrizioni chiuse, admin con TOTP, migrazioni applicate, cron notturno attivo.
- [x] Funzione `ingest` pubblicata.
- [ ] Facoltativo: correggere i 7 avvisi di performance dell'advisor Supabase sulle tabelle iniziali.

**Annunci**
- [x] Messaggio GDPR (UMP) pubblicato per l'app Android; `app-ads.txt` su https://dynamick.it/app-ads.txt.
- [ ] Bloccare in AdMob le categorie sensibili (perdita di peso, diete, integratori; valutare cibo e bevande).
- [ ] Verifica di `app-ads.txt` nella console AdMob.
- [ ] App iOS in AdMob: ID reale in `app.json`, unità banner in `EXPO_PUBLIC_ADMOB_BANNER_IOS`, messaggio GDPR.
- [ ] Decidere se `ads_banner` resta spento al lancio. Finché è spento non parte nulla di Google.

**Build**
- [x] Variabili EAS (development, preview, production): URL e chiave publishable di Supabase, unità banner Android.
- [ ] Versione in `app.json` (oggi 0.1.0); il numero di build lo incrementa EAS (`autoIncrement`).
- [ ] Build `preview` da provare su telefono: senza Metro, con le variabili EAS, annunci reali ma da non cliccare.
- [ ] Build `production` e invio agli store (`eas submit`).

**Testi**
- [x] Informativa pubblicata e collegata da sito, primo avvio e Impostazioni.
- [x] Sito: statistiche e annunci nella sezione Privacy.
- [ ] Schede degli store: descrizione, screenshot, dichiarazione che l'app non sostituisce un professionista, indicazione dell'origine AI dei testi dove pubblicati.
