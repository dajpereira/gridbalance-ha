"""Isolated package tests with synthetic entities. Run with Home Assistant Core installed."""

import asyncio
from pathlib import Path
import sys
import tempfile
import unittest

import yaml
from homeassistant import bootstrap, config_entries, core, loader
from homeassistant.helpers.template import Template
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
        self.assertEqual((Path(__file__).resolve().parents[1] / "night/index.html").read_text(), page())
        for op in ops:
            if "action" in op:
                self.assertIn(op["action"].split(".")[0], {
                    "input_number", "input_select", "input_boolean", "input_text",
                    "persistent_notification",
                })

    def test_limits(self):
        asyncio.run(self.check_limits())

    async def check_limits(self):
        with tempfile.TemporaryDirectory() as temp:
            hass = core.HomeAssistant(temp)
            cfg = yaml.safe_load(render(MOCK, 10000))
            src = cfg["template"][0]["actions"][0]["variables"]["plano"]
            # Freeze only the scheduling clock. State ages still use real timestamps.
            src = src.replace("now().hour", "4").replace("now().minute", "0")
            template = Template(src, hass)
            def plan(priority="Bateria", **patch):
                readings = dict(
                    inverter_online="on", grid_relay="on", vehicle=3,
                    charger="on", disabled="off", contactor="on", charging="on",
                    grid_w=2380, load_w=2380, ct_w=2380, grid_v=230, grid_limit_a=20,
                    ev_limit=6, cable_a=32, ev_w=1380, ev_kw=1.38, actual_a=6,
                    pwm=6, fault=1, dc_limit=0, dc_echo=0, max_dc_w=3000,
                    soc=40, battery_w=0, battery_v=50, winter="on", slot2_grid="on",
                    slot2_soc=80, soc_echo=80, flags2=4,
                )
                for k, v in (readings | patch).items():
                    hass.states.async_set(MOCK[k], str(v), force_update=True)
                for k, v in {"objetivo":6000, "limite_carro":32, "meta_soc":80}.items():
                    hass.states.async_set("input_number.gb05_"+k, str(v))
                hass.states.async_set("input_datetime.gb05_fim","07:00:00",{"hour":7,"minute":0})
                hass.states.async_set("input_select.gb05_prioridade",priority)
                return template.async_render()

            base = plan()
            self.assertTrue(base["valido"], base)
            self.assertLessEqual(base["previsto"], 4600, base)
            self.assertEqual(base["disponivel"], 3535)
            self.assertEqual((base["a"],base["dc"]), (6,40))
            for priority in ("Automática", "Carro", "Bateria"):
                for volts in (190, 210, 230, 255):
                    for amps in (20, 23, 26, 32):
                        for load in (1380, 2380, 4000, 6200):
                            p = plan(priority, grid_v=volts, grid_limit_a=amps,
                                     load_w=load, grid_w=load, ct_w=load)
                            self.assertTrue(p["valido"], p)
                            limit = min(6000, min(amps,26)*volts)
                            self.assertEqual(p["limite_w"],limit)
                            self.assertLessEqual(p["previsto"], max(limit,p["casa"]),p)
                            self.assertTrue(p["a"] == 0 or 6 <= p["a"] <= 32)
                            self.assertEqual(p["dc"] % 5,0)
                            if limit-p["casa"] < 6*max(volts,210):
                                self.assertEqual((p["a"],p["dc"]), (0,0))
            for bad in (dict(grid_v=189),dict(grid_w="unavailable"),dict(inverter_online="off"),
                        dict(grid_limit_a=19),dict(battery_w="unknown"),dict(ev_kw=4.2)):
                p=plan(**bad)
                self.assertFalse(p["valido"],p)
                self.assertEqual((p["a"],p["dc"]),(0,0))
            # Emulate an old reading without relying on the machine clock.
            plan()
            old = src.replace("as_timestamp(states[id].last_reported,0)",
                              "(as_timestamp(states[id].last_reported,0) - 126)")
            stale = Template(old,hass).async_render()
            self.assertFalse(stale["valido"])
            self.assertEqual((stale["a"],stale["dc"]),(0,0))
            peak = plan(grid_w=6800)
            self.assertEqual((peak["a"],peak["dc"]),(0,0))
            self.assertEqual(plan("Carro")["risco"],True)
            self.assertEqual(plan(grid_limit_a=26)["limite_w"],5980)
            self.assertEqual(plan(grid_v=190)["limite_w"],3800)
            self.assertEqual(base["previsto"],4573)
            await hass.async_stop()

    def test_native(self):
        asyncio.run(self.load_packages(False))

    def test_proposal_sequence(self):
        asyncio.run(self.load_packages(True))

    async def load_packages(self, frozen):
        # Exercise the actual automations inside the charging window at any CI hour.
        text = render(MOCK, 10000)
        if frozen:
            text = text.replace("now().hour", "4").replace("now().minute", "0")
        cfg = yaml.safe_load(text)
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
                if frozen:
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

        await service("input_select.gb05_modo", "select_option", option="Simulação")
        await service("input_select.gb05_prioridade", "select_option", option="Bateria")
        for key, value in (("objetivo",6000), ("limite_carro",32), ("meta_soc",80)):
            await service("input_number.gb05_"+key,"set_value",value=value)
        proposals = []
        @core.callback
        def collect(event):
            proposals.append(event.data)
        hass.bus.async_listen("gb05_proposal",collect)
        for k,v in dict(
            inverter_online="on", grid_relay="on", vehicle=3,
            charger="on", disabled="off", contactor="on", charging="on",
            grid_v=230, grid_limit_a=20, ev_limit=6, cable_a=32,
            ev_w=1380, ev_kw=1.38, actual_a=6, pwm=6, fault=1,
            dc_limit=60, dc_echo=60, max_dc_w=3000, manual_ac=6,
            soc=40, battery_w=0, battery_v=50, winter="on", slot2_grid="on",
            slot2_soc=80, soc_echo=80, flags2=4, load_w=2380, ct_w=2380, grid_w=2380,
        ).items():
            hass.states.async_set(MOCK[k], str(v))
        await hass.async_block_till_done()
        self.assertEqual(proposals, [])
        plan = hass.states.get("sensor.gb05_distribuicao").attributes["plano"]
        self.assertEqual(plan["previsto"],4573,plan)
        await service("input_select.gb05_modo", "select_option", option="Propostas")
        hass.states.async_set(MOCK["grid_w"],"2381")
        await hass.async_block_till_done()
        self.assertTrue(any(op["destination"] == MOCK["dc_limit"] and
                            op["parameters"]["value"] == 40 for op in proposals), proposals)
        for key, value in (("load_w","5100"), ("load_w","2380"), ("grid_w","unavailable")):
            proposals.clear()
            hass.states.async_set(MOCK[key],value)
            await hass.async_block_till_done()
            if value == "2380":
                continue
            self.assertTrue(any(op["operation"]=="switch.turn_off" and
                                op["destination"]==MOCK["charger"] for op in proposals),proposals)
            self.assertTrue(any(op["destination"]==MOCK["dc_limit"] and
                                op["parameters"]["value"]==0 for op in proposals),proposals)
            self.assertFalse(any(op["operation"]=="switch.turn_on" for op in proposals))
        self.assertTrue(hass.states.is_state(MOCK["charger"],"on"))
        self.assertTrue(hass.states.is_state(MOCK["dc_limit"],"60"))


if __name__ == "__main__":
    unittest.main()
