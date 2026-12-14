import json, re, sys
from urllib.request import urlopen


def data():
    with urlopen("https://github.com/users/amitamit10/contributions", timeout=25) as f:
        s = f.read().decode()
    dates = dict(re.findall(r'data-date="([\d-]+)"[^>]+data-level="([0-4])"', s))
    if len(dates) not in range(365, 368):
        raise ValueError("Incomplete calendar")
    total = re.search(r"([0-9,]+)\s+contributions?\s+in the last year", s).group(1)
    with urlopen("https://api.github.com/users/amitamit10", timeout=25) as f:
        repos = json.load(f)["public_repos"]
    result = dict(calendar=dates, total=total, repos=repos)
    return result


print(json.dumps(data()))
