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
const QUERIES = ["blockchain", "crypto", "web3", "solidity"];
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
export const WEB3_CAREER_TAGS = ["community manager", "marketing", "customer support", "research", "moderator", "ai", "junior", "entry level"];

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

export async function fetchBlockchainJobs({ limit = 25, fetchImpl = fetch } = {}) {
  if (cache.jobs && Date.now() - cache.at < CACHE_MS) {
    return { jobs: cache.jobs.slice(0, limit), source: cache.source ?? "Himalayas", fetchedAt: new Date(cache.at).toISOString(), cached: true };
  }
  const web3Jobs = await fetchWeb3Career(fetchImpl).catch(() => null);
  if (web3Jobs) {
    const sorted = web3Jobs.sort((a, b) => Date.parse(b.publishedAt ?? 0) - Date.parse(a.publishedAt ?? 0));
    const tracked = await markSeen(sorted);
    cache = { at: Date.now(), jobs: tracked, source: "web3.career" };
    return { jobs: tracked.slice(0, limit), source: "web3.career", fetchedAt: new Date(cache.at).toISOString(), cached: false };
  }
  const byId = new Map();
  for (const q of QUERIES) {
    const res = await fetchImpl(`https://himalayas.app/jobs/api/search?q=${q}&limit=50`, {
      headers: { accept: "application/json", "user-agent": "CircleHotline/0.2 (+https://circle-hotline.onrender.com)" },
    });
    if (!res.ok) continue;
    const data = await res.json();
    for (const raw of data.jobs ?? []) {
      if (!isBlockchainJob(raw)) continue;
      const job = normaliseJob(raw);
      const dedupeKey = `${job.title?.toLowerCase()}|${job.company?.toLowerCase()}`;
      if (job.id && job.title && !byId.has(job.id) && ![...byId.values()].some((j) => `${j.title?.toLowerCase()}|${j.company?.toLowerCase()}` === dedupeKey)) byId.set(job.id, job);
    }
  }
  const sorted = [...byId.values()].sort((a, b) => Date.parse(b.publishedAt ?? 0) - Date.parse(a.publishedAt ?? 0));
  const tracked = await markSeen(sorted);
  cache = { at: Date.now(), jobs: tracked, source: "Himalayas" };
  return { jobs: tracked.slice(0, limit), source: "Himalayas", fetchedAt: new Date(cache.at).toISOString(), cached: false };
}

export function speakJobs(result, limit = 5) {
  const jobs = result.jobs.slice(0, limit);
  if (!jobs.length) return "I could not read any blockchain job openings just now, so I will not invent any. Try again in a few minutes, or open the jobs page on the website.";
  const fresh = result.jobs.filter((j) => j.isNew).length;
  const lines = jobs.map((j, i) => {
    const salary = j.minSalary && j.maxSalary
      ? `, paying $${Number(j.minSalary).toLocaleString("en-US")} to $${Number(j.maxSalary).toLocaleString("en-US")} a year`
      : "";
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
