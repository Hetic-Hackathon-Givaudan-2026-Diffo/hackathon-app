# Rejeu : chaque courbe coupée à une date passée, comme si on décidait ce jour-là (la suite n'est pas vue).
import sys
from pathlib import Path
import pandas as pd
sys.path.insert(0, str(Path(__file__).resolve().parent))  # le code de Valentin, rangé à côté
import courbes as C

dossier = Path(sys.argv[1])
fichiers = sorted(f for f in dossier.glob("*.csv") if not f.name.startswith("_"))
periode = C.periode_auto(fichiers)
attendu = {"matcha": "durable", "hojicha": "durable", "hot_honey": "durable", "smash_burger": "durable", "yuzu": "durable",
           "prime_drink": "buzz", "grimace_shake": "buzz", "crookie": "buzz", "lunchly": "buzz", "chamoy_pickle": "buzz"}
dates = ["2023-12", "2024-06", "2024-12", "2025-06", "2025-12"]
print(f"données du {periode[0]} au {periode[-1]}\n")
print(f"{'produit':<15}{'attendu':<9}{'sommet':<9}" + "".join(f"{d:>13}" for d in dates))
for f in fichiers:
    courbe, _ = C.charger(f, periode)
    serie = courbe["valeur"]
    cases = []
    for d in dates:
        p = pd.Period(d, freq="M")
        if p > serie.index[-1]:
            cases.append("-"); continue
        coupe = courbe.loc[:p]
        if C.controler(coupe):
            cases.append("rejetée"); continue
        v, regle, _ = C.verdict(coupe["valeur"])
        cases.append(f"{v}/{regle}")
    sommet = str(serie.rolling(3, center=True, min_periods=1).mean().idxmax())
    print(f"{f.stem:<15}{attendu[f.stem]:<9}{sommet:<9}" + "".join(f"{c:>13}" for c in cases))
