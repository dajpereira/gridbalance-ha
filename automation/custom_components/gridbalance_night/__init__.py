"""Optional local controller, separate from the dashboard."""

DOMAIN = "gridbalance_night"


async def async_setup_entry(hass, entry):
    await hass.config_entries.async_forward_entry_setups(entry, ["switch"])


async def async_unload_entry(hass, entry):
    await hass.config_entries.async_unload_platforms(entry, ["switch"])
