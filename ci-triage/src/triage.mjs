// One triage: classify with Claude when a key is available, otherwise with the
// offline rules; then check every quoted evidence line against the real log.
import { triageWithClaude } from "./claude.mjs";
import { triageByRules } from "./rules.mjs";
import { verifyEvidence } from "./logs.mjs";

export async function triage(ctx, { client = null, Anthropic, model, log = () => {} } = {}) {
  let result, classified_by;
  if (client) {
    try {
      result = await triageWithClaude(client, ctx, { model, Anthropic });
      classified_by = "claude";
    } catch (e) {
      log(`Claude triage failed (${e.message}); falling back to offline rules.`);
      result = triageByRules(ctx);
      classified_by = "rules (Claude unavailable)";
    }
  } else {
    result = triageByRules(ctx);
    classified_by = "rules";
  }
  const byJob = new Map((ctx.jobs || []).map((j) => [j.name, j.signal?.lines || []]));
  const all = (ctx.jobs || []).flatMap((j) => j.signal?.lines || []);
  const evidence = (result.evidence || []).map((e) => verifyEvidence([e], byJob.get(e.job) || all)[0]);
  const verified = evidence.filter((e) => e.verified);
  return {
    ...result,
    evidence: verified,
    evidence_dropped: evidence.length - verified.length,
    classified_by,
    // Low confidence when the model's quotes couldn't be found in the log.
    confidence: verified.length === 0 && evidence.length > 0 ? "low" : result.confidence,
  };
}
