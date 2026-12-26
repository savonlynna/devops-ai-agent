// The triage answer, the same whether it comes from Claude or from the offline rules.

export const DEFAULT_MODEL = "claude-haiku-5-5";

export const CATEGORIES = {
  code_change: "Code change",
  flaky_test: "Flaky (passes on re-run)",
  dependency: "Dependency",
  infrastructure: "Runner or network",
  configuration: "Pipeline config",
  permissions_secrets: "Permissions or secrets",
  timeout: "Timeout",
  unknown: "Unclear",
};

export const TRIAGE_SCHEMA = {
  type: "object",
  properties: {
    category: { type: "string", enum: Object.keys(CATEGORIES) },
    ci_caused: { type: "boolean", description: "true when CI itself is at fault (runner, network, flaky test, outside service, pipeline setup), false when the code change caused it" },
    confidence: { type: "string", enum: ["high", "medium", "low"] },
    headline: { type: "string", description: "Max 14 words, plain language, names the failing thing" },
    root_cause: { type: "string", description: "2-4 sentences: what failed and why, based only on the log and context" },
    evidence: {
      type: "array",
      description: "1-4 log lines that prove the root cause, quoted exactly as they appear after the line number",
      items: {
        type: "object",
        properties: {
          job: { type: "string" },
          line: { type: "integer", description: "The line number shown before | in the excerpt" },
          quote: { type: "string", description: "Exact text from that line, at least 12 characters" },
          why: { type: "string", description: "What this line shows, one short sentence" },
        },
        required: ["job", "line", "quote", "why"],
        additionalProperties: false,
      },
    },
    suggested_fix: { type: "string", description: "Concrete next step for the person who owns the fix" },
    reproduce: { type: "array", items: { type: "string" }, description: "Shell commands to reproduce or verify locally; empty if not applicable" },
    rerun_recommended: { type: "boolean", description: "true only when a re-run is likely to pass without any change" },
    owner: { type: "string", enum: ["pr_author", "platform_team", "dependency_owner", "unknown"] },
  },
  required: ["category", "ci_caused", "confidence", "headline", "root_cause", "evidence", "suggested_fix", "reproduce", "rerun_recommended", "owner"],
  additionalProperties: false,
};

export const SYSTEM_PROMPT = `You triage failed CI runs for a software team. You get context about one failed GitHub Actions run and excerpts of the failed jobs' logs, with line numbers.
Decide why the run failed and whether CI or the code change is at fault:
- code_change: the commit broke a test, build, lint or type check. ci_caused=false.
- flaky_test: a test that fails intermittently (timing, ordering, shared state); strong sign: the same commit passed before or after. ci_caused=true.
- dependency: a package could not be resolved, a new upstream release broke the build, or a lockfile mismatch. ci_caused=false if the commit changed dependencies, otherwise true.
- infrastructure: runner lost, out of memory or disk, network or registry errors, rate limits, outside service down. ci_caused=true.
- configuration: the workflow file, action versions, matrix or environment setup is wrong. ci_caused=true unless the commit changed the workflow.
- permissions_secrets: missing or expired secret, token scope, 401/403. ci_caused=true.
- timeout: a job or step hit its time limit; say what was slow if the log shows it.
Rules: use only the log and the context given. Quote evidence exactly from the excerpt lines, with the line number shown before "|". Recommend a re-run only when it would likely pass with no change. If the log does not show the cause, say so and use category unknown with low confidence. Never include secrets or tokens from the log in your answer.`;
