/**
 * Blockchain job-opening tracker.
 *
 * Source: Himalayas public jobs API (no key), searched for blockchain,
 * crypto, web3 and solidity, filtered to listings whose title or categories
 * actually say so, deduped, newest first. Attribution stays on every
 * surface: listings link back to Himalayas.
 *
 * Tracking: when DATABASE_URL is set (Neon free Postgres, same database as
 * the registry), every listing seen is recorded with its first-seen time,
 * so the platform can honestly mark openings as new. Without a database,
 * new means published in the last 7 days.
 */
const QUERIES = ["blockchain", "crypto", "web3", "solidity", "crypto marketing", "web3 growth", "crypto business development", "web3 community"];
const KEYWORDS = ["blockchain", "crypto", "web3", "solidity", "defi", "ethereum", "solana", "smart contract", "token"];
const CACHE_MS = 30 * 60 * 1000;
let cache = { at: 0, jobs: null, source: null };

export function normaliseJob(raw) {
  return {
    id: raw.guid || raw.applicationLink,
    title: raw.title,
    company: raw.companyName,
    employmentType: raw.employmentType ?? null,
    seniority: raw.seniority ?? null,
    minSalary: raw.minSalary ?? null,
    maxSalary: raw.maxSalary ?? null,
    currency: raw.currency ?? "USD",
    salaryPeriod: raw.salaryPeriod ?? "annual",
    locationRestrictions: raw.locationRestrictions ?? [],
    categories: raw.categories ?? [],
    publishedAt: raw.pubDate ? new Date(raw.pubDate * 1000).toISOString() : null,
    expiresAt: raw.expiryDate ? new Date(raw.expiryDate * 1000).toISOString() : null,
    url: raw.applicationLink || raw.guid,
    source: "Himalayas",
  };
}

export function isBlockchainJob(raw) {
  const haystack = `${raw.title ?? ""} ${(raw.categories ?? []).join(" ")} ${(raw.parentCategories ?? []).join(" ")}`.toLowerCase();
  return KEYWORDS.some((k) => haystack.includes(k));
}

async function markSeen(jobs) {
  if (!process.env.DATABASE_URL || !jobs.length) {
    const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
    return jobs.map((j) => ({ ...j, isNew: j.publishedAt ? Date.parse(j.publishedAt) > weekAgo : false, firstSeenAt: null }));
  }
  try {
    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(process.env.DATABASE_URL);
    await sql`CREATE TABLE IF NOT EXISTS job_listings_seen (
      id TEXT PRIMARY KEY,
      title TEXT,
      company TEXT,
      first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
    const out = [];
    for (const job of jobs) {
      const rows = await sql`INSERT INTO job_listings_seen (id, title, company)
        VALUES (${job.id}, ${job.title}, ${job.company})
        ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title
        RETURNING first_seen_at, (xmax = 0) AS inserted`;
      const firstSeenAt = rows[0]?.first_seen_at ?? null;
      out.push({ ...job, isNew: rows[0]?.inserted === true, firstSeenAt });
    }
    return out;
  } catch {
    const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
    return jobs.map((j) => ({ ...j, isNew: j.publishedAt ? Date.parse(j.publishedAt) > weekAgo : false, firstSeenAt: null }));
  }
}

export function normaliseWeb3CareerJob(raw) {
  const salaryMin = raw.salary_min ?? raw.salaryMin ?? null;
  const salaryMax = raw.salary_max ?? raw.salaryMax ?? null;
  let title = raw.title ?? raw.job_title ?? null;
  let company = raw.company ?? raw.company_name ?? raw.companyName ?? null;
  if (!company && title && title.includes(" at ")) {
    const idx = title.lastIndexOf(" at ");
    company = title.slice(idx + 4).trim();
    title = title.slice(0, idx).trim();
  }
  const rawDate = raw.date_epoch ? raw.date_epoch * 1000 : (raw.date ? Date.parse(raw.date) : null);
  return {
    id: raw.apply_url ?? raw.url ?? String(raw.id ?? ""),
    title,
    company,
    employmentType: raw.job_type ?? raw.employment_type ?? null,
    seniority: null,
    minSalary: salaryMin ? Number(salaryMin) : null,
    maxSalary: salaryMax ? Number(salaryMax) : null,
    currency: "USD",
    salaryPeriod: "annual",
    locationRestrictions: raw.remote ? [] : (raw.location ? [raw.location] : []),
    categories: raw.tags ?? [],
    publishedAt: rawDate && !Number.isNaN(rawDate) ? new Date(rawDate).toISOString() : null,
    expiresAt: null,
    url: raw.apply_url ?? raw.url,
    source: "web3.career",
  };
}

// The unfiltered newest-first feed is dominated by senior engineering, security
// and sales postings, so community, content, support and research openings get
// pushed out of the visible window within days. Pull those tag slices alongside
// the general feed and merge, so tracked openings cover more than engineering.
// AI and junior/entry-level slices were added 16 Dec 2026 when those became
// tracked fit areas, for the same reason.
export const WEB3_CAREER_TAGS = ["community manager", "marketing", "growth", "business development", "partnerships", "social media", "content", "ambassador", "customer support", "research", "moderator", "ai", "junior", "entry level"];

async function fetchWeb3CareerSlice(fetchImpl, token, tag) {
  const tagParam = tag ? `&tag=${encodeURIComponent(tag)}` : "";
  const limit = tag ? 20 : 50;
  const res = await fetchImpl(`https://web3.career/api/v1?token=${encodeURIComponent(token)}&remote=true&limit=${limit}&show_description=false${tagParam}`, {
    headers: { accept: "application/json", "user-agent": "CircleHotline/0.2 (+https://circle-hotline.onrender.com)" },
  });
  if (!res.ok) return [];
  const data = await res.json();
  const items = Array.isArray(data) ? data.filter((x) => x && x.title) : (data.jobs ?? data.data ?? []);
  return items.map(normaliseWeb3CareerJob).filter((j) => j.id && j.title && j.url);
}

async function fetchWeb3Career(fetchImpl) {
  const token = process.env.WEB3_CAREER_API_TOKEN;
  if (!token) return null;
  const slices = await Promise.all(
    [null, ...WEB3_CAREER_TAGS].map((tag) => fetchWeb3CareerSlice(fetchImpl, token, tag).catch(() => [])),
  );
  // Dedupe by id and by title+company: the same role reposted under several
  // apply links (seen 16 Dec 2026: one title eight times) otherwise eats the
  // visible window. Newest copy wins.
  const byKey = new Map();
  const newestFirst = slices.flat().sort((a, b) => Date.parse(b.publishedAt ?? 0) - Date.parse(a.publishedAt ?? 0));
  for (const job of newestFirst) {
    const titleKey = `${job.title?.toLowerCase()}|${job.company?.toLowerCase()}`;
    if (!byKey.has(job.id) && !byKey.has(titleKey)) {
      byKey.set(job.id, job);
      byKey.set(titleKey, job);
    }
  }
  const jobs = [...new Set(byKey.values())];
  return jobs.length ? jobs : null;
}


/* ---- wider sources, added 21 Dec 2026 ----
   The feed used to be web3.career with Himalayas only as a fallback, so
   fresh openings on other boards never reached the page or the call.
   Now every source that offers a public feed is merged and deduped:
   web3.career, Himalayas, Remotive, RemoteOK and Arbeitnow, plus
   CryptoJobsList when its public-project API key is configured.
   Remote3 offers no API, so it stays in the human job checks rather
   than being scraped. Each listing keeps its source attribution. */

export function normaliseRemotiveJob(raw) {
  return {
    id: raw.url ?? String(raw.id ?? ""),
    title: raw.title,
    company: raw.company_name,
    employmentType: raw.job_type ?? null,
    seniority: null,
    minSalary: null, maxSalary: null, currency: "USD", salaryPeriod: "annual",
    salaryText: raw.salary || null,
    locationRestrictions: raw.candidate_required_location && !/worldwide|anywhere/i.test(raw.candidate_required_location)
      ? [raw.candidate_required_location] : [],
    categories: [raw.category, ...(raw.tags ?? [])].filter(Boolean),
    publishedAt: raw.publication_date ? new Date(raw.publication_date).toISOString() : null,
    expiresAt: null,
    url: raw.url,
    source: "Remotive",
  };
}

export function normaliseRemoteOkJob(raw) {
  return {
    id: raw.url ?? String(raw.id ?? ""),
    title: raw.position,
    company: raw.company,
    employmentType: null, seniority: null,
    minSalary: raw.salary_min || null, maxSalary: raw.salary_max || null,
    currency: "USD", salaryPeriod: "annual",
    locationRestrictions: raw.location && !/worldwide|anywhere|remote/i.test(raw.location) ? [raw.location] : [],
    categories: raw.tags ?? [],
    publishedAt: raw.date ? new Date(raw.date).toISOString() : null,
    expiresAt: null,
    url: raw.url,
    source: "RemoteOK",
  };
}

export function normaliseArbeitnowJob(raw) {
  return {
    id: raw.url ?? raw.slug ?? "",
    title: raw.title,
    company: raw.company_name,
    employmentType: (raw.job_types ?? []).join(", ") || null,
    seniority: null,
    minSalary: null, maxSalary: null, currency: "USD", salaryPeriod: "annual",
    locationRestrictions: raw.remote ? [] : (raw.location ? [raw.location] : []),
    categories: raw.tags ?? [],
    publishedAt: raw.created_at ? new Date(raw.created_at * 1000).toISOString() : null,
    expiresAt: null,
    url: raw.url,
    source: "Arbeitnow",
  };
}

export function normaliseCryptoJobsListJob(raw) {
  return {
    id: raw.url ?? raw.applyUrl ?? String(raw.id ?? ""),
    title: raw.title,
    company: raw.company?.name ?? raw.companyName ?? raw.company ?? null,
    employmentType: raw.employmentType ?? raw.jobType ?? null,
    seniority: raw.seniority ?? null,
    minSalary: raw.salaryMin ?? raw.minSalary ?? null,
    maxSalary: raw.salaryMax ?? raw.maxSalary ?? null,
    currency: "USD", salaryPeriod: "annual",
    locationRestrictions: raw.remote ? [] : (raw.location ? [raw.location] : []),
    categories: raw.tags ?? [],
    publishedAt: raw.publishedAt ? new Date(raw.publishedAt).toISOString() : null,
    expiresAt: null,
    url: raw.url ?? raw.applyUrl,
    source: "CryptoJobsList",
  };
}

function isRelevantText(text) {
  const haystack = String(text ?? "").toLowerCase();
  return KEYWORDS.some((k) => haystack.includes(k));
}

async function fetchHimalayas(fetchImpl) {
  const byId = new Map();
  await Promise.all(QUERIES.map(async (q) => {
    try {
      const res = await fetchImpl(`https://himalayas.app/jobs/api/search?q=${encodeURIComponent(q)}&limit=50`, {
        headers: { accept: "application/json", "user-agent": "CircleHotline/0.2 (+https://circle-hotline.onrender.com)" },
      });
      if (!res.ok) return;
      const data = await res.json();
      for (const raw of data.jobs ?? []) {
        if (!isBlockchainJob(raw)) continue;
        const job = normaliseJob(raw);
        if (job.id && job.title) byId.set(job.id, job);
      }
    } catch { /* one source down must not sink the feed */ }
  }));
  return [...byId.values()];
}

/* Remotive asks for at most four fetches a day, so its slice is cached
   for six hours separately from the main 30-minute feed cache. */
let remotiveCache = { at: 0, jobs: [] };
async function fetchRemotive(fetchImpl) {
  if (Date.now() - remotiveCache.at < 6 * 3600_000) return remotiveCache.jobs;
  try {
    const res = await fetchImpl("https://remotive.com/api/remote-jobs", {
      headers: { accept: "application/json", "user-agent": "CircleHotline/0.2 (+https://circle-hotline.onrender.com)" },
    });
    if (!res.ok) return remotiveCache.jobs;
    const data = await res.json();
    const jobs = (data.jobs ?? [])
      .filter((raw) => isRelevantText(`${raw.title} ${raw.category} ${(raw.tags ?? []).join(" ")} ${raw.company_name}`))
      .map(normaliseRemotiveJob)
      .filter((j) => j.id && j.title && j.url);
    remotiveCache = { at: Date.now(), jobs };
    return jobs;
  } catch { return remotiveCache.jobs; }
}

async function fetchRemoteOk(fetchImpl) {
  try {
    const res = await fetchImpl("https://remoteok.com/api", {
      headers: { accept: "application/json", "user-agent": "CircleHotline/0.2 (+https://circle-hotline.onrender.com)" },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (Array.isArray(data) ? data : [])
      .filter((raw) => raw && raw.position && isRelevantText(`${raw.position} ${(raw.tags ?? []).join(" ")} ${raw.company}`))
      .map(normaliseRemoteOkJob)
      .filter((j) => j.id && j.title && j.url);
  } catch { return []; }
}

async function fetchArbeitnow(fetchImpl) {
  try {
    const res = await fetchImpl("https://www.arbeitnow.com/api/job-board-api", {
      headers: { accept: "application/json", "user-agent": "CircleHotline/0.2 (+https://circle-hotline.onrender.com)" },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.data ?? [])
      .filter((raw) => isRelevantText(`${raw.title} ${(raw.tags ?? []).join(" ")} ${raw.company_name}`))
      .map(normaliseArbeitnowJob)
      .filter((j) => j.id && j.title && j.url);
  } catch { return []; }
}

async function fetchCryptoJobsList(fetchImpl) {
  const key = process.env.CRYPTOJOBSLIST_API_KEY;
  if (!key) return [];
  const queries = ["marketing", "growth", "business development", "community", "content", ""];
  const out = [];
  await Promise.all(queries.map(async (q) => {
    try {
      const params = new URLSearchParams({ remote: "true", limit: "50" });
      if (q) params.set("query", q);
      const res = await fetchImpl(`https://api.cryptojobslist.com/public/jobs?${params}`, {
        headers: { accept: "application/json", "x-api-key": key, "user-agent": "CircleHotline/0.2 (+https://circle-hotline.onrender.com)" },
      });
      if (!res.ok) return;
      const data = await res.json();
      const items = Array.isArray(data) ? data : (data.jobs ?? data.data ?? []);
      out.push(...items.map(normaliseCryptoJobsListJob).filter((j) => j.id && j.title && j.url));
    } catch { /* source down, feed carries on */ }
  }));
  return out;
}

export function mergeJobs(lists) {
  const byKey = new Map();
  const newestFirst = lists.flat().sort((a, b) => Date.parse(b.publishedAt ?? 0) - Date.parse(a.publishedAt ?? 0));
  for (const job of newestFirst) {
    const titleKey = `${job.title?.toLowerCase()}|${job.company?.toLowerCase()}`;
    if (!byKey.has(job.id) && !byKey.has(titleKey)) {
      byKey.set(job.id, job);
      byKey.set(titleKey, job);
    }
  }
  return [...new Set(byKey.values())];
}

export async function fetchBlockchainJobs({ limit = 25, fetchImpl = fetch } = {}) {
  if (cache.jobs && Date.now() - cache.at < CACHE_MS) {
    return { jobs: cache.jobs.slice(0, limit), source: cache.source, sources: cache.sources, fetchedAt: new Date(cache.at).toISOString(), cached: true };
  }
  const [web3Jobs, himalayas, remotive, remoteOk, arbeitnow, cryptoJobsList] = await Promise.all([
    fetchWeb3Career(fetchImpl).catch(() => null),
    fetchHimalayas(fetchImpl),
    fetchRemotive(fetchImpl),
    fetchRemoteOk(fetchImpl),
    fetchArbeitnow(fetchImpl),
    fetchCryptoJobsList(fetchImpl),
  ]);
  const lists = [web3Jobs ?? [], himalayas, remotive, remoteOk, arbeitnow, cryptoJobsList];
  const sources = [...new Set(lists.flat().map((j) => j.source))];
  const merged = mergeJobs(lists);
  if (!merged.length) throw new Error("Every jobs source was unreachable.");
  const tracked = await markSeen(merged);
  const source = sources.join(" + ");
  cache = { at: Date.now(), jobs: tracked, source, sources };
  return { jobs: tracked.slice(0, limit), source, sources, fetchedAt: new Date(cache.at).toISOString(), cached: false };
}

export function speakJobs(result, limit = 5) {
  const jobs = result.jobs.slice(0, limit);
  if (!jobs.length) return "I could not read any blockchain job openings just now, so I will not invent any. Try again in a few minutes, or open the jobs page on the website.";
  const fresh = result.jobs.filter((j) => j.isNew).length;
  const lines = jobs.map((j, i) => {
    const salary = j.minSalary && j.maxSalary
      ? `, paying $${Number(j.minSalary).toLocaleString("en-US")} to $${Number(j.maxSalary).toLocaleString("en-US")} a year`
      : j.salaryText ? `, pay listed as ${j.salaryText}` : "";
    const where = j.locationRestrictions.length === 0
      ? ", remote with no country restriction listed"
      : j.locationRestrictions.length <= 3
        ? `, restricted to ${j.locationRestrictions.join(", ")}`
        : `, open in ${j.locationRestrictions.length} countries, so check the listing for yours`;
    const when = j.publishedAt ? `, posted ${j.publishedAt.slice(0, 10)}` : "";
    return `${i + 1}. ${j.title} at ${j.company}${salary}${where}${when}${j.isNew ? ", new since we last tracked" : ""}.`;
  });
  return `Here are the newest blockchain job openings I am tracking, from ${result.source ?? "the tracked feed"}. ${fresh ? `${fresh} of the tracked listings are new. ` : ""}${lines.join(" ")} Applying happens off the call: open the jobs page at circle-hotline.onrender.com and tap through to the listing. Want me to read more openings, or go back to pools and circles?`;
}
