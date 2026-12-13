"""Build a reproducible upload archive from Vite's output and inspect it."""
from hashlib import sha256
from pathlib import Path
import re
import zipfile

root = Path(__file__).resolve().parents[1]
dist = root / "dist"
release = root / "release"
release.mkdir(exist_ok=True)
assert (dist / "index.html").is_file(), "Build the game first"
files = sorted(p for p in dist.rglob("*") if p.is_file())
assert len(files) <= 1500
size = sum(p.stat().st_size for p in files)
assert size <= 250_000_000, "Total exceeds platform limit"
assert size <= 20_000_000, "Check initial transfer separately before mobile release"
for p in files:
    rel = p.relative_to(dist)
    assert not any(part.startswith(".") or part in {"node_modules", "tests", "research"} for part in rel.parts)
    assert p.suffix.lower() not in {".map", ".ts", ".pem", ".key"}
ALLOWED_EXTERNAL_URLS = {
    "https://sdk.crazygames.com/crazygames-sdk-v3.js",
}
for target in re.findall(r'(?:src|href)="([^"]+)"', (dist / "index.html").read_text(encoding="utf-8")):
    if target.startswith("data:") or target in ALLOWED_EXTERNAL_URLS:
        continue
    assert not target.startswith(("/", "http:", "https:"))
    assert (dist / target).is_file(), target
archive = release / "blind-apex-crazygames.zip"
with zipfile.ZipFile(archive.with_suffix(".tmp"), "w") as bundle:
    for file in files:
        info = zipfile.ZipInfo(file.relative_to(dist).as_posix(), (2026, 1, 1, 0, 0, 0))
        bundle.writestr(info, file.read_bytes(), compress_type=zipfile.ZIP_DEFLATED)
archive.with_suffix(".tmp").replace(archive)
with zipfile.ZipFile(archive) as bundle:
    assert bundle.testzip() is None and "index.html" in bundle.namelist()
digest = sha256(archive.read_bytes()).hexdigest()
report = f"""# Build report

The archive contains {len(files)} runtime files and opens with index.html at the root.
The complete uncompressed payload is {size:,} bytes. This is a conservative upper
bound on the initial bundled download. The compressed archive is {archive.stat().st_size:,} bytes.
Asset paths in the HTML resolve inside the distribution. CRC verification passed for all entries.

SHA-256 `{digest}`
"""
(release / "BUILD_REPORT.md").write_text(report, encoding="utf-8")
print(report)
