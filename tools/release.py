"""Build the offline HTML and a source ZIP from an explicit release list."""

from base64 import b64encode
from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
NAME = "gridbalance-ha-v0.4.0-beta.1"
FILES = (
    "automation/custom_components/gridbalance_night/__init__.py",
    "automation/custom_components/gridbalance_night/config_flow.py",
    "automation/custom_components/gridbalance_night/engine.py",
    "automation/custom_components/gridbalance_night/manifest.json",
    "automation/custom_components/gridbalance_night/switch.py",
    "automation/custom_components/gridbalance_night/translations/en.json",
    "automation/custom_components/gridbalance_night/translations/pt.json",
    "docs/automatic.md",
    "tests/controller.py",
    "tests/ha_setup.py",

    ".gitattributes", ".gitignore", ".github/ISSUE_TEMPLATE/scenario.md",
    ".github/workflows/checks.yml", "CHANGELOG.md", "CONTRIBUTING.md",
    "hacs.json", "dist/gridbalance-ha.js", "docs/card.md", "docs/editor.png",
    "LICENSE", "README.md", "SECURITY.md", "app.js", "docs/model.md",
    "docs/preview.png", "docs/pt-PT.md", "gridbalance.js", "index.html",
    "style.css", "tests/model.test.cjs", "tests/night.test.cjs", "examples/night.cjs", "docs/night.md", "docs/night.png", "tools/release.py",
)


def source(name):
    path = ROOT / name
    if path.resolve() != path or not path.is_file():
        raise ValueError(f"Expected a regular release file at {name}")
    data = path.read_bytes()
    if name.endswith(".png"):
        return data
    return data.decode("utf-8").replace("\r\n", "\n").encode("utf-8")


def csp_hash(text):
    return "'sha256-" + b64encode(sha256(text.encode()).digest()).decode() + "'"


def bundle(files):
    html = files["index.html"].decode()
    css = files["style.css"].decode()
    js = "\n".join(files[n].decode() for n in ("gridbalance.js", "app.js"))
    license_text = files["LICENSE"].decode()
    substitutions = {
        '<link rel="stylesheet" href="style.css">': f"<style>{css}</style>",
        '<script defer src="gridbalance.js"></script>': "",
        '<script defer src="app.js"></script>': "",
        "script-src 'self'": "script-src " + csp_hash(js),
        "style-src 'self'": "style-src " + csp_hash(css),
        "</body>": f"<!--\n{license_text}-->\n<script>{js}</script>\n</body>",
    }
    for old, new in substitutions.items():
        if html.count(old) != 1:
            raise ValueError("Check standalone HTML template")
        html = html.replace(old, new)
    return html.encode()


def build():
    files = {name: source(name) for name in FILES}
    out = ROOT / "build"
    out.mkdir(exist_ok=True)
    if out.resolve() != out:
        raise ValueError("Unexpected output directory")
    standalone = out / (NAME + ".html")
    card = out / "gridbalance-ha.js"
    archive = out / (NAME + ".zip")
    sums = out / "SHA256SUMS"
    for path in (standalone, archive, sums, card):
        if path.is_symlink() or (path.exists() and path.stat().st_nlink != 1):
            raise ValueError("Refusing to overwrite links")
    card.write_bytes(files["dist/gridbalance-ha.js"])
    standalone.write_bytes(bundle(files))
    with ZipFile(archive, "w") as z:
        for name, data in files.items():
            entry = ZipInfo(f"{NAME}/{name}")
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            z.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(archive) as z:
        if z.testzip() is not None or len(z.namelist()) != len(FILES):
            raise ValueError("Invalid source archive")
    sums.write_bytes("".join(
        f"{sha256(p.read_bytes()).hexdigest()}  {p.name}\n" for p in (card, standalone, archive)
    ).encode())
    print(f"Built {NAME} with {len(files)} source files")


if __name__ == "__main__":
    build()
