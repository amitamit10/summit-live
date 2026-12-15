"""Fetch city-level weather and a short precipitation outlook. No device telemetry."""

import json
import sys
import time
from urllib.parse import urlencode
from urllib.request import Request, urlopen


def get(endpoint, params):
    request = Request(
        endpoint + "?" + urlencode(params), headers={"User-Agent": "Summit-Live/5"}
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


def locate():
    """Only called in network city mode. Never request an IP in the response."""
    info = get(
        "https://ipwho.is/",
        {"fields": "success,city,latitude,longitude,timezone.id"},
    )
    if info.get("success") is not True:
        raise ValueError("City lookup unavailable")
    lat, lon = info["latitude"], info["longitude"]
    if type(lat) not in (float, int) or type(lon) not in (float, int):
        raise ValueError("Invalid coordinates")
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise ValueError("Invalid coordinates")
    return dict(
        name=info["city"].strip(),
        lat=round(lat, 1),
        lon=round(lon, 1),
        zone=info["timezone"]["id"],
    )


def weather(city):
    if not (-90 <= city["lat"] <= 90 and -180 <= city["lon"] <= 180):
        raise ValueError("Bad coordinates")
    result = get(
        "https://api.open-meteo.com/v1/forecast",
        dict(
            latitude=city["lat"],
            longitude=city["lon"],
            current=(
                "temperature_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,"
                "apparent_temperature,relative_humidity_2m,uv_index,wind_gusts_10m"
            ),
            hourly="precipitation_probability,temperature_2m",
            forecast_hours=10,
            timeformat="unixtime",
        ),
    )
    current = result["current"]
    if not -900 <= time.time() - current["time"] <= 5400:
        raise ValueError("Stale weather")
    hourly = result.get("hourly", {})
    columns = [hourly.get("time", []), hourly.get("precipitation_probability", [])]
    if hourly.get("temperature_2m"):
        columns.append(hourly["temperature_2m"])
    forecast = list(zip(*columns))
    return dict(**current, city=city, forecast=forecast)


if __name__ == "__main__":
    if sys.argv[1] == "--search":
        result = search(sys.argv[2])
    elif sys.argv[1] == "--locate":
        result = locate()
    elif sys.argv[1] == "--weather":
        result = weather(json.load(sys.stdin))
    else:
        raise ValueError("Unknown request")
    print(json.dumps(result))
