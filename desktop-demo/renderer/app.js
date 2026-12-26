// svlynna CI Triage Desk: UI. Plain DOM; all data goes in through textContent.
(() => {
  const desktop = window.svlynnaDesktop || null;
  const store = {
    get: (k, d) => { try { const v = localStorage.getItem("ctd." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set: (k, v) => localStorage.setItem("ctd." + k, JSON.stringify(v)),
  };
  const state = { view: "runs", mode: store.get("mode", "demo"), samples: [], selected: null, showReport: false, digest: null, digestRepo: "", adhoc: null, adhocError: null, busy: false, templates: null, tab: 0, status: null };
  const view = document.getElementById("view");
  // replaceChildren would print null as the text "null": drop empty slots first.
  const put = (...kids) => view.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));

  const CAT = { code_change: "Code change", flaky_test: "Flaky (passes on re-run)", dependency: "Dependency", infrastructure: "Runner or network", configuration: "Pipeline config", permissions_secrets: "Permissions or secrets", timeout: "Timeout", unknown: "Unclear" };
  const OWNER = { pr_author: "PR author", platform_team: "Platform / DevOps team", dependency_owner: "Dependency owner", unknown: "Unassigned" };

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "class") el.className = v;
      else if (k === "style") for (const [p, val] of Object.entries(v)) p.startsWith("--") ? el.style.setProperty(p, val) : (el.style[p] = val);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
    return el;
  }
  const vClass = (t) => (t.category === "unknown" ? "verdict-unknown" : t.ci_caused ? "verdict-ci" : "verdict-code");
  const vText = (t) => (t.category === "unknown" ? "Needs a look" : t.ci_caused ? "CI problem" : "Code problem");
  const byText = (t) => (t.classified_by === "claude" ? "Claude, live" : t.classified_by === "rules" ? "offline rules" : t.classified_by);

  // ---------- shell ----------
  const SCREENS = [["runs", "Failed runs"], ["reliability", "Reliability"], ["triage", "Triage a log"], ["setup", "Set up"], ["settings", "Settings"], ["about", "About"]];
  function nav() {
    const codeCount = state.samples.filter((s) => !s.triage.ci_caused).length;
    document.getElementById("nav").replaceChildren(...SCREENS.map(([id, label]) =>
      h("button", { class: "nav-btn", "aria-current": state.view === id ? "page" : null, onclick: () => go(id) }, label,
        id === "runs" && state.samples.length ? h("span", { class: "nav-count", title: `${codeCount} need a code fix` }, state.samples.length) : null)));
    document.getElementById("mode").replaceChildren(
      h("strong", {}, state.mode === "live" ? "Live mode" : "Demo mode"),
      state.mode === "live" ? "Failures are triaged by Claude with your key." : "Sample failures, triaged by the offline rules.");
  }
  function go(id) {
    state.view = id;
    nav();
    ({ runs, reliability, triage: triageView, setup, settings, about })[id]();
    view.scrollTop = 0;
    view.focus();
  }

  async function loadSamples() {
    if (!desktop) return;
    try { state.samples = await desktop.samples(state.mode); }
    catch (e) { state.samples = await desktop.samples("demo"); state.sampleNote = `Live triage failed (${e.message}); showing offline rules.`; }
    if (!state.selected || !state.samples.some((s) => s.id === state.selected)) state.selected = state.samples[0]?.id;
    nav();
    if (state.view === "runs") runs();
  }

  // ---------- Failed runs ----------
  function runs() {
    const sel = state.samples.find((s) => s.id === state.selected);
    put(
      h("div", { class: "head" }, h("div", {},
        h("h1", {}, "Failed runs"),
        h("p", {}, "Every red build, read for you: whose problem it is, the log lines that prove it, and the next step. This is what the GitHub Action posts on the pull request."))),
      !state.samples.length ? h("div", { class: "panel" }, h("span", { class: "spinner" }), "Triaging the sample failures…") :
      h("div", { class: "desk" },
        h("div", { class: "runs" },
          state.sampleNote ? h("p", { class: "err" }, state.sampleNote) : null,
          state.samples.map((s) => h("button", { class: `run ${vClass(s.triage)}`, "aria-current": String(s.id === state.selected), onclick: () => open(s.id) },
            h("div", { class: "run-top" }, h("span", { class: "run-verdict" }, vText(s.triage)), h("span", {}, CAT[s.triage.category])),
            h("div", { class: "run-h" }, s.triage.headline),
            h("div", { class: "run-meta" }, `${s.ctx.run.workflow} · ${s.ctx.jobs[0]?.name || ""} · ${s.ctx.run.branch}`))),
          h("p", { class: "small muted", style: { marginTop: "6px" } }, "Sample failures from a fictional repository, with synthetic logs.")),
        state.showReport ? reportView(sel) : detail(sel)));
  }

  function meterPos(t) {
    if (t.category === "unknown") return 50;
    const d = { high: 40, medium: 28, low: 12 }[t.confidence] ?? 20;
    return t.ci_caused ? 50 - d : 50 + d;
  }

  function detail(s, { adhoc = false } = {}) {
    const { ctx, triage: t } = s;
    const r = ctx.run;
    return h("div", { class: `detail ${vClass(t)}` },
      h("section", { class: "panel verdict" },
        h("div", {},
          h("div", {}, h("span", { class: "kicker" }, vText(t)), " ", h("span", { class: "pill" }, CAT[t.category]), " ", h("span", { class: "pill" }, `by ${byText(t)}`)),
          h("h2", {}, t.headline),
          h("p", { class: "cause" }, t.root_cause),
          h("div", { class: "ctx" },
            h("span", {}, h("b", {}, "Workflow "), `${r.workflow}${r.id ? ` #${r.id}` : ""}`),
            r.branch ? h("span", {}, h("b", {}, "Branch "), `${r.branch} @ ${String(r.sha || "").slice(0, 7)}`) : null,
            r.commit_message ? h("span", {}, h("b", {}, "Commit "), String(r.commit_message).split("\n")[0].slice(0, 90)) : null,
            ctx.history ? h("span", {}, h("b", {}, "History "), ctx.history.summary) : null)),
        h("div", { class: "meter", role: "img", "aria-label": `${vText(t)}, ${t.confidence} confidence` },
          h("h3", {}, "Who broke it?"),
          h("div", { class: "meter-track" }, h("div", { class: "meter-dot", style: { left: meterPos(t) + "%" } })),
          h("div", { class: "meter-ends" }, h("span", {}, h("b", {}, "CI"), "runner, network, flaky"), h("span", { style: { textAlign: "right" } }, h("b", {}, "This change"), "code, tests, deps")),
          h("div", { class: "meter-conf" }, `Confidence: ${t.confidence}. Owner: ${OWNER[t.owner] || t.owner}.`))),
      h("div", { class: "fix" }, h("b", {}, "What to do"), t.suggested_fix,
        t.reproduce?.length ? h("pre", {}, t.reproduce.join("\n")) : null,
        h("div", { class: "small", style: { marginTop: "6px" } }, t.rerun_recommended ? "A re-run of the failed jobs is likely to pass. The Action can do it once, automatically." : "A re-run alone is unlikely to fix this.")),
      h("div", { class: "actions" },
        adhoc ? null : h("button", { class: "btn", onclick: () => { state.showReport = true; runs(); } }, "Preview the PR comment"),
        h("button", { class: "btn", onclick: (e) => copy(s.markdown, e.target, "Copy report as Markdown") }, "Copy report as Markdown"),
        t.evidence_dropped ? h("span", { class: "note" }, `${t.evidence_dropped} quoted line(s) weren't found in the log and were left out.`) : null),
      ctx.jobs.map((j) => logPanel(j, t)));
  }

  function logPanel(job, t) {
    const hits = new Map((t.evidence || []).filter((e) => e.job === job.name || ctxSingle(t)).map((e) => [e.line, e]));
    const lines = job.lines || [];
    const show = new Set();
    for (const n of hits.keys()) for (let k = n - 6; k <= n + 3; k++) if (k >= 1 && k <= lines.length) show.add(k);
    if (!show.size) for (let k = Math.max(1, lines.length - 24); k <= lines.length; k++) show.add(k);
    const rows = [], notes = [];
    let prev = 0;
    for (const n of [...show].sort((a, b) => a - b)) {
      if (n !== prev + 1) rows.push(h("div", { class: "ll gap" }, h("span", { class: "n" }, "⋮"), h("span", { class: "t" }, prev ? `${n - prev - 1} lines hidden` : `${n - 1} lines before`)));
      const text = lines[n - 1] ?? "";
      const e = hits.get(n);
      if (e) notes.push({ row: rows.length, e });
      rows.push(h("div", { class: `ll${e ? " hit" : ""}${!e && /##\[error\]/.test(text) ? " err" : ""}` }, h("span", { class: "n" }, n), h("span", { class: "t" }, text.replace(/^##\[error\]/, "Error: ") || " ")));
      prev = n;
    }
    if (prev < lines.length) rows.push(h("div", { class: "ll gap" }, h("span", { class: "n" }, "⋮"), h("span", { class: "t" }, `${lines.length - prev} more lines`)));
    let lastTop = -99;
    const cards = notes.map(({ row, e }) => {
      const top = Math.max(8 + row * 20, lastTop + 64);
      lastTop = top;
      return h("div", { class: "note-card", style: { top: top + "px" } }, h("b", {}, `L${e.line}`), e.why);
    });
    return h("section", { class: "panel log-panel" },
      h("div", { class: "log-head" },
        h("h3", {}, job.url ? h("a", { href: job.url, target: "_blank", rel: "noreferrer" }, job.name) : job.name),
        h("span", { class: "step" }, job.failed_step ? `failed at: ${job.failed_step}` : ""),
        h("span", { class: "small muted" }, job.log_error ? `Log unavailable: ${job.log_error}` : `${job.total_lines.toLocaleString()} lines in the log, ${hits.size} quoted as evidence`)),
      h("div", { class: "log" }, h("div", { class: "log-lines" }, rows), h("div", { class: "margin", style: { minHeight: Math.max(rows.length * 20 + 16, lastTop + 70) + "px" } }, cards)));
  }
  const ctxSingle = () => false;

  // GitHub-style preview of the PR comment, built from the same triage data as the Markdown.
  function reportView(s) {
    const { ctx, triage: t } = s;
    const r = ctx.run;
    const row = (k, v) => (v ? h("tr", {}, h("td", {}, k), h("td", {}, v)) : null);
    return h("div", { class: "detail" },
      h("div", { class: "actions" },
        h("button", { class: "btn", onclick: () => { state.showReport = false; runs(); } }, "Back to the triage"),
        h("button", { class: "btn", onclick: (e) => copy(s.markdown, e.target, "Copy Markdown") }, "Copy Markdown"),
        h("span", { class: "note" }, "Posted once per pull request and updated on later failures, so the thread never fills up with bot comments.")),
      h("div", { class: "gh gh-box" },
        h("div", { class: "gh-top" }, h("b", {}, "ci-triage"), " bot commented on pull request ", h("b", {}, `#${r.pull_requests?.[0] ?? "—"}`)),
        h("div", { class: "gh-body" },
          h("h2", {}, `${t.ci_caused ? "🟡" : "🔴"} CI triage: ${t.headline}`),
          h("p", {}, h("b", {}, vText(t)), t.ci_caused ? ": the code change is probably not at fault" : ": this change needs a fix", ` · ${CAT[t.category]} · confidence ${t.confidence}`),
          h("table", {}, h("tbody", {},
            row("Workflow", `${r.workflow} #${r.id}`), row("Branch", r.branch ? `${r.branch} at ${String(r.sha).slice(0, 7)}` : null),
            row("Commit", r.commit_message), row("Trigger", r.event), row("Failed", ctx.jobs.map((j) => `${j.name}${j.failed_step ? " → " + j.failed_step : ""}`).join(", ")),
            row("History", ctx.history?.summary))),
          h("h3", {}, "What happened"), h("p", {}, t.root_cause),
          t.evidence?.length ? [h("h3", {}, "Evidence from the log"), t.evidence.map((e) => [h("p", {}, h("b", {}, e.job), `, line ${e.line}: ${e.why}`), h("pre", {}, e.quote)])] : null,
          h("h3", {}, "What to do"), h("p", {}, t.suggested_fix),
          h("p", { style: { marginTop: "8px" } }, `Owner: ${OWNER[t.owner]}. ${t.rerun_recommended ? "A re-run of the failed jobs is likely to pass." : "A re-run alone is unlikely to fix this."}`),
          !t.ci_caused && r.pull_requests?.length ? h("p", { style: { marginTop: "10px" } }, "▸ Let an agent fix it: ", h("code", {}, `opensre → fix failing checks on ${r.repo}#${r.pull_requests[0]}`)) : null,
          h("div", { class: "sub" }, `Triaged by svlynna CI Triage · ${byText(t)}`))));
  }

  function open(id) { state.selected = id; state.showReport = false; if (state.view !== "runs") go("runs"); else runs(); }
  function showReport() { state.showReport = true; runs(); }

  async function copy(text, btn, label) {
    try { await navigator.clipboard.writeText(text); btn.textContent = "Copied"; } catch { btn.textContent = "Couldn't copy"; }
    setTimeout(() => (btn.textContent = label), 1500);
  }

  // ---------- Reliability ----------
  async function reliability() {
    const repoIn = h("input", { id: "rel-repo", placeholder: "owner/name (public, or with your GitHub token)", value: state.digestRepo });
    const err = h("p", { class: "err" });
    const body = h("div", {});
    put(
      h("div", { class: "head" }, h("div", {},
        h("h1", {}, "Reliability, last 7 days"),
        h("p", {}, "How much unreliable CI costs. A failure counts as CI's fault when the same commit later passed, and as the code's when only a new commit fixed it: the same test OpenSRE uses.")),
        h("form", { class: "row", onsubmit: async (e) => { e.preventDefault(); state.digestRepo = repoIn.value.trim(); await loadDigest(err, body); } },
          h("div", { class: "field" }, h("label", { for: "rel-repo" }, "Analyse a real repository"), repoIn),
          h("button", { class: "btn", type: "submit", style: { alignSelf: "end" } }, "Analyse"))),
      err, body);
    if (!state.digest) await loadDigest(err, body); else drawDigest(body);
  }
  async function loadDigest(err, body) {
    if (!desktop) return;
    body.replaceChildren(h("div", { class: "panel" }, h("span", { class: "spinner" }), state.digestRepo ? `Reading the last 7 days of runs from ${state.digestRepo}…` : "Loading sample history…"));
    try { state.digest = await desktop.digest(state.digestRepo ? { repo: state.digestRepo, days: 7 } : {}); err.textContent = ""; }
    catch (e) { err.textContent = e.message; if (!state.digest) state.digest = await desktop.digest({}); }
    drawDigest(body);
  }
  function drawDigest(body) {
    const { analysis: a, repo, sample } = state.digest;
    const pct = (x) => `${Math.round(x * 100)}%`;
    const caused = a.ci_caused + a.code_caused + a.unresolved || 1;
    const maxF = Math.max(1, ...a.workflows.map((w) => w.failed));
    body.replaceChildren(
      h("p", { class: "small muted", style: { margin: "0 0 10px" } }, sample ? "Sample history for a fictional repository (acme/storefront)." : `Real data from ${repo}.${a.capped_since ? ` Busy repository: covers runs since ${a.capped_since.slice(0, 16).replace("T", " ")} UTC.` : ""}`),
      h("div", { class: "kpis" },
        kpi(a.runs.toLocaleString(), "completed runs"),
        kpi(`${a.failed} (${pct(a.failure_rate)})`, "failed"),
        kpi(`${Math.round(a.minutes_lost / 6) / 10} h`, "runner time in failed runs"),
        kpi(String(a.red_now.length), a.red_now.length === 1 ? "workflow red on main now" : "workflows red on main now")),
      h("section", { class: "panel split" },
        h("h3", {}, "Whose fault were the failures?"),
        h("div", { class: "split-bar", role: "img", "aria-label": `${a.ci_caused} CI, ${a.code_caused} code, ${a.unresolved} not yet green` },
          a.ci_caused ? h("div", { style: { width: (a.ci_caused / caused) * 100 + "%", background: "var(--ci)" } }, `${a.ci_caused} CI`) : null,
          a.code_caused ? h("div", { style: { width: (a.code_caused / caused) * 100 + "%", background: "var(--code)" } }, `${a.code_caused} code`) : null,
          a.unresolved ? h("div", { style: { width: (a.unresolved / caused) * 100 + "%", background: "#8C96A6" } }, `${a.unresolved} open`) : null),
        h("div", { class: "split-legend" },
          h("span", {}, h("i", { style: { background: "var(--ci)" } }), "CI: the same commit passed later (flaky, runner, network)"),
          h("span", {}, h("i", { style: { background: "var(--code)" } }), "Code: fixed by a new commit"),
          h("span", {}, h("i", { style: { background: "#8C96A6" } }), "Not green yet"))),
      h("div", { class: "two" },
        h("section", { class: "panel" }, h("h3", {}, "By workflow"),
          h("table", { class: "wf" },
            h("thead", {}, h("tr", {}, h("th", {}, "Workflow"), h("th", { class: "num" }, "Runs"), h("th", { class: "num" }, "Failed"), h("th", { class: "num" }, "CI-caused"), h("th", { class: "bar-cell" }, ""))),
            h("tbody", {}, a.workflows.slice(0, 8).map((w) => h("tr", {},
              h("td", {}, w.name), h("td", { class: "num" }, w.runs), h("td", { class: "num" }, w.failed), h("td", { class: "num" }, w.ci),
              h("td", { class: "bar-cell" }, h("div", { class: "mini", title: `${w.failed} failed, ${w.ci} CI-caused` },
                h("div", { style: { width: (Math.min(w.ci, w.failed) / maxF) * 100 + "%", background: "var(--ci)" } }),
                h("div", { style: { width: (Math.max(0, w.failed - w.ci) / maxF) * 100 + "%", background: "var(--code)" } })))))))),
        h("div", { style: { display: "grid", gap: "14px" } },
          a.red_now.length ? h("section", { class: "panel red-now" }, h("h3", {}, "Red on the default branch now"), h("ul", {}, a.red_now.map((r) => h("li", {}, h("a", { href: r.url, target: "_blank", rel: "noreferrer" }, r.name), ` since ${r.since.slice(5, 16).replace("T", " ")} UTC`)))) : null,
          h("section", { class: "panel" }, h("h3", {}, "Every Monday"), h("p", { class: "small", style: { marginTop: "4px", color: "var(--ink-2)" } }, "The digest workflow keeps one issue updated with this report, so the team sees the trend without another dashboard."),
            h("div", { class: "row" }, h("button", { class: "btn", onclick: (e) => copy(state.digest.markdown, e.target, "Copy digest Markdown") }, "Copy digest Markdown"))))));
  }
  const kpi = (v, l) => h("div", { class: "panel kpi" }, h("div", { class: "v" }, v), h("div", { class: "l" }, l));

  // ---------- Triage a log / a run ----------
  function triageView() {
    const ta = h("textarea", { id: "log-text", placeholder: "Paste the output of a failed job, from any CI system…", spellcheck: "false" });
    const nameIn = h("input", { id: "log-name", placeholder: "build", value: "" });
    const runIn = h("input", { id: "run-url", placeholder: "https://github.com/owner/repo/actions/runs/1234567890" });
    const file = h("input", { type: "file", accept: ".log,.txt", style: { display: "none" }, onchange: async () => { const f = file.files[0]; if (f) { ta.value = await f.text(); nameIn.value ||= f.name; } } });
    put(
      h("div", { class: "head" }, h("div", {},
        h("h1", {}, "Triage a log"),
        h("p", {}, `Paste a log from any CI system, or point at a GitHub Actions run. ${state.mode === "live" ? "Claude triages it with your key." : "Demo mode uses the offline rules; switch to live mode in Settings for Claude."}`))),
      h("div", { class: "tri-grid" },
        h("section", { class: "panel" },
          h("div", { class: "field" }, h("label", { for: "log-text" }, "Failed job log"), ta),
          h("div", { class: "row" },
            h("div", { class: "field", style: { flex: 1 } }, h("label", { for: "log-name" }, "Job name (optional)"), nameIn)),
          h("div", { class: "row" },
            h("button", { class: "btn primary", disabled: state.busy, onclick: () => triageText(ta.value, nameIn.value) }, "Triage this log"),
            h("button", { class: "btn", onclick: () => file.click() }, "Open a log file"),
            h("button", { class: "btn", onclick: () => { ta.value = window.CTD_SAMPLE_LOG; nameIn.value = "typecheck"; } }, "Use a sample log"), file)),
        h("section", { class: "panel" },
          h("div", { class: "field" }, h("label", { for: "run-url" }, "GitHub Actions run"), runIn),
          h("p", { class: "small muted", style: { marginTop: "8px" } }, "Needs a GitHub token with actions:read (Settings): GitHub only serves job logs to signed-in requests, even for public repositories. The app reads the run, its failed jobs' logs, the commit's changed files and the branch history, and changes nothing."),
          h("div", { class: "row" }, h("button", { class: "btn primary", disabled: state.busy, onclick: () => triageRun(runIn.value) }, "Fetch and triage")))),
      state.busy ? h("div", { class: "panel" }, h("span", { class: "spinner" }), state.busy) : null,
      state.adhocError ? h("p", { class: "err" }, state.adhocError) : null,
      state.adhoc ? detail(state.adhoc, { adhoc: true }) : null);
  }
  async function triageText(text, name) {
    await runAdhoc("Reading the log…", () => desktop.triageLog({ text, name: name || "pasted log", mode: state.mode }));
  }
  async function triageRun(url) {
    await runAdhoc("Fetching the run, its logs and history from GitHub…", () => desktop.triageRun({ runId: url, mode: state.mode }));
  }
  async function runAdhoc(msg, fn) {
    if (!desktop) return;
    state.busy = msg; state.adhoc = null; state.adhocError = null;
    if (state.view === "triage") triageView();
    try { state.adhoc = await fn(); } catch (e) { state.adhocError = e.message; }
    state.busy = false;
    if (state.view === "triage") triageView();
  }

  // ---------- Set up ----------
  async function setup() {
    if (!state.templates && desktop) state.templates = await desktop.templates();
    const tpl = state.templates || [];
    const cur = tpl[state.tab];
    put(
      h("div", { class: "head" }, h("div", {},
        h("h1", {}, "Set up in a repository"),
        h("p", {}, "One workflow file. It runs after your CI fails, reads the run, and posts the triage where the team already looks. Nothing runs on your code or checks it out."))),
      h("div", { class: "flow" },
        [["CI fails", "Any workflow you list ends red."], ["Triage starts", "workflow_run event, about 30 s on ubuntu-latest."], ["Read the run", "Failed jobs' logs, changed files, branch history."], ["Classify", "Claude with a JSON schema, or offline rules. Quotes checked against the log."], ["Report", "PR comment, job summary, Slack, optional single re-run."]]
          .map(([t, p]) => h("div", { class: "st" }, h("h3", {}, t), h("p", {}, p)))),
      h("section", { class: "panel" },
        h("div", { class: "tabs", role: "group", "aria-label": "Templates" }, tpl.map((t, i) => h("button", { class: "tab", "aria-pressed": String(i === state.tab), onclick: () => { state.tab = i; setup(); } }, t.file))),
        cur ? h("div", { class: "code-block" }, h("button", { class: "btn", onclick: (e) => copy(cur.text, e.target, "Copy") }, "Copy"), h("pre", {}, cur.text)) : null,
        h("p", { class: "small muted", style: { marginTop: "10px" } }, "Add ANTHROPIC_API_KEY as a repository secret for Claude; without it the offline rules run. Optional: CI_TRIAGE_SLACK_WEBHOOK.")));
  }

  // ---------- Settings ----------
  async function settings() {
    const st = desktop ? await desktop.status() : null;
    state.status = st;
    const keyIn = h("input", { id: "k", type: "password", placeholder: "sk-ant-…", autocomplete: "off" });
    const ghIn = h("input", { id: "g", type: "password", placeholder: "github_pat_… (actions:read)", autocomplete: "off" });
    const keyMsg = h("p", { class: "status" + (st?.hasKey ? " ok" : "") }, st?.hasKey ? "A key is saved, encrypted with this computer's secure storage." : "No key saved.");
    const ghMsg = h("p", { class: "status" + (st?.hasGithub ? " ok" : "") }, st?.hasGithub ? "A token is saved, encrypted. Used only to read runs and logs." : "No token: run triage can't download job logs, and Reliability is limited to public repositories at 60 requests an hour.");
    const setMode = async (m) => {
      if (m === "live" && !st?.hasKey) { keyMsg.className = "status bad"; keyMsg.textContent = "Save an Anthropic key first, then switch to live mode."; keyIn.focus(); return; }
      state.mode = m; store.set("mode", m); state.samples = []; state.adhoc = null; nav(); settings(); loadSamples();
    };
    const secretRow = (kind, input, msg, label) => h("div", { class: "row" },
      h("div", { class: "field", style: { flex: 1 } }, h("label", { for: input.id }, label), input),
      h("button", { class: "btn primary", style: { alignSelf: "end" }, onclick: async () => { try { await desktop.saveSecret(kind, input.value); settings(); } catch (e) { msg.className = "status bad"; msg.textContent = e.message; } } }, "Save"),
      h("button", { class: "btn", style: { alignSelf: "end" }, onclick: async () => { await desktop.clearSecret(kind); if (kind === "anthropic" && state.mode === "live") await setMode("demo"); settings(); } }, "Remove"));
    put(
      h("div", { class: "head" }, h("div", {}, h("h1", {}, "Settings"))),
      h("div", { class: "settings" },
        h("section", { class: "panel" }, h("h2", {}, "Mode"),
          h("div", { class: "modes" },
            h("button", { class: "mode-card", "aria-pressed": String(state.mode === "demo"), onclick: () => setMode("demo") }, h("h3", {}, "Demo"), h("p", {}, "Sample failures and any log you paste are triaged by the offline rules. No key, no cost.")),
            h("button", { class: "mode-card", "aria-pressed": String(state.mode === "live"), onclick: () => setMode("live") }, h("h3", {}, "Live"), h("p", {}, `Claude (${st?.model || "claude-haiku-5-5"}) triages with the same prompt and schema as the GitHub Action, using your key.`)))),
        h("section", { class: "panel" }, h("h2", {}, "Anthropic API key"), secretRow("anthropic", keyIn, keyMsg, "Key"), keyMsg),
        h("section", { class: "panel" }, h("h2", {}, "GitHub token (optional)"), secretRow("github", ghIn, ghMsg, "Fine-grained token"), ghMsg,
          h("p", { class: "status" }, "Read-only is enough here: the app never comments, labels or re-runs. Those happen in the GitHub Action, with the workflow's own token."))));
  }

  // ---------- About ----------
  function about() {
    const link = (href, text) => h("a", { href, target: "_blank", rel: "noreferrer" }, text);
    put(
      h("div", { class: "head" }, h("div", {}, h("h1", {}, "About this demo"))),
      h("div", { class: "about" },
        h("section", { class: "panel" }, h("h2", {}, "Red builds, explained where the team works"),
          h("p", {}, "When CI fails, the triage reads the run and says whether the code or CI is at fault, quotes the log lines that prove it, and gives the next step, as a comment on the pull request, a job summary and a Slack message. CI-caused failures can be re-run once automatically. Every Monday a digest shows how much unreliable CI costs."),
          h("p", {}, "This app runs the same triage engine as the GitHub Action, so you can try it on sample failures, on any log, or on a real public GitHub run.")),
        h("section", { class: "panel" }, h("h2", {}, "What's real here"),
          h("ul", {},
            h("li", {}, "The sample repository (acme/storefront), its people and logs are made up, written in GitHub's real log format."),
            h("li", {}, "The triage itself is real: the offline rules (demo) or Claude (live) run on the logs, and every quoted line is checked against the log."),
            h("li", {}, "Triage a log and the Reliability screen work on real data you provide, including public GitHub repositories."))),
        h("section", { class: "panel" }, h("h2", {}, "Built with OpenSRE"),
          h("p", {}, "OpenSRE by Tracer Cloud is the open-source agent for CI/CD reliability (Apache-2.0). This project adds a lightweight triage Action and weekly digest beside it, and hands code failures to OpenSRE's fix agent. The CI-versus-code test follows OpenSRE's CI analytics."),
          h("p", {}, link("https://github.com/Tracer-Cloud/opensre", "github.com/Tracer-Cloud/opensre"))),
        h("section", { class: "panel" }, h("h2", {}, "svlynna"),
          h("p", {}, "AI agents, DevOps automation and software integration. The triage Action, digest, templates and this app are svlynna's work."),
          h("p", {}, link("https://github.com/savonlynna", "github.com/savonlynna"), state.status?.version ? `, version ${state.status.version}` : ""))));
  }

  function reset() {
    Object.assign(state, { view: "runs", mode: "demo", samples: [], selected: null, showReport: false, digest: null, digestRepo: "", adhoc: null, adhocError: null, busy: false, tab: 0 });
    go("runs");
    loadSamples();
  }

  window.CTD = { state, go, open, showReport, triageText, triageRun, reset, sampleLog: window.CTD_SAMPLE_LOG };
  go("runs");
  loadSamples();
})();
