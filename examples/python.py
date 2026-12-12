"""Run with Python 3. Set FAIRBILL_BASE_URL to use a local server."""

import json
import os
import urllib.error
import urllib.parse
import urllib.request

base = os.environ.get("FAIRBILL_BASE_URL", "https://fairbill.nuttakulsv.workers.dev")
params = urllib.parse.urlencode({"total": "100", "people": "3", "currency": "USD"})
try:
    with urllib.request.urlopen(base.rstrip("/") + "/v1/split/equal?" + params, timeout=15) as response:
        data = json.load(response)
    for share in data["shares"]:
        print(share["person"] + ": " + share["formatted"])
    print(json.dumps(data, ensure_ascii=False, indent=2))
except urllib.error.HTTPError as error:
    print(json.load(error)["error"]["message"])
    raise SystemExit(1)
except (urllib.error.URLError, TimeoutError) as error:
    print("Could not connect:", error)
    raise SystemExit(1)
