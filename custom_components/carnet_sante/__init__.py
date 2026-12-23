from __future__ import annotations

import asyncio
import csv
import io
import json
import uuid
from datetime import date
from pathlib import Path

import voluptuous as vol
from homeassistant.components import panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry, ConfigSubentry
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from . import logic, websocket_api
from .const import DOMAIN, PANEL_STATIC_URL, PLATFORMS, SUIVIS

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


def local(d):
    return d if d.tzinfo else d.replace(tzinfo=dt_util.get_default_time_zone())


class Carnet:
    def __init__(self, hass: HomeAssistant, entry: ConfigEntry, ref: list[dict]):
        self.hass, self.entry, self.ref = hass, entry, ref
        self.lock = asyncio.Lock()
        self.store = Store(hass, 1, f"{DOMAIN}.{entry.entry_id}")
        self.data: dict = {}

    async def load(self):
        self.data = await self.store.async_load() or {
            "prises": [],
            "vaccins": [],
            "mesures": [],
            "temperatures": [],
            "alternances": [],
            "profil": {},
            "suivis": {},
        }
        self.data.setdefault("prises", [])
        self.data.setdefault("vaccins", [])
        self.data.setdefault("mesures", [])
        self.data.setdefault("temperatures", [])
        self.data.setdefault("alternances", [])
        self.data.setdefault("profil", {})
        self.data.setdefault("suivis", {})
        for k, (_, mois, avance) in SUIVIS.items():
            self.data["suivis"].setdefault(k, {"mois": mois, "avance": avance, "historique": []})
        # Assure un id sur les entrées existantes pour permettre la suppression propre
        changed = False
        for bucket in ("prises", "vaccins", "mesures", "temperatures"):
            for item in self.data[bucket]:
                if "id" not in item:
                    item["id"] = uuid.uuid4().hex[:10]
                    changed = True
        if changed:
            await self.store.async_save(self.data)

    async def save(self):
        await self.store.async_save(self.data)
        async_dispatcher_send(self.hass, f"{DOMAIN}_{self.entry.entry_id}")

    @property
    def meds(self) -> dict[str, ConfigSubentry]:
        return {
            s.subentry_id: s
            for s in self.entry.subentries.values()
            if s.subentry_type == "medicament"
        }

    def prises(self) -> list[dict]:
        return [{**p, "quand_dt": dt_util.parse_datetime(p["quand"])} for p in self.data["prises"]]

    def prochaine(self, med: dict):
        return logic.prochaine_med(med, [s.data for s in self.meds.values()], self.prises(), dt_util.now())

    def prochaine_alternance(self, med: dict):
        return logic.prochaine_alternance(med, self.data.get("alternances", []), self.prises(), dt_util.now())

    def med(self, nom: str) -> ConfigSubentry:
        for s in self.meds.values():
            if logic.norm(s.title) == logic.norm(nom):
                return s
        raise ServiceValidationError(f"Médicament inconnu : {nom}")

    async def enregistrer_prise(self, d: dict):
        sub = self.med(d["medicament"])
        now = dt_util.now()
        quand_raw = d.get("quand")
        if isinstance(quand_raw, str) and quand_raw.strip():
            quand = dt_util.parse_datetime(quand_raw)
            if quand is None:
                raise ServiceValidationError("Format de date/heure invalide")
            quand = local(quand)
        elif quand_raw is not None and not isinstance(quand_raw, str):
            quand = local(quand_raw)
        else:
            quand = None

        if quand and quand > now:
            raise ServiceValidationError("Une prise ne peut pas être dans le futur")

        # Sans heure : prise à donner maintenant, donc contrôlée.
        # Avec heure : prise déjà donnée, toujours consignée.
        if quand is None:
            suivante = self.prochaine(sub.data)
            if suivante is not None and suivante > now:
                raise ServiceValidationError(f"REFUSÉ : pas avant le {suivante:%d/%m à %H:%M}")
            alt_dt, alt_motif = self.prochaine_alternance(sub.data)
            if alt_dt is not None and alt_dt > now:
                raise ServiceValidationError(f"REFUSÉ ({alt_motif}) : pas avant le {alt_dt:%d/%m à %H:%M}")

        dose = (d.get("dose") or sub.data.get("dose_defaut") or "").strip()
        if not dose:
            raise ServiceValidationError("Indiquez une dose")

        self.data["prises"].append(
            {
                "id": uuid.uuid4().hex[:10],
                "medicament": sub.title,
                "dose": dose,
                "substances": logic.substances(sub.data["substance"]),
                "quand": (quand or now).isoformat(),
            }
        )

    async def annuler_prise(self, d: dict):
        if d.get("id"):
            for p in self.data["prises"]:
                if p.get("id") == d["id"] and not p.get("annulee"):
                    p["annulee"] = dt_util.now().isoformat()
                    return
            raise ServiceValidationError("Prise introuvable ou déjà annulée")
        nom = self.med(d["medicament"]).title
        actives = [p for p in self.data["prises"] if p["medicament"] == nom and not p.get("annulee")]
        if not actives:
            raise ServiceValidationError("Aucune prise à annuler")
        max(actives, key=lambda p: dt_util.parse_datetime(p["quand"]))["annulee"] = dt_util.now().isoformat()

    async def ajouter_temperature(self, d: dict):
        val = float(d["temperature"])
        if not (34.0 <= val <= 43.0):
            raise ServiceValidationError("Température hors plage réaliste (34,0 – 43,0 °C)")
        now = dt_util.now()
        quand_raw = d.get("quand")
        if isinstance(quand_raw, str) and quand_raw.strip():
            quand = dt_util.parse_datetime(quand_raw)
            if quand is None:
                raise ServiceValidationError("Format de date/heure invalide")
            quand = local(quand)
        elif quand_raw is not None and not isinstance(quand_raw, str):
            quand = local(quand_raw)
        else:
            quand = now
        if quand > now:
            raise ServiceValidationError("Une mesure ne peut pas être dans le futur")
        symptomes = d.get("symptomes") or []
        if isinstance(symptomes, str):
            symptomes = [s.strip() for s in symptomes.split(",") if s.strip()]
        self.data["temperatures"].append(
            {
                "id": uuid.uuid4().hex[:10],
                "temperature": round(val, 1),
                "quand": quand.isoformat(),
                "symptomes": symptomes,
                "note": (d.get("note") or "").strip(),
            }
        )

    async def supprimer_temperature(self, d: dict):
        tid = d.get("id")
        before = len(self.data["temperatures"])
        self.data["temperatures"] = [t for t in self.data["temperatures"] if t.get("id") != tid]
        if len(self.data["temperatures"]) == before:
            raise ServiceValidationError("Mesure de température introuvable")

    async def planifier_rdv(self, d: dict):
        s = self.data["suivis"][d["suivi"]]
        quand_raw = d["quand"]
        quand = dt_util.parse_datetime(quand_raw) if isinstance(quand_raw, str) else quand_raw
        if quand is None:
            raise ServiceValidationError("Format de date/heure invalide")
        s["rdv"] = local(quand).isoformat()
        s["praticien"] = (d.get("praticien") or "").strip()

    async def annuler_rdv(self, d: dict):
        s = self.data["suivis"][d["suivi"]]
        s.pop("rdv", None)

    async def marquer_fait(self, d: dict):
        s = self.data["suivis"][d["suivi"]]
        jour_raw = d.get("date")
        if isinstance(jour_raw, str) and jour_raw.strip():
            jour = date.fromisoformat(jour_raw.strip())
        elif isinstance(jour_raw, date):
            jour = jour_raw
        else:
            jour = dt_util.now().date()
        if jour > dt_util.now().date():
            raise ServiceValidationError("Date dans le futur")
        s["historique"].append(
            {
                "date": jour.isoformat(),
                "note": (d.get("note") or "").strip(),
                "praticien": (d.get("praticien") or s.get("praticien") or "").strip(),
            }
        )
        s["dernier"] = max(h["date"] for h in s["historique"])
        if s.get("rdv") and s["rdv"][:10] <= jour.isoformat():
            del s["rdv"]

    async def regler_suivi(self, d: dict):
        self.data["suivis"][d["suivi"]].update(mois=int(d["mois"]), avance=int(d["avance"]))

    def _vaccin(self, d: dict) -> dict:
        jour = d["date"] if isinstance(d["date"], date) else date.fromisoformat(d["date"].strip())
        if jour > dt_util.now().date():
            raise ServiceValidationError("Date de vaccin dans le futur")
        v = {
            "id": uuid.uuid4().hex[:10],
            "date": jour.isoformat(),
            "nom": d["nom"].strip(),
            "maladies": [logic.norm(m) for m in d["maladies"].replace("|", ",").split(",") if m.strip()],
        }
        v.update({k: (d.get(k) or "").strip() for k in ("dose", "lot", "praticien", "commentaire")})
        return v

    def _ajouter(self, v: dict):
        if not any((x["date"], x["nom"]) == (v["date"], v["nom"]) for x in self.data["vaccins"]):
            self.data["vaccins"].append(v)

    async def ajouter_vaccin(self, d: dict):
        self._ajouter(self._vaccin(d))

    async def supprimer_vaccin(self, d: dict):
        vid = d.get("id")
        before = len(self.data["vaccins"])
        self.data["vaccins"] = [v for v in self.data["vaccins"] if v.get("id") != vid]
        if len(self.data["vaccins"]) == before:
            raise ServiceValidationError("Vaccin introuvable")

    async def importer_vaccins(self, d: dict):
        try:  # tout est validé avant d'écrire
            lignes = [self._vaccin(r) for r in csv.DictReader(io.StringIO(d["csv"].strip()), delimiter=";")]
        except (KeyError, ValueError, AttributeError) as err:
            raise ServiceValidationError(f"CSV invalide : {err}") from err
        for v in lignes:
            self._ajouter(v)

    async def ajouter_mesure(self, d: dict):
        poids = d.get("poids")
        taille = d.get("taille")
        if poids in (None, "") and taille in (None, ""):
            raise ServiceValidationError("Indiquez un poids ou une taille")
        jour_raw = d.get("date")
        if isinstance(jour_raw, str) and jour_raw.strip():
            jour = date.fromisoformat(jour_raw.strip()).isoformat()
        elif isinstance(jour_raw, date):
            jour = jour_raw.isoformat()
        else:
            jour = dt_util.now().date().isoformat()
        item: dict = {"id": uuid.uuid4().hex[:10], "date": jour}
        if poids not in (None, ""):
            item["poids"] = round(float(poids), 2)
        if taille not in (None, ""):
            item["taille"] = round(float(taille), 1)
        self.data["mesures"].append(item)

    async def supprimer_mesure(self, d: dict):
        mid = d.get("id")
        before = len(self.data["mesures"])
        self.data["mesures"] = [m for m in self.data["mesures"] if m.get("id") != mid]
        if len(self.data["mesures"]) == before:
            raise ServiceValidationError("Mesure introuvable")

    async def ajouter_medicament(self, d: dict):
        nom = (d.get("nom") or "").strip()
        substance = (d.get("substance") or "").strip()
        if not nom or not substance:
            raise ServiceValidationError("Nom et substance active obligatoires")
        sub = ConfigSubentry(
            data={
                "substance": substance,
                "intervalle_h": float(d["intervalle_h"]),
                "max_24h": int(d["max_24h"]),
                "dose_defaut": (d.get("dose_defaut") or "").strip(),
                "cis": str(d.get("cis") or "").strip(),
            },
            subentry_type="medicament",
            title=nom,
            unique_id=None,
        )
        self.hass.config_entries.async_add_subentry(self.entry, sub)

    async def modifier_medicament(self, d: dict):
        sid = d.get("subentry_id")
        sub = self.meds.get(sid)
        if sub is None:
            raise ServiceValidationError("Médicament introuvable")
        nom = (d.get("nom") or sub.title).strip()
        substance = (d.get("substance") or sub.data.get("substance", "")).strip()
        self.hass.config_entries.async_update_subentry(
            self.entry,
            sub,
            title=nom,
            data={
                "substance": substance,
                "intervalle_h": float(d.get("intervalle_h", sub.data["intervalle_h"])),
                "max_24h": int(d.get("max_24h", sub.data["max_24h"])),
                "dose_defaut": (d.get("dose_defaut", sub.data.get("dose_defaut", "")) or "").strip(),
                "cis": str(d.get("cis", sub.data.get("cis", "")) or "").strip(),
            },
        )

    async def supprimer_medicament(self, d: dict):
        sid = d.get("subentry_id")
        if sid not in self.meds:
            raise ServiceValidationError("Médicament introuvable")
        self.hass.config_entries.async_remove_subentry(self.entry, sid)

    async def ajouter_alternance(self, d: dict):
        sa = (d.get("substance_a") or "").strip()
        sb = (d.get("substance_b") or "").strip()
        esp = float(d.get("espacement_h") or 0)
        if not sa or not sb or logic.norm(sa) == logic.norm(sb):
            raise ServiceValidationError("Indiquez deux substances actives différentes")
        if not (0.5 <= esp <= 24):
            raise ServiceValidationError("Espacement invalide (entre 0,5 h et 24 h)")
        pair = {logic.norm(sa), logic.norm(sb)}
        for existing in self.data["alternances"]:
            if {logic.norm(existing["substance_a"]), logic.norm(existing["substance_b"])} == pair:
                existing["espacement_h"] = esp
                return
        self.data["alternances"].append(
            {
                "id": uuid.uuid4().hex[:10],
                "substance_a": sa,
                "substance_b": sb,
                "espacement_h": esp,
            }
        )

    async def supprimer_alternance(self, d: dict):
        aid = d.get("id")
        before = len(self.data["alternances"])
        self.data["alternances"] = [a for a in self.data["alternances"] if a.get("id") != aid]
        if len(self.data["alternances"]) == before:
            raise ServiceValidationError("Règle d'alternance introuvable")

    async def modifier_profil(self, d: dict):
        profil = self.data.setdefault("profil", {})
        sexe = (d.get("sexe") or profil.get("sexe") or "M").strip().upper()
        if sexe not in ("M", "F"):
            sexe = "M"
        profil["sexe"] = sexe
        for k in ("groupe_sanguin", "allergies", "medecin", "telephone_medecin", "notes"):
            if k in d:
                profil[k] = (d.get(k) or "").strip()


suivi_validator = vol.In(list(SUIVIS))
texte = cv.string
SERVICES = {
    "enregistrer_prise": {
        vol.Required("medicament"): texte,
        vol.Optional("dose"): texte,
        vol.Optional("quand"): cv.datetime,
    },
    "annuler_prise": {vol.Required("medicament"): texte},
    "ajouter_temperature": {
        vol.Required("temperature"): vol.Coerce(float),
        vol.Optional("quand"): cv.datetime,
        vol.Optional("symptomes"): texte,
        vol.Optional("note"): texte,
    },
    "planifier_rdv": {
        vol.Required("suivi"): suivi_validator,
        vol.Required("quand"): cv.datetime,
        vol.Optional("praticien"): texte,
    },
    "annuler_rdv": {vol.Required("suivi"): suivi_validator},
    "marquer_fait": {
        vol.Required("suivi"): suivi_validator,
        vol.Optional("date"): cv.date,
        vol.Optional("note"): texte,
        vol.Optional("praticien"): texte,
    },
    "regler_suivi": {
        vol.Required("suivi"): suivi_validator,
        vol.Required("mois"): vol.All(vol.Coerce(int), vol.Range(0, 60)),
        vol.Required("avance"): vol.All(vol.Coerce(int), vol.Range(0, 12)),
    },
    "ajouter_vaccin": {
        vol.Required("date"): cv.date,
        vol.Required("nom"): texte,
        vol.Required("maladies"): texte,
        **{vol.Optional(k): texte for k in ("dose", "lot", "praticien", "commentaire")},
    },
    "importer_vaccins": {vol.Required("csv"): texte},
    "ajouter_mesure": {
        vol.Optional("date"): cv.date,
        vol.Optional("poids"): vol.Coerce(float),
        vol.Optional("taille"): vol.Coerce(float),
    },
}


async def _async_register_panel(hass: HomeAssistant):
    domain_data = hass.data.setdefault(DOMAIN, {})
    if domain_data.get("panel_registered"):
        return
    frontend_dir = Path(__file__).parent / "frontend"
    await hass.http.async_register_static_paths(
        [StaticPathConfig(PANEL_STATIC_URL, str(frontend_dir), cache_headers=False)]
    )
    await panel_custom.async_register_panel(
        hass,
        webcomponent_name="carnet-sante-panel",
        frontend_url_path="carnet-sante",
        sidebar_title="Carnet de santé",
        sidebar_icon="mdi:medical-bag",
        module_url=f"{PANEL_STATIC_URL}/carnet-sante-panel.js?v=1.0.0",
        require_admin=False,
        config={},
    )
    domain_data["panel_registered"] = True


async def async_setup(hass: HomeAssistant, config):
    websocket_api.async_register_commands(hass)
    for name, schema in SERVICES.items():
        async def handle(call: ServiceCall, name=name):
            entry = hass.config_entries.async_get_entry(call.data["enfant"])
            if not entry or entry.domain != DOMAIN or not hasattr(entry, "runtime_data"):
                raise ServiceValidationError("Carnet introuvable ou non chargé")
            carnet = entry.runtime_data
            async with carnet.lock:
                await getattr(carnet, name)(call.data)
                await carnet.save()

        hass.services.async_register(
            DOMAIN,
            name,
            handle,
            schema=vol.Schema({vol.Required("enfant"): texte, **schema}),
        )
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry):
    await _async_register_panel(hass)
    ref = await hass.async_add_executor_job(
        (Path(__file__).parent / "vaccins_fr.json").read_text, "utf-8"
    )
    entry.runtime_data = Carnet(hass, entry, json.loads(ref))
    await entry.runtime_data.load()
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.async_on_unload(entry.add_update_listener(reload_entry))
    return True


async def reload_entry(hass: HomeAssistant, entry: ConfigEntry):
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry):
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
