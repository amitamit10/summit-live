"""Fetch only the selected account's public GitHub data. No credentials."""

from datetime import date
from html.parser import HTMLParser
import json
import re
import sys
from urllib.request import Request, urlopen


class Calendar(HTMLParser):
    def __init__(self):
        super().__init__()
        self.dates = {}

    def handle_starttag(self, tag, attrs):
        if tag != "td":
            return
        fields = dict(attrs)
        day, level = fields.get("data-date"), fields.get("data-level")
        if day and level in ("0", "1", "2", "3", "4"):
            self.dates[date.fromisoformat(day).isoformat()] = level


def fetch(url):
    req = Request(url, headers={"User-Agent": "Summit-Live/5", "Accept-Language": "en"})
    with urlopen(req, timeout=14) as f:
        return f.read(2**21).decode()


def parse(html):
    calendar = Calendar()
    calendar.feed(html)
    dates = sorted(calendar.dates)
    # GitHub starts the grid on a week boundary and fills the final week
    # through today. A complete 53-week grid can contain 371 dates.
    if (
        not 365 <= len(dates) <= 53 * 7
        or (date.fromisoformat(dates[-1]) - date.fromisoformat(dates[0])).days
        != len(dates) - 1
    ):
        raise ValueError("Incomplete calendar")
    match = re.search(r"([0-9,]+)\s+contributions?\s+in the last year", html)
    if not match:
        raise ValueError("Missing contribution count")
    return calendar.dates, format(int(match[1].replace(",", "")), ",")


def data(user):
    if (
        not re.fullmatch("[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?", user)
        or "--" in user
    ):
        raise ValueError("Invalid GitHub login")
    dates, total = parse(fetch("https://github.com/users/" + user + "/contributions"))
    repos = json.loads(fetch("https://api.github.com/users/" + user))["public_repos"]
    if type(repos) is not int or repos < 0:
        raise ValueError("Invalid public repository count")
    return dict(calendar=dates, total=total, repos=repos)


if __name__ == "__main__":
    print(json.dumps(data(sys.argv[1])))
