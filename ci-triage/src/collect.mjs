// Gather everything the triage needs about one failed run.
import { extractSignal } from "./logs.mjs";
import { checkRepo } from "./github.mjs";

export async function collectRun(gh, repo, runId, { maxJobs = 3, maxChars = 12000 } = {}) {
  checkRepo(repo);
  if (!/^\d+$/.test(String(runId))) throw new Error(`"${runId}" isn't a run id.`);
  const run = await gh.run(repo, runId);
  const { jobs = [] } = await gh.jobs(repo, runId);
  // Gate jobs ("CI Gate", "all green") only fail because others did: look at them last.
  const gate = (j) => /\b(gate|all[- ]?green|required|status[- ]check|ci[- ]ok)\b/i.test(j.name);
  const failed = jobs.filter((j) => ["failure", "timed_out", "cancelled"].includes(j.conclusion))
    .sort((a, b) => gate(a) - gate(b)).slice(0, maxJobs);
  const perJob = Math.max(3000, Math.floor((maxChars * 1.5) / Math.max(1, failed.length)));
  const jobData = [];
  for (const j of failed) {
    const failedStep = (j.steps || []).find((s) => s.conclusion === "failure" || s.conclusion === "timed_out");
    let signal = null, log_error = null;
    try {
      signal = extractSignal(await gh.jobLog(repo, j.id), { maxChars: perJob });
    } catch (e) {
      log_error = e.message;
    }
    jobData.push({ id: j.id, name: j.name, url: j.html_url, conclusion: j.conclusion, runner: j.runner_name || null, failed_step: failedStep?.name || signal?.failing_step || null, signal, log_error });
  }

  let changed_files = [], commit_message = run.head_commit?.message || "";
  try {
    const c = await gh.commit(repo, run.head_sha);
    changed_files = (c.files || []).map((f) => f.filename);
    commit_message ||= c.commit?.message || "";
  } catch {}

  const history = await runHistory(gh, repo, run).catch(() => null);
  return {
    run: {
      repo, id: run.id, url: run.html_url, workflow: run.name, workflow_id: run.workflow_id, event: run.event, branch: run.head_branch,
      sha: run.head_sha, attempt: run.run_attempt || 1, actor: run.actor?.login || null, title: run.display_title || null,
      commit_message, pull_requests: (run.pull_requests || []).map((p) => p.number), conclusion: run.conclusion,
      started_at: run.run_started_at || run.created_at, updated_at: run.updated_at,
    },
    jobs: jobData,
    // GitHub couldn't start any job: workflow file error, missing action or reusable workflow, or approval.
    startup_failure: jobData.length === 0 && ["failure", "startup_failure"].includes(run.conclusion),
    changed_files,
    history,
  };
}

/** Recent runs of the same workflow on the branch, and whether this exact commit ever passed. */
export async function runHistory(gh, repo, run) {
  const [branch, sameSha] = await Promise.all([
    gh.workflowRuns(repo, run.workflow_id, `&branch=${encodeURIComponent(run.head_branch || "")}`),
    gh.workflowRuns(repo, run.workflow_id, `&head_sha=${run.head_sha}`),
  ]);
  const recent = (branch.workflow_runs || []).filter((r) => r.id !== run.id && r.status === "completed").slice(0, 10);
  const same = (sameSha.workflow_runs || []).filter((r) => r.status === "completed");
  const same_sha_passed = same.some((r) => r.conclusion === "success");
  const streak = [];
  for (const r of recent) { if (r.conclusion === "failure") streak.push(r.id); else break; }
  const conclusions = recent.map((r) => (r.conclusion === "success" ? "pass" : r.conclusion || "?"));
  return {
    same_sha_passed,
    failing_streak: streak.length,
    recent: conclusions,
    summary: `${same_sha_passed ? "This exact commit passed in another run of this workflow. " : ""}Last ${conclusions.length} runs on ${run.head_branch}: ${conclusions.join(", ") || "none"}.${streak.length ? ` The branch has failed ${streak.length + 1} times in a row.` : ""}`,
  };
}
