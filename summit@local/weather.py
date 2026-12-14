"""Fetch city-level weather and a short precipitation outlook. No device telemetry."""

import json
import sys
import time
from urllib.parse import urlencode
from urllib.request import Request, urlopen


def get(endpoint, params):
    request = Request(
        endpoint + "?" + urlencode(params), headers={"User-Agent": "Summit-Live/4"}
    )
    with urlopen(request, timeout=14) as response:
        return json.loads(response.read(65536))


def search(name):
    if not 2 <= len(name) <= 80:
        raise ValueError("Invalid search")
    result = get(
        "https://geocoding-api.open-meteo.com/v1/search",
        dict(name=name, count=6, language="en", format="json"),
    )
    return [
        dict(
            name=x["name"],
            lat=round(x["latitude"], 3),
            lon=round(x["longitude"], 3),
            region=", ".join(filter(None, [x.get("admin1"), x.get("country")])),
        )
        for x in result.get("results", [])
    ]


def weather(city):
    if not (-90 <= city["lat"] <= 90 and -180 <= city["lon"] <= 180):
        raise ValueError("Bad coordinates")
    result = get(
        "https://api.open-meteo.com/v1/forecast",
        dict(
            latitude=city["lat"],
            longitude=city["lon"],
            current="temperature_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m",
            hourly="precipitation_probability",
            forecast_hours=6,
            timeformat="unixtime",
        ),
    )
    current = result["current"]
    if not -900 <= time.time() - current["time"] <= 5400:
        raise ValueError("Stale weather")
    hourly = result.get("hourly", {})
    forecast = list(
        zip(hourly.get("time", []), hourly.get("precipitation_probability", []))
    )
    return dict(**current, city=city, forecast=forecast)


if __name__ == "__main__":
    print(
        json.dumps(
            search(sys.argv[2])
            if sys.argv[1] == "--search"
            else weather(json.loads(sys.argv[1]))
        )
    )
