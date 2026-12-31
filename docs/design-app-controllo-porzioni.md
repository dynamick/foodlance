# Design: app mobile di controllo peso e porzioni (AI-first)

> Documento di design v0.1 — bozza per discussione. Le cifre numeriche sono ipotesi di partenza da calibrare con dati reali; sono indicate come tali.

## 1. Visione

L'app non è un diario alimentare a posteriori. È un **decision engine in tempo reale, prima del morso**: l'utente inquadra il piatto, parla in modo naturale, e riceve in pochi secondi una risposta non giudicante su quanto può mangiare in quel pasto, tenendo conto dell'obiettivo di peso e di ciò che ha già mangiato o pianificato per la giornata.

Principi guida:

1. **Zero form.** Camera e voce sono l'interfaccia primaria. Nessun campo da compilare per il caso normale.
2. **Una sola schermata.** Live camera a tutto schermo, una barra inferiore fluttuante con lo stato del budget giornaliero.
3. **Non giudicante.** Nessun "sì/no" rigido, nessun alert punitivo. Il semaforo è morbido: verde e ambra, mai rosso.
4. **Onesta sull'incertezza.** Le stime calorie sono intervalli, non valori puntuali. L'app mostra la confidenza quando è bassa.
5. **Privacy per default.** Le immagini si elaborano sul dispositivo; si salvano solo dati derivati, previo consenso.

## 2. Flusso in tre stati

### Stato 1 — Pre-scatto (inquadratura)

- Tracking visivo leggero del piatto nello stream video (analisi a 5–10 fps, non a piena frequenza).
- Il sistema verifica i dati critici per la stima. Se manca un dato, interviene con un suggerimento breve, solo una volta per sessione:
  - "Inclinati per far vedere la profondità della ciotola."
  - "Avvicina un po' la fotocamera: il piatto è tagliato."
- Nessun intervento se l'inquadratura è già sufficiente: il silenzio è la scelta di default.

### Stato 2 — Overlay di decisione (AR/SVG nativo)

Sopra il piatto, un overlay leggero mostra:

- **Intervallo calorico stimato**, es. "380–460 kcal".
- **Porzione consigliata come frazione pratica**, es. "Servine circa due terzi", con un consiglio su come farlo (mettere da parte il resto prima di iniziare, per un altro pasto).
- **Un solo micro-widget di Generative UI**, solo se pertinente (vedi §4).

L'overlay appare solo dopo che l'inquadratura è stabile per almeno ~1,5 s, per evitare sfarfallii.

### Stato 3 — Conferma hands-free

- Comando vocale ("Fatto") o un tap per registrare il pasto.
- Dopo la conferma: feedback visivo discreto e aggiornamento della pillola di budget. Nessuna celebrazione né rimprovero.

## 3. Motore decisionale

### 3.1 Budget dinamico per pasto

Il budget non è giornaliero ma per pasto, ricalcolato a ogni richiesta.

```
Residuo_giornaliero = Target_kcal_giorno − Consumato_oggi − Pianificato_residuo

Quota_pasto(tipo) = pesi per pasto (es. colazione 25%, pranzo 35%, cena 30%, spuntino 10%)
                    ← ipotesi, configurabili e calibrate sul profilo utente

Budget_pasto = max(0, Residuo_giornaliero) × peso_del_pasto_rispetto_ai_pasti_rimanenti
```

Regole:

- Se il pasto precedente è stato abbondante, il budget del pasto successivo si riduce in modo graduale, non brusco (smoothing sul residuo).
- Se il residuo è negativo, l'app non "punisce": suggerisce una porzione minima e uno spuntino leggero, con tono neutro.
- Il budget tiene conto del "Pianificato" solo se l'utente lo ha dichiarato (es. "stasera ceno fuori" via voce).

### 3.2 Porzione massima ammissibile

```
kcal_piatto_intero   = stima da segmentazione + volume + densità calorica
ratio_consigliato    = min(1, Budget_pasto / kcal_piatto_intero)
porzione_consigliata = frazione pratica più grande ≤ ratio_consigliato
                       (quasi tutto 90%, tre quarti, due terzi, metà, un terzo, un quarto)
                       →  "Servine circa due terzi"
```

- **Indicazioni pratiche, non percentuali** (decisione v1): una frazione si serve a occhio con forchetta o coltello, un 70% no. La frazione si arrotonda per difetto, così seguire il consiglio non supera mai il budget; le kcal registrate sono quelle della frazione detta. Il budget non usato passa ai pasti successivi.
- Il consiglio parla di **quanto servire**, non di quanto lasciare: il resto si mette da parte prima di iniziare, per un altro pasto, così non resta cibo nel piatto e non si spreca.

- Si usa il **limite superiore** dell'intervallo (`kcal_max`) per il consiglio, per non sovrastimare il margine.
- Se `ratio = 1`, il messaggio è di conferma ("Il piatto rientra nel tuo budget"), mai di rassicurazione forzata.

### 3.3 Semaforo morbido

| Stato | Condizione (ipotesi) | Colore | Tono |
|---|---|---|---|
| Verde | `kcal_stimate_max ≤ Budget_pasto` | Verde morbido | "Ci sei." |
| Ambra | `kcal_stimate_min ≤ Budget_pasto < kcal_stimate_max` | Ambra | "Vicino al budget: puoi lasciare un po' nel piatto." |
| Ambra + porzione | `Budget_pasto < kcal_stimate_min` | Ambra | "Porzione consigliata: X%." |

Il rosso non esiste nel sistema. Il semaforo legge solo il budget; non valuta il cibo in termini morali.

## 4. Generative UI: micro-widget

Un solo widget alla volta, scelto da un catalogo chiuso. Ogni widget ha una **condizione di pertinenza** esplicita; se nessuna è vera, non compare nulla.

| Widget | Esempio | Condizione di comparsa |
|---|---|---|
| Slider olio/condimento | "Quanto olio a crudo?" | Voce o visione rilevano condimento a crudo non quantificato |
| Chip correttivo | "Senza parmigiano?" | Rilevato formaggio grattugiato con confidenza media |
| Chip porzione | "Piatto piccolo o grande?" | Dimensione del piatto non determinabile |
| Chip ingrediente | "È pasta fresca o secca?" | Ingrediente ad alta variabilità calorica |

Regole:

- Massimo un widget visibile, dopo lo stato 2 e mai durante la registrazione vocale.
- Il widget non blocca mai il flusso: si può ignorare, e l'app usa il valore di default.
- Ogni risposta al widget aggiorna la stima in tempo reale (ri-calcolo locale, senza nuova inferenza pesante).

### 4.1 Tipo di pasto per orario e avanzamento per pasto

**Classificazione automatica del pasto**, in base all'orario del momento in cui l'utente apre la camera o registra un pasto. Le fasce sono un punto di partenza (ipotesi), da personalizzare sulle abitudini dell'utente:

| Pasto | Fascia oraria di default (ipotesi) |
|---|---|
| Colazione | 06:30 – 09:30 |
| Spuntino | 09:30 – 11:30 |
| Pranzo | 12:00 – 14:30 |
| Merenda | 15:00 – 17:30 |
| Cena | 19:00 – 22:00 |

Regole:

- Fuori dalle fasce, o nelle zone di sovrapposizione, l'app propone il tipo più probabile e chiede conferma con un solo tap (chip). La scelta dell'utente ha sempre la precedenza.
- L'utente può modificare le fasce in impostazioni (es. turni notturni o pasti spostati). Il default non viene mai imposto come unico dato.
- Il tipo di pasto è un'informazione di contesto: non cambia il giudizio sul cibo, ma serve a dividere il budget giornaliero (§3.1) e a mostrare l'avanzamento.

**Barra di avanzamento per pasto (schermata Oggi):**

- Ogni pasto ha una barra con due valori: quanto è stato mangiato (riempimento) e quanto era previsto (tacca verticale).
- Scala della barra: 140% del previsto, così uno sforamento resta visibile senza scala diversa per ogni riga.
- Sotto o in pari: riempimento verde. Sopra il previsto: riempimento ambra. Mai rosso.
- Testo di stato neutro, sempre in kcal: "30 kcal sotto il previsto", "40 kcal sopra il previsto", "In corso", "Da decidere".
- Il previsto di un pasto ancora da fare deriva dal budget residuo (§3.1), ripartito tra i pasti rimanenti. Il previsto di un pasto già fatto resta fisso al valore calcolato al momento della decisione.
- Un pasto saltato non è un errore: se resta "Da decidere" a fine fascia, la barra si chiude senza allarmi e il budget si ridistribuisce sui pasti successivi.

Nota: l'avanzamento per pasto è una fotografia dei dati dichiarati e stimati; non è una misura precisa delle calorie ingerite. L'intervallo di stima (§3.2) vale anche qui.

### 4.2 Guida (fase 1): giudizio sul pasto e valutazione della giornata

L'app non è solo un diario: dopo ogni piatto e in "Oggi" dice come sta andando e cosa fare dopo. Il tono resta quello del semaforo morbido: niente pollice in giù, niente rosso, niente recuperi punitivi.

- **Giudizio sul pasto** (conferma dopo "Registra il piatto" e pannello del pasto): 👍 se il pasto resta entro il previsto con una tolleranza del 10% (le stime sono ±20%); altrimenti, in ambra, di quanto è sopra e quanto resta per il pasto successivo ("Pranzo sopra di circa 200 kcal: alla merenda restano circa 110 kcal").
- **Valutazione della giornata** (scheda in cima a "Oggi"):
  - da iniziare;
  - in linea, con quanti pasti su quanti sono in linea e quanto resta;
  - un po' sopra, oltre il 5% dell'obiettivo: "per il resto della giornata scegli piatti leggeri, nessun recupero: domani si riparte";
  - poco, con la cena registrata e sotto il 75% dell'obiettivo: "se hai fame, uno spuntino ci sta".
- **Mangia di più:** se i pasti precedenti sono stati leggeri (budget del pasto in corso almeno il 30% sopra la sua quota abituale) la guida lo dice: "puoi fare un pasto completo".

Le soglie (10%, 5%, 75%, 30%) sono ipotesi di prodotto, da validare con un professionista della nutrizione.

### 4.3 Guida (fase 2): obiettivo di peso e pesata settimanale

- **Obiettivo di peso** (Figma 09, da Impostazioni o dalla scheda in "Oggi"): sesso, età, altezza, peso attuale e obiettivo, attività fisica, ritmo (tranquillo circa 0,25 kg a settimana, normale circa 0,5). Serve il consenso esplicito all'uso di questi dati (dati relativi alla salute, GDPR art. 9); restano nell'archivio cifrato sul telefono e si cancellano togliendo l'obiettivo.
- **Calcolo:** fabbisogno a riposo con la formula di Mifflin-St Jeor (per "Preferisco non dirlo" si usa la media dei termini maschile e femminile), moltiplicato per i fattori di attività comuni (1,2 / 1,375 / 1,55 / 1,725); il deficit del ritmo usa l'approssimazione di circa 7700 kcal per kg. Al peso obiettivo il deficit è zero (mantenimento).
- **Limiti di sicurezza:** niente obiettivo per minori di 18 anni, in gravidanza o allattamento o con disturbi alimentari (l'app resta un diario, kcal a mano); peso obiettivo non sotto un IMC di 18,5; deficit non oltre il 25% del fabbisogno; nessun deficit che porti sotto 1200 kcal al giorno. Il 25% e le 1200 kcal sono ipotesi di prodotto.
- **Pesata settimanale:** scheda "Il tuo peso" in "Oggi" con ultima pesata, variazione dall'inizio confrontata con quella prevista, chili e settimane che mancano; dopo 7 giorni senza pesata invita a pesarsi. Ogni pesata ricalcola l'obiettivo di kcal. Se il calo è molto più lento del previsto l'app rassicura (il peso oscilla) e suggerisce di parlarne con un professionista, senza proporre tagli più forti.

Prima della pubblicazione: verifica con Legal se il calcolo personalizzato fa rientrare l'app nel regolamento sui dispositivi medici (MDR), DPIA e validazione di formule e soglie da parte di un professionista della nutrizione. 

### 4.4 Guida (fase 3): settimana e obiettivo adattivo

- **La settimana** (scheda in "Oggi"): gli ultimi 7 giorni come pallini (in linea, sopra, poco, non registrato, oggi) e quanti giorni registrati sono in linea. I giorni passati si confrontano con l'obiettivo di oggi, perché l'obiettivo non è salvato giorno per giorno: è un'approssimazione.
- **Recupero lento:** se negli ultimi 6 giorni registrati si è mangiato più del previsto, l'obiettivo di oggi scende di un terzo dell'eccesso, al massimo 100 kcal, mai sotto 1200 kcal. Niente digiuni o pasti saltati. Un eccesso e un difetto nella stessa settimana si compensano.
- **Obiettivo adattivo:** confrontando l'ultima pesata con una di almeno 3 settimane prima, se il calo è meno della metà del previsto l'app propone di abbassare l'obiettivo di 100 kcal (dopo aver ricordato di registrare tutti i piatti); se è più di 1,5 volte il previsto propone di alzarlo di 100 kcal. È sempre una proposta, con "Lascio così"; la risposta vale 3 settimane; l'aggiustamento totale resta entro ±200 kcal e dentro i limiti di sicurezza della fase 2.

- **Andamento** (da "Oggi": "Vedi le settimane passate" o "Andamento" nella scheda del peso): il percorso verso il peso obiettivo (barra dall'inizio all'obiettivo con la tacca di dove si sarebbe al ritmo scelto, percentuale fatta, mese di arrivo stimato), il peso settimana per settimana come punti tra la linea di inizio e quella dell'obiettivo, e le ultime 12 settimane (da lunedì a domenica) con i pallini dei giorni, giorni in linea, media kcal e peso con la variazione. Non serve un nuovo modulo nativo: il grafico è fatto con semplici viste.

Tutte le soglie sono ipotesi di prodotto da validare. **Promemoria locali** (Impostazioni, spenti di default): riepilogo serale alle 21 e promemoria settimanale della pesata alle 8, nel giorno della settimana in cui è stato impostato l'obiettivo. Sono notifiche locali (`expo-notifications`), senza server né token push; il permesso si chiede solo quando l'utente attiva un promemoria. I testi sono generici, senza kcal, peso o piatti, perché compaiono a schermo bloccato.

## 5. Input multimodale

L'utente può parlare liberamente mentre inquadra:

> "È la pasta avanzata di ieri con un filo d'olio a crudo."

Pipeline:

1. **ASR on-device** (streaming) con gestione di riconoscimento parziale.
2. **NLU** che estrae: alimento ("pasta"), stato ("avanzata di ieri" → riscaldata, possibile calo di volume), condimento ("filo d'olio a crudo" → stima ~5–10 g, da confermare), sorgente temporale.
3. **Fusione** con la visione: il modello di segmentazione dà la regione del piatto; il testo dà la classe e le modifiche. Se visione e testo divergono, la voce vince sulla classe, la visione vince sul volume.
4. **Fallback:** se la visione non riconosce nulla, l'app chiede un solo chiarimento vocale.

## 6. Riconciliazione "Prima vs Dopo"

Obiettivo: stimare il cibo effettivamente ingerito come differenza tra quanto servito e quanto resta nel piatto.

1. **Prima:** al momento della decisione si salva uno snapshot di riferimento (solo le stime e la maschera del piatto, non necessariamente la foto) con timestamp e ID del pasto.
2. **Dopo:** riaprendo la camera sullo stesso piatto, l'app segmenta il residuo e stima la frazione rimasta.
3. **Calcolo:** `kcal_ingerite = kcal_servite × (1 − frazione_residua)`.
4. **Conferma:** se la confidenza è bassa (piatto spostato, luce diversa, cibo coperto), l'app chiede: "Hai lasciato circa un quarto del piatto?" con quattro chip rapidi. La conferma manuale ha sempre la precedenza.

**Decisione v1 (semplificazione del flusso):** la riconciliazione è un passo 3 facoltativo, senza seconda foto. Dopo "Registra il piatto" l'app torna subito alla fotocamera; nel pannello del pasto ogni piatto non ancora confermato mostra "Ne hai mangiato meno?", che apre "Quanto ne hai mangiato?" con quattro chip (tutto, tre quarti, metà, un quarto). Se l'utente non risponde, resta registrata la porzione consigliata. La stima automatica degli avanzi da foto (punti 2 e 4) resta un'evoluzione futura.

Nota: la riconciliazione è il punto più fragile del sistema (allineamento tra le due immagini, angolo diverso, cibo mescolato). Va validata presto con test reali.

## 7. Architettura tecnica

### 7.1 Scelta del framework (raccomandazione, da confermare)

**Raccomandazione: React Native (Expo, development build) con moduli nativi per la camera e l'ML.**

- Camera con `react-native-vision-camera` e frame processor, per l'analisi del flusso senza passare dal bridge JS a ogni frame.
- Inferenza on-device: Core ML (iOS) e LiteRT / TFLite (Android), esposti tramite modulo nativo.
- Overlay AR/SVG: `react-native-skia` o layer nativi, a seconda della prestazione misurata.

Alternativa valida: **Flutter** con plugin camera e platform channel per l'ML. Scegliere in base alla competenza del team; il criterio decisivo è la latenza del frame processor misurata su dispositivi di fascia media.

### 7.2 Dove gira cosa

| Componente | Esecuzione | Motivo |
|---|---|---|
| Tracking del piatto e segmentazione | On-device, 5–10 fps | Latenza e privacy |
| Stima profondità / volume | On-device se LiDAR/ToF, altrimenti monoculare | Precisione variabile per hardware |
| ASR (voce) | On-device | Privacy e latenza |
| NLU e fusione | On-device con modello piccolo; cloud solo per casi complessi e con consenso | Costo e privacy |
| Ragionamento sul budget | On-device (logica deterministica) | Spiegabile e testabile |
| Sincronizzazione, storico | Cloud, solo dati derivati | Multi-dispositivo |

### 7.3 Budget di latenza (obiettivi)

- Feedback di tracking sul frame: < 100 ms.
- Comparsa overlay dopo inquadratura stabile: ~1,5 s dall'inizio della stabilità.
- Risposta vocale al comando "Fatto": < 300 ms per la conferma visiva.

## 8. Requisiti nativi di piattaforma

### 8.1 Ciclo di vita camera e microfono

- **Permessi runtime:** richiesta solo al primo uso reale, con schermata di motivazione prima della finestra di sistema. Se il microfono è negato, l'app resta utilizzabile con sola camera; se la camera è negata, con sola voce e ricerca guidata.
- **Interruzioni audio:** gestire la sessione audio (`AVAudioSession` su iOS, `AudioFocus` su Android). Una chiamata o una notifica mette in pausa l'ascolto e la camera, senza perdere lo stato del pasto in corso.
- **Background/foreground:** all'uscita dall'app si ferma lo stream camera e si rilascia il microfono. Al rientro si riprende dallo stato salvato, senza riaprire automaticamente il microfono.
- **Orientamento:** bloccato in verticale per la schermata principale; l'overlay si adatta, ma la logica di stima resta in portrait.

### 8.2 Surriscaldamento e batteria

- Analisi a frequenza ridotta quando non c'è un piatto in inquadratura (es. 1–2 fps) e stop completo dopo ~30 s di inattività.
- Monitoraggio dello stato termico (`ProcessInfo.thermalState` su iOS, `PowerManager` thermal status su Android). Al livello "serious" o superiore: riduzione del frame rate, disattivazione degli overlay animati, eventuale messaggio discreto ("L'app rallenta per non scaldare il telefono").
- Non tenere la camera accesa con schermo spento. Il wake lock si applica solo durante una stima attiva.

### 8.3 Dati biometrici, salute e consenso

- **Categoria particolare (GDPR art. 9):** peso, obiettivi e abitudini alimentari sono dati sulla salute. Servono consenso esplicito e separato, informativa dedicata e una **DPIA** prima del rilascio.
- **Biometria:** l'app non deve riconoscere volti né persone. La camera è pensata per il piatto; va bloccata la memorizzazione di frame che contengano persone (o almeno va eliminata la possibilità di salvarli). Da verificare con Compliance se la sola analisi del flusso video configuri trattamento biometrico.
- **Disclosure sull'AI:** informare in modo chiaro che le stime sono generate da un modello, con margini di errore, e che non sono un parere medico o nutrizionale.
- **Conformità AI Act:** l'app è un prodotto di benessere, non di diagnosi, ma prima di costruirla va fatta una valutazione con il team **Compliance** per escludere classificazioni ad alto rischio o pratiche vietate.
- **Salute e disturbi alimentari:** schermata di onboarding che chiede se l'utente desidera un approccio più neutro, e modalità "non mostrare numeri": solo percentuali qualitative. Nessun obiettivo di peso aggressivo senza conferma. Da definire con un esperto clinico.
- **Età:** verifica dell'età minima secondo le norme applicabili; il questionario IARC va compilato coerentemente con le funzioni reali (camera, microfono, dati salute).

### 8.4 Store

- **IARC:** questionario con dichiarazione di uso di camera, microfono e contenuti AI.
- **Apple:** etichette privacy (nutrition label) e, se si integra HealthKit, rispetto delle linee guida sui dati di salute. Descrizioni d'uso (`NSCameraUsageDescription`, `NSMicrophoneUsageDescription`, `NSSpeechRecognitionUsageDescription`) chiare e specifiche.
- **Google Play:** Data safety form, permessi CAMERA e RECORD_AUDIO con giustificazione, e Health Connect solo se usato.

## 9. Schermate

```
┌──────────────────────────────┐
│  [Camera a tutto schermo]    │
│                              │
│      ┌──────────────┐        │   ← Overlay (stato 2)
│      │ 380–460 kcal │        │
│      │ Servine 2/3  │        │
│      └──────────────┘        │
│                              │
│   "Senza parmigiano?" [chip] │   ← Generative UI (max 1)
│                              │
│ ( ● Budget pasto: verde )    │   ← Pillola fluttuante
└──────────────────────────────┘
   🎤 ascolto attivo   ✓ Fatto
```

Schermate secondarie (minime):

1. **Onboarding:** obiettivo, consensi granulari, spiegazione AI, permessi con motivazione.
2. **Riepilogo giornaliero:** pillola espansa con budget residuo e storico dei pasti, con tono neutro.
3. **Impostazioni privacy:** conservazione foto (off per default), cancellazione dati, esportazione, revoca consensi.
4. **Storico pasto:** lista con possibilità di correggere la stima (correzione sempre disponibile).

## 10. Stati di errore ed edge case

| Caso | Comportamento |
|---|---|
| Luce scarsa | Messaggio breve, invito a spostarsi; nessuna stima forzata |
| Piatto non visibile o coperto | Chiedere un chiarimento vocale |
| Cibo non riconosciuto | Nessuna stima: alternative da toccare e "Scegli dalla lista" (piatti della tabella, ricerca per nome); mai bloccare il flusso |
| Oggetto che non è cibo | "Non vedo cibo in questa foto", nessuna kcal; "Scegli dalla lista" o "Rifai la foto" (decisione v1: niente stime generiche per ciò che l'app non conosce) |
| Più piatti nell'inquadratura | Stima separata per piatto, selezione con tap |
| Confidenza bassa | Nessun intervallo inventato: chiedere quale piatto è tra le alternative o nella lista |
| Dispositivo surriscaldato | Riduzione frame rate, messaggio discreto |
| Microfono o camera negati | Modalità degradata, spiegata con chiarezza |
| Connessione assente | Tutto il flusso base resta on-device; sync rimandata |

## 11. Metriche di validazione

- **Accuratezza kcal:** errore percentuale medio (MAPE) rispetto a pasti pesati; obiettivo iniziale da fissare dopo il primo test (non sono noti valori di riferimento per questo progetto).
- **Accuratezza di riconciliazione:** errore sulla frazione residua rispetto a pesatura del residuo.
- **Tempo alla decisione:** mediana dall'apertura della camera all'overlay.
- **Uso dei widget:** frequenza di comparsa e di risposta; se un widget viene ignorato sempre, va rivisto o rimosso.
- **Abbandono e tono:** tasso di disattivazione notifiche e di uscita dalla sessione dopo un pasto ambra.
- **Privacy:** verifica che nessun frame grezzo sia salvato o inviato senza consenso (test automatici e audit).

## 12. Roadmap proposta

| Fase | Obiettivo | Uscita |
|---|---|---|
| 0 — Prototipo | Flusso con operatore dietro le quinte (Wizard-of-Oz) per validare UX e tono | Feedback di utenti reali, dati di test |
| 1 — MVP | Camera + voce, stima per piatti semplici, budget per pasto, overlay | Build interna, misure di latenza e accuratezza |
| 2 — Riconciliazione | Prima vs Dopo con conferma manuale | Errore misurato sul residuo |
| 3 — Generative UI avanzata | Catalogo widget esteso, cloud per casi complessi con consenso | Rilascio in store con DPIA completata |

Prerequisiti prima della fase 1: DPIA avviata, parere Compliance su AI Act e dati salute, dataset di pasti pesati per la calibrazione.

## 13. Domande aperte

1. Piattaforma di partenza: solo smartphone o anche tablet? Quale fascia di dispositivi è il target minimo?
2. Il target include utenti con LiDAR/ToF (più precisi) o solo fotocamera standard?
3. Dove ospitare i dati (regione UE obbligatoria?) e quali integrazioni sono previste (HealthKit, Health Connect)?
4. Quale profilo di obiettivo: perdita di peso, mantenimento, controllo glicemico? Cambia molto il budget e il tono.
5. Chi valida il tono e i messaggi di sicurezza (clinico, UX writing, Legal)?
6. Le stime calorie verranno mostrate come numeri o solo come intervalli e percentuali? Questo impatta il rischio e la disclosure.
7. Esiste già un dataset di pasti pesati, o va costruito durante la fase 0?
