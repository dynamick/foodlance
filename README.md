# Foodlance

_La porzione in equilibrio._

App mobile AI-first per il controllo del peso e delle porzioni: un **decision engine in tempo reale prima del morso**. Si inquadra il piatto, si parla liberamente, e l'app suggerisce quanto mangiarne in base al budget del pasto, con un tono non giudicante.

Design e architettura: [`docs/design-app-controllo-porzioni.md`](docs/design-app-controllo-porzioni.md) · [`docs/architettura-app-controllo-porzioni.md`](docs/architettura-app-controllo-porzioni.md)

## Struttura

```
apps/mobile               App React Native + Expo (iOS e Android)
packages/budget-engine    Logica condivisa: budget per pasto, porzione, fasce orarie, avanzamento
services/api              API Node.js + TypeScript (Fastify)
supabase/migrations       Schema Postgres con row level security
docs/                     Documenti di design e architettura
```

## Requisiti

- Node.js 22 (vedi `.nvmrc`)
- npm 10+
- Per l'app: Expo Go per le prime prove; una development build quando si aggiunge la camera nativa

## Comandi

```bash
npm install          # installa tutte le dipendenze dei workspace
npm run mobile       # avvia Metro per l'app
npm run api:dev      # avvia l'API in watch mode su http://localhost:3000
npm run typecheck    # controllo dei tipi su tutti i workspace
npm test             # test (budget-engine e API)
```

## Stato attuale

- `budget-engine`: implementato e testato (budget per pasto, porzione consigliata, semaforo verde/ambra, fasce orarie, avanzamento per pasto, riconciliazione Prima vs Dopo). Pesi e fasce sono ipotesi da calibrare.
- `apps/mobile`: schermata principale con camera simulata, pillola del pasto e pulsanti "Parla" e "Fatto".
- `services/api`: endpoint `/health`, `/v1/budget/preview`, `/v1/meals/classify`. **Nessuna autenticazione ancora**: non esporre in rete con dati reali.
- `supabase/migrations`: schema iniziale, non ancora applicato a nessun progetto.

## Prossimi passi

1. Camera reale con `react-native-vision-camera` e development build (EAS).
2. Database locale cifrato e coda di sincronizzazione offline-first.
3. Autenticazione Supabase e verifica JWT nell'API.
4. Modelli on-device (Core ML / LiteRT) e voce on-device: verificare le licenze prima dell'uso.
5. Permessi runtime, consensi granulari e schermate di onboarding dal Figma.
6. Configurazione EAS (bundle identifier, firma, profili di build).

## Note

- Nessun dato di salute va nei log, nelle analytics o nei repository.
- Le stime calorie sono indicative e non sostituiscono il parere di un professionista.

## Licenza

Il codice è distribuito con la licenza **Apache 2.0 con la condizione Commons Clause** (vedi [`LICENSE`](LICENSE)).

- Puoi usare, studiare, modificare e ridistribuire il codice alle condizioni della Apache 2.0.
- Non puoi **vendere** il software: non è permesso offrire a terzi, a pagamento, un prodotto o servizio il cui valore derivi interamente o in modo sostanziale dalle funzionalità di Foodlance (inclusi hosting e consulenza a pagamento legati al software).

Questa combinazione non è una licenza open source secondo la definizione dell'Open Source Initiative: è una licenza *source-available*. Per usi commerciali contatta l'autore.
