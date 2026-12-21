"""Entity mapping and dispatch parameters."""

import voluptuous as vol
from homeassistant import config_entries
from homeassistant.helpers import selector

from . import DOMAIN
from .engine import GATES, LIMITS, UNITS


def form():
    fields = {}
    for key in (*UNITS, *GATES):
        domain = "sensor"
        if key.endswith("_limit"):
            domain = "number"
        elif key in GATES:
            domain = "switch" if key == "charger" else "binary_sensor"
        fields[vol.Required(key)] = selector.EntitySelector(
            selector.EntitySelectorConfig(domain=domain)
        )
    for key, bounds in LIMITS.items():
        fields[vol.Required(key)] = vol.All(vol.Coerce(int), vol.Range(*bounds))
    for key, default in (("start_hour", 0), ("end_hour", 7)):
        fields[vol.Required(key, default=default)] = vol.All(
            vol.Coerce(int), vol.Range(0, 23)
        )
    fields[vol.Required("priority", default="auto")] = vol.In(
        ["auto", "car", "battery"]
    )
    for key in ("includes_ev", "negative_charge", "simulation"):
        fields[vol.Required(key, default=True)] = bool
    return vol.Schema(fields)


class Flow(config_entries.ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input=None):
        self._async_abort_entries_match()
        errors = {}
        if user_input:
            ids = [user_input[k] for k in (*UNITS, *GATES)]
            hours = (user_input["end_hour"] - user_input["start_hour"]) % 24
            if len(set(ids)) != len(ids) or not 1 <= hours <= 12:
                errors["base"] = "invalid_mapping"
            else:
                return self.async_create_entry(
                    title="GridBalance Night", data=user_input
                )
        return self.async_show_form(step_id="user", data_schema=form(), errors=errors)
