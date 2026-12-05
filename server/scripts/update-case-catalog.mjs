// Refreshes src/data/tosdr-cases.json, the copy of ToS;DR's case catalog the
// grader uses. Run it when ToS;DR adds or changes cases:
//   node scripts/update-case-catalog.mjs
// Pages are fetched one at a time with backoff, because api.tosdr.org
// answers parallel requests with 429.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const API = 'https://api.tosdr.org/case/v2';
const OUT = fileURLToPath(new URL('../src/data/tosdr-cases.json', import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchPage(page) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const res = await fetch(`${API}?page=${page}`, { signal: AbortSignal.timeout(20_000) });
    if (res.ok) {
      return res.json();
    }
    if (res.status !== 429 && res.status < 500) {
      throw new Error(`page ${page}: HTTP ${res.status}`);
    }
    const wait = 2000 * 2 ** attempt;
    console.log(`page ${page}: HTTP ${res.status}, retrying in ${wait / 1000}s`);
    await sleep(wait);
  }
  throw new Error(`page ${page}: gave up after retries`);
}

const cases = [];
let lastPage = 1;
for (let page = 1; page <= lastPage; page += 1) {
  const data = await fetchPage(page);
  lastPage = data.parameters?._page?.end ?? page;
  for (const c of data.parameters?.cases ?? []) {
    if (typeof c.id === 'number' && c.title) {
      cases.push({
        id: c.id,
        title: c.title,
        description: (c.description ?? '').replace(/\s+/g, ' ').trim().slice(0, 240),
        classification: c.classification,
      });
    }
  }
  console.log(`page ${page}/${lastPage}: ${cases.length} cases so far`);
  await sleep(1500);
}
cases.sort((a, b) => a.id - b.id);
writeFileSync(OUT, JSON.stringify({ fetchedAt: new Date().toISOString().slice(0, 10), cases }, null, 1) + '\n');
console.log(`Wrote ${cases.length} cases to ${OUT}`);
