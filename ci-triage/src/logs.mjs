// Cut a GitHub Actions job log down to the part that explains the failure.
// Line numbers refer to the cleaned log (1-based), so evidence quoted by the
// model can be checked against the real log afterwards.

const TS = /^\uFEFF?\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z ?/;
const ANSI = /\x1b\[[0-9;?]*[ -\/]*[@-~]/g;

export function cleanLog(raw) {
  return String(raw ?? "").replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(TS, "").replace(ANSI, "").replace(/\s+$/, ""));
}

// Each pattern scores how strongly a line points at the failure.
const SIGNALS = [
  [/^##\[error\]/, 10],
  [/\bProcess completed with exit code [1-9]\d*/, 6],
  [/\b(AssertionError|AssertError|assert(ion)? failed|expect\(.*\)\.to|Expected .* (to|but) )/i, 8],
  [/^\s*(FAIL|FAILED|✕|×|✗)\b|\bFAILED\b|\b\d+ (failed|failing)\b/, 7],
  [/\bTraceback \(most recent call last\)|^\s*File ".*", line \d+|^\w+(Error|Exception): /, 7],
  [/\bnpm ERR!|\bERR_PNPM_|\byarn(pkg)? error\b|error\s+TS\d{3,5}:|\berror\[E\d+\]|^error: /i, 7],
  [/\b(ERESOLVE|ResolutionImpossible|No matching distribution|Could not resolve dependencies|version solving failed|404 Not Found.*(registry|npm|pypi))/i, 8],
  [/\b(ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|socket hang up|Connection reset by peer|TLS handshake timeout|429 Too Many Requests|502 Bad Gateway|503 Service Unavailable)\b/i, 7],
  [/\b(Killed|OOMKilled|out of memory|JavaScript heap out of memory|No space left on device|lost communication with the server|runner has received a shutdown signal)\b/i, 9],
  [/\b(timed out|timeout of \d+ ?ms exceeded|exceeded the maximum execution time|The operation was canceled)\b/i, 6],
  [/\b(401 Unauthorized|403 Forbidden|Bad credentials|Resource not accessible by integration|permission denied|secret .* (not set|missing|empty)|Input required and not supplied)\b/i, 8],
  [/\b(panic:|fatal:|FATAL|Segmentation fault|core dumped)\b/, 6],
  [/\b(error|Error|ERROR)\b/, 2],
];

export function scoreLine(line) {
  let s = 0;
  for (const [re, w] of SIGNALS) if (re.test(line)) s = Math.max(s, w);
  return s;
}

/** Which "Run <command>" group each line belongs to: GitHub marks steps with ##[group]Run … */
export function stepOf(lines) {
  const steps = new Array(lines.length);
  let current = null;
  lines.forEach((l, i) => {
    const m = l.match(/^##\[group\](?:Run )?(.*)$/);
    if (m) current = m[1].trim().slice(0, 120);
    steps[i] = current;
  });
  return steps;
}

/**
 * The excerpt sent to the model: windows around the strongest signal lines
 * (later lines win ties: the final error usually explains the failure), plus
 * the end of the log. Bounded by maxChars.
 */
export function extractSignal(raw, { maxChars = 12000, before = 8, after = 4, tail = 25 } = {}) {
  const lines = cleanLog(raw);
  const steps = stepOf(lines);
  const scored = lines.map((text, i) => ({ i, s: scoreLine(text) })).filter((x) => x.s >= 6);
  scored.sort((a, b) => b.s - a.s || b.i - a.i);
  const keep = new Set();
  for (let i = Math.max(0, lines.length - tail); i < lines.length; i++) keep.add(i);
  let budget = maxChars;
  const take = (i) => { if (!keep.has(i) && i >= 0 && i < lines.length) { keep.add(i); budget -= lines[i].length + 8; } };
  for (const { i } of scored) {
    if (budget <= 0) break;
    for (let k = i - before; k <= i + after; k++) take(k);
  }
  const idx = [...keep].sort((a, b) => a - b);
  const out = [];
  let prev = -2, size = 0;
  for (const i of idx) {
    if (lines[i].startsWith("##[endgroup]")) continue;
    const row = `${String(i + 1).padStart(5)} | ${lines[i].slice(0, 400)}`;
    const gap = i !== prev + 1 && out.length;
    if (size + row.length + (gap ? 8 : 0) > maxChars) break;
    if (gap) { out.push("  ... |"); size += 8; }
    out.push(row);
    size += row.length + 1;
    prev = i;
  }
  const top = scored[0];
  return {
    excerpt: out.join("\n"),
    total_lines: lines.length,
    signal_lines: scored.length,
    failing_step: top ? steps[top.i] : steps.findLast?.((s) => s) ?? null,
    lines,
  };
}

/** Keep only evidence whose quote really appears on (or within 2 lines of) the cited line. */
export function verifyEvidence(evidence, lines) {
  const norm = (s) => String(s).replace(/\s+/g, " ").trim().toLowerCase();
  return (evidence || []).map((e) => {
    const q = norm(e.quote);
    if (!q) return { ...e, verified: false };
    const n = Number(e.line);
    let hit = null;
    if (Number.isInteger(n)) for (const k of [n, n - 1, n + 1, n - 2, n + 2]) if (lines[k - 1] != null && norm(lines[k - 1]).includes(q)) { hit = k; break; }
    if (hit == null) { const j = lines.findIndex((l) => norm(l).includes(q)); if (j >= 0) hit = j + 1; }
    return hit == null ? { ...e, verified: false } : { ...e, line: hit, verified: true };
  });
}
