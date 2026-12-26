import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { cleanLog, extractSignal, verifyEvidence, stepOf } from "../src/logs.mjs";
import { triageByRules } from "../src/rules.mjs";
import { triageWithClaude, buildPrompt } from "../src/claude.mjs";
import { triage } from "../src/triage.mjs";
import { TRIAGE_SCHEMA, CATEGORIES } from "../src/schema.mjs";
import { collectRun } from "../src/collect.mjs";
import { markdownReport, slackMessage, MARKER } from "../src/report.mjs";
import { publish } from "../src/publish.mjs";
import { analyzeRuns, digestMarkdown } from "../src/digest.mjs";
import { createGitHub, checkRepo } from "../src/github.mjs";

const fx = (name) => readFileSync(new URL(`../fixtures/logs/${name}`, import.meta.url), "utf8");
const ctxFor = (name, extra = {}) => ({ run: { repo: "acme/storefront", workflow: "CI", branch: "feature/discounts", sha: "4f2a9c1e", attempt: 1, pull_requests: [87] }, jobs: [{ name: "test", signal: extractSignal(fx(name)) }], changed_files: [], history: null, ...extra });

test("cleanLog strips timestamps, BOM and colour codes", () => {
  assert.deepEqual(cleanLog("\uFEFF2026-12-22T09:14:03.1200000Z \u001b[36;1mnpm ci\u001b[0m\r\n2026-12-22T09:14:04Z done"), ["npm ci", "done"]);
  assert.deepEqual(stepOf(["##[group]Run npm test", "x", "##[endgroup]", "##[group]Run npm run build", "y"]), ["npm test", "npm test", "npm test", "npm run build", "npm run build"]);
});

test("extractSignal keeps the failure, numbers lines and stays within budget", () => {
  const s = extractSignal(fx("jest-assertion.log"));
  assert.match(s.excerpt, /\|\s+Expected: 89\.1/);
  assert.match(s.excerpt, /Tests:\s+1 failed/);
  assert.equal(s.failing_step, "npm test -- --ci");
  const n = Number(s.excerpt.match(/^\s*(\d+) \|\s+Expected: 89\.1/m)[1]);
  assert.equal(s.lines[n - 1].trim(), "Expected: 89.1", "excerpt line numbers point into the cleaned log");
  const noisy = Array.from({ length: 5000 }, (_, i) => (i % 50 === 0 ? `Error: thing ${i} failed` : `info line ${i}`)).join("\n");
  assert.ok(extractSignal(noisy, { maxChars: 4000 }).excerpt.length <= 4000);
});

test("verifyEvidence keeps real quotes (fixing near-miss line numbers) and drops invented ones", () => {
  const lines = cleanLog(fx("tsc-type-error.log"));
  const real = lines.findIndex((l) => l.includes("error TS2345")) + 1;
  const [a, b, c] = verifyEvidence([
    { line: real, quote: "error TS2345: Argument of type" },
    { line: real + 2, quote: "error TS2345: Argument of type" },
    { line: real, quote: "Cannot find module 'left-pad'" },
  ], lines);
  assert.deepEqual([a.verified, b.verified, b.line, c.verified], [true, true, real, false]);
});

test("offline rules classify every sample log", () => {
  const expect = {
    "jest-assertion.log": ["code_change", false],
    "tsc-type-error.log": ["code_change", false],
    "npm-eresolve.log": ["dependency", true],
    "webpack-oom.log": ["infrastructure", true],
    "ghcr-push-denied.log": ["permissions_secrets", true],
    "registry-econnreset.log": ["infrastructure", true],
    "pytest-flaky-timeout.log": ["code_change", false],
  };
  for (const [file, [category, ci]] of Object.entries(expect)) {
    const t = triageByRules(ctxFor(file));
    assert.deepEqual([t.category, t.ci_caused], [category, ci], file);
    assert.ok(t.evidence.length >= 1, `${file} has evidence`);
    assert.deepEqual(Object.keys(t).sort(), [...TRIAGE_SCHEMA.required].sort(), `${file} matches the schema fields`);
  }
});

test("rules use history and changed files", () => {
  const flaky = triageByRules(ctxFor("pytest-flaky-timeout.log", { history: { same_sha_passed: true, summary: "" } }));
  assert.deepEqual([flaky.category, flaky.ci_caused, flaky.rerun_recommended], ["flaky_test", true, true]);
  const deps = triageByRules(ctxFor("npm-eresolve.log", { changed_files: ["package.json", "package-lock.json"] }));
  assert.deepEqual([deps.category, deps.ci_caused, deps.owner], ["dependency", false, "pr_author"]);
  const nothing = triageByRules({ jobs: [{ name: "x", signal: extractSignal("all good\nbye") }] });
  assert.equal(nothing.category, "unknown");
});

test("Claude triage: schema, prompt context, evidence check and fallback", async () => {
  let req;
  const answer = { category: "code_change", ci_caused: false, confidence: "high", headline: "Member discount now applied after tax", root_cause: "r", suggested_fix: "f", reproduce: ["npx jest src/checkout"], rerun_recommended: false, owner: "pr_author",
    evidence: [{ job: "test", line: 0, quote: "Expected: 89.1", why: "w" }, { job: "test", line: 3, quote: "Segmentation fault in libfoo", why: "invented" }] };
  const client = { messages: { create: async (r) => { req = r; return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(answer) }] }; } } };
  const ctx = ctxFor("jest-assertion.log", { changed_files: ["src/checkout/pricing.ts"], history: { same_sha_passed: false, summary: "Last 3 runs on feature/discounts: pass, pass, pass." } });
  const t = await triage(ctx, { client });
  assert.equal(req.output_config.format.schema, TRIAGE_SCHEMA);
  assert.equal(req.model, "claude-haiku-5-5");
  assert.match(req.messages[0].content, /Files changed by this commit \(1\): src\/checkout\/pricing\.ts/);
  assert.match(req.messages[0].content, /<job name="test" failed_step="unknown"/);
  assert.equal(t.classified_by, "claude");
  assert.equal(t.evidence.length, 1, "invented quote dropped");
  assert.equal(t.evidence_dropped, 1);
  assert.ok(t.evidence[0].line > 0, "line number corrected to the real one");

  const broken = { messages: { create: async () => { throw new Error("boom"); } } };
  const fb = await triage(ctx, { client: broken });
  assert.equal(fb.classified_by, "rules (Claude unavailable)");
  const refusing = { messages: { create: async () => ({ stop_reason: "refusal", content: [] }) } };
  await assert.rejects(triageWithClaude(refusing, ctx), /declined/);
  assert.match(buildPrompt({ run: {}, jobs: [] }), /Repository: unknown/);
});

function fakeGitHub({ jobsConclusion = "failure", sameShaPassed = false } = {}) {
  const log = fx("jest-assertion.log");
  const calls = [];
  const gh = {
    calls,
    run: async () => ({ id: 901, html_url: "https://github.com/acme/storefront/actions/runs/901", name: "CI", workflow_id: 7, event: "pull_request", head_branch: "feature/discounts", head_sha: "4f2a9c1e", run_attempt: 1, actor: { login: "dana" }, pull_requests: [{ number: 87 }], conclusion: "failure", head_commit: { message: "Apply member discount before tax" } }),
    jobs: async () => ({ jobs: [
      { id: 1, name: "lint", conclusion: "success", steps: [] },
      { id: 2, name: "test (22)", conclusion: jobsConclusion, html_url: "https://github.com/acme/storefront/actions/runs/901/job/2", steps: [{ name: "Set up job", conclusion: "success" }, { name: "Run tests", conclusion: "failure" }] },
    ] }),
    jobLog: async (repo, id) => { calls.push(["log", id]); return log; },
    commit: async () => ({ files: [{ filename: "src/checkout/pricing.ts" }] }),
    workflowRuns: async (repo, wf, q) => q.includes("head_sha")
      ? { workflow_runs: [{ id: 901, status: "completed", conclusion: "failure" }, ...(sameShaPassed ? [{ id: 850, status: "completed", conclusion: "success" }] : [])] }
      : { workflow_runs: [{ id: 901, status: "completed", conclusion: "failure" }, { id: 899, status: "completed", conclusion: "failure" }, { id: 870, status: "completed", conclusion: "success" }] },
  };
  return gh;
}

test("collectRun gathers failed jobs, the failed step, changed files and history", async () => {
  const ctx = await collectRun(fakeGitHub(), "acme/storefront", "901");
  assert.equal(ctx.jobs.length, 1);
  assert.deepEqual([ctx.jobs[0].name, ctx.jobs[0].failed_step], ["test (22)", "Run tests"]);
  assert.deepEqual(ctx.changed_files, ["src/checkout/pricing.ts"]);
  assert.deepEqual([ctx.history.same_sha_passed, ctx.history.failing_streak], [false, 1]);
  assert.match(ctx.history.summary, /failed 2 times in a row/);
  assert.deepEqual(ctx.run.pull_requests, [87]);
  const flaky = await collectRun(fakeGitHub({ sameShaPassed: true }), "acme/storefront", "901");
  assert.equal(flaky.history.same_sha_passed, true);
  await assert.rejects(collectRun(fakeGitHub(), "acme/storefront; rm -rf /", "901"), /isn't a repository/);
  await assert.rejects(collectRun(fakeGitHub(), "acme/storefront", "90 1"), /isn't a run id/);
});

test("report: marker, escaping, evidence, OpenSRE hand-off only for code failures on a PR", async () => {
  const ctx = await collectRun(fakeGitHub(), "acme/storefront", "901");
  const t = await triage(ctx);
  const md = markdownReport(ctx, t);
  assert.ok(md.startsWith(MARKER));
  assert.match(md, /Code problem/);
  assert.match(md, /fix failing checks on acme\/storefront#87/);
  assert.match(md, /```\n.*Expected: 89\.1|```\n.*1 failed/s);
  const ciMd = markdownReport(ctx, { ...t, ci_caused: true });
  assert.doesNotMatch(ciMd, /OpenSRE/);
  const evil = markdownReport({ run: { workflow: "a|b<script>" }, jobs: [] }, { ...t, evidence: [{ job: "j", line: 1, quote: "```injected```", why: "x" }] });
  assert.doesNotMatch(evil, /<script>/);
  assert.doesNotMatch(evil.split("```injected")[0], /^```injected/m);
  assert.equal(slackMessage(ctx, t).blocks.length, 3);
});

test("publish updates the existing comment, labels flaky PRs, re-runs at most once", async () => {
  const done = [];
  const gh = {
    comments: async () => [{ id: 5, body: "unrelated" }, { id: 6, body: MARKER + "\nold" }],
    updateComment: async (r, id) => done.push(["update", id]),
    createComment: async () => done.push(["create"]),
    addLabels: async (r, n, l) => done.push(["label", l[0]]),
    rerunFailed: async () => done.push(["rerun"]),
  };
  const ctx = { run: { repo: "acme/storefront", id: 901, attempt: 1, pull_requests: [87] } };
  const flaky = { category: "flaky_test", ci_caused: true, rerun_recommended: true, headline: "h", root_cause: "r", suggested_fix: "f", confidence: "medium", evidence: [] };
  let slackBody;
  const out = await publish({ gh, ctx, triage: flaky, markdown: MARKER + "\nnew", opts: { comment: true, label: "ci: flaky", autoRerun: true, slackWebhook: "https://hooks.slack.test/x" }, env: {}, fetchImpl: async (u, i) => { slackBody = JSON.parse(i.body); return { ok: true }; }, log: () => {} });
  assert.deepEqual(done, [["update", 6], ["label", "ci: flaky"], ["rerun"]]);
  assert.deepEqual(out, ["comment on #87", "label ci: flaky", "Slack", "re-ran failed jobs"]);
  assert.match(slackBody.text, /h$/);
  done.length = 0;
  await publish({ gh, ctx: { run: { ...ctx.run, attempt: 2 } }, triage: flaky, markdown: "x", opts: { autoRerun: true }, env: {}, log: () => {} });
  assert.deepEqual(done, [], "never re-runs a second attempt");
});

test("digest tells CI-caused from code-caused failures like OpenSRE's analytics", () => {
  const t = (h) => new Date(Date.UTC(2026, 11, 20) + h * 3600e3).toISOString();
  const run = (id, name, branch, sha, conclusion, h, extra = {}) => ({ id, name, workflow_id: name, head_branch: branch, head_sha: sha, conclusion, status: "completed", run_attempt: 1, run_started_at: t(h), updated_at: t(h + 0.25), html_url: `https://x/${id}`, ...extra });
  const a = analyzeRuns([
    run(1, "CI", "pr-1", "aaa", "failure", 1), run(2, "CI", "pr-1", "aaa", "success", 2),   // ci-caused
    run(3, "CI", "pr-2", "bbb", "failure", 3), run(4, "CI", "pr-2", "ccc", "success", 4),   // code-caused
    run(5, "Deploy", "main", "ddd", "failure", 5),                                         // still open, main red
    run(6, "CI", "pr-3", "eee", "success", 6, { run_attempt: 2 }),                         // retried to green
  ]);
  assert.deepEqual([a.runs, a.failed, a.ci_caused, a.code_caused, a.unresolved], [6, 3, 2, 1, 1]);
  assert.equal(a.red_now[0].name, "Deploy");
  assert.equal(a.minutes_lost, 45);
  const md = digestMarkdown("acme/storefront", a);
  assert.match(md, /2 were CI's fault/);
  assert.match(md, /Red on the default branch right now/);
  assert.match(md, /Fix first: CI/);
});

test("GitHub client: auth header, clear errors, repo validation", async () => {
  let seen;
  const gh = createGitHub({ token: "t0k", fetchImpl: async (u, i) => { seen = { u, i }; return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 }); } });
  await assert.rejects(gh.run("acme/x", 1), /Not found on GitHub/);
  assert.equal(seen.i.headers.Authorization, "Bearer t0k");
  const limited = createGitHub({ fetchImpl: async () => new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0" } }) });
  await assert.rejects(limited.run("acme/x", 1), /rate limit/);
  assert.throws(() => checkRepo("../etc"), /isn't a repository/);
});

test("CLI: log command writes the report and never fails the build on its own errors", () => {
  const dir = mkdtempSync(join(tmpdir(), "ci-triage-"));
  try {
    const bin = new URL("../bin/ci-triage.mjs", import.meta.url).pathname.replace(/^\/(\w:)/, "$1");
    const log = new URL("../fixtures/logs/ghcr-push-denied.log", import.meta.url).pathname.replace(/^\/(\w:)/, "$1");
    const env = { ...process.env, ANTHROPIC_API_KEY: "", GITHUB_OUTPUT: join(dir, "out.txt") };
    const out = execFileSync(process.execPath, [bin, "log", log, "--out", dir], { env, encoding: "utf8" });
    assert.match(out, /CI problem \| Permissions or secrets/);
    assert.match(readFileSync(join(dir, "triage-report.md"), "utf8"), /403 Forbidden/);
    assert.match(readFileSync(join(dir, "out.txt"), "utf8"), /category=permissions_secrets\nci-caused=true/);
    const bad = execFileSync(process.execPath, [bin, "run"], { env: { ...env, GITHUB_REPOSITORY: "", GITHUB_EVENT_PATH: "", GITHUB_RUN_ID: "" }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    assert.equal(bad, "");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("runs that fail before any job starts are triaged as configuration; gate jobs come last", async () => {
  const gh = fakeGitHub();
  gh.jobs = async () => ({ jobs: [] });
  const ctx = await collectRun(gh, "acme/storefront", "901");
  assert.equal(ctx.startup_failure, true);
  const t = triageByRules(ctx);
  assert.deepEqual([t.category, t.ci_caused], ["configuration", true]);
  const gh2 = fakeGitHub();
  gh2.jobs = async () => ({ jobs: [
    { id: 9, name: "CI Gate", conclusion: "failure", steps: [] },
    { id: 2, name: "test (22)", conclusion: "failure", steps: [] },
  ] });
  const ctx2 = await collectRun(gh2, "acme/storefront", "901");
  assert.deepEqual(ctx2.jobs.map((j) => j.name), ["test (22)", "CI Gate"]);
});

test("unreadable logs are reported as such, not guessed", async () => {
  const gh = fakeGitHub();
  gh.jobLog = async () => { throw new Error("GitHub only serves job logs to signed-in requests; add a token with actions:read"); };
  const t = await triage(await collectRun(gh, "acme/storefront", "901"));
  assert.equal(t.headline, "The job logs couldn't be read");
  assert.match(t.suggested_fix, /actions:read/);
});

test("the GitHub token is not sent along when a log download redirects to another host", async () => {
  const http = await import("node:http");
  const seen = [];
  const storage = http.createServer((q, r) => { seen.push(q.headers.authorization || "none"); r.end("2026-12-22T09:14:03Z log line"); });
  const api = http.createServer((q, r) => { r.writeHead(302, { location: `http://127.0.0.1:${storage.address().port}/blob` }); r.end(); });
  await new Promise((ok) => storage.listen(0, ok));
  await new Promise((ok) => api.listen(0, ok));
  try {
    const gh = createGitHub({ token: "ghs_secret", apiUrl: `http://localhost:${api.address().port}` });
    assert.match(await gh.jobLog("acme/storefront", 2), /log line/);
    assert.deepEqual(seen, ["none"]);
  } finally {
    storage.close(); api.close();
  }
});
