import { test } from "node:test";
import assert from "node:assert/strict";
import { isBlockchainJob, normaliseJob, speakJobs, WEB3_CAREER_TAGS, mergeJobs, normaliseRemotiveJob, normaliseArbeitnowJob } from "../src/jobs.js";

test("feed slices cover every tracked fit area", () => {
  for (const tag of ["community manager", "marketing", "growth", "business development", "partnerships", "social media", "content", "ambassador", "customer support", "research", "moderator", "ai", "junior", "entry level"]) {
    assert.ok(WEB3_CAREER_TAGS.includes(tag), `missing slice: ${tag}`);
  }
});

test("blockchain filter keeps real listings, drops noise", () => {
  assert.equal(isBlockchainJob({ title: "Senior Blockchain Engineer", categories: ["Engineering"] }), true);
  assert.equal(isBlockchainJob({ title: "Solidity Developer", categories: [] }), true);
  assert.equal(isBlockchainJob({ title: "SEO Growth Manager", categories: ["Marketing"] }), false);
});

test("normalise keeps pay, restrictions and source", () => {
  const job = normaliseJob({
    guid: "https://himalayas.app/jobs/1", title: "Blockchain Security Expert", companyName: "CertiK",
    minSalary: 120000, maxSalary: 180000, currency: "USD", salaryPeriod: "annual",
    locationRestrictions: ["Nigeria"], categories: ["Security"], pubDate: 1795000000,
    applicationLink: "https://himalayas.app/companies/certik/jobs/x",
  });
  assert.equal(job.company, "CertiK");
  assert.equal(job.minSalary, 120000);
  assert.deepEqual(job.locationRestrictions, ["Nigeria"]);
  assert.equal(job.source, "Himalayas");
});

test("spoken jobs carry digits, restrictions and the apply route", () => {
  const reply = speakJobs({
    jobs: [{
      title: "Blockchain Security Expert", company: "CertiK", minSalary: 120000, maxSalary: 180000,
      locationRestrictions: [], publishedAt: "2026-12-09T00:00:00.000Z", isNew: true,
    }],
  });
  assert.match(reply, /\$120,000 to \$180,000/);
  assert.match(reply, /no country restriction/);
  assert.match(reply, /jobs page/);
  assert.match(reply, /tracked feed/);
});

test("wider sources normalise and merge deduped, newest first", () => {
  const remotive = normaliseRemotiveJob({
    id: 1, url: "https://remotive.com/remote-jobs/1", title: "Crypto Growth Lead",
    company_name: "Acme", category: "Marketing", tags: ["crypto"], job_type: "full_time",
    candidate_required_location: "Worldwide", publication_date: "2026-12-20T00:00:00Z", salary: "$80k-$100k",
  });
  assert.equal(remotive.source, "Remotive");
  assert.deepEqual(remotive.locationRestrictions, []);
  assert.equal(remotive.salaryText, "$80k-$100k");
  const arbeitnow = normaliseArbeitnowJob({
    slug: "x", url: "https://arbeitnow.com/jobs/x", title: "Crypto Growth Lead",
    company_name: "Acme", remote: true, tags: ["web3"], created_at: 1797000000,
  });
  const other = { ...arbeitnow, id: "https://example.com/2", title: "Web3 Community Manager", company: "Beta", source: "RemoteOK", publishedAt: "2026-12-21T00:00:00Z" };
  const merged = mergeJobs([[remotive], [arbeitnow, other]]);
  assert.equal(merged.length, 2, "same title+company across boards collapses");
  assert.equal(merged[0].title, "Web3 Community Manager");
});
