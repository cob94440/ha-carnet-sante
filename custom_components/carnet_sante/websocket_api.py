from __future__ import annotations

from datetime import date
from urllib.parse import quote

import aiohttp
import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.util import dt as dt_util

from . import logic
from .const import DOMAIN, SUIVIS

ALLOWED_ACTIONS = {
    "enregistrer_prise",
    "annuler_prise",
    "ajouter_temperature",
    "supprimer_temperature",
    "ajouter_mesure",
    "supprimer_mesure",
    "planifier_rdv",
    "annuler_rdv",
    "marquer_fait",
    "regler_suivi",
    "ajouter_vaccin",
    "supprimer_vaccin",
    "importer_vaccins",
    "ajouter_medicament",
    "modifier_medicament",
    "supprimer_medicament",
    "ajouter_alternance",
    "supprimer_alternance",
    "modifier_profil",
    "sync_poids",
    "importer_historique_poids",
}


def _serialize_carnet(carnet) -> dict:
    entry = carnet.entry
    now = dt_util.now()
    today = now.date()
    naissance = date.fromisoformat(entry.data["naissance"])
    age_m = logic.age_en_mois(naissance, today)
    prises_parsed = carnet.prises()

    meds_out = []
    for sid, sub in carnet.meds.items():
        nxt = carnet.prochaine(sub.data)
        alt_dt, alt_motif = carnet.prochaine_alternance(sub.data)
        bloque_dt = nxt
        bloque_motif = None
        if alt_dt is not None and (bloque_dt is None or alt_dt > bloque_dt):
            bloque_dt = alt_dt
            bloque_motif = alt_motif
        subs = logic.substances(sub.data["substance"])
        count_24h = max(
            (logic.prises_24h_substance(s, prises_parsed, now) for s in subs),
            default=0,
        )
        meds_out.append(
            {
                "subentry_id": sid,
                "nom": sub.title,
                "substance": sub.data["substance"],
                "intervalle_h": float(sub.data["intervalle_h"]),
                "max_24h": int(sub.data["max_24h"]),
                "dose_defaut": sub.data.get("dose_defaut", ""),
                "cis": sub.data.get("cis", ""),
                "disponible": bloque_dt is None,
                "prochaine": bloque_dt.isoformat() if bloque_dt else None,
                "bloque_motif": bloque_motif,
                "prises_24h": count_24h,
            }
        )

    suivis_out = []
    for key, (label, _, _) in SUIVIS.items():
        s = carnet.data["suivis"][key]
        suivis_out.append(
            {
                "key": key,
                "nom": label,
                "statut": logic.statut(s, today),
                "mois": s.get("mois", 0),
                "avance": s.get("avance", 0),
                "dernier": s.get("dernier"),
                "rdv": s.get("rdv"),
                "praticien": s.get("praticien", ""),
                "historique": sorted(s.get("historique", []), key=lambda x: x["date"], reverse=True),
            }
        )

    mesures_sorted = sorted(carnet.data["mesures"], key=lambda x: x["date"])
    profil = carnet.data.get("profil") or {}
    sexe = profil.get("sexe", "M")
    oms_p_tbl = logic.OMS_POIDS_F if sexe == "F" else logic.OMS_POIDS_M
    oms_t_tbl = logic.OMS_TAILLE_F if sexe == "F" else logic.OMS_TAILLE_M
    mesures_enriched = []
    for m in mesures_sorted:
        m_date = date.fromisoformat(m["date"])
        m_age = logic.age_en_mois(naissance, m_date)
        p3, p50, p97 = logic.oms_percentiles(oms_p_tbl, m_age)
        t3, t50, t97 = logic.oms_percentiles(oms_t_tbl, m_age)
        mesures_enriched.append({
            **m,
            "age_mois": m_age,
            "oms_poids": [p3, p50, p97],
            "oms_taille": [t3, t50, t97],
        })
    poids_vals = [m for m in mesures_sorted if "poids" in m]
    taille_vals = [m for m in mesures_sorted if "taille" in m]
    last_poids = poids_vals[-1]["poids"] if poids_vals else None
    last_taille = taille_vals[-1]["taille"] if taille_vals else None
    oms_actuel_p = logic.oms_percentiles(oms_p_tbl, age_m)
    oms_actuel_t = logic.oms_percentiles(oms_t_tbl, age_m)

    temps_sorted = sorted(carnet.data["temperatures"], key=lambda x: x["quand"])
    temps_parsed = [{**t, "quand_dt": dt_util.parse_datetime(t["quand"])} for t in temps_sorted]
    alertes = logic.alertes_vigilance(
        [s.data for s in carnet.meds.values()],
        prises_parsed,
        temps_parsed,
        now,
    )
    timeline = []
    for p in carnet.data["prises"]:
        if not p.get("annulee"):
            timeline.append({
                "kind": "prise",
                "quand": p["quand"],
                "title": f"{p['medicament']} · {p['dose']}",
                "sub": ", ".join(p.get("substances", [])),
            })
    for t in carnet.data["temperatures"]:
        timeline.append({
            "kind": "temp",
            "quand": t["quand"],
            "temperature": t["temperature"],
            "title": f"{t['temperature']:.1f} °C",
            "sub": ", ".join(t.get("symptomes", [])) + (f" · {t['note']}" if t.get("note") else ""),
        })
    timeline.sort(key=lambda x: x["quand"], reverse=True)

    vaccins_eval = logic.eval_vaccins(naissance, carnet.data["vaccins"], carnet.ref, today)
    next_vac_nom, next_vac_date = logic.prochain_vaccin(naissance, carnet.data["vaccins"], carnet.ref, today)

    return {
        "entry_id": entry.entry_id,
        "prenom": entry.title,
        "naissance": entry.data["naissance"],
        "age_mois": age_m,
        "profil": profil,
        "now": now.isoformat(),
        "medicaments": meds_out,
        "alternances": carnet.data.get("alternances", []),
        "alertes": alertes,
        "timeline": timeline[:30],
        "prises": sorted(carnet.data["prises"], key=lambda p: p["quand"], reverse=True)[:50],
        "temperatures": list(reversed(temps_sorted[-60:])),
        "mesures": list(reversed(mesures_enriched)),
        "synthese_croissance": {
            "poids": last_poids,
            "taille": last_taille,
            "imc": logic.calcul_imc(last_poids, last_taille),
            "oms_poids": list(oms_actuel_p),
            "oms_taille": list(oms_actuel_t),
        },
        "suivis": suivis_out,
        "vaccins": sorted(carnet.data["vaccins"], key=lambda v: v["date"], reverse=True),
        "calendrier_vaccinal": vaccins_eval,
        "prochain_vaccin": {
            "nom": next_vac_nom,
            "date": next_vac_date.isoformat() if next_vac_date else None,
        },
    }


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/list"})
@callback
def ws_list(hass: HomeAssistant, connection, msg):
    entries = [
        {"entry_id": e.entry_id, "prenom": e.title, "naissance": e.data.get("naissance")}
        for e in hass.config_entries.async_entries(DOMAIN)
        if hasattr(e, "runtime_data")
    ]
    connection.send_result(msg["id"], {"carnets": entries})


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/state",
        vol.Required("entry_id"): str,
    }
)
@callback
def ws_state(hass: HomeAssistant, connection, msg):
    entry = hass.config_entries.async_get_entry(msg["entry_id"])
    if not entry or entry.domain != DOMAIN or not hasattr(entry, "runtime_data"):
        connection.send_error(msg["id"], "not_found", "Carnet introuvable")
        return
    connection.send_result(msg["id"], _serialize_carnet(entry.runtime_data))


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/action",
        vol.Required("entry_id"): str,
        vol.Required("action"): str,
        vol.Optional("data", default={}): dict,
    }
)
@websocket_api.async_response
async def ws_action(hass: HomeAssistant, connection, msg):
    entry = hass.config_entries.async_get_entry(msg["entry_id"])
    if not entry or entry.domain != DOMAIN or not hasattr(entry, "runtime_data"):
        connection.send_error(msg["id"], "not_found", "Carnet introuvable")
        return
    action = msg["action"]
    if action not in ALLOWED_ACTIONS:
        connection.send_error(msg["id"], "invalid_action", f"Action inconnue : {action}")
        return
    carnet = entry.runtime_data
    try:
        async with carnet.lock:
            await getattr(carnet, action)(msg.get("data") or {})
            if action not in ("ajouter_medicament", "modifier_medicament", "supprimer_medicament"):
                await carnet.save()
    except ServiceValidationError as err:
        connection.send_error(msg["id"], "validation_error", str(err))
        return
    except Exception as err:  # noqa: BLE001
        connection.send_error(msg["id"], "error", str(err))
        return
    connection.send_result(msg["id"], _serialize_carnet(carnet))


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/search_bdpm",
        vol.Required("query"): str,
    }
)
@websocket_api.async_response
async def ws_search_bdpm(hass: HomeAssistant, connection, msg):
    q = (msg.get("query") or "").strip()
    if len(q) < 2:
        connection.send_result(msg["id"], {"results": []})
        return
    url = f"https://medicaments-api.giygas.dev/v1/medicaments?search={quote(q)}"
    session = async_get_clientsession(hass)
    try:
        async with session.get(url, timeout=aiohttp.ClientTimeout(total=10)) as resp:
            if resp.status != 200:
                connection.send_error(msg["id"], "bdpm_error", f"Erreur BDPM (HTTP {resp.status})")
                return
            raw = await resp.json()
    except Exception as err:  # noqa: BLE001
        connection.send_error(msg["id"], "bdpm_error", f"Impossible de joindre la base BDPM : {err}")
        return

    if not isinstance(raw, list):
        raw = raw.get("data", []) if isinstance(raw, dict) else []

    # Priorité aux spécialités commercialisées et aux noms qui commencent par la recherche
    q_norm = logic.norm(q)
    items = []
    for m in raw:
        nom = (m.get("elementPharmaceutique") or "").strip()
        if not nom:
            continue
        commercial = (m.get("etatComercialisation") or "").lower().startswith("commercialis")
        comps = m.get("composition") or []
        sa = []
        for c in comps:
            if (c.get("natureComposant") or "SA") == "SA":
                s_nom = (c.get("denominationSubstance") or "").strip()
                if s_nom:
                    s_clean = s_nom.lower()
                    if s_clean not in sa:
                        sa.append(s_clean)
        dosage = next((c.get("dosage", "") for c in comps if c.get("dosage")), "")
        items.append(
            {
                "cis": str(m.get("cis") or ""),
                "nom": nom,
                "forme": m.get("formePharmaceutique") or "",
                "substance": ", ".join(sa),
                "dosage": dosage,
                "commercialise": commercial,
                "_rank": (0 if commercial else 1, 0 if logic.norm(nom).startswith(q_norm) else 1, len(nom)),
            }
        )
    items.sort(key=lambda x: x["_rank"])
    out = [{k: v for k, v in x.items() if k != "_rank"} for x in items[:15]]
    connection.send_result(msg["id"], {"results": out})


def async_register_commands(hass: HomeAssistant):
    websocket_api.async_register_command(hass, ws_list)
    websocket_api.async_register_command(hass, ws_state)
    websocket_api.async_register_command(hass, ws_action)
    websocket_api.async_register_command(hass, ws_search_bdpm)
