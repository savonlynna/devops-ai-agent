// Offline triage: pattern rules over the cleaned log plus run history.
// Used when no Anthropic key is set, and as a cross-check in the report.

const RULES = [
  { category: "infrastructure", ci: true, rerun: true, owner: "platform_team",
    re: /\b(lost communication with the server|runner has received a shutdown signal|No space left on device|OOMKilled|JavaScript heap out of memory|out of memory|Killed)/i,
    headline: "The runner ran out of resources or went away", why: "The runner ran out of memory or disk, or lost contact.", fix: "Re-run once. If it repeats, give the job a larger runner, free disk space, or raise the memory limit (for Node: NODE_OPTIONS=--max-old-space-size)." },
  { category: "permissions_secrets", ci: true, rerun: false, owner: "platform_team",
    re: /\b(401 Unauthorized|403 Forbidden|Bad credentials|Resource not accessible by integration|Input required and not supplied|secret .* (not set|missing|empty)|authentication required|denied: requested access)/i,
    headline: "A secret or token is missing or lacks permission", why: "The service refused the credentials this job used.", fix: "Check that the secret exists for this repository/environment and that the workflow's permissions block grants the scope used. Forked PRs don't receive secrets." },
  { category: "dependency", ci: null, rerun: false, owner: "dependency_owner",
    re: /\b(ERESOLVE|ResolutionImpossible|No matching distribution found|Could not resolve dependencies|version solving failed|ETARGET|No matching version found|lockfile.*(out of date|needs to be updated)|frozen-lockfile|npm ci can only install packages when)/i,
    headline: "Dependencies could not be installed", why: "The package manager couldn't resolve the dependency tree.", fix: "Reproduce the install locally with a clean cache, then pin or update the conflicting package and commit the lockfile." },
  { category: "infrastructure", ci: true, rerun: true, owner: "platform_team",
    re: /\b(ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|socket hang up|Connection reset by peer|TLS handshake timeout|429 Too Many Requests|502 Bad Gateway|503 Service Unavailable|Temporary failure in name resolution)/i,
    headline: "A network call to an outside service failed", why: "A download or API call failed at the network level.", fix: "Re-run. If it keeps happening, add retries or a cache for that download, or mirror the registry." },
  { category: "timeout", ci: null, rerun: false, owner: "unknown",
    re: /\b(exceeded the maximum execution time|The job running on runner .* has exceeded|timeout of \d+ ?ms exceeded|Timed out after|timed out)/i,
    headline: "A job or test hit its time limit", why: "Something ran past its time limit.", fix: "Find the slow step in the log; if a test waits on a network or a sleep, mock it or raise its timeout. Raise timeout-minutes only if the work genuinely grew." },
  { category: "configuration", ci: true, rerun: false, owner: "platform_team",
    re: /\b(Unable to resolve action|Can't find 'action\.yml'|Invalid workflow file|Unrecognized named-value|is not a valid event|Unexpected value|No such file or directory.*\.ya?ml)/i,
    headline: "The workflow configuration is invalid", why: "GitHub rejected the workflow definition.", fix: "Fix the workflow file or action reference named in the error, then push again." },
  { category: "code_change", ci: false, rerun: false, owner: "pr_author",
    re: /(\b(Expected|Received):|● |\S+:\d+(:\d+)?: error:|^[A-Z]{1,3}\d{3,4} [A-Z]|\b\w+(Error|Exception): |\bAssertionError|\bassert(ion)? failed|\bexpect\(|Expected .* (to|but)|\d+ (failed|failing)|FAILED |FAIL |error TS\d{3,5}:|SyntaxError|TypeError|ReferenceError|NameError|ModuleNotFoundError|ImportError|cannot find symbol|error\[E\d+\]|✖ \d+ problems?|\d+ errors?)/,
    headline: "Tests or checks fail on this change", why: "The test, compiler or linter output naming the failure.", fix: "Run the failing test or check locally on this commit and fix the code or the test it broke." },
];

function specificity(t) {
  if (/\S+:\d+(:\d+)?: error:|^[A-Z]{1,3}\d{3,4} [A-Z]|\b(Expected|Received):|AssertionError|^E\s+\w+(Error|Exception)|error TS\d+|FATAL ERROR|\b\d{3} Forbidden|ERESOLVE could not|Could not resolve dependency|peer \S+ from|request to \S+ failed/.test(t)) return 3;
  if (/●|^FAILED \S+::|^FAIL \S+|\w+(Error|Exception): /.test(t)) return 2;
  return 1;
}

export function triageByRules(ctx) {
  const jobs = ctx.jobs || [];
  const lines = jobs.flatMap((j) => (j.signal?.lines || []).map((text, i) => ({ job: j.name, line: i + 1, text })));
  const hist = ctx.history || {};
  const stepFor = (name) => jobs.find((j) => j.name === name)?.failed_step || null;
  let hit = null;
  for (const rule of RULES) {
    const matches = lines.filter((l) => rule.re.test(l.text));
    if (!matches.length) continue;
    // Quote the most specific lines (the assertion or error itself, not the summary counts);
    // among equals, later lines explain the failure better.
    const ranked = matches.map((l, k) => ({ l, k, s: specificity(l.text) })).sort((a, b) => b.s - a.s || b.k - a.k);
    const found = ranked.slice(0, 2).map((x) => x.l).sort((a, b) => a.line - b.line);
    hit = { rule, found };
    break;
  }
  const depsChanged = (ctx.changed_files || []).some((f) => /(^|\/)(package(-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|requirements.*\.txt|poetry\.lock|uv\.lock|pyproject\.toml|go\.(mod|sum)|Cargo\.(toml|lock)|Gemfile(\.lock)?)$/.test(f));
  const workflowChanged = (ctx.changed_files || []).some((f) => f.startsWith(".github/workflows/"));

  const unreadable = jobs.length > 0 && jobs.every((j) => !(j.signal?.lines || []).length && j.log_error);
  if (unreadable) {
    return finish("unknown", false, "low", "The job logs couldn't be read",
      `GitHub didn't return the failed jobs' logs (${jobs[0].log_error}). GitHub serves job logs only to authenticated requests, even for public repositories.`,
      [], "Run the triage with a GitHub token that can read Actions (actions:read). Inside GitHub Actions the workflow token is used automatically.", false, "unknown");
  }
  if (ctx.startup_failure) {
    return finish("configuration", !workflowChanged, "medium", "The run failed before any job started",
      `GitHub couldn't start any job in this run. That usually means the workflow file is invalid, an action or reusable workflow it references can't be found, or a job needed approval.${workflowChanged ? " This commit changed a workflow file." : ""}`,
      [], "Open the run page: GitHub shows the exact error as an annotation at the top. Validate the workflow file (actionlint), then push again.", false, workflowChanged ? "pr_author" : "platform_team");
  }
  // Same commit has passed before: CI, not the code, is at fault (OpenSRE calls this a reliability failure).
  if (hist.same_sha_passed && (!hit || hit.rule.category === "code_change" || hit.rule.category === "timeout")) {
    const ev = hit?.found || [];
    return finish("flaky_test", true, "medium", "Same commit passed in another run: flaky, not the code",
      `This exact commit passed in an earlier run, so the code is unlikely to be at fault. ${ev.length ? `The failure shows up at line ${ev.at(-1).line}.` : ""}`.trim(),
      ev, "Re-run the failed jobs. If the same step fails intermittently again, quarantine it (or the test) and fix its timing, shared state or outside dependency.", true, "platform_team");
  }
  if (!hit) {
    const last = lines.filter((l) => /##\[error\]|exit code/.test(l.text)).slice(-1);
    return finish("unknown", false, "low", "The log doesn't show a clear cause",
      "No known failure pattern was found in the failed jobs' logs.", last, "Open the job log at the failing step; if the step printed nothing, re-run with debug logging (ACTIONS_STEP_DEBUG=true).", false, "unknown");
  }
  const { rule, found } = hit;
  let ci = rule.ci;
  if (rule.category === "dependency") ci = !depsChanged;
  if (rule.category === "configuration" && workflowChanged) ci = false;
  if (rule.category === "timeout") ci = false;
  const owner = rule.category === "configuration" && workflowChanged ? "pr_author" : rule.category === "dependency" && depsChanged ? "pr_author" : rule.owner;
  return finish(rule.category, ci, found.length > 1 ? "medium" : "low", rule.headline,
    `${rule.headline}. In job "${found[0].job}"${stepFor(found[0].job) ? `, step "${stepFor(found[0].job)}"` : ""}, the log shows: ${found.map((l) => `"${l.text.trim().slice(0, 140)}"`).join(" and ")}.${rule.category === "dependency" ? (depsChanged ? " This commit changed dependency files." : " This commit didn't touch dependency files, so an upstream release or registry change is likely.") : ""}`,
    found, rule.fix, rule.rerun, owner, rule.why);

  function finish(category, ci_caused, confidence, headline, root_cause, ev, suggested_fix, rerun_recommended, owner, why = "The failing step's output at this point.") {
    return {
      category, ci_caused, confidence, headline, root_cause,
      evidence: ev.map((l) => ({ job: l.job, line: l.line, quote: l.text.trim().slice(0, 300), why })),
      suggested_fix, reproduce: [], rerun_recommended, owner,
    };
  }
}
