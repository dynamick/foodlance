# Componenti di terze parti

Questo file elenca modelli e dati di terze parti inclusi nel repository. Le librerie npm hanno le loro licenze nei rispettivi pacchetti.

## Modello di riconoscimento dei piatti

- **Nome:** Google AIY `vision-classifier-food-v1`, variante LiteRT (TFLite), versione 1.
- **File:** `apps/mobile/assets/models/aiy_food_v1.tflite` (SHA-256 `03dd6d9129501f97be00775d9e17b5d9ad13be730149352adb8f4ca953b7a650`). Non modificato.
- **Fonte:** https://www.kaggle.com/models/google/aiy/tfLite/vision-classifier-food-v1/1
- **Autore:** Google.
- **Licenza:** Apache License 2.0, testo completo in `apps/mobile/assets/models/LICENSE-aiy_food_v1.txt`.
- **Limiti indicati nella scheda del modello:** riconosce 2023 piatti, con dati sbilanciati verso cibi nordamericani; richiede un piatto ben inquadrato; non va usato per ricavare ingredienti, allergeni o valori nutrizionali. Per questo Foodlance usa il modello solo per il nome del piatto, e prende le kcal dalla tabella descritta sotto.

## Valori energetici dei piatti

- **Dati:** USDA FoodData Central, Food and Nutrient Database for Dietary Studies (FNDDS), versione 2024-10-31.
- **Fonte:** https://fdc.nal.usda.gov
- **Licenza:** pubblico dominio (CC0 1.0). Fonte: U.S. Department of Agriculture, Agricultural Research Service, FoodData Central.
- **Uso:** `apps/mobile/src/vision/dishTable.ts` è generato da `apps/mobile/scripts/gen-dish-table.py`. Ogni riga riporta il codice FDC dell'alimento, le kcal per 100 g e la porzione di riferimento usata.
