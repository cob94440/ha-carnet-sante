from __future__ import annotations

from datetime import timedelta

from homeassistant.components.calendar import CalendarEntity, CalendarEvent
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.util import dt as dt_util

from .const import DOMAIN, SUIVIS


class Agenda(CalendarEntity):
    _attr_has_entity_name = True
    _attr_name = "Rendez-vous"

    def __init__(self, c):
        self.c = c
        self._attr_unique_id = f"{c.entry.entry_id}_rdv"
        self._attr_device_info = DeviceInfo(identifiers={(DOMAIN, c.entry.entry_id)})

    async def async_added_to_hass(self):
        self.async_on_remove(
            async_dispatcher_connect(
                self.hass, f"{DOMAIN}_{self.c.entry.entry_id}", self.async_write_ha_state
            )
        )

    def _events(self):
        out = []
        for key, s in self.c.data["suivis"].items():
            if s.get("rdv"):
                start = dt_util.parse_datetime(s["rdv"])
                if start is not None:
                    out.append(
                        CalendarEvent(
                            start=start,
                            end=start + timedelta(hours=1),
                            summary=f"{self.c.entry.title} : {SUIVIS[key][0]}",
                            description=s.get("praticien", ""),
                        )
                    )
        return sorted(out, key=lambda e: e.start)

    @property
    def event(self):
        return next((e for e in self._events() if e.end > dt_util.now()), None)

    async def async_get_events(self, hass, start_date, end_date):
        return [e for e in self._events() if e.end > start_date and e.start < end_date]


async def async_setup_entry(hass, entry, async_add_entities):
    async_add_entities([Agenda(entry.runtime_data)])
