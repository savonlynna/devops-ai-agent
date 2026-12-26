// svlynna CI Triage Desk: desktop demo (Electron main process).
//
// Runs the same triage engine as the GitHub Action (copied from ../ci-triage).
// Demo mode: sample failures, classified by the offline rules. Live mode: your
// Anthropic key (and optionally a GitHub token), encrypted with the OS keychain
// via safeStorage and only ever read here.

const { app, BrowserWindow, ipcMain, safeStorage, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");

const engine = (p) => import(pathToFileURL(path.join(__dirname, "lib", p)).toString());
const dataPath = (f) => path.join(app.getPath("userData"), f);
const SECRETS = { anthropic: "anthropic-key.bin", github: "github-token.bin" };
const MAX_LINES = 20000;

function readSecret(kind) {
  // Screenshot runs may pass a token through the environment; it is never saved.
  if (kind === "github" && process.env.SVLYNNA_SCREENSHOTS && process.env.SVLYNNA_GITHUB_TOKEN) return process.env.SVLYNNA_GITHUB_TOKEN;
  try { return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(fs.readFileSync(dataPath(SECRETS[kind]))) : null; } catch { return null; }
}
function saveSecret(kind, value) {
  if (typeof value !== "string" || !value.trim()) throw new Error("Paste it first.");
  if (!safeStorage.isEncryptionAvailable()) throw new Error("This computer has no secure key storage, so secrets can't be saved.");
  fs.writeFileSync(dataPath(SECRETS[kind]), safeStorage.encryptString(value.trim()));
  return true;
}

// What the window gets: the context without anything secret, log lines capped.
function forUi(ctx) {
  return {
    ...ctx,
    jobs: (ctx.jobs || []).map((j) => ({
      name: j.name, url: j.url || null, failed_step: j.failed_step || null, log_error: j.log_error || null,
      total_lines: j.signal?.total_lines ?? 0, lines: (j.signal?.lines || []).slice(0, MAX_LINES), excerpt_chars: j.signal?.excerpt?.length ?? 0,
    })),
  };
}

async function runTriage(ctx, mode) {
  const { triage } = await engine("ci-triage/src/triage.mjs");
  const { markdownReport } = await engine("ci-triage/src/report.mjs");
  let client = null, Anthropic;
  if (mode === "live") {
    const key = readSecret("anthropic");
    if (!key) throw new Error("Live mode needs your Anthropic key. Add it in Settings, or switch to demo mode.");
    Anthropic = require("@anthropic-ai/sdk");
    client = new Anthropic({ apiKey: key, timeout: 90_000 });
  }
  const notes = [];
  const t = await triage(ctx, { client, Anthropic, log: (m) => notes.push(m) });
  return { ctx: forUi(ctx), triage: t, markdown: markdownReport(ctx, t), notes };
}

ipcMain.handle("status", () => ({
  hasKey: !!readSecret("anthropic"), hasGithub: fs.existsSync(dataPath(SECRETS.github)), canEncrypt: safeStorage.isEncryptionAvailable(),
  model: "claude-haiku-5-5", version: app.getVersion(),
}));
ipcMain.handle("secret:save", (_e, { kind, value }) => { if (!SECRETS[kind]) throw new Error("Unknown secret."); return saveSecret(kind, value); });
ipcMain.handle("secret:clear", (_e, kind) => { if (SECRETS[kind]) fs.rmSync(dataPath(SECRETS[kind]), { force: true }); return true; });

ipcMain.handle("samples", async (_e, mode) => {
  const { SCENARIOS, scenarioContext } = await engine("ci-triage/fixtures/scenarios.mjs");
  const { extractSignal } = await engine("ci-triage/src/logs.mjs");
  const read = (f) => fs.readFileSync(path.join(__dirname, "lib", "ci-triage", "fixtures", "logs", f), "utf8");
  const out = [];
  for (const s of SCENARIOS) out.push({ id: s.id, ...(await runTriage(scenarioContext(s, extractSignal, read), mode)) });
  return out;
});

ipcMain.handle("triage:log", async (_e, { text, name, mode }) => {
  if (typeof text !== "string" || !text.trim()) throw new Error("Paste a log or open a log file first.");
  if (text.length > 5_000_000) throw new Error("That log is larger than 5 MB. Paste the failing job's log only.");
  const { extractSignal } = await engine("ci-triage/src/logs.mjs");
  const job = String(name || "pasted log").slice(0, 80);
  return runTriage({ run: { workflow: job }, jobs: [{ name: job, signal: extractSignal(text) }], changed_files: [], history: null }, mode);
});

ipcMain.handle("triage:run", async (_e, { repo, runId, mode }) => {
  const { createGitHub } = await engine("ci-triage/src/github.mjs");
  const { collectRun } = await engine("ci-triage/src/collect.mjs");
  const m = String(runId || "").match(/(?:runs\/)?(\d{5,})/);
  let r = String(repo || "").trim();
  const fromUrl = String(runId || "").match(/github\.com\/([^/]+\/[^/]+)\/actions\/runs\/(\d+)/);
  if (fromUrl) r = fromUrl[1];
  if (!m) throw new Error("Paste a run link (…/actions/runs/123…) or a run id.");
  const gh = createGitHub({ token: readSecret("github") || undefined });
  const ctx = await collectRun(gh, r, fromUrl ? fromUrl[2] : m[1]);
  if (!ctx.jobs.length && !ctx.startup_failure) throw new Error(`That run has no failed jobs (it ended as "${ctx.run.conclusion}").`);
  return runTriage(ctx, mode);
});

ipcMain.handle("digest", async (_e, { repo, days } = {}) => {
  const { analyzeRuns, digestMarkdown, fetchRecentRuns } = await engine("ci-triage/src/digest.mjs");
  let runs, name;
  if (repo) {
    const { createGitHub, checkRepo } = await engine("ci-triage/src/github.mjs");
    checkRepo(repo);
    runs = await fetchRecentRuns(createGitHub({ token: readSecret("github") || undefined }), repo, { days, maxPages: 3 });
    name = repo;
  } else {
    const { sampleRuns } = await engine("sample-runs.mjs");
    runs = sampleRuns();
    name = "acme/storefront";
  }
  const a = analyzeRuns(runs);
  return { repo: name, analysis: a, markdown: digestMarkdown(name, a, { days: days || 7 }), sample: !repo };
});

ipcMain.handle("templates", async () => {
  const dir = path.join(__dirname, "lib", "ci-triage", "templates");
  return fs.readdirSync(dir).filter((f) => f.endsWith(".yml")).map((f) => ({ file: f, text: fs.readFileSync(path.join(dir, f), "utf8") }));
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 1100, minHeight: 700, backgroundColor: "#F3F5F8",
    title: "svlynna CI Triage Desk (demo)", icon: path.join(__dirname, "assets", "icon.png"), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  win.loadFile(path.join(__dirname, "renderer", "index.html"));
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith("https://")) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  if (process.env.SVLYNNA_SCREENSHOTS) win.webContents.once("did-finish-load", () => captureAll(win, process.env.SVLYNNA_SCREENSHOTS));
}

// SVLYNNA_SCREENSHOTS=<dir>: walk through the app, save screenshots, quit.
async function captureAll(win, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const js = (code) => win.webContents.executeJavaScript(code).catch((err) => { throw new Error(`${err.message}\n  in: ${code.slice(0, 160)}`); });
  win.webContents.on("console-message", (e) => { if (e.level === "error" || e.level === "warning") console.error("[renderer]", e.message); });
  const shot = async (name) => { await wait(700); fs.writeFileSync(path.join(dir, name + ".png"), (await win.webContents.capturePage()).toPNG()); };
  const until = async (cond, ms = 30000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await js(cond)) return; await wait(300); } throw new Error("timed out waiting for " + cond); };
  try {
    await js(`localStorage.clear(); CTD.reset(); true`);
    await until(`CTD.state.samples.length > 0`);
    await js(`CTD.open("jest-assertion")`); await shot("1-failed-runs-code-problem");
    await js(`CTD.open("pytest-flaky")`); await shot("2-flaky-ci-problem");
    await js(`document.querySelector(".log-panel").scrollIntoView({ block: "start" }); true`); await shot("2b-flaky-annotated-log");
    await js(`CTD.open("ghcr-denied")`); await shot("3-permissions");
    await js(`CTD.open("jest-assertion"); CTD.showReport()`); await shot("4-pr-comment-preview");
    await js(`CTD.go("reliability")`); await until(`!!CTD.state.digest`); await shot("5-weekly-reliability");
    await js(`CTD.state.adhoc = null; CTD.go("triage"); CTD.triageText(CTD.sampleLog, "typecheck"); true`); await until(`!CTD.state.busy && !!CTD.state.adhoc`); await shot("6-triage-a-pasted-log");
    await js(`CTD.state.adhoc = null; CTD.go("triage"); CTD.triageRun("https://github.com/Tracer-Cloud/opensre/actions/runs/47941683076"); true`);
    await until(`!CTD.state.busy && (!!CTD.state.adhoc || !!CTD.state.adhocError)`, 90000);
    await js(`window.scrollTo(0, 0); document.getElementById("view").scrollTop = 0; true`); await wait(2500); await shot("7-triage-a-real-github-run");
    await js(`document.querySelector(".log-panel")?.scrollIntoView({ block: "start" }); true`); await shot("7b-real-run-annotated-log");
    await js(`CTD.go("setup")`); await shot("8-setup-github-action");
    await js(`CTD.go("settings")`); await shot("9-settings");
    await js(`CTD.go("about")`); await shot("10-about");
  } catch (err) {
    console.error("Screenshot run failed:", err);
    process.exitCode = 1;
  }
  app.quit();
}

app.whenReady().then(createWindow);
app.on("window-all-closed", () => app.quit());
