from __future__ import annotations

import voluptuous as vol
from homeassistant.config_entries import ConfigFlow, ConfigSubentryFlow
from homeassistant.core import callback
from homeassistant.helpers import selector

from .const import DOMAIN


def nombre(mini: float, maxi: float, pas: float):
    return selector.NumberSelector(
        selector.NumberSelectorConfig(min=mini, max=maxi, step=pas, mode="box")
    )


class CarnetFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    @classmethod
    @callback
    def async_get_supported_subentry_types(cls, config_entry):
        return {"medicament": MedicamentFlow}

    async def async_step_user(self, user_input=None):
        if user_input:
            return self.async_create_entry(title=user_input["prenom"], data=user_input)
        return self.async_show_form(
            step_id="user",
            data_schema=vol.Schema(
                {
                    vol.Required("prenom"): str,
                    vol.Required("naissance"): selector.DateSelector(),
                }
            ),
        )


class MedicamentFlow(ConfigSubentryFlow):
    async def async_step_user(self, user_input=None):
        if user_input:
            nom = user_input.pop("nom")
            return self.async_create_entry(title=nom, data=user_input)
        # Aucune valeur par défaut sur intervalle/max_24h : à recopier depuis l'ordonnance.
        return self.async_show_form(
            step_id="user",
            data_schema=vol.Schema(
                {
                    vol.Required("nom"): str,
                    vol.Required("substance"): str,
                    vol.Required("intervalle_h"): nombre(1, 48, 0.5),
                    vol.Required("max_24h"): nombre(1, 12, 1),
                    vol.Optional("dose_defaut", default=""): str,
                }
            ),
        )

    async def async_step_reconfigure(self, user_input=None):
        subentry = self._get_reconfigure_subentry()
        if user_input:
            nom = user_input.pop("nom")
            return self.async_update_and_abort(
                self._get_entry(),
                subentry,
                title=nom,
                data=user_input,
            )
        d = subentry.data
        return self.async_show_form(
            step_id="reconfigure",
            data_schema=vol.Schema(
                {
                    vol.Required("nom", default=subentry.title): str,
                    vol.Required("substance", default=d.get("substance", "")): str,
                    vol.Required("intervalle_h", default=d.get("intervalle_h", 6)): nombre(1, 48, 0.5),
                    vol.Required("max_24h", default=d.get("max_24h", 4)): nombre(1, 12, 1),
                    vol.Optional("dose_defaut", default=d.get("dose_defaut", "")): str,
                }
            ),
        )
