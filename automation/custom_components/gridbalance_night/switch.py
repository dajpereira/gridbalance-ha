"""One explicitly armed session. Never enable the EVSE or write inverter schedules."""

import asyncio
from datetime import timedelta
import logging
from time import monotonic

from homeassistant.components.switch import SwitchEntity
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.util import dt

from .engine import GATES, UNITS, plan, window

_LOGGER = logging.getLogger(__name__)


async def async_setup_entry(hass, entry, async_add_entities):
    async_add_entities([Night(entry)])


class Night(SwitchEntity):
    _attr_should_poll = False
    _attr_is_on = False

    def __init__(self, entry):
        self.cfg = entry.data
        self._attr_unique_id = entry.entry_id
        self._attr_name = "GridBalance Night " + (
            "simulation" if self.cfg["simulation"] else "automatic"
        )
        self.lock = asyncio.Lock()
        self._attr_extra_state_attributes = {"status": "idle"}

    async def async_added_to_hass(self):
        self.async_on_remove(
            async_track_time_interval(self.hass, self.tick, timedelta(seconds=5))
        )

    async def async_will_remove_from_hass(self):
        await self.async_turn_off()

    def read(self, now):
        data = {}
        for key in (*UNITS, *GATES):
            state = self.hass.states.get(self.cfg[key])
            if not state or state.state in ("unknown", "unavailable"):
                raise ValueError(f"Missing {key}")
            if (
                key in ("reserve_ok", "evse_ok", "contactor")
                and now.timestamp() - state.last_reported.timestamp() >= 125
            ):
                raise ValueError(f"Stale {key}")
            if key in GATES:
                data[key] = state.state == "on"
                continue
            if not 0 <= now.timestamp() - state.last_reported.timestamp() < 125:
                raise ValueError(f"Stale {key}")
            attrs = state.attributes
            unit = attrs.get("unit_of_measurement")
            if UNITS[key] == "W" and unit == "kW":
                data[key] = float(state.state) * 1000
            elif unit == UNITS[key]:
                data[key] = float(state.state)
            else:
                raise ValueError(f"Check unit for {key}")
            if key.endswith("_limit"):
                floor, step, cap = (
                    (6, 1, "max_ac") if key == "ac_limit" else (0, 5, "max_dc")
                )
                low, high, inc = (float(attrs[k]) for k in ("min", "max", "step"))
                if not (
                    low <= floor <= self.cfg[cap] <= high
                    and inc > 0
                    and (floor - low) / inc == round((floor - low) / inc)
                    and step / inc == round(step / inc)
                ):
                    raise ValueError(f"Check range for {key}")
        if self.cfg["negative_charge"]:
            data["battery"] *= -1
        return data

    async def send(self, key, value=None):
        if self.cfg["simulation"]:
            return
        args = {"entity_id": self.cfg[key]}
        domain, service = "switch", "turn_off"
        if value is not None:
            args["value"] = value
            domain, service = "number", "set_value"
        async with asyncio.timeout(4):
            await self.hass.services.async_call(domain, service, args, blocking=True)

    async def stop(self, reason):
        self._attr_is_on = False
        self._attr_extra_state_attributes = {"status": reason}
        results = await asyncio.gather(
            self.send("charger"), self.send("dc_limit", 0), return_exceptions=True
        )
        if any(isinstance(result, BaseException) for result in results):
            self._attr_extra_state_attributes["stop_failed"] = True
            _LOGGER.error(
                "GridBalance stop command failed. Check equipment immediately"
            )
        self.async_write_ha_state()

    async def async_turn_off(self, **kwargs):
        async with self.lock:
            if self.is_on:
                await self.stop("stopped")

    async def async_turn_on(self, **kwargs):
        async with self.lock:
            if self.is_on:
                return
            now = dt.now()
            seconds = window(now, self.cfg)
            try:
                data = self.read(now)
                plan(self.cfg, data, seconds, False)
            except Exception as exc:
                raise HomeAssistantError(f"Cannot arm GridBalance. {exc}") from exc
            self.expected = (data["ac_limit"], data["dc_limit"])
            self.deadline = monotonic() + seconds
            self.last_tick = monotonic()
            self.since = None
            self._attr_is_on = True
            await self.evaluate()

    async def tick(self, now):
        if self.is_on and not self.lock.locked():
            async with self.lock:
                await self.evaluate()

    async def evaluate(self):
        try:
            now, clock = dt.now(), monotonic()
            if clock - self.last_tick > 12:
                raise ValueError("Control cycle delayed")
            self.last_tick = clock
            data = self.read(now)
            seconds = min(window(now, self.cfg), self.deadline - clock)
            stable = self.since is not None and clock - self.since >= 30
            ac, dc, ready = plan(self.cfg, data, seconds, stable)
            current = (data["ac_limit"], data["dc_limit"])
            if current != self.expected:
                await self.stop("setpoint changed or unconfirmed")
                return
            self._attr_extra_state_attributes = {
                "status": "monitoring",
                "next_ac_a": ac,
                "next_dc_a": dc,
            }
            if ready and self.since is None:
                self.since = clock
            if not ready or (ac, dc) != current:
                self.since = None
            if not self.cfg["simulation"]:
                for key, old, new in zip(
                    ("dc_limit", "ac_limit"), reversed(current), (dc, ac)
                ):
                    if new != old:
                        await self.send(key, new)
                self.expected = ac, dc
            self.async_write_ha_state()
        except Exception as exc:
            await self.stop(
                str(exc) if isinstance(exc, ValueError) else "controller fault"
            )
