import { backendUrl, isBackendConfigured } from '../services/backend';
import { brandOf, domainOf } from './breaches';

// Recent breach and hack headlines from security news sites, collected by
// our server (server/src/newsFeeds.ts, GET /news) and matched here to an app
// by name. A match means the headline names the app, not that the story is
// about the app's own data, so screens call these "in the news".

export interface NewsItem {
  title: string;
  link: string;
  source: string;
  /** ISO timestamp. */
  published: string;
}

export interface NewsFeed {
  items: NewsItem[];
  sources: string[];
}

const TIMEOUT_MS = 90_000; // the server may be waking up
const TTL_MS = 30 * 60 * 1000;

let cached: { at: number; feed: Promise<NewsFeed> } | null = null;

/** Every collected story, newest first. Rejects when the server can't be reached. */
export function fetchNews(): Promise<NewsFeed> {
  if (cached && Date.now() - cached.at < TTL_MS) {
    return cached.feed;
  }
  const feed = (async (): Promise<NewsFeed> => {
    if (!isBackendConfigured()) {
      throw new Error('No server configured');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${backendUrl()}/news`, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`News ${res.status}`);
      }
      const data = (await res.json()) as Partial<NewsFeed>;
      return { items: Array.isArray(data.items) ? data.items : [], sources: Array.isArray(data.sources) ? data.sources : [] };
    } finally {
      clearTimeout(timer);
    }
  })();
  cached = { at: Date.now(), feed };
  feed.catch(() => {
    cached = null;
  });
  return feed;
}

const norm = (s: string) => s.toLowerCase().replace(/[’‘`]/g, "'");
// Short names ("X", "Bolt") would match unrelated words.
const MIN_TERM = 4;

/** What to look for in headlines: the app's name(s) and its sites' brand names. */
export function newsTerms(name: string, urls: string[]): string[] {
  const terms = new Set<string>();
  // "X (Twitter)" -> "x", "twitter"; "Domino's" also as "dominos".
  for (const part of norm(name).split(/[()/|,]+/)) {
    const t = part.trim();
    if (t.length >= MIN_TERM) {
      terms.add(t);
      terms.add(t.replace(/'/g, ''));
    }
  }
  // Only the main site's brand: apps can list many extra addresses, and
  // some brands are ordinary words (Google lists about.google).
  const main = urls.map(domainOf).find((d): d is string => d !== null);
  const brand = main ? brandOf(main) : '';
  if (brand.length >= MIN_TERM) {
    terms.add(brand);
  }
  return [...terms];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Stories whose headline names one of `terms` as a whole word, newest first. */
export function newsFor(items: NewsItem[], terms: string[]): NewsItem[] {
  if (terms.length === 0) {
    return [];
  }
  const re = new RegExp(`(^|[^a-z0-9])(${terms.map(escape).join('|')})(?![a-z0-9])`);
  return items.filter((item) => re.test(norm(item.title)));
}
