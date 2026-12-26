// Turn a triage into the incident report (Markdown), a Slack message and JSON.
import { CATEGORIES } from "./schema.mjs";

export const MARKER = "<!-- svlynna-ci-triage -->";
const OWNER = { pr_author: "the PR author", platform_team: "the platform / DevOps team", dependency_owner: "whoever owns dependencies", unknown: "unassigned" };
const fence = (s) => "```\n" + String(s).replace(/```/g, "ˋˋˋ") + "\n```";
const esc = (s) => String(s ?? "").replace(/[|<>]/g, (c) => ({ "|": "\\|", "<": "&lt;", ">": "&gt;" })[c]);

export function markdownReport(ctx, t, { openSreHint = true } = {}) {
  const r = ctx.run || {};
  const verdict = t.ci_caused ? "**CI problem**: the code change is probably not at fault" : "**Code problem**: this change needs a fix";
  const jobs = (ctx.jobs || []).map((j) => `${j.url ? `[${esc(j.name)}](${j.url})` : esc(j.name)}${j.failed_step ? ` → ${esc(j.failed_step)}` : ""}`).join("<br>");
  const out = [
    MARKER,
    `## ${t.ci_caused ? "🟡" : "🔴"} CI triage: ${esc(t.headline)}`,
    "",
    `${verdict} · ${CATEGORIES[t.category] || t.category} · confidence ${t.confidence}`,
    "",
    "| | |",
    "|---|---|",
    `| Workflow | ${r.url ? `[${esc(r.workflow)} #${r.id}](${r.url})` : esc(r.workflow || "local log")}${r.attempt > 1 ? ` (attempt ${r.attempt})` : ""} |`,
    r.branch ? `| Branch | \`${esc(r.branch)}\` at \`${String(r.sha || "").slice(0, 7)}\` |` : null,
    r.commit_message ? `| Commit | ${esc(String(r.commit_message).split("\n")[0].slice(0, 120))} |` : null,
    r.event ? `| Trigger | ${esc(r.event)}${r.actor ? ` by ${esc(r.actor)}` : ""} |` : null,
    jobs ? `| Failed | ${jobs} |` : null,
    ctx.history ? `| History | ${esc(ctx.history.summary)} |` : null,
    "",
    "### What happened",
    t.root_cause,
    "",
  ].filter((x) => x !== null);
  if (t.evidence?.length) {
    out.push("### Evidence from the log");
    for (const e of t.evidence) out.push(`**${esc(e.job)}**, line ${e.line}: ${esc(e.why)}`, fence(e.quote), "");
  }
  out.push("### What to do", t.suggested_fix, "");
  if (t.reproduce?.length) out.push("Reproduce locally:", fence(t.reproduce.join("\n")), "");
  out.push(`Owner: ${OWNER[t.owner] || t.owner}. ${t.rerun_recommended ? "A re-run of the failed jobs is likely to pass." : "A re-run alone is unlikely to fix this."}`);
  if (openSreHint && !t.ci_caused && r.pull_requests?.length) {
    out.push("", `<details><summary>Let an agent fix it</summary>\n\nWith [OpenSRE](https://github.com/Tracer-Cloud/opensre) installed, run \`opensre\` and ask:\n\n${fence(`fix failing checks on ${r.repo}#${r.pull_requests[0]}`)}\n\nIt pushes a fix to the PR branch for review and never pushes to a protected branch.\n</details>`);
  }
  out.push("", `<sub>Triaged by svlynna CI Triage · ${t.classified_by === "claude" ? "Claude" : esc(t.classified_by)}${t.evidence_dropped ? ` · ${t.evidence_dropped} quoted line(s) not found in the log were dropped` : ""}</sub>`);
  return out.join("\n");
}

export function slackMessage(ctx, t) {
  const r = ctx.run || {};
  const link = r.url ? `<${r.url}|${r.workflow} #${r.id}>` : r.workflow || "CI run";
  const ev = t.evidence?.[0];
  return {
    text: `${t.ci_caused ? ":large_yellow_circle:" : ":red_circle:"} ${t.headline}`,
    blocks: [
      { type: "section", text: { type: "mrkdwn", text: `${t.ci_caused ? ":large_yellow_circle: *CI problem*" : ":red_circle: *Code problem*"}  ${t.headline}\n${link} on \`${r.branch || "?"}\` · ${CATEGORIES[t.category]} · ${t.confidence} confidence` } },
      { type: "section", text: { type: "mrkdwn", text: `${t.root_cause}\n*Next:* ${t.suggested_fix}` } },
      ev ? { type: "context", elements: [{ type: "mrkdwn", text: `\`${String(ev.quote).slice(0, 180).replace(/`/g, "'")}\` (${ev.job}, line ${ev.line})` }] } : null,
    ].filter(Boolean),
  };
}

export function jsonReport(ctx, t) {
  return { run: ctx.run, jobs: (ctx.jobs || []).map(({ signal, ...j }) => ({ ...j, total_lines: signal?.total_lines ?? null })), history: ctx.history, changed_files: ctx.changed_files, triage: t, generated_at: new Date().toISOString() };
}
