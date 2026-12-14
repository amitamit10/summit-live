"""Request public city-level conditions only. No device readings are transmitted."""

import json
from urllib.request import urlopen
from urllib.parse import urlencode
from pathlib import Path
from datetime import datetime

city = json.loads(Path(__file__).with_name("city.json").read_text())
query = urlencode(
    dict(
        latitude=city["lat"],
        longitude=city["lon"],
        current="temperature_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m",
        timeformat="unixtime",
    )
)
with urlopen("https://api.open-meteo.com/v1/forecast?" + query, timeout=15) as response:
    current = json.load(response)["current"]
if abs(datetime.now().timestamp() - current["time"]) > 5400:
    raise ValueError("Stale weather")
print(json.dumps(dict(**current, city=city)))
