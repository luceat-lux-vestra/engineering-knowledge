"""Verify exact site parity except Quartz's demonstrated in-window clocks."""
import json
import sys
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlsplit

def require(condition, description):
    if not condition:
        raise SystemExit(f"Parity failed: {description}")

def file_map(root):
    return {p.relative_to(root).as_posix(): p for p in root.rglob("*") if p.is_file()}

def bounds(path):
    left, right = (datetime.fromisoformat(v) for v in Path(path).read_text().splitlines())
    require(left <= right, "invalid runner build-clock window")
    # JavaScript Date serializes milliseconds; allow fractional-ms truncation.
    return left - timedelta(milliseconds=1), right

def sitemap(path, known, limits, base):
    tree = ET.parse(path)
    seen, actual_fallback = set(), set()
    for entry in tree.getroot():
        loc = entry.find("{*}loc").text
        url = urlsplit(loc)
        require(url.scheme == base.scheme and url.netloc == base.netloc and not url.query and not url.fragment,
                "noncanonical sitemap URL")
        require(loc not in seen, "duplicate sitemap URL")
        seen.add(loc)
        if url.path not in known:
            continue
        date = entry.find("{*}lastmod")
        require(date is not None and bool(date.text), f"missing fallback date at {url.path}")
        clock = datetime.fromisoformat(date.text)
        require(limits[0] <= clock <= limits[1], f"fallback date out of this build's clock window at {url.path}")
        date.text = "VERIFIED_QUARTZ_CLOCK"
        actual_fallback.add(url.path)
    require(actual_fallback == known, "undated emitted path unavailable in sitemap")
    return ET.tostring(tree.getroot()), len(seen)

a, b, a_clock, b_clock, fallback_file = sys.argv[1:]
a, b = file_map(Path(a)), file_map(Path(b))
require(a.keys() == b.keys(), "generated file set")
require({"index.xml", "sitemap.xml", "static/contentIndex.json"}.issubset(a), "RSS/sitemap/search files missing")
for f in a:
    if f != "sitemap.xml":
        require(a[f].read_bytes() == b[f].read_bytes(), f)
channel = ET.parse(a["index.xml"]).find("./channel/link")
require(channel is not None and bool(channel.text), "missing RSS canonical URL")
base = urlsplit(channel.text)
clock_paths = set(json.loads(Path(fallback_file).read_text()))
sa, n = sitemap(a["sitemap.xml"], clock_paths, bounds(a_clock), base)
sb, m = sitemap(b["sitemap.xml"], clock_paths, bounds(b_clock), base)
require(sa == sb and n == m, "sitemap structure, URLs, or non-fallback dates")
print(f"Files: {len(a)}, byte-identical except sitemap; Sitemap: {n} URLs, {len(clock_paths)} verified clocks")
