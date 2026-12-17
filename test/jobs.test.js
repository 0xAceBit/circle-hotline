import { test } from "node:test";
import assert from "node:assert/strict";
import { isBlockchainJob, normaliseJob, speakJobs, WEB3_CAREER_TAGS } from "../src/jobs.js";

test("feed slices cover every tracked fit area", () => {
  for (const tag of ["community manager", "marketing", "customer support", "research", "moderator", "ai", "junior", "entry level"]) {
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
