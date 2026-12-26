#!/usr/bin/env node
// svlynna CI Triage
//
//   ci-triage run      [--repo owner/name] [--run-id N]   triage a failed GitHub Actions run
//   ci-triage log      <file> [--name job]                triage a saved log (no GitHub needed)
//   ci-triage digest   [--repo owner/name] [--days 7]     weekly reliability report
//
// Options: --comment  --slack-webhook URL  --auto-rerun  --label NAME  --publish
//          --out DIR (writes triage-report.md / .json)  --offline (rules only)  --model ID
// Env:     GITHUB_TOKEN, ANTHROPIC_API_KEY, GITHUB_REPOSITORY, GITHUB_EVENT_PATH, GITHUB_API_URL,
//          SLACK_WEBHOOK_URL. Inside the Docker action, inputs arrive as INPUT_* variables.
import { readFileSync, writeFileSync, mkdirSync, appendFileSync } from "node:fs";
import { join, basename } from "node:path";
import { parseArgs } from "node:util";
import { createGitHub } from "../src/github.mjs";
import { collectRun } from "../src/collect.mjs";
import { extractSignal } from "../src/logs.mjs";
import { triage } from "../src/triage.mjs";
import { markdownReport, jsonReport } from "../src/report.mjs";
import { publish } from "../src/publish.mjs";
import { analyzeRuns, digestMarkdown, fetchRecentRuns, publishDigest } from "../src/digest.mjs";
import { DEFAULT_MODEL, CATEGORIES } from "../src/schema.mjs";

const env = process.env;
const input = (name) => { const v = env[`INPUT_${name.toUpperCase().replace(/ /g, "_")}`]; return v == null || v === "" ? undefined : v; };
const truthy = (v) => /^(1|true|yes|on)$/i.test(String(v ?? ""));

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    repo: { type: "string" }, "run-id": { type: "string" }, name: { type: "string" }, days: { type: "string" },
    comment: { type: "boolean" }, "slack-webhook": { type: "string" }, "auto-rerun": { type: "boolean" }, label: { type: "string" },
    publish: { type: "boolean" }, out: { type: "string" }, offline: { type: "boolean" }, model: { type: "string" }, help: { type: "boolean", short: "h" },
  },
});

const command = positionals[0] || input("command") || "run";
if (values.help) {
  console.log(readFileSync(new URL(import.meta.url), "utf8").split("\n").slice(1, 13).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
  process.exit(0);
}

function event() {
  try { return env.GITHUB_EVENT_PATH ? JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8")) : {}; } catch { return {}; }
}

async function claudeClient() {
  const key = env.ANTHROPIC_API_KEY || input("anthropic-api-key");
  if (!key || values.offline || truthy(input("offline"))) return {};
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  return { client: new Anthropic({ apiKey: key, timeout: 90_000 }), Anthropic };
}

function setOutput(k, v) { if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `${k}=${String(v).replace(/\n/g, " ")}\n`); }

function writeOut(dir, md, json) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "triage-report.md"), md + "\n");
  writeFileSync(join(dir, "triage-report.json"), JSON.stringify(json, null, 2) + "\n");
  return join(dir, "triage-report.md");
}

async function main() {
  const token = env.GITHUB_TOKEN || input("github-token");
  const gh = token || command !== "log" ? createGitHub({ token, apiUrl: env.GITHUB_API_URL }) : null;
  const ev = event();
  const repo = values.repo || input("repo") || ev.repository?.full_name || env.GITHUB_REPOSITORY;
  const outDir = values.out || input("out") || ".";
  const model = values.model || input("model") || DEFAULT_MODEL;

  if (command === "digest") {
    const days = Number(values.days || input("days") || 7);
    const runs = await fetchRecentRuns(gh, repo, { days });
    const a = analyzeRuns(runs, { defaultBranch: ev.repository?.default_branch || input("default-branch") || "main" });
    const md = digestMarkdown(repo, a, { days });
    if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, md + "\n");
    if (values.publish || truthy(input("publish"))) console.log(await publishDigest(gh, repo, md));
    else console.log(md);
    return 0;
  }

  let ctx;
  if (command === "log") {
    const file = positionals[1];
    if (!file) throw new Error("Give the log file: ci-triage log build.log");
    const name = values.name || basename(file);
    ctx = { run: { workflow: `log file ${basename(file)}` }, jobs: [{ name, signal: extractSignal(readFileSync(file, "utf8")) }], changed_files: [], history: null };
  } else if (command === "run") {
    const runId = values["run-id"] || input("run-id") || ev.workflow_run?.id || env.GITHUB_RUN_ID;
    if (!repo || !runId) throw new Error("Needs --repo owner/name and --run-id, or to run inside GitHub Actions on a workflow_run event.");
    ctx = await collectRun(gh, repo, runId);
    if (!ctx.jobs.length && !ctx.startup_failure) { console.log(`Run ${runId} has no failed jobs (conclusion: ${ctx.run.conclusion}). Nothing to triage.`); return 0; }
  } else {
    throw new Error(`Unknown command "${command}". Use run, log or digest.`);
  }

  const { client, Anthropic } = await claudeClient();
  const t = await triage(ctx, { client, Anthropic, model, log: (m) => console.error(m) });
  const md = markdownReport(ctx, t);
  const path = writeOut(outDir, md, jsonReport(ctx, t));
  console.log(`${t.ci_caused ? "CI problem" : "Code problem"} | ${CATEGORIES[t.category]} | ${t.confidence} confidence | ${t.headline}`);
  console.log(`Report: ${path} (classified by ${t.classified_by})`);
  setOutput("category", t.category);
  setOutput("ci-caused", t.ci_caused);
  setOutput("headline", t.headline);
  setOutput("report-path", path);

  if (command === "run") {
    const done = await publish({
      gh, ctx, triage: t, markdown: md, log: (m) => console.error(m),
      opts: {
        // Comment by default only inside GitHub Actions; a local run needs --comment.
        comment: values.comment ?? (env.GITHUB_ACTIONS === "true" && truthy(input("comment") ?? "true")),
        label: values.label || input("flaky-label") || "",
        slackWebhook: values["slack-webhook"] || input("slack-webhook") || env.SLACK_WEBHOOK_URL || "",
        autoRerun: values["auto-rerun"] ?? (env.GITHUB_ACTIONS === "true" && truthy(input("auto-rerun"))),
      },
    });
    if (done.length) console.log(`Published: ${done.join(", ")}`);
  }
  return 0;
}

main().then((code) => { process.exitCode = code; }, (err) => {
  console.error(`ci-triage: ${err.message}`);
  // Triage must never turn a red build redder: report the problem, exit cleanly unless asked to fail.
  process.exitCode = truthy(input("fail-on-error")) ? 1 : 0;
});
