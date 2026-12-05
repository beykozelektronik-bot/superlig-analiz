"""ESPN lig listesini assets/leagues.json dosyasina yazar."""
import json, gzip, urllib.request as u
from concurrent.futures import ThreadPoolExecutor
def g(url):
    b = u.urlopen(url, timeout=45).read()
    return json.loads(gzip.decompress(b) if b[:2] == b'\x1f\x8b' else b)
items = g("https://sports.core.api.espn.com/v2/sports/soccer/leagues?limit=500")["items"]
def one(i):
    try:
        d = g(i["$ref"].replace("http:", "https:"))
        return {"id": d["id"], "slug": d["slug"], "name": d["name"], "logo": (d.get("logos") or [{}])[0].get("href")}
    except Exception:
        return None
with ThreadPoolExecutor(8) as ex:
    out = sorted(filter(None, ex.map(one, items)), key=lambda x: x["slug"])
json.dump(out, open("assets/leagues.json", "w"), ensure_ascii=False)
print(len(out), sorted({x["slug"].split(".")[0] for x in out}))
