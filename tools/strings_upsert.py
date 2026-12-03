"""Ajoute ou remplace des clés dans game/localization/strings.csv : python3 tools/strings_upsert.py fichier.tsv
Le fichier d'entrée contient une clé, une tabulation, puis le texte (une entrée par ligne)."""
import csv, sys
path = 'game/localization/strings.csv'
rows = list(csv.reader(open(path, encoding='utf-8')))
index = {r[0]: i for i, r in enumerate(rows)}
added = 0
for line in open(sys.argv[1], encoding='utf-8'):
    line = line.rstrip('\n')
    if not line.strip() or line.startswith('#'):
        continue
    key, text = line.split('\t', 1)
    text = text.replace("'", '’')
    if key in index:
        rows[index[key]][1] = text
    else:
        index[key] = len(rows); rows.append([key, text]); added += 1
with open(path, 'w', encoding='utf-8', newline='') as f:
    csv.writer(f, lineterminator='\n').writerows(rows)
print(f'{added} clés ajoutées, {len(rows) - 1} au total')
