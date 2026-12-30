"""Build an offline entity picker. No connection to Home Assistant."""


import json
from pathlib import Path
import re



HERE = Path(__file__).resolve().parent
ROLES = json.loads((HERE / "roles.json").read_text())
TOKEN = re.compile(r"GBROLE_([A-Z0-9_]+?)_END")
SOURCE = (HERE / "package.yaml.in").read_text()


def render(mapping, capacity):
    if type(capacity) is not int or not 1000 <= capacity <= 100000:
        raise ValueError("Capacity must be 1000–100000 Wh")
    if set(mapping) != set(ROLES) or len(set(mapping.values())) != len(ROLES):
        raise ValueError("Expected distinct entities for every role")
    for role, domain in ROLES.items():
        if not re.fullmatch(
            domain + r"\.(?!gb05_)[a-z][a-z0-9]*(?:_[a-z0-9]+)*", mapping[role]
        ):
            raise ValueError(f"Invalid entity for {role}")
    return TOKEN.sub(lambda m: mapping[m[1].lower()], SOURCE).replace(
        "GB_CAPACITY_WH", str(capacity)
    )


def page():
    payload = json.dumps([ROLES, SOURCE]).replace(
        "<", r"\u003c"
    )
    return (HERE / "picker.html").read_text().replace("/*DATA*/null", payload)


if __name__ == "__main__":
    path = HERE.parent / "build" / "gridbalance-night.html"
    path.parent.mkdir(exist_ok=True)
    path.write_text(page(),encoding="utf-8")
    (HERE / "index.html").write_bytes(path.read_bytes())
    print(path)
