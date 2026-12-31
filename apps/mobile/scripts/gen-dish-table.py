# Generates apps/mobile/src/vision/dishTable.ts from USDA FNDDS 2024-10-31.
# Every kcal figure comes from the dataset; nothing is typed by hand.
#
# Usage:
#   python3 gen-dish-table.py <fndds_csv_dir> <aiy_food_V1_labelmap.csv> <ImageNetLabels.txt> <out.ts>
#   fndds_csv_dir: unzipped https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_survey_food_csv_2024-10-31.zip
#   labelmap:      https://www.gstatic.com/aihub/tfhub/labelmaps/aiy_food_V1_labelmap.csv
#   ImageNet:      https://storage.googleapis.com/download.tensorflow.org/data/ImageNetLabels.txt
import csv, os, sys

BASE = os.path.join(sys.argv[1], '')
AIY_LABELS = sys.argv[2]
IMAGENET_LABELS = sys.argv[3]
OUT = sys.argv[4]

QNS = 'Quantity not specified'

# key, Italian name, FNDDS fdc_id, reference portion, why the portion differs,
# AIY food class ids, ImageNet class ids
ROWS = [
    ('pizza', 'Pizza', '2708615', '1 small pizza (8-10" diameter)', 'a whole pizza, as usually served in Italy', [1933], [964]),
    ('lasagne', 'Lasagne', '2708750', QNS, None, [170], []),
    ('spaghetti', 'Spaghetti al sugo', '2708828', QNS, None, [1259], []),
    ('risotto', 'Risotto', '2709092', '1 cup', 'a main-course plate', [628], []),
    ('minestrone', 'Minestrone', '2710114', QNS, None, [995], []),
    ('parmigiana', 'Parmigiana di melanzane', '2710050', '1 cup', 'a main-course plate', [1345], []),
    ('polenta', 'Polenta', '2708375', QNS, None, [294], []),
    ('pasta-salad', 'Insalata di pasta', '2708936', QNS, None, [1862], []),
    ('greek-salad', 'Insalata greca (senza condimento)', '2709830', QNS, None, [813], []),
    ('omelette', 'Frittata o omelette', '2707198', QNS, None, [239], []),
    ('pancake', 'Pancake', '2708304', QNS, None, [268], []),
    ('french-toast', 'French toast', '2708335', QNS, None, [242], []),
    ('granola', 'Muesli o granola (senza latte)', '2708461', QNS, None, [311], []),
    ('cheeseburger', 'Cheeseburger', '2706888', QNS, None, [231], [934]),
    ('hamburger', 'Hamburger', '2706920', QNS, None, [1621], []),
    ('sandwich', 'Panino farcito', '2706880', QNS, None, [1948], []),
    ('sushi', 'Sushi', '2708959', QNS, None, [1234], []),
    ('fried-rice', 'Riso saltato', '2708952', QNS, None, [471], []),
    ('white-rice', 'Riso in bianco', '2708407', QNS, None, [572], []),
    ('mashed-potato', 'Purè di patate', '2709492', QNS, None, [454], [936]),
    ('baked-potato', 'Patata al forno', '2709383', QNS, None, [639], []),
    ('hummus', 'Hummus', '2707402', QNS, None, [1935], []),
    ('meatballs', 'Polpette al sugo', '2706467', QNS, None, [260], []),
    ('cutlet', 'Cotoletta', '2705869', QNS, None, [796], []),
    ('fried-chicken', 'Pollo fritto', '2705949', QNS, None, [283], []),
    ('cheesecake', 'Cheesecake', '2707861', QNS, None, [477], []),
    ('apple-pie', 'Torta di mele', '2707995', QNS, None, [233], []),
    ('brownie', 'Brownie', '2707903', QNS, None, [467], []),
    ('ramen', 'Ramen', '2709153', QNS, None, [1445], []),
    ('burrito', 'Burrito', '2708534', QNS, None, [273], [966]),
    ('paella', 'Paella', '2706723', QNS, None, [1660], []),
    # Single foods and drinks: only the general ImageNet model knows them.
    ('apple', 'Mela', '2709215', QNS, None, [], [949]),
    ('banana', 'Banana', '2709224', QNS, None, [], [955]),
    ('orange', 'Arancia', '2709171', QNS, None, [], [951]),
    ('strawberries', 'Fragole', '2709283', QNS, None, [], [950]),
    ('pineapple', 'Ananas', '2709260', QNS, None, [], [954]),
    ('bread-roll', 'Pane (un panino)', '2707655', QNS, None, [], [931]),
    ('bagel', 'Bagel', '2707684', QNS, None, [], [932]),
    ('red-wine', 'Vino rosso (un bicchiere)', '2710688', '1 glass', None, [], [967]),
    ('espresso', 'Caffè espresso', '2710378', QNS, None, [], [968]),
    ('ice-cream', 'Gelato', '2705629', QNS, None, [], [929]),
]

# Portion uncertainty: +-20 % of the reference portion, rounded to 10 kcal.
SPREAD = 0.2

foods, kcal, portions, aiy, imagenet = {}, {}, {}, {}, {}
with open(BASE + 'food.csv', newline='') as f:
    for r in csv.DictReader(f):
        foods[r['fdc_id']] = r['description']
with open(BASE + 'food_nutrient.csv', newline='') as f:
    for r in csv.DictReader(f):
        if r['nutrient_id'] == '208':  # Energy, kcal
            kcal[r['fdc_id']] = float(r['amount'])
with open(BASE + 'food_portion.csv', newline='') as f:
    for r in csv.DictReader(f):
        portions.setdefault(r['fdc_id'], {})[r['portion_description']] = float(r['gram_weight'])
with open(AIY_LABELS, newline='') as f:
    for r in csv.reader(f):
        if r[0].isdigit():
            aiy[int(r[0])] = r[1]
with open(IMAGENET_LABELS) as f:
    for i, line in enumerate(f):
        imagenet[i] = line.strip()


def r10(x):
    return int(round(x / 10.0)) * 10


dish_lines, aiy_lines, imagenet_lines = [], [], []
for key, name, fid, pdesc, why, aiy_ids, imagenet_ids in ROWS:
    k100 = kcal[fid]
    grams = portions[fid][pdesc]
    mid = k100 * grams / 100
    lo, hi = r10(mid * (1 - SPREAD)), r10(mid * (1 + SPREAD))
    note = f' ({why})' if why else ''
    dish_lines.append(
        f"  {key!r}: {{ name: {name!r}, kcal: {{ min: {lo}, max: {hi} }}, "
        f"source: {{ fdcId: {fid}, kcalPer100g: {k100:g}, portion: {pdesc!r}, grams: {grams:g} }} }},"
        f" // {foods[fid]}{note}"
    )
    for i in aiy_ids:
        aiy_lines.append(f'  {i}: {key!r}, // {aiy[i]}')
    for i in imagenet_ids:
        imagenet_lines.append(f'  {i}: {key!r}, // {imagenet[i]}')
    print(f'{key:<14} {name:<34} {k100:>5g} kcal/100g x {grams:>5g} g = {mid:>6.0f} -> {lo}-{hi}')

header = '''// GENERATED by apps/mobile/scripts/gen-dish-table.py from USDA FoodData Central,
// FNDDS 2024-10-31 (Survey foods, public domain / CC0, https://fdc.nal.usda.gov).
// Do not edit by hand: every figure comes from the dataset.
//
// Method: kcal per 100 g of the FNDDS food x grams of the reference portion
// ("Quantity not specified", the amount typically reported in NHANES, unless noted),
// +-20 % for portion size, rounded to 10 kcal. Estimates are indicative, not
// nutritional advice.

export interface DishSource {
  fdcId: number;
  kcalPer100g: number;
  portion: string;
  grams: number;
}

export interface DishEntry {
  /** Italian display name. */
  name: string;
  kcal: { min: number; max: number };
  source: DishSource;
}

'''
with open(OUT, 'w') as f:
    f.write(header)
    f.write('export const DISH_TABLE = {\n' + '\n'.join(dish_lines) + '\n} as const satisfies Record<string, DishEntry>;\n\n')
    f.write('export type DishKey = keyof typeof DISH_TABLE;\n\n')
    f.write('/** AIY food model class id -> dish. */\n')
    f.write('export const AIY_FOOD_DISHES: Readonly<Record<number, DishKey>> = {\n' + '\n'.join(aiy_lines) + '\n};\n\n')
    f.write('/** ImageNet (MobileNet V3) class id, background = 0 -> dish. */\n')
    f.write('export const IMAGENET_DISHES: Readonly<Record<number, DishKey>> = {\n' + '\n'.join(imagenet_lines) + '\n};\n')
