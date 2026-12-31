# The same small app in Python. Usage: python sample.py Nairobi 49
# It reads Produck's address from PRODUCK_URL. It has no backup for either service.
import json, os, sys, urllib.request

city, dollars = (sys.argv[1:] + ["Nairobi", "49"][len(sys.argv) - 1:])[:2]
URL = os.environ.get("PRODUCK_URL", "https://agentic.tryproduck.com/mcp")


def produck(request):
    code = "async () => produck.call(%s)" % json.dumps(request)
    body = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "execute", "arguments": {"code": code}}}
    headers = {"content-type": "application/json", "accept": "application/json, text/event-stream", "user-agent": "sample", "authorization": "Bearer " + os.environ["PRODUCK_API_KEY"]}
    with urllib.request.urlopen(urllib.request.Request(URL, json.dumps(body).encode(), headers), timeout=30) as reply:
        return json.load(reply)["result"]["structuredContent"]["result"]["body"]


place = produck({"route_id": "open-meteo-geocoding:get:/v1/search", "query": {"name": city, "count": "1"}})["results"][0]
rate = produck({"route_id": "frankfurter:get:/rate/{base}/{quote}", "path_params": {"base": "USD", "quote": "INR"}})["rate"]
print("%s is in %s. %s dollars there are %.2f rupees." % (place["name"], place["country"], dollars, rate * float(dollars)))
