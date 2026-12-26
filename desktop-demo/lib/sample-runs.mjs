// A week of fictional Actions runs for the Reliability screen in demo mode.
// Deterministic (seeded), so screenshots and tests are stable.
export function sampleRuns(now = Date.now()) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const wfs = [
    { name: "CI", per: 9, fail: 0.16, flaky: 0.55, min: 11 },
    { name: "API tests", per: 5, fail: 0.22, flaky: 0.8, min: 7 },
    { name: "Release", per: 1.2, fail: 0.18, flaky: 0.5, min: 19 },
    { name: "Publish image", per: 1.2, fail: 0.3, flaky: 0.1, min: 6 },
    { name: "Docs", per: 2, fail: 0.03, flaky: 0, min: 2 },
  ];
  const runs = [];
  let id = 12840000;
  for (let d = 7; d >= 0; d--) {
    for (const w of wfs) {
      const n = Math.round(w.per * (0.6 + rnd() * 0.8));
      for (let k = 0; k < n; k++) {
        const t = now - d * 864e5 + (k / Math.max(1, n)) * 864e5 * 0.9 - 864e5 * 0.95;
        if (t > now) continue;
        const branch = w.name === "Release" || w.name === "Publish image" ? "main" : rnd() < 0.3 ? "main" : `pr-${Math.floor(rnd() * 40)}`;
        const sha = (id * 2654435761 % 0xffffffff).toString(16).padStart(8, "0");
        const start = new Date(t).toISOString(), end = new Date(t + w.min * 60e3 * (0.7 + rnd() * 0.6)).toISOString();
        const base = { name: w.name, workflow_id: w.name, head_branch: branch, status: "completed", run_attempt: 1, run_started_at: start, created_at: start, html_url: `https://github.com/acme/storefront/actions/runs/${id}` };
        if (rnd() < w.fail) {
          runs.push({ ...base, id: id++, head_sha: sha, conclusion: "failure", updated_at: end });
          const later = new Date(t + 40 * 60e3).toISOString(), laterEnd = new Date(t + (40 + w.min) * 60e3).toISOString();
          if (rnd() < w.flaky) runs.push({ ...base, id: id++, head_sha: sha, conclusion: "success", run_started_at: later, created_at: later, updated_at: laterEnd });
          else if (d > 0 || rnd() < 0.5) runs.push({ ...base, id: id++, head_sha: sha + "f", conclusion: "success", run_started_at: later, created_at: later, updated_at: laterEnd });
        } else runs.push({ ...base, id: id++, head_sha: sha, conclusion: "success", updated_at: end });
      }
    }
  }
  // Keep the "Publish image" incident from the samples red on main right now.
  runs.push({ name: "Publish image", workflow_id: "Publish image", head_branch: "main", head_sha: "e2d4c881", status: "completed", run_attempt: 1, conclusion: "failure",
    run_started_at: new Date(now - 3 * 3600e3).toISOString(), created_at: new Date(now - 3 * 3600e3).toISOString(), updated_at: new Date(now - 2.9 * 3600e3).toISOString(), html_url: "https://github.com/acme/storefront/actions/runs/12851877", id: 12851877 });
  return runs;
}
