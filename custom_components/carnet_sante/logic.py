"""Logique pure, sans dépendance à Home Assistant."""
from __future__ import annotations

import calendar
import unicodedata
from datetime import date, datetime, timedelta


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s.strip().casefold())
    return "".join(c for c in s if not unicodedata.combining(c))


def substances(s: str) -> list[str]:
    return [norm(x) for x in s.split(",") if x.strip()]


def add_months(d: date, n: int) -> date:
    y, m = divmod(d.month - 1 + n, 12)
    y, m = d.year + y, m + 1
    return date(y, m, min(d.day, calendar.monthrange(y, m)[1]))


def prochaine(heures: list[datetime], intervalle_h: float, max24: int, now: datetime) -> datetime | None:
    """Retourne la date/heure exacte de fin de délai si une prise est bloquée, sinon None."""
    t = sorted(heures)
    if not t:
        return None
    n = t[-1] + timedelta(hours=intervalle_h)
    if len(t) >= max24:
        n = max(n, t[-max24] + timedelta(hours=24))
    return n if n > now else None


def prochaine_med(med: dict, meds: list[dict], prises: list[dict], now: datetime) -> datetime | None:
    """Par substance active, avec la règle la plus stricte de tous les médicaments.

    Retourne None si une prise est possible immédiatement, sinon l'horodatage exact
    auquel la prochaine prise sera autorisée.
    """
    res: datetime | None = None
    for sub in substances(med["substance"]):
        regles = [m for m in [med, *meds] if sub in substances(m["substance"])]
        heures = [
            p["quand_dt"]
            for p in prises
            if p.get("quand_dt") is not None
            and sub in p["substances"]
            and not p.get("annulee")
        ]
        nxt = prochaine(
            heures,
            max(float(m["intervalle_h"]) for m in regles),
            int(min(float(m["max_24h"]) for m in regles)),
            now,
        )
        if nxt is not None and (res is None or nxt > res):
            res = nxt
    return res


def prises_24h_substance(substance: str, prises: list[dict], now: datetime) -> int:
    """Nombre de prises actives sur les dernières 24h pour une substance."""
    sub = norm(substance)
    cutoff = now - timedelta(hours=24)
    return sum(
        1
        for p in prises
        if p.get("quand_dt") is not None
        and sub in p["substances"]
        and not p.get("annulee")
        and p["quand_dt"] > cutoff
    )


def statut(suivi: dict, today: date) -> str:
    rdv, dernier = suivi.get("rdv"), suivi.get("dernier")
    if rdv:
        return "a_confirmer" if date.fromisoformat(rdv[:10]) < today else "planifie"
    if not dernier:
        return "a_prevoir"
    if not suivi["mois"]:
        return "a_jour"
    echeance = add_months(date.fromisoformat(dernier), suivi["mois"])
    if today > echeance:
        return "en_retard"
    return "a_prevoir" if today >= add_months(echeance, -suivi["avance"]) else "a_jour"


def age_en_mois(naissance: date, today: date) -> int:
    months = (today.year - naissance.year) * 12 + (today.month - naissance.month)
    if today.day < naissance.day:
        months -= 1
    return max(0, months)


def eval_vaccins(naissance: date, faits: list[dict], ref: list[dict], today: date | None = None) -> list[dict]:
    """Évalue chaque entrée du calendrier vaccinal (fait / a_venir / en_retard)."""
    today = today or date.today()
    out = []
    for r in ref:
        seuil = add_months(naissance, max(0, r["age_mois"] - 6)).isoformat()
        cible = add_months(naissance, r["age_mois"])
        n = sum(1 for v in faits if r["maladie"] in v["maladies"] and v["date"] >= seuil)
        doses_req = int(r.get("doses", 1))
        done = n >= doses_req
        if done:
            st = "fait"
        elif cible < today:
            st = "en_retard"
        else:
            st = "a_venir"
        out.append({
            "nom": r["nom"],
            "maladie": r["maladie"],
            "age_mois": r["age_mois"],
            "date_cible": cible.isoformat(),
            "doses_faites": n,
            "doses_requises": doses_req,
            "statut": st,
        })
    return out


def prochain_vaccin(naissance: date, faits: list[dict], ref: list[dict], today: date | None = None) -> tuple[str | None, date | None]:
    today = today or date.today()
    items = eval_vaccins(naissance, faits, ref, today)
    # Priorité aux vaccins à venir ou en retard pertinents par rapport à l'âge (évite de rester bloqué sur un vaccin nourrisson non saisi pour un grand enfant)
    age_m = age_en_mois(naissance, today)
    pertinents = [i for i in items if i["statut"] != "fait" and i["age_mois"] >= max(0, age_m - 24)]
    if not pertinents:
        pertinents = [i for i in items if i["statut"] != "fait"]
    if not pertinents:
        return None, None
    first = pertinents[0]
    return first["nom"], date.fromisoformat(first["date_cible"])


def calcul_imc(poids_kg: float | None, taille_cm: float | None) -> float | None:
    if not poids_kg or not taille_cm or taille_cm <= 0:
        return None
    h = taille_cm / 100.0
    return round(poids_kg / (h * h), 1)


AINS_FAMILLE = {
    "ibuprofene",
    "ketoprofene",
    "naproxene",
    "flurbiprofene",
    "acide acetylsalicylique",
    "aspirine",
    "diclofenac",
}


def prochaine_alternance(
    med: dict,
    alternances: list[dict],
    prises: list[dict],
    now: datetime,
) -> tuple[datetime | None, str | None]:
    """Vérifie les règles d'alternance configurées entre substances.

    Retourne (prochaine_dt, motif) si une règle d'alternance impose d'attendre,
    sinon (None, None).
    """
    med_subs = set(substances(med["substance"]))
    best_dt: datetime | None = None
    best_reason: str | None = None

    for rule in alternances:
        sa = norm(rule.get("substance_a", ""))
        sb = norm(rule.get("substance_b", ""))
        esp = float(rule.get("espacement_h") or 0)
        if not sa or not sb or esp <= 0:
            continue
        other = None
        if sa in med_subs and sb not in med_subs:
            other = sb
        elif sb in med_subs and sa not in med_subs:
            other = sa
        if not other:
            continue
        other_prises = [
            p
            for p in prises
            if p.get("quand_dt") is not None
            and not p.get("annulee")
            and other in p.get("substances", [])
        ]
        if not other_prises:
            continue
        last_p = max(other_prises, key=lambda p: p["quand_dt"])
        nxt = last_p["quand_dt"] + timedelta(hours=esp)
        if nxt > now and (best_dt is None or nxt > best_dt):
            best_dt = nxt
            esp_str = f"{esp:g}h"
            best_reason = f"Alternance {esp_str} après {last_p['medicament']}"

    return best_dt, best_reason


def alertes_vigilance(
    meds: list[dict],
    prises: list[dict],
    temperatures: list[dict],
    now: datetime,
) -> list[dict]:
    """Génère des repères de vigilance (non exhaustifs, à confirmer avec un médecin)."""
    alertes: list[dict] = []
    cutoff_24h = now - timedelta(hours=24)
    cutoff_6h = now - timedelta(hours=6)

    recent_prises = [
        p
        for p in prises
        if p.get("quand_dt") is not None
        and not p.get("annulee")
        and p["quand_dt"] > cutoff_24h
    ]
    recent_subs = {s for p in recent_prises for s in p.get("substances", [])}
    ains_recents = recent_subs & AINS_FAMILLE
    ains_configures = any(bool(set(substances(m["substance"])) & AINS_FAMILLE) for m in meds)

    # 1. Double AINS sur 24h
    if len(ains_recents) >= 2:
        alertes.append({
            "severity": "danger",
            "title": "Association de 2 AINS détectée (24 h)",
            "detail": f"Substances concernées : {', '.join(sorted(ains_recents))}. Ne jamais associer deux anti-inflammatoires — demandez un avis médical.",
        })

    # 2. Fièvre très élevée récente
    recent_temps_6h = [
        t for t in temperatures if t.get("quand_dt") is not None and t["quand_dt"] > cutoff_6h
    ]
    if recent_temps_6h:
        last_t = max(recent_temps_6h, key=lambda t: t["quand_dt"])
        if float(last_t["temperature"]) >= 39.5:
            alertes.append({
                "severity": "danger",
                "title": f"Fièvre élevée ({last_t['temperature']:.1f} °C)",
                "detail": "Surveillez le comportement, hydratez régulièrement et contactez un médecin / le 15 en cas de mauvaise tolérance, gêne respiratoire ou persistance.",
            })

    # 3. AINS + symptômes à risque (éruption/varicelle, vomissements/déshydratation)
    recent_temps_24h = [
        t for t in temperatures if t.get("quand_dt") is not None and t["quand_dt"] > cutoff_24h
    ]
    symptomes_24h = {
        norm(s)
        for t in recent_temps_24h
        for s in (t.get("symptomes") or [])
    }
    risque_ains = [s for s in ("eruption", "varicelle", "vomissements") if s in symptomes_24h]
    if risque_ains and (ains_recents or ains_configures):
        alertes.append({
            "severity": "warning",
            "title": "Vigilance AINS (ibuprofène)",
            "detail": "Symptôme(s) noté(s) sur 24 h (éruption/varicelle ou vomissements) : les AINS sont déconseillés en cas de varicelle ou de risque de déshydratation (avis médical requis).",
        })

    # 4. Alternance paracétamol + AINS en cours
    if "paracetamol" in recent_subs and ains_recents:
        alertes.append({
            "severity": "info",
            "title": "Alternance paracétamol / AINS en cours",
            "detail": "L'alternance se fait uniquement sur avis médical. Respectez l'espacement entre prises et le plafond 24 h de chaque molécule.",
        })

    return alertes


# Courbes de référence OMS simplifiées (mois -> (P3, P50, P97)) de 0 à 12 ans
OMS_POIDS_M = [
    (0, 2.5, 3.3, 4.4), (6, 6.4, 7.9, 9.8), (12, 7.7, 9.6, 12.0),
    (18, 8.8, 10.9, 13.7), (24, 9.7, 12.2, 15.3), (36, 11.3, 14.3, 18.3),
    (48, 12.7, 16.3, 21.2), (60, 14.1, 18.3, 24.2), (72, 15.9, 20.5, 27.1),
    (84, 17.7, 22.9, 30.7), (96, 19.5, 25.4, 34.7), (108, 21.3, 28.1, 39.2),
    (120, 23.2, 31.2, 44.3), (144, 28.0, 39.9, 58.0),
]
OMS_POIDS_F = [
    (0, 2.4, 3.2, 4.2), (6, 5.7, 7.3, 9.3), (12, 7.0, 8.9, 11.5),
    (18, 8.1, 10.2, 13.2), (24, 9.0, 11.5, 14.8), (36, 10.8, 13.9, 18.1),
    (48, 12.3, 16.1, 21.5), (60, 13.7, 18.2, 24.9), (72, 15.3, 20.2, 27.8),
    (84, 16.8, 22.4, 31.4), (96, 18.6, 25.0, 35.8), (108, 20.8, 28.2, 41.0),
    (120, 23.3, 31.9, 46.8), (144, 29.5, 41.5, 61.5),
]
OMS_TAILLE_M = [
    (0, 46.1, 49.9, 53.7), (6, 63.3, 67.6, 71.9), (12, 71.0, 75.7, 80.5),
    (18, 76.9, 82.3, 87.7), (24, 81.7, 87.8, 93.9), (36, 88.7, 96.1, 103.5),
    (48, 94.9, 103.3, 111.7), (60, 100.7, 110.0, 119.2), (72, 106.1, 116.0, 125.8),
    (84, 111.2, 121.7, 132.3), (96, 116.0, 127.3, 138.6), (108, 120.5, 132.6, 144.8),
    (120, 125.0, 137.8, 150.7), (144, 134.9, 149.1, 163.3),
]
OMS_TAILLE_F = [
    (0, 45.4, 49.1, 52.9), (6, 61.2, 65.7, 70.3), (12, 68.9, 74.0, 79.2),
    (18, 74.9, 80.7, 86.5), (24, 80.0, 86.4, 92.9), (36, 87.4, 95.1, 102.7),
    (48, 94.1, 102.7, 111.3), (60, 99.9, 109.4, 118.9), (72, 104.9, 115.1, 125.4),
    (84, 109.9, 120.8, 131.7), (96, 115.0, 126.6, 138.2), (108, 120.3, 132.5, 144.7),
    (120, 125.8, 138.6, 151.4), (144, 137.6, 151.2, 164.8),
]


def oms_percentiles(table: list[tuple[int, float, float, float]], age_m: float) -> tuple[float, float, float]:
    """Interpole linéairement (P3, P50, P97) OMS pour un âge donné en mois."""
    if age_m <= table[0][0]:
        return table[0][1], table[0][2], table[0][3]
    if age_m >= table[-1][0]:
        return table[-1][1], table[-1][2], table[-1][3]
    for i in range(len(table) - 1):
        m0, p3_0, p50_0, p97_0 = table[i]
        m1, p3_1, p50_1, p97_1 = table[i + 1]
        if m0 <= age_m <= m1:
            t = (age_m - m0) / (m1 - m0)
            return (
                round(p3_0 + t * (p3_1 - p3_0), 1),
                round(p50_0 + t * (p50_1 - p50_0), 1),
                round(p97_0 + t * (p97_1 - p97_0), 1),
            )
    return table[-1][1], table[-1][2], table[-1][3]
