# Known issues

Running list of open problems. Add new ones as they're found; when one is fixed, move it to
**Fixed** with the date and commit. Newest first within each section.

## Open

### Direct check
- **Unreachable sites get the "refused" message** (2026-11-22). A site that doesn't exist (DNS
  failure) is reported as "refused our server's requests". Tell "couldn't reach" apart from
  "refused" using the recorded failure reason.
- **Page finder misses some policies** (2026-11-22): Reddit (policy is on redditinc.com, other
  domains aren't followed), Spotify and Garmin (short hub pages that link to the real policy),
  LibraryThing (no policy found).
- **Grades are approximate** (2026-11-22). Usually within one letter of ToS;DR, rarely exact; the
  model finds more "good" cases than ToS;DR's volunteers record (DuckDuckGo: ours B, theirs C).
  Open decision: keep showing the letter, or show only the quoted cases.
- **Slow**: a new check takes 1–2 minutes, plus up to a minute if the Render server was asleep.

- **Intermittent "couldn't reach the server"** (2026-11-24). Render's free plan sleeps after ~15 idle
  minutes; logs show 8 cold starts in 2 days. A request that arrives while it wakes can fail. The
  app doesn't retry; it could ping `/health` and retry once the server is up.
- **Fallback quotes can carry the wrong topic** (2026-12-04). When grading fails, the keyword
  quotes are labelled by keyword match: on lifestance.com, a clause about "supervised training
  programs in mental health" was shown under "AI training".

### Data and state
- **News coverage is thin and approximate** (2026-12-04). "In the news" uses three security sites'
  RSS feeds (DataBreaches.net about a month back, The Record and Krebs only their latest stories),
  so most apps show none. A match only means the headline names the app (Google appears as the
  one reporting an attack, too). The story pool is in memory and is rebuilt on every server
  restart. Google News search gives far better coverage but isn't an official API.
- **First dashboard load can take ~25s with 10+ ToS;DR apps** (2026-12-04). ToS;DR allows about
  5 uncached requests per 10s, so rows fill in a few at a time. Fix: save each service's detail
  (trimmed to the fields used) in storage and show it at once, refreshing in the background.
- **Breach coverage is partial** (2026-11-24). Have I Been Pwned only lists breaches whose data
  leaked publicly (~1,050), so big disclosed breaches are missing (Equifax, Marriott, Capital One,
  T-Mobile, 23andMe). A second source from disclosures (state AG notices, HHS portal, news) would
  fill the gap.
- **Server cache is memory-only**: lost whenever Render restarts the server (free plan: after
  ~15 idle minutes), so repeat checks of the same site often cost again.
- **A page reload loses running checks**: the entry shows "Check didn't finish · tap to retry".
- **Saved apps live in one browser** (localStorage): nothing syncs across devices or people.

### UI
- **Possible right-edge cut-off on wide windows** (2026-11-22). In two user screenshots, "Remove
  from your apps" and "Try again" ran past the right edge. Not reproduced at 1400px (page width
  equals window, 16px margins both sides); both screenshots look cropped on the left too.

### Ops and cost
- **No spend cap** on the Gemini key yet. Set a budget in Google Cloud billing.
- **Server endpoints are public**: anyone can trigger paid checks; only a per-IP rate limit
  (10 checks/min) protects it. Add an access code before sharing the URL widely.
- **Rate limit can be bypassed** (2026-12-04). `clientIp` trusts the first `X-Forwarded-For`
  entry, which the caller writes; a new fake IP per request skips the limit. Use the
  rightmost entry (the one Render adds). There is also no global daily cap on graded checks.
- **`fresh: true` skips the shared cache** (2026-12-04): any caller can pay for a re-grade of
  the same site over and over. Allow it at most once per site per day, or require the access code.
- **No limit on concurrent headless Chrome checks** (2026-12-04). A few checks that need
  rendering at the same time can exhaust 512 MB; a crash also empties the memory cache.
  Queue rendering (1–2 at a time).
- **Cache keeps only 40 sites** (2026-12-04) and stores full policy text; with more users,
  results get evicted and paid for again. Store the rating plus trimmed pages, keep more entries.
- **Private-address check only covers literal IPs** (2026-12-04): a DNS name that resolves to
  a private or metadata address is still fetched, and headless Chrome has no check at all.
- **"Clause" design system page still has the old colours**; the app uses the muted Option B
  palette.

## Fixed
- 2026-12-04 (uncommitted): grades failed with "ToS;DR case catalog 429" (seen again on
  lifestance.com). The server refetched the catalog after every restart and api.tosdr.org
  rate-limited it. The catalog now ships with the server (`server/src/data/tosdr-cases.json`,
  refresh with `node server/scripts/update-case-catalog.mjs`); grading no longer calls ToS;DR.
- 2026-12-04 (uncommitted): after following an app on Add apps nothing happened, with no way
  to see it or get back. Result rows now open the app's details, and following shows an
  "Added … to your apps" bar with View and Done.
- 2026-12-04 `1b96c55`: dashboard rows stuck on "Loading…" and red-flag/exposure totals too
  low, mostly on phones. ToS;DR answers 429 after ~5 uncached requests per 10s; failed loads
  returned null and were never retried. The client now queues requests, pauses on 429 and
  retries, shares duplicate requests; rows that still fail say "pull to retry".
- 2026-11-22 `537f31b`: Flipkart's policies weren't found: its footer links are drawn by
  JavaScript, the standard guessed paths 404, and headless Chrome timed out on the heavy
  homepage. Added more guessed paths (/pages/privacypolicy, /pages/terms, Shopify's
  /policies/…, /privacypolicy, /privacy-notice, /terms-of-use…) and a 30s render wait.
- 2026-11-22 `647f33d`: apps ToS;DR lists without a grade (N/A, e.g. Flipkart) were treated
  as "already rated", with no way to grade them. Now offers "Check it directly"; graded matches
  also get "Not the right app? Check it directly".
- 2026-11-22 `12c5748`: ToS;DR lookup missed other spellings ("duck duck go"); it now also
  searches the website and the name without spaces, preferring services that list the site.
- 2026-11-22 `12c5748`: sites that block our server (duckduckgo.com from Render) now fall
  back to the Wayback Machine's latest copy, labelled as archived; failures record a reason
  ("HTTP 403", "timeout") in the response and server log; the "blocked" message no longer
  says the policy wasn't found. Verified on Render: DuckDuckGo reads via the archive.
- 2026-11-22 `4dc7e73`: checks you didn't add had no way back to the result; new checks now go
  straight into Your apps.
- 2026-11-22 `c4a1011`: page finder picked blogs, warranty PDFs and JavaScript-only stubs.
- 2026-11-22 `c4a1011`: policies cut off at 60k characters made grades much worse.
