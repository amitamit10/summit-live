"""Stand-in for all weather and lookup requests in the disposable Shell."""

import json
import sys
import time
from pathlib import Path

if sys.argv[1] == "--locate":
    # The headless compositor simulates the next destination in its test home.
    route = Path.home() / "destination"
    city = route.read_text() if route.exists() else "Tokyo"
    destinations = {
        "Tokyo": (35.7, 139.7, "Asia/Tokyo"),
        "Los Angeles": (34.1, -118.2, "America/Los_Angeles"),
        "London": (51.5, -0.1, "Europe/London"),
    }
    lat, lon, zone = destinations[city]
    print(json.dumps(dict(name=city, lat=lat, lon=lon, zone=zone)))
elif sys.argv[1] == "--weather":
    print(
        json.dumps(
            dict(
                city=json.load(sys.stdin),
                time=int(time.time()),
                temperature_2m=18,
                weather_code=0,
                wind_direction_10m=250,
                wind_speed_10m=12,
                cloud_cover=1,
            )
        )
    )
else:
    raise ValueError("Unexpected arguments")
