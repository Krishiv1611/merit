# What will a hotel night cost me? Usage: python trip.py Lima 120        (a city, and a price in dollars)
# Prints one line of JSON: {"city","country","dollars","euros"}
import json, os, sys, urllib.request

city, dollars = sys.argv[1], float(sys.argv[2])


def ask(request):
    body = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "execute", "arguments": {"code": "async () => produck.call(%s)" % json.dumps(request)}}}
    headers = {"content-type": "application/json", "accept": "application/json, text/event-stream", "user-agent": "trip", "authorization": "Bearer " + os.environ["PRODUCK_API_KEY"]}
    url = os.environ.get("PRODUCK_URL", "https://agentic.tryproduck.com/mcp")
    with urllib.request.urlopen(urllib.request.Request(url, json.dumps(body).encode(), headers), timeout=40) as answer:
        return json.load(answer)["result"]["structuredContent"]["result"]


where = ask({"route_id": "open-meteo-geocoding:get:/v1/search", "query": {"name": city, "count": "1"}})
money = ask({"route_id": "frankfurter:get:/rate/{base}/{quote}", "path_params": {"base": "USD", "quote": "EUR"}})
print(json.dumps({"city": city, "country": where["body"]["results"][0]["country_code"], "dollars": dollars, "euros": round(money["body"]["rate"] * dollars, 2)}))
