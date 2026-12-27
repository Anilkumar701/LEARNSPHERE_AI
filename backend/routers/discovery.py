"""Free course catalog built from W3Schools, GeeksforGeeks, and Coursera.

The catalog is scraped live (server-side) and cached, so the hosted frontend
never talks to a third-party origin directly — no API keys, no CORS problems.
Each track and chapter is paired with a real YouTube video found by scraping
YouTube's own search results page.
"""

from __future__ import annotations

import asyncio
import html
import json
import re
import time
from datetime import datetime, timezone
from html.parser import HTMLParser

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel

from auth import get_current_user
from models import User

router = APIRouter(tags=["discovery"])

W3SCHOOLS = "https://www.w3schools.com"
GFG_TUTORIAL = (
    "https://www.geeksforgeeks.org/machine-learning/"
    "ai-ml-and-data-science-tutorial-learn-ai-ml-and-data-science/"
)
COURSERA_ROADMAPS = "https://www.coursera.org/resources/category/learning-roadmaps"
COURSERA_MAX_PAGES = 4
COURSERA_MAX_TRACKS = 24
BROWSER_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
)
CATALOG_TTL = 1800  # 30 minutes

# Popular W3Schools tutorials: (slug, title, category, level, description)
W3_TRACKS: list[tuple[str, str, str, str, str]] = [
    ("html", "HTML", "Web Development", "Beginner", "Build the structure of web pages with elements, attributes, forms, and semantic HTML5 markup."),
    ("css", "CSS", "Web Development", "Beginner", "Style pages with selectors, the box model, flexbox, grid, transitions, and responsive design."),
    ("js", "JavaScript", "Web Development", "Beginner", "Add interactivity to the web with variables, functions, the DOM, events, and arrays."),
    ("python", "Python", "Programming", "Beginner", "A complete, beginner-friendly introduction to the Python programming language."),
    ("sql", "SQL", "Data", "Beginner", "Query and manage relational databases: SELECT, JOIN, GROUP BY, and more."),
    ("java", "Java", "Programming", "Intermediate", "Object-oriented programming with classes, inheritance, and collections in Java."),
    ("cpp", "C++", "Programming", "Intermediate", "C++ fundamentals: syntax, functions, classes, and the standard library."),
    ("c", "C", "Programming", "Intermediate", "Learn C, the foundational systems programming language behind modern software."),
    ("csharp", "C#", "Programming", "Intermediate", "Build applications with C# and the .NET ecosystem."),
    ("php", "PHP", "Web Development", "Intermediate", "Server-side scripting with PHP for dynamic web applications."),
    ("react", "React", "Web Development", "Intermediate", "Build modern user interfaces with React components, props, and state."),
    ("nodejs", "Node.js", "Web Development", "Intermediate", "Server-side JavaScript with Node.js modules, the file system, and HTTP."),
    ("mysql", "MySQL", "Data", "Intermediate", "Work with the MySQL relational database: tables, keys, and queries."),
    ("r", "R", "Data", "Intermediate", "Statistical computing and data analysis with the R language."),
    ("datascience", "Data Science", "Data", "Beginner", "An introduction to the data science workflow, tools, and concepts."),
    ("ai", "Artificial Intelligence", "AI & ML", "Beginner", "Core concepts and vocabulary behind artificial intelligence."),
    ("git", "Git", "Tools", "Beginner", "Version control with Git: commits, branches, merging, and remotes."),
    ("typescript", "TypeScript", "Programming", "Intermediate", "Add static types to JavaScript with TypeScript."),
    ("xml", "XML", "Data", "Beginner", "Structured data with XML, namespaces, and schema basics."),
    ("jquery", "jQuery", "Web Development", "Beginner", "Simplify DOM scripting and events with the jQuery library."),
    ("bootstrap", "Bootstrap", "Web Development", "Beginner", "Rapid, responsive layouts with the Bootstrap CSS framework."),
    ("sass", "SASS", "Web Development", "Intermediate", "Write maintainable CSS with the SASS preprocessor."),
    ("angular", "Angular", "Web Development", "Advanced", "Build single-page applications with the Angular framework."),
    ("sqlite", "SQLite", "Data", "Beginner", "Use the lightweight, embedded SQLite database."),
]

_GFG_LINK_RE = re.compile(
    r'href="(https://www\.geeksforgeeks\.org/[a-z0-9\-/]+/)"[^>]*>([^<]{4,90})</a>',
    re.I,
)
_HEADING_RE = re.compile(r'<h[23][^>]*\bid="([a-z0-9_\-]+)"[^>]*>(.*?)</h[23]>', re.I | re.S)
_COURSERA_CARD_RE = re.compile(
    r'<a[^>]+href="(/resources/[a-z0-9\-]*learning-roadmap[a-z0-9\-]*)"[^>]*>(.*?)</a>',
    re.I | re.S,
)
_COURSERA_TITLE_RE = re.compile(r"<h2[^>]*>(.*?)</h2>", re.I | re.S)
_COURSERA_IMG_RE = re.compile(r'<img[^>]+src="([^"]+)"', re.I)
_COURSERA_P_RE = re.compile(r"<p[^>]*>(.*?)</p>", re.I | re.S)
_TAG_RE = re.compile(r"<[^>]+>")
_WS_RE = re.compile(r"\s+")

GFG_KEYWORDS: list[tuple[str, str]] = [
    ("python", "Programming"),
    ("data-science", "Data Science"),
    ("statistics", "Data Science"),
    ("pandas", "Data Science"),
    ("numpy", "Data Science"),
    ("data-analysis", "Data Science"),
    ("machine-learning", "AI & ML"),
    ("deep-learning", "AI & ML"),
    ("neural", "AI & ML"),
    ("artificial-intelligence", "AI & ML"),
    ("natural-language", "AI & ML"),
    ("computer-vision", "AI & ML"),
    ("nlp", "AI & ML"),
    ("reinforcement", "AI & ML"),
]

COURSERA_KEYWORDS: list[tuple[str, str]] = [
    ("artificial-intelligence", "AI & ML"),
    ("ai-learning", "AI & ML"),
    ("machine-learning", "AI & ML"),
    ("natural-language", "AI & ML"),
    ("mlops", "AI & ML"),
    ("data-science", "Data Science"),
    ("power-bi", "Data"),
    ("python", "Programming"),
    ("git", "Tools"),
    ("linux", "Tools"),
    ("aws", "Cloud"),
    ("ux", "Design"),
    ("graphic-design", "Design"),
    ("blender", "Design"),
    ("blockchain", "Blockchain"),
    ("robotics", "Robotics"),
    ("product-management", "Product"),
]

_catalog_cache: dict[str, object] = {"tracks": [], "fetched_at": 0.0}
_catalog_lock = asyncio.Lock()
_video_cache: dict[str, dict] = {}
_video_lock = asyncio.Lock()
_material_cache: dict[str, MaterialOut] = {}
_material_lock = asyncio.Lock()
_youtube_sem = asyncio.Semaphore(5)
_scrape_sem = asyncio.Semaphore(8)


class VideoOut(BaseModel):
    video_id: str
    title: str
    channel: str | None = None
    url: str
    embed_url: str
    thumbnail: str


class ChapterOut(BaseModel):
    id: str
    title: str
    url: str
    video: VideoOut | None = None


class TrackOut(BaseModel):
    id: str
    title: str
    provider: str
    category: str
    level: str
    description: str
    url: str
    chapter_count: int
    video: VideoOut | None = None
    chapters: list[ChapterOut] = []


class CatalogOut(BaseModel):
    fetched_at: datetime
    count: int
    providers: list[str]
    categories: list[str]
    tracks: list[TrackOut]


def _clean(raw: str) -> str:
    return html.unescape(_WS_RE.sub(" ", _TAG_RE.sub(" ", raw or "")).strip())


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug[:80] or "topic"


async def _get(client: httpx.AsyncClient, url: str) -> str | None:
    async with _scrape_sem:
        try:
            response = await client.get(url, headers={"User-Agent": BROWSER_UA})
        except httpx.HTTPError:
            return None
    if response.status_code != 200:
        return None
    return response.text


# --------------------------------------------------------------------------- #
# Study material (readable lesson text extracted from each chapter page)
# --------------------------------------------------------------------------- #

MATERIAL_ALLOWED_HOSTS = ("w3schools.com", "geeksforgeeks.org", "coursera.org")
MATERIAL_MAX_BLOCKS = 140
MATERIAL_MAX_CHARS = 24000
_MATERIAL_SKIP_TAGS = {
    "script", "style", "nav", "header", "footer", "aside", "form",
    "noscript", "svg", "iframe", "button", "select", "option", "template",
}
_MATERIAL_VOID_TAGS = {
    "br", "img", "input", "meta", "link", "hr", "source", "track",
    "wbr", "col", "area", "base", "embed", "param",
}
_TITLE_RE = re.compile(r"<title[^>]*>(.*?)</title>", re.I | re.S)


class MaterialBlock(BaseModel):
    type: str
    text: str
    level: int | None = None


class MaterialOut(BaseModel):
    url: str
    title: str
    provider: str | None = None
    blocks: list[MaterialBlock] = []


def _is_main(attrs: list[tuple[str, str | None]], tag: str) -> bool:
    if tag in ("main", "article"):
        return True
    for key, value in attrs:
        if key == "id" and value and value.lower() in ("main", "content", "maincontent", "main-content"):
            return True
    return False


class _MaterialParser(HTMLParser):
    """Collect headings, paragraphs, list items, and code blocks in document order.

    Structural regions (script/style/nav/header/footer/aside/form/...) are skipped,
    and content found inside a main/article container is preferred over the whole
    page when enough of it exists.
    """

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.blocks: list[MaterialBlock] = []
        self.main_blocks: list[MaterialBlock] = []
        self._stack: list[tuple[str, bool, bool]] = []
        self._skip = 0
        self._main = 0
        self._capture: dict | None = None
        self._in_pre = False

    def handle_starttag(self, tag: str, attrs) -> None:
        tag = tag.lower()
        if tag in _MATERIAL_VOID_TAGS:
            if tag == "br" and self._capture is not None:
                self._capture["parts"].append("\n" if self._in_pre else " ")
            return
        inc_skip = tag in _MATERIAL_SKIP_TAGS
        inc_main = (not inc_skip) and _is_main(attrs, tag)
        self._stack.append((tag, inc_skip, inc_main))
        if inc_skip:
            self._skip += 1
            return
        if inc_main:
            self._main += 1
        if self._skip:
            return
        if tag == "pre":
            self._flush()
            self._capture = {"type": "code", "level": None, "parts": []}
            self._in_pre = True
        elif tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            self._flush()
            self._capture = {"type": "heading", "level": int(tag[1]), "parts": []}
        elif tag == "p":
            self._flush()
            self._capture = {"type": "paragraph", "level": None, "parts": []}
        elif tag == "li":
            self._flush()
            self._capture = {"type": "list", "level": None, "parts": []}

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag in _MATERIAL_VOID_TAGS:
            return
        while self._stack:
            pop_tag, inc_skip, inc_main = self._stack.pop()
            if inc_skip:
                self._skip = max(0, self._skip - 1)
            if inc_main:
                self._main = max(0, self._main - 1)
            if pop_tag == tag:
                break
        if tag == "pre":
            self._flush()
            self._in_pre = False
        elif tag in ("h1", "h2", "h3", "h4", "h5", "h6", "p", "li"):
            self._flush()

    def handle_data(self, data: str) -> None:
        if self._skip or self._capture is None:
            return
        self._capture["parts"].append(data)

    def finish(self) -> list[MaterialBlock]:
        self._flush()
        blocks = self.main_blocks if len(self.main_blocks) >= 6 else self.blocks
        # Site menus are often rendered as bare <li> items before the article body,
        # so drop leading list blocks that precede the first heading/paragraph.
        start = 0
        while start < len(blocks) and blocks[start].type == "list":
            start += 1
        return blocks[start:]

    def _flush(self) -> None:
        capture = self._capture
        self._capture = None
        if not capture:
            return
        raw = "".join(capture["parts"])
        if capture["type"] == "code":
            text = "\n".join(line.rstrip() for line in raw.splitlines()).strip()
        else:
            text = _WS_RE.sub(" ", raw).strip()
        if not text:
            return
        if capture["type"] == "paragraph" and len(text.split()) < 3:
            return
        if capture["type"] == "list" and len(text) < 3:
            return
        if self.blocks and self.blocks[-1].text == text:
            return
        block = MaterialBlock(type=capture["type"], text=text[:4000], level=capture["level"])
        self.blocks.append(block)
        if self._main:
            self.main_blocks.append(block)


def _material_provider(url: str) -> str | None:
    host = (httpx.URL(url).host or "").lower()
    if "w3schools" in host:
        return "W3Schools"
    if "geeksforgeeks" in host:
        return "GeeksforGeeks"
    if "coursera" in host:
        return "Coursera"
    return None


def _material_host_ok(url: str) -> bool:
    try:
        host = (httpx.URL(url).host or "").lower()
    except (httpx.InvalidURL, ValueError):
        return False
    return any(host == allowed or host.endswith("." + allowed) for allowed in MATERIAL_ALLOWED_HOSTS)


def _extract_material(page: str, url: str, title: str) -> MaterialOut:
    parser = _MaterialParser()
    blocks: list[MaterialBlock] = []
    try:
        parser.feed(page)
        blocks = parser.finish()
    except Exception:
        blocks = parser.blocks
    trimmed: list[MaterialBlock] = []
    total = 0
    for block in blocks:
        if len(trimmed) >= MATERIAL_MAX_BLOCKS:
            break
        total += len(block.text)
        if total > MATERIAL_MAX_CHARS and trimmed:
            break
        trimmed.append(block)
    page_title = ""
    match = _TITLE_RE.search(page)
    if match:
        page_title = _clean(match.group(1))
    return MaterialOut(
        url=url,
        title=(title or page_title).strip()[:200],
        provider=_material_provider(url),
        blocks=trimmed,
    )


async def _fetch_material(url: str, title: str) -> MaterialOut:
    if not _material_host_ok(url):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unsupported source for study material")
    key = url.split("#")[0].strip()
    cached = _material_cache.get(key)
    if cached is not None:
        return cached
    async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
        page = await _get(client, url)
    material = _extract_material(page, url, title) if page else MaterialOut(
        url=url, title=title, provider=_material_provider(url), blocks=[]
    )
    async with _material_lock:
        _material_cache[key] = material
    return material


# --------------------------------------------------------------------------- #
# YouTube (key-free scrape of the public search results page)
# --------------------------------------------------------------------------- #

def _walk_video_renderers(node: object, out: list[dict]) -> None:
    if isinstance(node, dict):
        renderer = node.get("videoRenderer")
        if isinstance(renderer, dict):
            video_id = renderer.get("videoId")
            if isinstance(video_id, str) and len(video_id) == 11:
                title = ""
                title_node = renderer.get("title") or {}
                runs = title_node.get("runs") if isinstance(title_node, dict) else None
                if isinstance(runs, list) and runs:
                    title = str(runs[0].get("text") or "")
                elif isinstance(title_node, dict) and title_node.get("simpleText"):
                    title = str(title_node.get("simpleText"))
                channel = ""
                owner = renderer.get("ownerText") or {}
                owner_runs = owner.get("runs") if isinstance(owner, dict) else None
                if isinstance(owner_runs, list) and owner_runs:
                    channel = str(owner_runs[0].get("text") or "")
                out.append({"video_id": video_id, "title": title, "channel": channel})
        for value in node.values():
            _walk_video_renderers(value, out)
    elif isinstance(node, list):
        for item in node:
            _walk_video_renderers(item, out)


def _extract_videos(page: str) -> list[dict]:
    results: list[dict] = []
    match = re.search(r"ytInitialData\s*=\s*(\{.*?\});\s*</script>", page, re.S)
    if match:
        try:
            _walk_video_renderers(json.loads(match.group(1)), results)
        except json.JSONDecodeError:
            results = []
    if not results:
        for video_id in re.findall(r'"videoId":"([A-Za-z0-9_\-]{11})"', page):
            results.append({"video_id": video_id, "title": "", "channel": ""})
            if len(results) >= 5:
                break
    return results


def _to_video(item: dict) -> VideoOut:
    video_id = item["video_id"]
    return VideoOut(
        video_id=video_id,
        title=item.get("title") or "YouTube video",
        channel=item.get("channel") or None,
        url=f"https://www.youtube.com/watch?v={video_id}",
        embed_url=f"https://www.youtube.com/embed/{video_id}",
        thumbnail=f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg",
    )


async def _youtube_video(query: str) -> VideoOut | None:
    key = query.strip().lower()
    if not key:
        return None
    cached = _video_cache.get(key)
    if cached is not None:
        return VideoOut(**cached) if cached else None

    async with _youtube_sem:
        page = None
        try:
            async with httpx.AsyncClient(timeout=12.0, follow_redirects=True) as client:
                response = await client.get(
                    "https://www.youtube.com/results",
                    params={"search_query": query},
                    headers={"User-Agent": BROWSER_UA, "Accept-Language": "en-US,en;q=0.9"},
                )
                if response.status_code == 200:
                    page = response.text
        except httpx.HTTPError:
            page = None

    video: VideoOut | None = None
    if page:
        for item in _extract_videos(page):
            if len(item.get("title") or "") >= 6:
                video = _to_video(item)
                break
        if video is None:
            for item in _extract_videos(page):
                video = _to_video(item)
                break

    # Cache negatives too so a dead query is not retried on every request.
    async with _video_lock:
        _video_cache[key] = video.model_dump() if video else {}
    return video


# --------------------------------------------------------------------------- #
# W3Schools + GeeksforGeeks scraping
# --------------------------------------------------------------------------- #

async def _w3_chapters(client: httpx.AsyncClient, slug: str, title: str) -> list[ChapterOut]:
    page = await _get(client, f"{W3SCHOOLS}/{slug}/default.asp")
    chapters: list[ChapterOut] = []
    if page:
        pattern = re.compile(
            r'href="(' + re.escape(slug) + r'_[a-z0-9_]+\.asp)"[^>]*>\s*([^<]{2,80}?)\s*</a>',
            re.I,
        )
        seen: set[str] = set()
        for filename, label in pattern.findall(page):
            filename = filename.lower()
            if filename in seen or filename == f"{slug}_default.asp":
                continue
            seen.add(filename)
            chapters.append(
                ChapterOut(
                    id=filename.removesuffix(".asp"),
                    title=_clean(label),
                    url=f"{W3SCHOOLS}/{filename}",
                )
            )
            if len(chapters) >= 40:
                break
    if not chapters:
        chapters = [ChapterOut(id=slug, title=f"{title} — full tutorial", url=f"{W3SCHOOLS}/{slug}/default.asp")]
    return chapters


def _gfg_category(url: str) -> str:
    lowered = url.lower()
    for keyword, category in GFG_KEYWORDS:
        if keyword in lowered:
            return category
    return "AI & ML"


async def _gfg_chapters(client: httpx.AsyncClient, url: str, title: str) -> list[ChapterOut]:
    page = await _get(client, url)
    chapters: list[ChapterOut] = []
    if page:
        seen: set[str] = set()
        for anchor, label in _HEADING_RE.findall(page):
            anchor = anchor.lower()
            clean = _clean(label)
            if anchor in seen or len(clean) < 4:
                continue
            seen.add(anchor)
            chapters.append(ChapterOut(id=anchor, title=clean, url=f"{url}#{anchor}"))
            if len(chapters) >= 30:
                break
    if not chapters:
        chapters = [ChapterOut(id=_slugify(title), title=f"{title} — full guide", url=url)]
    return chapters


async def _build_w3schools(client: httpx.AsyncClient) -> list[TrackOut]:
    async def build(entry: tuple[str, str, str, str, str]) -> TrackOut:
        slug, title, category, level, description = entry
        chapters = await _w3_chapters(client, slug, title)
        return TrackOut(
            id=f"w3-{slug}",
            title=title,
            provider="W3Schools",
            category=category,
            level=level,
            description=description,
            url=f"{W3SCHOOLS}/{slug}/default.asp",
            chapter_count=len(chapters),
            chapters=chapters,
        )

    return list(await asyncio.gather(*(build(entry) for entry in W3_TRACKS)))


async def _build_gfg(client: httpx.AsyncClient) -> list[TrackOut]:
    page = await _get(client, GFG_TUTORIAL)
    if not page:
        return []
    entries: list[tuple[str, str]] = []
    seen: set[str] = set()
    for url, label in _GFG_LINK_RE.findall(page):
        url = url.split("#")[0].rstrip("/") + "/"
        label = _clean(label)
        if url.rstrip("/") == GFG_TUTORIAL.rstrip("/") or url in seen or len(label) < 5:
            continue
        seen.add(url)
        entries.append((url, label))
        if len(entries) >= 16:
            break

    async def build(entry: tuple[str, str]) -> TrackOut:
        url, label = entry
        chapters = await _gfg_chapters(client, url, label)
        return TrackOut(
            id=f"gfg-{_slugify(label)}",
            title=label,
            provider="GeeksforGeeks",
            category=_gfg_category(url),
            level="Beginner",
            description=f"{label} — a GeeksforGeeks tutorial in the AI, ML & Data Science learning path.",
            url=url,
            chapter_count=len(chapters),
            chapters=chapters,
        )

    return list(await asyncio.gather(*(build(entry) for entry in entries)))


def _coursera_category(value: str) -> str:
    lowered = value.lower()
    for keyword, category in COURSERA_KEYWORDS:
        if keyword in lowered:
            return category
    return "Career"


def _coursera_card(inner: str) -> tuple[str, str]:
    title_match = _COURSERA_TITLE_RE.search(inner)
    title = _clean(title_match.group(1)) if title_match else ""
    description = ""
    if title_match:
        rest = inner[title_match.end() :]
        para_match = _COURSERA_P_RE.search(rest)
        if para_match:
            description = _clean(para_match.group(1))
    return title, description


async def _coursera_entries(client: httpx.AsyncClient) -> list[tuple[str, str, str]]:
    seen: set[str] = set()
    entries: list[tuple[str, str, str]] = []
    for page_no in range(1, COURSERA_MAX_PAGES + 1):
        url = COURSERA_ROADMAPS if page_no == 1 else f"{COURSERA_ROADMAPS}?page={page_no}"
        page = await _get(client, url)
        if not page:
            continue
        for href, inner in _COURSERA_CARD_RE.findall(page):
            href = "https://www.coursera.org" + href.split("?")[0].split("#")[0]
            if href in seen:
                continue
            title, description = _coursera_card(inner)
            if len(title) < 5:
                continue
            seen.add(href)
            entries.append((href, title, description))
            if len(entries) >= COURSERA_MAX_TRACKS:
                return entries
    return entries


async def _build_coursera(client: httpx.AsyncClient) -> list[TrackOut]:
    entries = await _coursera_entries(client)
    if not entries:
        return []

    async def build(entry: tuple[str, str, str]) -> TrackOut:
        url, title, description = entry
        chapters = await _gfg_chapters(client, url, title)
        slug = url.rstrip("/").rsplit("/", 1)[-1]
        return TrackOut(
            id=f"coursera-{slug}",
            title=title,
            provider="Coursera",
            category=_coursera_category(f"{slug} {title}"),
            level="Beginner",
            description=description
            or f"{title} — a free Coursera learning roadmap that takes you from beginner to expert.",
            url=url,
            chapter_count=len(chapters),
            chapters=chapters,
        )

    return list(await asyncio.gather(*(build(entry) for entry in entries)))


async def _load_catalog() -> tuple[list[TrackOut], datetime]:
    now = time.time()
    cached = _catalog_cache["tracks"]
    if cached and now - float(_catalog_cache["fetched_at"]) < CATALOG_TTL:
        return cached, datetime.fromtimestamp(float(_catalog_cache["fetched_at"]), tz=timezone.utc)

    async with _catalog_lock:
        if _catalog_cache["tracks"] and now - float(_catalog_cache["fetched_at"]) < CATALOG_TTL:
            return _catalog_cache["tracks"], datetime.fromtimestamp(
                float(_catalog_cache["fetched_at"]), tz=timezone.utc
            )
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            w3_tracks, gfg_tracks, coursera_tracks = await asyncio.gather(
                _build_w3schools(client),
                _build_gfg(client),
                _build_coursera(client),
            )
        tracks = [*w3_tracks, *gfg_tracks, *coursera_tracks]
        if not tracks:
            if _catalog_cache["tracks"]:
                return _catalog_cache["tracks"], datetime.fromtimestamp(
                    float(_catalog_cache["fetched_at"]), tz=timezone.utc
                )
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="The course catalog is unreachable right now. Please try again shortly.",
            )
        _catalog_cache["tracks"] = tracks
        _catalog_cache["fetched_at"] = now
        return tracks, datetime.fromtimestamp(now, tz=timezone.utc)


def _strip_chapters(track: TrackOut) -> TrackOut:
    return track.model_copy(update={"chapters": []})


@router.get("/discovery/catalog", response_model=CatalogOut)
async def catalog(
    q: str | None = Query(default=None, max_length=120),
    category: str | None = Query(default=None, max_length=120),
    provider: str | None = Query(default=None, max_length=60),
    _user: User = Depends(get_current_user),
) -> CatalogOut:
    all_tracks, fetched_at = await _load_catalog()
    tracks = all_tracks
    if q:
        needle = q.strip().lower()
        tracks = [
            track
            for track in tracks
            if needle in track.title.lower() or needle in track.description.lower()
        ]
    if category and category.lower() != "all":
        wanted = category.strip().lower()
        tracks = [track for track in tracks if track.category.lower() == wanted]
    if provider:
        wanted = provider.strip().lower()
        tracks = [track for track in tracks if track.provider.lower() == wanted]

    return CatalogOut(
        fetched_at=fetched_at,
        count=len(tracks),
        providers=sorted({track.provider for track in all_tracks}),
        categories=sorted({track.category for track in all_tracks}),
        tracks=[_strip_chapters(track) for track in tracks],
    )


@router.get("/discovery/catalog/{track_id}", response_model=TrackOut)
async def track_detail(track_id: str, _user: User = Depends(get_current_user)) -> TrackOut:
    """Return a track with its chapters and the course-level YouTube video.

    Per-chapter videos are resolved on demand through ``/discovery/video`` so a
    single request never has to scrape dozens of YouTube pages at once.
    """
    tracks, _ = await _load_catalog()
    track = next((item for item in tracks if item.id == track_id), None)
    if track is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course track not found")

    video = track.video or await _youtube_video(f"{track.title} {track.provider} full course tutorial")
    return track.model_copy(update={"video": video})


@router.get("/discovery/video", response_model=VideoOut)
async def track_video(
    q: str = Query(min_length=2, max_length=160),
    _user: User = Depends(get_current_user),
) -> VideoOut:
    video = await _youtube_video(q)
    if video is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No video found for that topic")
    return video


@router.get("/discovery/material", response_model=MaterialOut)
async def chapter_material(
    url: str = Query(min_length=8, max_length=600),
    title: str = Query(default="", max_length=200),
    _user: User = Depends(get_current_user),
) -> MaterialOut:
    """Return the readable study material (lesson text) for a chapter page."""
    return await _fetch_material(url, title)
