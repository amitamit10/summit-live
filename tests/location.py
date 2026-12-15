"""Check the travel API contract against a public reference address."""

import sys
from pathlib import Path
from unittest.mock import patch
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "summit@local"))
import weather

# Use a fixed third-party address so the service is never asked to locate the
# person running the tests. Like any web host it still sees the caller's IP.
get = weather.get


def reference(endpoint, params):
    if endpoint != "https://ipwho.is/":
        raise ValueError("Unexpected location service")
    return get(endpoint + "8.8.8.8", params)


if __name__ == "__main__":
    if sys.argv[1:] != ["--network"]:
        raise SystemExit("Use --network to test IPWHOIS with a reference address.")
    with patch.object(weather, "get", reference):
        fix = weather.locate()
    assert set(fix) == {"name", "lat", "lon", "zone"}
    assert fix["name"] and ZoneInfo(fix["zone"])
    for key in ["lat", "lon"]:
        assert round(fix[key], 1) == fix[key]
    print("Reference city, rounded coordinates and time zone passed.")
