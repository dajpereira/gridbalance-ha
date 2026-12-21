"""Single-phase night dispatch. Positive grid import and positive battery charge."""

from math import ceil, isfinite

UNITS = dict(
    grid="W",
    load="W",
    ev="W",
    battery="W",
    ac_v="V",
    dc_v="V",
    soc="%",
    pwm="A",
    actual="A",
    dc_feedback="A",
    ac_limit="A",
    dc_limit="A",
)
GATES = ("reserve_ok", "evse_ok", "contactor", "permission", "charger")
LIMITS = dict(
    target_w=(1500, 6200),
    grid_a=(6, 63),
    max_ac=(6, 32),
    max_dc=(5, 100),
    battery_wh=(1000, 100000),
    target_soc=(1, 100),
    max_dc_w=(250, 6000),
)


def window(now, cfg):
    start, end = cfg["start_hour"], cfg["end_hour"]
    duration = (end - start) % 24 * 60
    elapsed = ((now.hour - start) * 60 + now.minute) % 1440
    return (duration - elapsed) * 60 - now.second


def plan(cfg, s, seconds, stable):
    """Return maximum next setpoints and eligibility for a continuous margin timer."""
    if seconds <= 0 or not all(s[k] for k in GATES):
        raise ValueError("Window closed or interlock open")
    if not all(isfinite(s[k]) for k in UNITS):
        raise ValueError("Invalid reading")
    v, b, ac, dc = (s[k] for k in ("ac_v", "dc_v", "ac_limit", "dc_limit"))
    if not (
        190 <= v <= 255
        and 40 <= b <= 62
        and 0 <= s["soc"] <= 100
        and 6 <= ac <= cfg["max_ac"]
        and 0 <= dc <= cfg["max_dc"]
        and ac % 1 == dc % 5 == 0
        and min(s["load"], s["ev"], s["actual"]) >= 0
        and s["battery"] >= -250
        and s["grid"] < 6800
    ):
        raise ValueError("Outside operating limits")
    if (
        abs(s["pwm"] - ac) > 0.6
        or abs(s["dc_feedback"] - dc) > 0.1
        or s["actual"] > ac + 0.6
    ):
        raise ValueError("Current limit feedback mismatch")
    limit = min(cfg["target_w"], cfg["grid_a"] * v)
    # Never credit export or more charging than the requested DC limit.
    charge = min(max(s["battery"], 0), dc * b)
    house = max(
        0,
        s["load"] - (s["ev"] if cfg["includes_ev"] else 0) + 65,
        s["grid"] - s["ev"] - charge / 0.94 + max(0, -s["battery"]),
    )
    budget = limit - house
    if budget < 6 * v:
        raise ValueError("No headroom for minimum EV current")
    if s["grid"] >= 6500 or s["grid"] > limit + 200:
        return 6, 0, False
    remaining = seconds - 300
    missing = max(0, cfg["target_soc"] - s["soc"]) * cfg["battery_wh"] / 100
    step = 5 * b / 0.94
    blocks = (
        min(
            cfg["max_dc"] // 5,
            int(cfg["max_dc_w"] // (5 * b)),
            int((budget - 6 * v) // step),
        )
        if remaining > 0 and missing
        else 0
    )
    if cfg["priority"] == "auto" and blocks:
        blocks = min(blocks, ceil(missing * 3600 / remaining / 0.90 / (5 * b)))
    if cfg["priority"] == "car":
        blocks = min(blocks, int(max(0, budget - cfg["max_ac"] * v) // step))
    want_ac = min(cfg["max_ac"], int((budget - blocks * step) // v))
    want_dc = blocks * 5
    if ac > want_ac or dc > want_dc:
        return min(ac, want_ac), min(dc, want_dc), False
    margin = limit - s["grid"]
    if margin < 260 or s["battery"] < -150 or (dc and charge < 0.75 * dc * b):
        return ac, dc, False
    if cfg["priority"] == "car" and ac < want_ac:
        ready = margin >= 400 and abs(s["actual"] - ac) <= 0.6
        return ac + int(stable and ready), dc, ready
    if dc < want_dc and margin >= step:
        return ac, dc + (5 if stable else 0), True
    if ac < want_ac and margin >= 400 and abs(s["actual"] - ac) <= 0.6:
        return ac + int(stable), dc, True
    return ac, dc, False
