import asyncio, tempfile, shutil
from homeassistant import loader, config_entries
from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component


async def check():
    with tempfile.TemporaryDirectory() as root:
        shutil.copytree("automation/custom_components", root + "/custom_components")
        h = HomeAssistant(root)
        loader.async_setup(h)
        from homeassistant.helpers import (
            entity_registry,
            device_registry,
            issue_registry,
        )

        device_registry.async_setup(h)
        h.config_entries = config_entries.ConfigEntries(h, {})
        await h.config_entries.async_initialize()
        for module in (device_registry, entity_registry, issue_registry):
            await module.async_load(h, load_empty=True)
        await async_setup_component(h, "persistent_notification", {})
        r = await h.config_entries.flow.async_init(
            "gridbalance_night", context={"source": "user"}
        )
        print(r["type"], len(r["data_schema"].schema))
        cfg = {str(k): "sensor.test_" + str(k) for k in r["data_schema"].schema}
        for k in ["reserve_ok", "evse_ok", "permission", "contactor"]:
            cfg[k] = "binary_sensor.test_" + k
        cfg.update(
            charger="switch.test_ev",
            ac_limit="number.test_ac",
            dc_limit="number.test_dc",
            target_w=5000,
            grid_a=25,
            max_ac=16,
            max_dc=40,
            battery_wh=12000,
            target_soc=85,
            max_dc_w=1800,
            priority="auto",
            includes_ev=True,
            negative_charge=False,
            simulation=True,
            start_hour=0,
            end_hour=7,
        )
        r = await h.config_entries.flow.async_configure(r["flow_id"], cfg)
        await h.async_block_till_done()
        print(r["type"], r["result"].state, h.states.async_entity_ids("switch"))
        assert any(
            h.states.is_state(k, "off") for k in h.states.async_entity_ids("switch")
        )
        assert await h.config_entries.async_unload(r["result"].entry_id)


asyncio.run(check())
