// Writes docs/sample-reports/*.md: the incident report each sample produces with the offline rules.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { SCENARIOS, scenarioContext } from "./scenarios.mjs";
import { extractSignal } from "../src/logs.mjs";
import { triage } from "../src/triage.mjs";
import { markdownReport } from "../src/report.mjs";
const out = new URL("../../docs/sample-reports/", import.meta.url);
mkdirSync(out, { recursive: true });
const index = ["# Sample incident reports", "", "What the triage posts for each sample failure. Fictional repository, synthetic logs (in [ci-triage/fixtures/logs](../../ci-triage/fixtures/logs)), classified by the **offline rules**; with an Anthropic key, Claude writes a more specific root cause and fix in the same format.", "", "| Report | Verdict | Category |", "|---|---|---|"];
for (const s of SCENARIOS) {
  const ctx = scenarioContext(s, extractSignal, (f) => readFileSync(new URL(`./logs/${f}`, import.meta.url), "utf8"));
  const t = await triage(ctx);
  writeFileSync(new URL(`${s.id}.md`, out), markdownReport(ctx, t) + "\n");
  index.push(`| [${s.id}](${s.id}.md) | ${t.ci_caused ? "CI problem" : "Code problem"} | ${t.category} |`);
}
writeFileSync(new URL("README.md", out), index.join("\n") + "\n");
console.log(index.slice(6).join("\n"));
