// Where the report goes: job summary, PR comment (updated, never duplicated),
// a label, Slack, and an optional single automatic re-run.
import { appendFileSync } from "node:fs";
import { MARKER, slackMessage } from "./report.mjs";

export async function upsertComment(gh, repo, pr, body) {
  const comments = await gh.comments(repo, pr);
  const mine = comments.find((c) => String(c.body || "").startsWith(MARKER));
  return mine ? gh.updateComment(repo, mine.id, body) : gh.createComment(repo, pr, body);
}

export async function publish({ gh, ctx, triage, markdown, opts, env = process.env, fetchImpl = fetch, log = console.log }) {
  const done = [];
  const r = ctx.run;
  if (env.GITHUB_STEP_SUMMARY) { appendFileSync(env.GITHUB_STEP_SUMMARY, markdown + "\n"); done.push("job summary"); }
  if (opts.comment && gh && r.pull_requests?.length) {
    for (const pr of r.pull_requests) {
      try { await upsertComment(gh, r.repo, pr, markdown); done.push(`comment on #${pr}`); } catch (e) { log(`Couldn't comment on #${pr}: ${e.message}`); }
      if (opts.label && triage.category === "flaky_test") { try { await gh.addLabels(r.repo, pr, [opts.label]); done.push(`label ${opts.label}`); } catch (e) { log(`Couldn't label #${pr}: ${e.message}`); } }
    }
  }
  if (opts.slackWebhook) {
    try {
      const res = await fetchImpl(opts.slackWebhook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(slackMessage(ctx, triage)) });
      if (!res.ok) throw new Error(`Slack answered ${res.status}`);
      done.push("Slack");
    } catch (e) { log(`Couldn't post to Slack: ${e.message}`); }
  }
  // At most one automatic re-run, only for CI-caused failures the triage thinks will pass.
  if (opts.autoRerun && gh && triage.ci_caused && triage.rerun_recommended && r.attempt === 1 && r.id) {
    try { await gh.rerunFailed(r.repo, r.id); done.push("re-ran failed jobs"); } catch (e) { log(`Couldn't re-run: ${e.message}`); }
  }
  return done;
}
