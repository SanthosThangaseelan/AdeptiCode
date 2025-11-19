import requests, time
from typing import List, Dict

# Free JSON providers (no API keys):
# - Piped (YouTube front-end) for videos
# - Dev.to API for articles
# - MDN quicksearch (fallback via DuckDuckGo instant answer api)
PIPED = "https://piped.video/api/search"
DEVTO = "https://dev.to/api/articles"
DDG_INSTANT = "https://api.duckduckgo.com/"

def fetch_youtube_videos(topic: str, max_items: int = 3) -> List[Dict]:
    try:
        r = requests.get(PIPED, params={"q": topic, "region":"IN"}, timeout=12)
        r.raise_for_status()
        data = r.json()[:max_items]
        out = []
        for v in data:
            if v.get("type") != "video": 
                continue
            out.append({
                "title": v.get("title"),
                "url": f"https://www.youtube.com/watch?v={v.get('url').split('=')[-1]}" if "url" in v else None,
                "channel": v.get("uploaderName"),
                "duration": v.get("duration"),
            })
        return out[:max_items]
    except Exception:
        return []

def fetch_devto_articles(topic: str, max_items: int = 3) -> List[Dict]:
    try:
        r = requests.get(DEVTO, params={"per_page": max_items, "tag": topic.lower().split()[0]}, timeout=12)
        r.raise_for_status()
        data = r.json()
        return [{
            "title": a.get("title"),
            "url": a.get("url"),
            "source": "dev.to"
        } for a in data[:max_items]]
    except Exception:
        return []

def fetch_mdn(topic: str, max_items: int = 2) -> List[Dict]:
    # Use DuckDuckGo instant answer to find MDN pages for the topic
    try:
        q = f"{topic} site:developer.mozilla.org"
        r = requests.get(DDG_INSTANT, params={"q": q, "format": "json", "no_redirect": 1, "no_html": 1}, timeout=10)
        r.raise_for_status()
        data = r.json()
        out = []
        # RelatedTopics list sometimes contains MDN entries
        for item in data.get("RelatedTopics", [])[:max_items]:
            if "FirstURL" in item and "Text" in item:
                out.append({"title": item["Text"], "url": item["FirstURL"], "source": "MDN"})
        return out[:max_items]
    except Exception:
        return []

def fetch_resources_bundle(topic: str, max_videos=3, max_articles=3) -> Dict:
    videos = fetch_youtube_videos(topic, max_videos)
    articles = fetch_devto_articles(topic, max_articles)
    mdn = fetch_mdn(topic, 2)
    # De-dup
    seen = set()
    def dedup(items):
        out = []
        for it in items:
            key = it.get("url")
            if not key or key in seen: 
                continue
            seen.add(key)
            out.append(it)
        return out

    return {
        "videos": dedup(videos),
        "articles": dedup(articles + mdn)
    }
