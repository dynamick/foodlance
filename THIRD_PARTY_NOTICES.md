# Componenti di terze parti

Questo file elenca modelli e dati di terze parti inclusi nel repository. Le librerie npm hanno le loro licenze nei rispettivi pacchetti.

Entrambi i modelli sono distribuiti con la Apache License 2.0, il cui testo completo è in `apps/mobile/assets/models/LICENSE-Apache-2.0.txt`. I file dei modelli non sono modificati. I modelli danno solo il nome di ciò che vedono: le kcal vengono dalla tabella descritta in fondo.

## Modello dei piatti

- **Nome:** Google AIY `vision-classifier-food-v1`, variante LiteRT (TFLite), versione 1.
- **File:** `apps/mobile/assets/models/aiy_food_v1.tflite` (SHA-256 `03dd6d9129501f97be00775d9e17b5d9ad13be730149352adb8f4ca953b7a650`).
- **Fonte:** https://www.kaggle.com/models/google/aiy/tfLite/vision-classifier-food-v1/1
- **Autore:** Google. **Licenza:** Apache 2.0.
- **Limiti indicati nella scheda del modello:** riconosce 2023 piatti, con dati sbilanciati verso cibi nordamericani; richiede un piatto ben inquadrato; non va usato per ricavare ingredienti, allergeni o valori nutrizionali.

## Modello generico

- **Nome:** Google MobileNet V3 Large, moltiplicatore 0.75, input 224×224, classificazione ImageNet (ILSVRC-2012), variante LiteRT, versione 1.
- **File:** `apps/mobile/assets/models/mobilenet_v3_large_075_224.tflite` (SHA-256 `528c823ae40b83c87de9a69cc207e9995ac103f6718ff4b888497be11e2ea1ff`).
- **Fonte:** https://www.kaggle.com/models/google/mobilenet-v3/tfLite/large-075-224-classification/1
- **Autore:** Google. **Licenza:** Apache 2.0.
- **Etichette:** gli indici delle classi seguono `ImageNetLabels.txt` di TensorFlow (https://storage.googleapis.com/download.tensorflow.org/data/ImageNetLabels.txt), con la classe 0 per lo sfondo. Il file non è incluso nell'app: gli indici usati sono riportati in `apps/mobile/src/vision/dishTable.ts`.
- **Da verificare con Legal:** i pesi sono Apache 2.0, ma il modello è addestrato sul dataset ImageNet, i cui termini d'uso sono pensati per la ricerca. Prima di un uso commerciale serve una valutazione.

## Valori energetici

- **Dati:** USDA FoodData Central, Food and Nutrient Database for Dietary Studies (FNDDS), versione 2024-10-31.
- **Fonte:** https://fdc.nal.usda.gov
- **Licenza:** pubblico dominio (CC0 1.0). Fonte: U.S. Department of Agriculture, Agricultural Research Service, FoodData Central.
- **Uso:** `apps/mobile/src/vision/dishTable.ts` è generato da `apps/mobile/scripts/gen-dish-table.py`. Ogni riga riporta il codice FDC dell'alimento, le kcal per 100 g e la porzione di riferimento usata.

## Librerie e servizi per backend e annunci

Librerie npm aggiunte per il pannello di amministrazione e i banner. Il testo completo delle licenze è nei rispettivi pacchetti.

| Componente | Versione | Licenza | Uso |
|---|---|---|---|
| `@supabase/supabase-js` e pacchetti `@supabase/*` collegati | 2.121.0 | MIT | Accesso amministratore e pannello, solo quando si apre la schermata |
| `tslib` | 2.8.1 | 0BSD | Dipendenza dei pacchetti Supabase |
| `iceberg-js`, `@supabase/phoenix` | 0.8.x, 0.4.5 | MIT | Dipendenze dei pacchetti Supabase |
| `react-native-google-mobile-ads` | 17.6.1 | Apache 2.0 | Banner AdMob, solo con il flag `ads_banner` acceso |
| `@iabtcf/core` | 1.x | Apache 2.0 | Dipendenza di `react-native-google-mobile-ads` (stringhe di consenso IAB TCF) |
| `use-deep-compare-effect`, `dequal` | 1.x, 2.x | MIT | Dipendenze di `react-native-google-mobile-ads` |

**SDK nativi di Google.** La build scarica il Google Mobile Ads SDK e la User Messaging Platform (UMP) di Google tramite Gradle e CocoaPods. Non sono open source: il loro uso è regolato dai termini di Google AdMob e dai termini dei Google Mobile Ads SDK, da accettare con l'account AdMob.

**Servizi.** Supabase (database e Edge Function, regione UE) per feature flag e statistiche anonime; Google AdMob per i banner; Expo (EAS) per le build. Prima del rilascio vanno verificati i rispettivi accordi sul trattamento dei dati (DPA).
