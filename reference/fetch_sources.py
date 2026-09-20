#!/usr/bin/env python3
"""Pull every source the digest needs with plain HTTP — no WebFetch/WebSearch tools,
so unattended runs don't hit permission prompts.

Usage:
  python3 fetch_sources.py tier1            # fetch Tier 1 pages + HN front page -> sources/*.txt
  python3 fetch_sources.py page URL NAME    # fetch one page (a primary source) -> sources/NAME.txt
  python3 fetch_sources.py converge "query" # HN Algolia search, last 7 days -> distinct domains count
  python3 fetch_sources.py youtube          # recent videos from YOUTUBE_CHANNELS (+ youtube_channels.txt) -> sources/youtube.txt
  python3 fetch_sources.py video ID_OR_URL  # one video's title/channel/description/chapters/length -> sources/yt-ID.txt
  python3 fetch_sources.py ytsearch "query" # YouTube search, this week, newest first -> sources/ytsearch-<slug>.txt
  python3 fetch_sources.py thumb ID         # thumbnail as a data: URI -> sources/yt-ID.thumb (paste into item.media.thumb)

Requires: requests, bs4 (both present in the Cowork sandbox).
"""
import json, re, sys, time, os
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse
import requests
from bs4 import BeautifulSoup

OUT = "sources"
UA = {"User-Agent": "Mozilla/5.0 (compatible; DailyDelta/1.0; personal digest)"}

TIER1 = {
    "anthropic-news":        "https://www.anthropic.com/news",
    "anthropic-engineering": "https://www.anthropic.com/engineering",
    "claude-platform-notes": "https://platform.claude.com/docs/en/release-notes/overview",
    "claude-code-changelog": "https://code.claude.com/docs/en/changelog",
    "simonwillison":         "https://simonwillison.net/",
    "hamel":                 "https://hamel.dev/",
    "karpathy-blog":         "https://karpathy.bearblog.dev/blog/",
    "openai-news":           "https://openai.com/news/",
}
# YouTube channels the digest watches. Handles (with @). Tiffany edits this list in SOURCES.md;
# the run copies it to youtube_channels.txt, one handle per line, which overrides this default.
YOUTUBE_CHANNELS = ["@neondatabase", "@AndrejKarpathy", "@aiDotEngineer", "@LatentSpacePod",
                    "@anthropic-ai", "@mattpocockuk"]
YT_HEADERS = {"User-Agent": "Mozilla/5.0", "Accept-Language": "en-US,en;q=0.9"}

HN_FRONT = "https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=30"

def clean(html):
    soup = BeautifulSoup(html, "html.parser")
    for t in soup(["script", "style", "noscript", "svg", "nav", "footer", "header", "form"]):
        t.decompose()
    # keep links visible: "text (url)"
    for a in soup.find_all("a", href=True):
        href = a["href"]
        if href.startswith("http") and a.get_text(strip=True):
            a.replace_with(f"{a.get_text(strip=True)} ({href})")
    text = soup.get_text("\n")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n\s*\n+", "\n\n", text)
    return text.strip()

def get(url, timeout=30):
    r = requests.get(url, headers=UA, timeout=timeout, allow_redirects=True)
    return r.status_code, r.text, r.url

def save(name, url, status, text, limit=120_000):
    os.makedirs(OUT, exist_ok=True)
    body = text[:limit]
    with open(f"{OUT}/{name}.txt", "w") as f:
        f.write(f"SOURCE: {url}\nFETCHED: {datetime.now(timezone.utc).isoformat()}\nSTATUS: {status}\n\n{body}")
    return len(body)

def tier1():
    report = {}
    for name, url in TIER1.items():
        try:
            status, html, final = get(url)
            n = save(name, final, status, clean(html) if status == 200 else html[:2000])
            report[name] = {"status": status, "chars": n}
        except Exception as e:
            report[name] = {"status": "error", "error": str(e)[:200]}
            save(name, url, "error", str(e))
        time.sleep(0.5)
    try:
        status, body, _ = get(HN_FRONT)
        hits = json.loads(body).get("hits", [])
        lines = [f"{h.get('points',0):>4} pts | {h.get('num_comments',0):>4} c | {h.get('title')} | {h.get('url') or 'https://news.ycombinator.com/item?id='+h.get('objectID','')}" for h in hits]
        n = save("hn-front", HN_FRONT, status, "\n".join(lines))
        report["hn-front"] = {"status": status, "stories": len(hits)}
    except Exception as e:
        report["hn-front"] = {"status": "error", "error": str(e)[:200]}
    print(json.dumps(report, indent=1))

def page(url, name):
    status, html, final = get(url)
    n = save(name, final, status, clean(html) if status == 200 else html[:2000])
    print(json.dumps({"name": name, "status": status, "chars": n, "url": final}))

def converge(query, days=7):
    since = int((datetime.now(timezone.utc) - timedelta(days=days)).timestamp())
    url = f"https://hn.algolia.com/api/v1/search?query={requests.utils.quote(query)}&numericFilters=created_at_i>{since}&hitsPerPage=50"
    status, body, _ = get(url)
    hits = json.loads(body).get("hits", []) if status == 200 else []
    domains = {}
    for h in hits:
        u = h.get("url") or ""
        d = urlparse(u).netloc.replace("www.", "") if u else "news.ycombinator.com"
        domains.setdefault(d, []).append({"title": h.get("title"), "points": h.get("points", 0), "url": u})
    print(json.dumps({"query": query, "days": days, "hn_hits": len(hits), "distinct_domains": len(domains),
                      "domains": {d: v[:2] for d, v in domains.items()}}, indent=1))

def _yt_json(html):
    m = re.search(r"ytInitialData\s*=\s*(\{.*?\});\s*</script>", html, re.S)
    return json.loads(m.group(1)) if m else {}

def _yt_channel_videos(handle, limit=12):
    r = requests.get(f"https://www.youtube.com/{handle}/videos", headers=YT_HEADERS, timeout=30)
    if r.status_code != 200:
        return {"handle": handle, "status": r.status_code, "videos": []}
    out = []
    def walk(o):
        if isinstance(o, dict):
            if "lockupViewModel" in o:
                lv = o["lockupViewModel"]
                try:
                    md = lv["metadata"]["lockupMetadataViewModel"]
                    title = md["title"]["content"]
                    parts = [p["text"]["content"] for row in md["metadata"]["contentMetadataViewModel"]["metadataRows"] for p in row.get("metadataParts", [])]
                    out.append({"id": lv.get("contentId"), "title": title, "meta": parts})
                except Exception:
                    pass
            elif "videoRenderer" in o:
                v = o["videoRenderer"]
                out.append({"id": v.get("videoId"), "title": v["title"]["runs"][0]["text"],
                            "meta": [v.get("viewCountText", {}).get("simpleText", ""), v.get("publishedTimeText", {}).get("simpleText", ""), v.get("lengthText", {}).get("simpleText", "")]})
            for x in o.values(): walk(x)
        elif isinstance(o, list):
            for x in o: walk(x)
    walk(_yt_json(r.text))
    seen, vids = set(), []
    for v in out:
        if v["id"] and v["id"] not in seen:
            seen.add(v["id"]); vids.append(v)
    return {"handle": handle, "status": 200, "videos": vids[:limit]}

def _recent(meta):
    # keep videos published within ~14 days ("6 days ago", "2 weeks ago", "13 hours ago")
    t = " ".join(meta).lower()
    if re.search(r"\b(\d+) (second|minute|hour|day)s? ago", t): return True
    m = re.search(r"\b(\d+) weeks? ago", t)
    return bool(m and int(m.group(1)) <= 2)

def youtube():
    handles = YOUTUBE_CHANNELS
    if os.path.exists("youtube_channels.txt"):
        handles = [l.strip() for l in open("youtube_channels.txt") if l.strip().startswith("@")]
    lines, report = [], {}
    for h in handles:
        try:
            res = _yt_channel_videos(h)
            recent = [v for v in res["videos"] if _recent(v["meta"])]
            report[h] = {"status": res["status"], "listed": len(res["videos"]), "recent_14d": len(recent)}
            lines.append(f"## {h}  (status {res['status']})")
            for v in res["videos"]:
                flag = "NEW " if _recent(v["meta"]) else "    "
                lines.append(f"{flag}{v['id']} | {v['title']} | {' · '.join(v['meta'])} | https://www.youtube.com/watch?v={v['id']}")
            lines.append("")
        except Exception as e:
            report[h] = {"status": "error", "error": str(e)[:200]}
        time.sleep(0.7)
    save("youtube", "youtube channel list", 200, "\n".join(lines))
    print(json.dumps(report, indent=1))

def video(id_or_url):
    vid = re.search(r"([A-Za-z0-9_-]{11})(?:[?&]|$)", id_or_url.split("v=")[-1].split("/")[-1]).group(1)
    url = f"https://www.youtube.com/watch?v={vid}"
    o = requests.get(f"https://www.youtube.com/oembed?url={url}&format=json", headers=YT_HEADERS, timeout=20)
    meta = o.json() if o.status_code == 200 else {}
    r = requests.get(url, headers=YT_HEADERS, timeout=30)
    html_ = r.text
    def grab(pat, default=""):
        m = re.search(pat, html_); return m.group(1) if m else default
    desc = grab(r'"shortDescription":"(.*?)","isCrawlable') or grab(r'"attributedDescription":\{"content":"(.*?)","commandRuns')
    try: desc = desc.encode().decode("unicode_escape").encode("latin-1").decode("utf-8")
    except Exception: pass
    secs = int(grab(r'"lengthSeconds":"(\d+)"', "0"))
    pub = grab(r'"publishDate":"([^"]+)"')
    views = grab(r'"viewCount":"(\d+)"')
    text = (f"TITLE: {meta.get('title','')}\nCHANNEL: {meta.get('author_name','')} ({meta.get('author_url','')})\n"
            f"PUBLISHED: {pub}\nLENGTH: {secs//60} min\nVIEWS: {views}\n\nDESCRIPTION:\n{desc}")
    save(f"yt-{vid}", url, r.status_code, text)
    print(json.dumps({"id": vid, "title": meta.get("title"), "channel": meta.get("author_name"), "minutes": secs//60, "status": r.status_code}))

def ytsearch(query):
    # sp=CAISBAgDEAE= : sort by upload date, uploaded this week
    url = f"https://www.youtube.com/results?search_query={requests.utils.quote(query)}&sp=CAISBAgDEAE%253D"
    r = requests.get(url, headers=YT_HEADERS, timeout=30)
    out = []
    def walk(o):
        if isinstance(o, dict):
            if "videoRenderer" in o:
                v = o["videoRenderer"]
                out.append({"id": v.get("videoId"), "title": v["title"]["runs"][0]["text"],
                            "channel": v.get("ownerText", {}).get("runs", [{}])[0].get("text", ""),
                            "published": v.get("publishedTimeText", {}).get("simpleText", ""),
                            "length": v.get("lengthText", {}).get("simpleText", ""),
                            "views": v.get("viewCountText", {}).get("simpleText", "")})
            for x in o.values(): walk(x)
        elif isinstance(o, list):
            for x in o: walk(x)
    walk(_yt_json(r.text))
    slug = re.sub(r"[^a-z0-9]+", "-", query.lower()).strip("-")[:40]
    lines = [f"{v['id']} | {v['title']} | {v['channel']} | {v['published']} | {v['length']} | {v['views']} | https://www.youtube.com/watch?v={v['id']}" for v in out[:25]]
    save(f"ytsearch-{slug}", url, r.status_code, "\n".join(lines))
    print(json.dumps({"query": query, "results": len(out), "file": f"{OUT}/ytsearch-{slug}.txt"}))

def thumb(vid):
    import base64
    for q in ("hqdefault", "mqdefault"):
        r = requests.get(f"https://i.ytimg.com/vi/{vid}/{q}.jpg", headers=YT_HEADERS, timeout=20)
        if r.status_code == 200 and len(r.content) > 1000:
            uri = "data:image/jpeg;base64," + base64.b64encode(r.content).decode()
            os.makedirs(OUT, exist_ok=True)
            open(f"{OUT}/yt-{vid}.thumb", "w").write(uri)
            print(json.dumps({"id": vid, "bytes": len(r.content), "file": f"{OUT}/yt-{vid}.thumb"}))
            return
    print(json.dumps({"id": vid, "error": "no thumbnail"}))

if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "tier1"
    if cmd == "tier1": tier1()
    elif cmd == "page": page(sys.argv[2], sys.argv[3])
    elif cmd == "converge": converge(sys.argv[2])
    elif cmd == "youtube": youtube()
    elif cmd == "video": video(sys.argv[2])
    elif cmd == "ytsearch": ytsearch(sys.argv[2])
    elif cmd == "thumb": thumb(sys.argv[2])
    else: print(__doc__)
