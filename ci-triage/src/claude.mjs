// Classify one failed run with Claude (structured output against TRIAGE_SCHEMA).
import { DEFAULT_MODEL, SYSTEM_PROMPT, TRIAGE_SCHEMA } from "./schema.mjs";

export class TriageError extends Error {}

export function buildPrompt(ctx) {
  const r = ctx.run || {};
  const lines = [
    `Repository: ${r.repo || "unknown"}`,
    `Workflow: ${r.workflow || "unknown"}   Event: ${r.event || "unknown"}   Branch: ${r.branch || "unknown"}   Attempt: ${r.attempt || 1}`,
    r.commit_message ? `Commit: ${r.sha?.slice(0, 7) || ""} ${String(r.commit_message).split("\n")[0].slice(0, 200)}` : null,
    ctx.changed_files?.length ? `Files changed by this commit (${ctx.changed_files.length}): ${ctx.changed_files.slice(0, 40).join(", ")}` : null,
    ctx.history ? `History: ${ctx.history.summary}` : null,
  ].filter(Boolean);
  if (ctx.startup_failure) lines.push("", "No job ran: GitHub failed the run before starting any job.");
  for (const j of ctx.jobs || []) {
    lines.push("", `<job name="${j.name}" failed_step="${j.failed_step || "unknown"}" total_lines="${j.signal?.total_lines ?? "?"}">`, j.signal?.excerpt || "(no log available)", "</job>");
  }
  return lines.join("\n");
}

export async function triageWithClaude(client, ctx, { model = DEFAULT_MODEL, Anthropic } = {}) {
  let res;
  try {
    res = await client.messages.create({
      model,
      max_tokens: 2048,
      system: SYSTEM_PROMPT,
      output_config: { format: { type: "json_schema", schema: TRIAGE_SCHEMA } },
      messages: [{ role: "user", content: buildPrompt(ctx) }],
    });
  } catch (err) {
    if (Anthropic && err instanceof Anthropic.AuthenticationError) throw new TriageError("The Anthropic API key was rejected.");
    if (Anthropic && err instanceof Anthropic.RateLimitError) throw new TriageError("Claude rate limit reached. Try again in a minute.");
    if (Anthropic && err instanceof Anthropic.APIConnectionError) throw new TriageError("Couldn't reach the Claude API.");
    if (Anthropic && err instanceof Anthropic.APIError) throw new TriageError(`Claude API error ${err.status}: ${err.message}`);
    throw err;
  }
  if (res.stop_reason === "refusal") throw new TriageError("Claude declined to triage this log.");
  if (res.stop_reason === "max_tokens") throw new TriageError("Claude's answer was cut off.");
  const block = res.content.find((b) => b.type === "text");
  if (!block) throw new TriageError("Claude returned no answer.");
  try {
    return JSON.parse(block.text);
  } catch {
    throw new TriageError("Claude's answer was not valid JSON.");
  }
}
