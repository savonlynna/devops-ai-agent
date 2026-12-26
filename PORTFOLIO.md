# Portfolio: CI Triage, every red build explained on the pull request

A portfolio build by svlynna. It is a working demo, not client work: the seven
sample failures in the demo are synthetic, and the real runs it was tested on
come from a public open-source repository.

## Upwork portfolio entry (ready to paste)

**Project title**
AI CI failure triage for GitHub Actions: root cause on every PR

**Your role**
Solo developer: triage engine, GitHub Action, AI design, desktop demo

**Project description**
I built a GitHub Action that explains every failed CI (automated build and test) run on the pull request. It says whether the build system or the code is at fault, across eight categories such as flaky test, network or a real bug, quotes the log lines that prove it and gives a fix and an owner. Each quote is checked against the real log, so it can't invent evidence. CI-caused failures can get one automatic re-run, and a Monday digest shows what unreliable CI cost the team. It works with or without an AI key. Portfolio demo with sample failures.

**Skills**
DevOps · Build Automation · AI Automation · Process Improvement · Software Development

**Media to upload, in this order**

| # | File | Caption |
|---|---|---|
| 1 | `screenshots/1-failed-runs-code-problem.png` | A failed test run triaged as a code problem, with the evidence highlighted in the log |
| 2 | `screenshots/4-pr-comment-preview.png` | The comment the action posts on the pull request |
| 3 | `screenshots/2b-flaky-annotated-log.png` | The same commit passed elsewhere, so the failure is flaky |
| 4 | `screenshots/5-weekly-reliability.png` | Weekly reliability: CI-caused versus code-caused failures |
| 5 | `screenshots/7b-real-run-annotated-log.png` | A real public GitHub run, triaged |

**Links**
- Code: https://github.com/savonlynna/svlynna_devops-ai-agent
- Windows demo: https://github.com/savonlynna/svlynna_devops-ai-agent/releases/latest

## Case study

### The problem

When a build goes red, a developer opens a 3,000-line log, scrolls, guesses
whether it is their change or a flaky test machine, and often just presses
re-run. Nobody can say how much of that time was CI's fault.

### What I built

I built CI Triage as a companion to [OpenSRE](https://github.com/Tracer-Cloud/opensre),
an open-source agent for CI/CD reliability. It follows OpenSRE's rule for
telling CI failures from code failures, and on a code failure its report
offers OpenSRE's fix agent as the next step. It has:

- **A triage on every failed run**, posted where people already look:
  - a comment on the pull request, edited in place on later failures
  - the job summary
  - Slack
- **A CI-or-code verdict backed by history.** If the same commit passed in
  another run, the failure is CI's fault.
- **Eight failure categories**, each with a fix and who should act on it
  (the PR author or the platform team):
  - code change
  - flaky test
  - dependency
  - runner or network
  - pipeline config
  - permissions or secrets
  - timeout
  - unclear
- **One automatic re-run** for CI-caused failures. This is opt-in.
- **A weekly reliability digest** as a GitHub issue, covering:
  - the failure rate
  - CI-caused versus code-caused failures
  - runner-hours spent in failed runs
- **A command-line mode** that triages a saved log from GitLab, Jenkins or any
  other CI system.
- **A Windows desktop demo** that triages the samples, a pasted log or a real
  GitHub run.

### How it works

1. **Collect** the failed jobs, their logs, the files the commit changed and
   the branch's run history.
2. **Extract the signal.** Score every log line for failure patterns and keep
   the strongest lines in about 12,000 characters. The model never sees the
   whole log.
3. **Classify.** With a key, Claude answers in a strict JSON schema. Without
   one, or if Claude fails, offline rules answer in the same format.
4. **Verify the evidence.** Every quoted line must exist in the real log, or
   it is dropped and the confidence is lowered.
5. **Report** on the PR, in the job summary and on Slack, and pass the result
   to later workflow steps.

### Built to be trusted

- **It never makes a build redder.** If the triage itself fails, it exits
  cleanly.
- **It can't invent evidence.** Every quote is matched against the real log.
  The verdict itself can still be wrong, so the evidence is shown for a person
  to check.
- **It is bounded:**
  - at most three jobs read
  - about 12,000 characters sent to the model per run
  - at most one re-run, only on the first attempt
- **Safe on public repositories.** It reads logs through the API and never
  runs pull-request code, so pull requests from forks can't reach its
  secrets.

### What's real and what's sample

- **Sample:** the seven failures in the demo, including their logs.
- **Real:**
  - the engine, the action and the code
  - the desktop app's "real run" mode, which reads any GitHub Actions run with
    your token
  - live mode, which triages with Claude using your own key

### What I verified

- 15 automated tests cover:
  - log extraction and the evidence check
  - the rules on all seven sample failures
  - the Claude call and its fallback
  - the GitHub client and the comment, label and re-run steps
  - the digest
- I triaged real failed runs from OpenSRE's public repository with the offline
  rules. The tool found the actual root causes:
  - a lint and type error on an undefined name
  - a workflow that failed at startup
  - a flaky failure
- The packaged Windows app ran its full walkthrough; the screenshots come from
  that build.
- Not yet run: live Claude triage, the action on a real team repository, and
  live Slack publishing.

### Tech stack

- **Engine and CLI:** Node.js 22. Its only dependency is the Anthropic SDK.
- **Packaging:** a GitHub Action in a Docker container
- **APIs:** the GitHub REST API (runs, jobs, logs, comments)
- **AI:** the Claude API (`claude-haiku-5-5`) with structured outputs
- **Desktop demo:** Electron

### Credits

OpenSRE is by Tracer Cloud and its contributors (Apache-2.0), and its code
here is unchanged. CI Triage, its GitHub Action, the sample reports and the
desktop demo are my additions, also under Apache-2.0.

## For proposals

> I built CI Triage, a GitHub Action that explains every failed build on the
> pull request: whether CI or the code is at fault, the log lines that prove
> it, and the fix. It re-runs flaky failures once and reports weekly on what
> unreliable CI costs. Try the offline Windows demo, with no account or key needed: https://github.com/savonlynna/svlynna_devops-ai-agent/releases/latest
> (code: https://github.com/savonlynna/svlynna_devops-ai-agent). I can add the
> same to your pipelines and tune it to your stack.
