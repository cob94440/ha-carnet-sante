import importlib.util
import pathlib
from datetime import date, datetime, timedelta

_LOGIC_PATH = pathlib.Path(__file__).resolve().parents[1] / "custom_components/carnet_sante/logic.py"
_spec = importlib.util.spec_from_file_location("carnet_sante_logic", _LOGIC_PATH)
logic = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(logic)

N = datetime(2026, 12, 23, 12, 0)


def p(h, sub="paracetamol", med="Doliprane"):
    return {"quand_dt": N - timedelta(hours=h), "substances": [sub], "medicament": med}


A = {"substance": "Paracétamol", "intervalle_h": 6, "max_24h": 4}
B = {"substance": "Ibuprofène", "intervalle_h": 6, "max_24h": 4}

# Contrôle par substance active
assert logic.prochaine_med(A, [], [], N) is None
assert logic.prochaine_med(A, [], [p(1)], N) == N + timedelta(hours=5)
assert logic.prochaine_med(A, [], [p(6)], N) is None
assert logic.prochaine_med(A, [], [p(20), p(15), p(10), p(6)], N) == N + timedelta(hours=4)
assert logic.prochaine_med(A, [{**A, "intervalle_h": 8}], [p(6)], N) == N + timedelta(hours=2)
assert logic.prochaine_med(A, [], [{**p(1), "annulee": "oui"}], N) is None

# Alternance entre molécules
rules = [{"substance_a": "paracétamol", "substance_b": "ibuprofène", "espacement_h": 3}]
dt_alt, motif = logic.prochaine_alternance(A, rules, [p(1, "ibuprofene", "AdvilMed")], N)
assert dt_alt == N + timedelta(hours=2)
assert "AdvilMed" in motif
assert logic.prochaine_alternance(A, rules, [p(4, "ibuprofene", "AdvilMed")], N) == (None, None)

# Alertes de vigilance
alertes = logic.alertes_vigilance(
    [A, B],
    [p(2, "paracetamol", "Doliprane"), p(1, "ibuprofene", "AdvilMed")],
    [{"quand_dt": N - timedelta(hours=1), "temperature": 40.1, "symptomes": ["Éruption"]}],
    N,
)
severities = [a["severity"] for a in alertes]
assert "danger" in severities
assert "warning" in severities
assert "info" in severities

# Suivis & IMC & OMS
assert logic.statut({"mois": 12, "avance": 2, "dernier": "2025-01-01"}, date(2026, 2, 1)) == "en_retard"
assert logic.statut({"mois": 12, "avance": 2, "dernier": "2025-03-01"}, date(2026, 2, 1)) == "a_prevoir"
assert logic.substances("Paracétamol, Y") == ["paracetamol", "y"]
assert logic.calcul_imc(14.5, 101.0) == 14.2
p3, p50, p97 = logic.oms_percentiles(logic.OMS_POIDS_M, 50)
assert p3 < p50 < p97
print("ALL_TESTS_OK")
