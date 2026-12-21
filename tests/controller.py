"""Run with Home Assistant Core installed. No network or external equipment."""

import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "automation"))
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.util import dt
from custom_components.gridbalance_night import config_flow, switch
from custom_components.gridbalance_night.engine import UNITS, GATES, plan, window

NOW = dt.now()
HOUR = NOW.hour
CFG = dict(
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
    simulation=False,
    start_hour=HOUR,
    end_hour=(HOUR + 6) % 24,
)
DATA = dict(
    grid=2100,
    load=2100,
    ev=1380,
    battery=0,
    ac_v=230,
    dc_v=50,
    soc=50,
    pwm=6,
    actual=6,
    dc_feedback=0,
    ac_limit=6,
    dc_limit=0,
    **dict.fromkeys(GATES, True),
)


class Dispatch(unittest.TestCase):
    def test_bounds_and_priority(self):
        for priority in ("car", "battery", "auto"):
            for grid in range(1500, 6800, 50):
                for ac in range(6, 17):
                    s = dict(
                        DATA, grid=grid, ac_limit=ac, pwm=ac, actual=ac, ev=230 * ac
                    )
                    try:
                        a, d, _ = plan(dict(CFG, priority=priority), s, 7200, True)
                    except ValueError:
                        self.assertGreater(grid - 230 * ac + 1380, 5000)
                        continue
                    self.assertTrue(6 <= a <= ac + 1 and d in (0, 5))
                    self.assertFalse(a > ac and d)
                    if grid > 5200:
                        self.assertEqual((a, d), (6, 0))

    def test_schedule(self):
        cfg = dict(start_hour=22, end_hour=7)
        self.assertEqual(window(NOW.replace(hour=0, minute=0, second=0), cfg), 25200)
        self.assertLessEqual(window(NOW.replace(hour=7), cfg), 0)
        s = dict(DATA, dc_limit=10, dc_feedback=10, battery=500)
        self.assertEqual(plan(CFG, s, 300, True)[:2], (6, 0))
        self.assertEqual(plan(CFG, dict(s, soc=85), 3600, True)[:2], (6, 0))
        self.assertEqual(plan(CFG, DATA, 3600, False)[:2], (6, 0))
        self.assertEqual(plan(CFG, DATA, 3600, True)[:2], (6, 5))
        self.assertEqual(plan(dict(CFG, priority="car"), DATA, 3600, True)[:2], (7, 0))

    def test_faults(self):
        for k, v in [
            *((k, False) for k in GATES),
            ("grid", 6800),
            ("battery", -251),
            ("soc", float("nan")),
            ("ac_v", 0),
            ("pwm", 10),
            ("dc_feedback", 5),
        ]:
            with self.assertRaises(ValueError):
                plan(CFG, dict(DATA, **{k: v}), 3600, True)


class Controller(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.hass = HomeAssistant(folder.name)
        self.calls = []

        async def record(call):
            self.calls.append(
                (call.service, call.data["entity_id"], call.data.get("value"))
            )

        for domain, action in [("number", "set_value"), ("switch", "turn_off")]:
            self.hass.services.async_register(domain, action, record)
        cfg = CFG.copy()
        for key in DATA:
            domain = "number" if key.endswith("_limit") else "sensor"
            if key in GATES:
                domain = "switch" if key == "charger" else "binary_sensor"
            cfg[key] = f"{domain}.test_{key}"
            attrs = dict(unit_of_measurement=UNITS.get(key), min=0, max=50, step=1)
            self.hass.states.async_set(
                cfg[key], "on" if key in GATES else str(DATA[key]), attrs
            )
        entry = type("Entry", (), dict(data=config_flow.form()(cfg), entry_id="test"))
        self.device = switch.Night(entry)
        self.device.hass = self.hass
        self.device.async_write_ha_state = lambda: None

    async def test_simulation(self):
        self.device.cfg["simulation"] = True
        await self.device.async_turn_on()
        self.device.since -= 31
        await self.device.tick(None)
        self.assertEqual(self.device.extra_state_attributes["next_dc_a"], 5)
        await self.device.async_turn_off()
        self.assertFalse(self.calls)

    async def test_ack_and_latch(self):
        await self.device.tick(None)
        await self.device.async_turn_on()
        self.assertFalse(self.calls)
        self.device.since -= 31
        await self.device.tick(None)
        self.assertEqual(self.calls, [("set_value", "number.test_dc_limit", 5)])
        await self.device.tick(None)
        self.assertFalse(self.device.is_on)
        await self.device.tick(None)
        self.assertCountEqual(
            self.calls[1:],
            [
                ("turn_off", "switch.test_charger", None),
                ("set_value", "number.test_dc_limit", 0),
            ],
        )

    async def test_stale(self):
        from datetime import timedelta

        with patch.object(switch.dt, "now", return_value=NOW + timedelta(seconds=150)):
            with self.assertRaises(HomeAssistantError):
                await self.device.async_turn_on()
        self.assertFalse(self.calls)

    async def test_lost_permission(self):
        await self.device.async_turn_on()
        self.hass.states.async_set("binary_sensor.test_permission", "off")
        await self.device.tick(None)
        self.assertFalse(self.device.is_on)
        self.assertEqual(len(self.calls), 2)


if __name__ == "__main__":
    unittest.main()
