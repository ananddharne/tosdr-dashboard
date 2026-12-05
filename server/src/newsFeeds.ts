// Recent breach and hack news from security news sites' public RSS feeds,
// served at GET /news. The app matches stories to the apps you follow by
// name; this module only collects them.
//
// Feeds list only their newest few stories, so the server pages back through
// DataBreaches.net (about a month) once per process, refreshes every feed's
// first page hourly, and keeps every story it has seen (in memory: a restart
// starts over). We pass on only headline, source, date and link, never
// article text.

const UA = 'Mozilla/5.0 (compatible; ToSDR-Dashboard-News/0.1)';
const TIMEOUT_MS = 15_000;
const REFRESH_MS = 60 * 60 * 1000;
const KEEP_DAYS = 120;
const MAX_ITEMS = 3000;

interface Feed {
  source: string;
  url: string;
  /** Pages to read back through once per process (WordPress ?paged=N). */
  backfillPages: number;
}

const FEEDS: Feed[] = [
  { source: 'DataBreaches.net', url: 'https://databreaches.net/feed/', backfillPages: 25 },
  { source: 'The Record', url: 'https://therecord.media/feed', backfillPages: 1 },
  { source: 'KrebsOnSecurity', url: 'https://krebsonsecurity.com/feed/', backfillPages: 1 },
];

export const NEWS_SOURCES = FEEDS.map((f) => f.source);

export interface NewsItem {
  title: string;
  link: string;
  source: string;
  /** ISO timestamp. */
  published: string;
}

const items = new Map<string, NewsItem>();
let lastRefresh = 0;
let refreshing: Promise<void> | null = null;
let backfilled = false;

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

function parseFeed(xml: string, source: string): NewsItem[] {
  const out: NewsItem[] = [];
  for (const [, body] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/g)) {
    const title = /<title>([\s\S]*?)<\/title>/.exec(body)?.[1];
    const link = /<link>([\s\S]*?)<\/link>/.exec(body)?.[1];
    const date = /<pubDate>([\s\S]*?)<\/pubDate>/.exec(body)?.[1];
    if (!title || !link || !date) {
      continue;
    }
    const published = new Date(decode(date));
    const url = decode(link);
    if (Number.isNaN(published.getTime()) || !/^https?:\/\//.test(url)) {
      continue;
    }
    out.push({ title: decode(title), link: url, source, published: published.toISOString() });
  }
  return out;
}

async function readPage(feed: Feed, page: number): Promise<number> {
  const url = page === 1 ? feed.url : `${feed.url}${feed.url.includes('?') ? '&' : '?'}paged=${page}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/xml, text/xml' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`${feed.source} page ${page}: HTTP ${res.status}`);
  }
  const found = parseFeed(await res.text(), feed.source);
  for (const item of found) {
    items.set(item.link, item);
  }
  return found.length;
}

function prune(): void {
  const cutoff = Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000;
  const sorted = [...items.values()].sort((a, b) => b.published.localeCompare(a.published));
  items.clear();
  for (const item of sorted.slice(0, MAX_ITEMS)) {
    if (Date.parse(item.published) >= cutoff) {
      items.set(item.link, item);
    }
  }
}

async function refresh(): Promise<void> {
  await Promise.all(
    FEEDS.map((feed) =>
      readPage(feed, 1).catch((err: unknown) => console.warn(`News: ${err instanceof Error ? err.message : String(err)}`)),
    ),
  );
  lastRefresh = Date.now();
  prune();
  if (!backfilled) {
    backfilled = true;
    // Page back gently in the background: one request at a time.
    void (async () => {
      for (const feed of FEEDS) {
        for (let page = 2; page <= feed.backfillPages; page++) {
          try {
            if ((await readPage(feed, page)) === 0) {
              break;
            }
          } catch (err) {
            console.warn(`News: ${err instanceof Error ? err.message : String(err)}`);
            break;
          }
          await new Promise((r) => setTimeout(r, 500));
        }
      }
      prune();
      console.log(`News: ${items.size} stories after backfill`);
    })();
  }
}

/** All collected stories, newest first. Refreshes when an hour old. */
export async function getNews(): Promise<{ items: NewsItem[]; updatedAt: string | null; sources: string[] }> {
  if (Date.now() - lastRefresh > REFRESH_MS) {
    refreshing ??= refresh().finally(() => {
      refreshing = null;
    });
    // On a cold start wait for the first page of each feed; otherwise serve
    // what we have and refresh behind it.
    if (items.size === 0) {
      await refreshing;
    }
  }
  return {
    items: [...items.values()].sort((a, b) => b.published.localeCompare(a.published)),
    updatedAt: lastRefresh ? new Date(lastRefresh).toISOString() : null,
    sources: NEWS_SOURCES,
  };
}
