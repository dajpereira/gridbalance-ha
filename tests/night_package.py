"""Isolated package tests with synthetic entities. Run with Home Assistant Core installed."""

import asyncio
from pathlib import Path
import sys
import tempfile
import unittest

import yaml
from homeassistant import bootstrap, config_entries, core, loader
from homeassistant.setup import async_setup_component

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "night"))
from configure import ROLES, render, page

MOCK = {role: domain + ".mock_" + role for role, domain in ROLES.items()}


def actions(node):
    if isinstance(node, dict):
        if "action" in node or "event" in node:
            yield node
        for v in node.values():
            yield from actions(v)
    elif isinstance(node, list):
        for v in node:
            yield from actions(v)


class Package(unittest.TestCase):
    def test_bad_inputs(self):
        for bad in (
            "sensor.gb05_dist",
            "switch.example",
            "sensor.x\nfoo",
            MOCK["soc"],
            "",
        ):
            with self.assertRaises(ValueError):
                render(dict(MOCK, grid_w=bad), 10000)
        for capacity in (0, 100001, 12.34):
            with self.assertRaises(ValueError):
                render(MOCK, capacity)

    def test_all_roles_and_actions(self):
        text = render(MOCK, 10000)
        self.assertNotIn("GBROLE_", text)
        self.assertNotIn("GB_CAPACITY", text)
        for key in MOCK.values():
            self.assertIn(key, text)
        cfg = yaml.safe_load(text)
        self.assertEqual(len(set(a["id"] for a in cfg["automation"])), 11)
        ops = list(actions(cfg))
        writes = [a for a in ops if ".mock_" in str(a.get("target", ""))]
        proposals = [a for a in ops if a.get("event") == "gb05_proposal"]
        self.assertEqual(len(writes), 0)
        self.assertEqual(len(proposals), 13)
        self.assertNotIn("fetch(", page())

    def test_native(self):
        asyncio.run(self.load_packages())

    async def load_packages(self):
        cfg = yaml.safe_load(render(MOCK, 10000))
        with tempfile.TemporaryDirectory() as temp:
            hass = core.HomeAssistant(temp)
            hass.config.skip_pip = True
            loader.async_setup(hass)
            hass.config_entries = config_entries.ConfigEntries(hass, cfg)
            self.assertTrue(await bootstrap.async_load_base_functionality(hass))
            for k, v in dict(
                grid_w="900",
                master="on",
                smart_charging="off",
                vehicle="2",
                disabled="on",
                charger="off",
                contactor="off",
                fault="0",
                cable_a="16",
            ).items():
                hass.states.async_set(MOCK[k], v)
            for domain in ["persistent_notification", *cfg]:
                self.assertTrue(await async_setup_component(hass, domain, cfg))
            await hass.async_start()
            try:
                await hass.async_block_till_done()
                ids = hass.states.async_entity_ids("automation")
                self.assertEqual(len(ids), 11)
                self.assertTrue(all(hass.states.is_state(k, "on") for k in ids))
                self.assertTrue(
                    hass.states.is_state("input_select.gb05_modo", "Simulação")
                )
                self.assertTrue(hass.states.get("sensor.gb05_distribuicao"))
                await self.session(hass)
            finally:
                await hass.async_stop()

    async def session(self, hass):
        async def service(entity, action, **data):
            await hass.services.async_call(
                entity.split(".")[0],
                action,
                dict(entity_id=entity, **data),
                blocking=True,
            )
            await hass.async_block_till_done()

        await service("input_datetime.gb05_fim", "set_datetime", time="07:00:00")
        await service("input_select.gb05_modo", "select_option", option="Propostas")
        await service("input_button.gb05_carregar", "press")
        self.assertNotEqual(hass.states.get("input_text.gb05_data").state, "Nenhuma")
        await service("input_button.gb05_cancelar", "press")
        self.assertTrue(hass.states.is_state("input_text.gb05_data", "Nenhuma"))
        hass.states.async_set(MOCK["fault"], "2")
        await service("input_button.gb05_carregar", "press")
        self.assertTrue(hass.states.is_state("input_text.gb05_data", "Nenhuma"))


if __name__ == "__main__":
    unittest.main()
