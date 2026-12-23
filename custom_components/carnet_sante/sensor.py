from __future__ import annotations

from datetime import date, timedelta

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorStateClass,
)
from homeassistant.const import UnitOfTemperature
from homeassistant.core import callback
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.event import async_track_point_in_time, async_track_time_change
from homeassistant.util import dt as dt_util

from . import logic
from .const import DOMAIN, SUIVIS


class Base(SensorEntity):
    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, carnet, key: str, name: str, sub=None):
        self.c, e = carnet, carnet.entry
        self._attr_unique_id = f"{e.entry_id}_{key}"
        self._attr_name = name
        ident = sub.subentry_id if sub else e.entry_id
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, ident)},
            name=f"{e.title} {sub.title}" if sub else f"Carnet {e.title}",
        )

    async def async_added_to_hass(self):
        self.async_on_remove(
            async_dispatcher_connect(
                self.hass, f"{DOMAIN}_{self.c.entry.entry_id}", self._on_update
            )
        )

    @callback
    def _on_update(self):
        self.async_write_ha_state()


class DailyBase(Base):
    """Capteurs basés sur la date : rafraîchis sur changement de données et à 00h01."""

    async def async_added_to_hass(self):
        await super().async_added_to_hass()
        self.async_on_remove(
            async_track_time_change(self.hass, self._on_midnight, hour=0, minute=1, second=0)
        )

    @callback
    def _on_midnight(self, _now):
        self.async_write_ha_state()


class Suivi(DailyBase):
    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = ["a_jour", "a_prevoir", "planifie", "en_retard", "a_confirmer"]
    _attr_translation_key = "suivi"

    def __init__(self, c, key: str):
        super().__init__(c, key, SUIVIS[key][0])
        self.key = key

    @property
    def native_value(self):
        return logic.statut(self.c.data["suivis"][self.key], dt_util.now().date())

    @property
    def extra_state_attributes(self):
        s = self.c.data["suivis"][self.key]
        return {
            "mois": s.get("mois"),
            "avance": s.get("avance"),
            "dernier": s.get("dernier"),
            "rdv": s.get("rdv"),
            "praticien": s.get("praticien", ""),
            "historique": s.get("historique", [])[-10:],
        }


class Medicament(Base):
    """Prochaine prise autorisée (None si disponible immédiatement — zéro spam Recorder)."""

    _attr_device_class = SensorDeviceClass.TIMESTAMP

    def __init__(self, c, sub):
        super().__init__(c, sub.subentry_id, "Prochaine prise possible", sub)
        self.sub = sub
        self._unsub_timer = None

    async def async_added_to_hass(self):
        await super().async_added_to_hass()
        self._schedule_expiry()

    async def async_will_remove_from_hass(self):
        if self._unsub_timer:
            self._unsub_timer()
            self._unsub_timer = None

    @callback
    def _on_update(self):
        self._schedule_expiry()
        self.async_write_ha_state()

    @callback
    def _schedule_expiry(self):
        if self._unsub_timer:
            self._unsub_timer()
            self._unsub_timer = None
        nxt = self.c.prochaine(self.sub.data)
        if nxt is not None:
            @callback
            def _expired(_now):
                self._unsub_timer = None
                self.async_write_ha_state()
                self.hass.bus.async_fire(
                    f"{DOMAIN}_prise_disponible",
                    {
                        "entry_id": self.c.entry.entry_id,
                        "enfant": self.c.entry.title,
                        "medicament": self.sub.title,
                        "substance": self.sub.data.get("substance", ""),
                        "dose_defaut": self.sub.data.get("dose_defaut", ""),
                    },
                )

            self._unsub_timer = async_track_point_in_time(
                self.hass, _expired, nxt + timedelta(seconds=1)
            )

    @property
    def native_value(self):
        nxt = self.c.prochaine(self.sub.data)
        return nxt.replace(second=0, microsecond=0) if nxt is not None else None

    @property
    def extra_state_attributes(self):
        nxt = self.c.prochaine(self.sub.data)
        p = [
            x
            for x in self.c.data["prises"]
            if x["medicament"] == self.sub.title and not x.get("annulee")
        ]
        return {
            "disponible": nxt is None,
            "substance": self.sub.data.get("substance"),
            "intervalle_h": self.sub.data.get("intervalle_h"),
            "max_24h": self.sub.data.get("max_24h"),
            "dose_defaut": self.sub.data.get("dose_defaut", ""),
            "historique": sorted(p, key=lambda x: x["quand"])[-10:],
        }


class Mesure(Base):
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, c, key: str, name: str, unit: str, icon: str):
        super().__init__(c, key, name)
        self.key = key
        self._attr_native_unit_of_measurement = unit
        self._attr_icon = icon

    @property
    def native_value(self):
        m = sorted((x for x in self.c.data["mesures"] if self.key in x), key=lambda x: x["date"])
        return m[-1][self.key] if m else None


class IMC(Base):
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_native_unit_of_measurement = "kg/m²"
    _attr_icon = "mdi:human-male-height"

    def __init__(self, c):
        super().__init__(c, "imc", "IMC")

    @property
    def native_value(self):
        poids_list = sorted((x for x in self.c.data["mesures"] if "poids" in x), key=lambda x: x["date"])
        taille_list = sorted((x for x in self.c.data["mesures"] if "taille" in x), key=lambda x: x["date"])
        if not poids_list or not taille_list:
            return None
        return logic.calcul_imc(poids_list[-1]["poids"], taille_list[-1]["taille"])


class Temperature(Base):
    _attr_device_class = SensorDeviceClass.TEMPERATURE
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_native_unit_of_measurement = UnitOfTemperature.CELSIUS
    _attr_icon = "mdi:thermometer"

    def __init__(self, c):
        super().__init__(c, "temperature", "Température corporelle")

    @property
    def native_value(self):
        temps = sorted(self.c.data["temperatures"], key=lambda x: x["quand"])
        return temps[-1]["temperature"] if temps else None

    @property
    def extra_state_attributes(self):
        temps = sorted(self.c.data["temperatures"], key=lambda x: x["quand"])
        last = temps[-1] if temps else None
        return {
            "quand": last["quand"] if last else None,
            "symptomes": last.get("symptomes", []) if last else [],
            "note": last.get("note", "") if last else "",
            "historique": temps[-10:],
        }


class Vaccin(DailyBase):
    _attr_device_class = SensorDeviceClass.DATE
    _attr_icon = "mdi:needle"

    def _next(self):
        return logic.prochain_vaccin(
            date.fromisoformat(self.c.entry.data["naissance"]),
            self.c.data["vaccins"],
            self.c.ref,
            dt_util.now().date(),
        )

    @property
    def native_value(self):
        return self._next()[1]

    @property
    def extra_state_attributes(self):
        return {
            "vaccin": self._next()[0],
            "remarque": "À vérifier avec le médecin",
            "nombre_vaccins": len(self.c.data["vaccins"]),
        }


async def async_setup_entry(hass, entry, async_add_entities):
    c = entry.runtime_data
    async_add_entities(
        [
            *(Suivi(c, k) for k in SUIVIS),
            Vaccin(c, "vaccin", "Prochain vaccin"),
            Mesure(c, "poids", "Poids", "kg", "mdi:scale-bathroom"),
            Mesure(c, "taille", "Taille", "cm", "mdi:ruler"),
            IMC(c),
            Temperature(c),
        ]
    )
    for sid, sub in c.meds.items():
        async_add_entities([Medicament(c, sub)], config_subentry_id=sid)
