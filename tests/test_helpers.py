"""Offline contracts for the two short-lived network helpers."""

import sys
import unittest
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "summit@local"))
import weather
import refresh


def html(days=365, skip=None):
    start = date(2025, 7, 4)
    cells = [
        f'<td data-level="{n%5}" data-date="{start+timedelta(days=n)}"></td>'
        for n in range(days)
        if n != skip
    ]
    return "<h2>3,241 contributions in the last year</h2>" + "".join(cells)


class CalendarTests(unittest.TestCase):
    def test_calendar_is_complete(self):
        for days in range(365, 372):
            values, total = refresh.parse(html(days))
            self.assertEqual(len(values), days)
            self.assertEqual(total, "3,241")
            self.assertEqual(values["2025-07-08"], "4")

    def test_missing_or_malformed_data_keeps_the_old_value(self):
        for result in [
            html(366, 7),
            html(320),
            html(371, 16),
            html(372),
            html().replace("year", "month"),
            "",
        ]:
            with self.assertRaises(ValueError):
                refresh.parse(result)

    @patch("refresh.fetch")
    def test_only_public_endpoints(self, fetch):
        fetch.side_effect = [html(), '{"public_repos":87}']
        self.assertEqual(refresh.data("octo-1")["repos"], 87)
        self.assertEqual(
            [call.args[0] for call in fetch.call_args_list],
            [
                "https://github.com/users/octo-1/contributions",
                "https://api.github.com/users/octo-1",
            ],
        )

    @patch("refresh.fetch")
    def test_invalid_login_never_fetches(self, fetch):
        for value in ("-abc", "a/b", "a--b", "a?", "a-", "a" * 40, " "):
            with self.assertRaises(ValueError):
                refresh.data(value)
        fetch.assert_not_called()


class ForecastTests(unittest.TestCase):
    city = {"name": "Example", "lat": 31.3, "lon": -121.2}

    @patch("weather.get")
    def test_search_limits(self, get):
        for query in ("x", " " * 81):
            with self.assertRaises(ValueError):
                weather.search(query)
        get.assert_not_called()
        get.return_value = {
            "results": [
                dict(
                    name="Example", latitude=31.30002, longitude=-121.2002, country="US"
                )
            ]
        }
        self.assertEqual(weather.search("Example"), [dict(**self.city, region="US")])
        self.assertEqual(get.call_args.args[1]["count"], 6)

    @patch("weather.get")
    @patch("weather.time.time", return_value=123456)
    def test_forecast_in_utc_and_city_not_sent(self, now, get):
        get.return_value = {
            "current": {"time": 123456},
            "hourly": {"time": [125000, 128600], "precipitation_probability": [2, 85]},
        }
        result = weather.weather(self.city)
        self.assertEqual(result["city"], self.city)
        self.assertEqual(result["forecast"], [(125000, 2), (128600, 85)])
        endpoint, query = get.call_args.args
        self.assertEqual(endpoint, "https://api.open-meteo.com/v1/forecast")
        self.assertEqual(
            set(query),
            {
                "latitude",
                "longitude",
                "current",
                "hourly",
                "forecast_hours",
                "timeformat",
            },
        )
        self.assertEqual(query["timeformat"], "unixtime")

    @patch("weather.get")
    @patch("weather.time.time", return_value=123456)
    def test_bad_coordinates_or_stale_reports(self, now, get):
        for lat, lon in [(91, 0), (0, 181), (-91, 0), (0, -181)]:
            with self.assertRaises(ValueError):
                weather.weather(dict(name="Test", lat=lat, lon=lon))
        get.assert_not_called()
        for t in (117999, 124357):
            get.return_value = {"current": {"time": t}}
            with self.assertRaises(ValueError):
                weather.weather(self.city)


class TravelTests(unittest.TestCase):
    @patch("weather.get")
    def test_minimal_network_lookup_and_rounding(self, get):
        get.return_value = dict(
            success=True,
            city=" Glasgow ",
            latitude=55.8642,
            longitude=-4.2518,
            timezone={"id": "Europe/London"},
            ip="ignored",
            street="not requested",
        )
        self.assertEqual(
            weather.locate(),
            dict(
                name="Glasgow",
                lat=55.9,
                lon=-4.3,
                zone="Europe/London",
            ),
        )
        get.assert_called_once_with(
            "https://ipwho.is/",
            {"fields": "success,city,latitude,longitude,timezone.id"},
        )

    @patch("weather.get")
    def test_bad_location_is_not_saved(self, get):
        for data in [
            {"success": False},
            {"success": True, "latitude": 90.01, "longitude": 0},
            {"success": True, "latitude": True, "longitude": 0},
            {"success": True, "latitude": 12, "longitude": float("nan")},
        ]:
            get.return_value = data
            with self.assertRaises(ValueError):
                weather.locate()

    @patch("weather.get")
    @patch("weather.time.time", return_value=123456)
    def test_hourly_temperature_uses_same_call(self, now, get):
        get.return_value = {
            "current": {"time": 123456},
            "hourly": {
                "time": [125000],
                "precipitation_probability": [80],
                "temperature_2m": [18.1],
            },
        }
        result = weather.weather(dict(name="City", lat=50, lon=10))
        self.assertEqual(result["forecast"], [(125000, 80, 18.1)])
        self.assertEqual(get.call_count, 1)
        self.assertIn("temperature_2m", get.call_args.args[1]["hourly"])
        self.assertTrue(
            {
                "apparent_temperature",
                "relative_humidity_2m",
                "uv_index",
                "wind_gusts_10m",
            }
            <= set(get.call_args.args[1]["current"].split(","))
        )
