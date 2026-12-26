# CI Triage: every red build explained on the pull request

When CI fails, nobody should have to dig through 3,000 lines of log to find out
whose problem it is. CI Triage reads the failed GitHub Actions run and posts
the answer on the pull request within a minute:

- **CI problem or code problem.** It says whether the runner, the network, a
  flaky test or the pipeline setup failed, or whether this change broke
  something.
- **The log lines that prove it.** Each quoted line is checked against the
  real log, so the report can't invent evidence.
- **What to do next**, and who owns it.
- **One automatic re-run** when the failure was CI's fault and a re-run is
  likely to pass. This is opt-in.

Every Monday, a digest shows what unreliable CI cost the team that week.

**Try it without installing anything:** download the Windows demo from
[Releases](../../releases/latest). It opens with seven sample failures. You can
also paste a log from any CI system, or point it at a real GitHub Actions run.
No account or API key is needed.

![A failed test run, triaged: code problem, evidence lines highlighted in the log](screenshots/1-failed-runs-code-problem.png)

## What a DevOps or platform team gets

- **A triage on every failed run**, posted where people already look:
  - a comment on the pull request, edited in place on later failures so
    the thread doesn't fill up
  - the job summary
  - Slack
- **The CI-or-code verdict, backed by history.** If the exact same commit
  passed in another run, the failure is CI's fault, not the code's.
  Dependency failures count as the code's fault only when the commit changed
  dependency files.
- **Eight failure categories**, each with an owner and a concrete fix:
  - code change
  - flaky test
  - dependency
  - runner or network
  - pipeline config
  - permissions or secrets
  - timeout
  - unclear
- **A weekly reliability digest.** One GitHub issue, updated every Monday:
  - failure rate
  - CI-caused versus code-caused failures
  - runner-hours spent in failed runs
  - which workflows are red on `main` right now
- **A hand-off to an agent that fixes it.** On a code failure, the report
  offers [OpenSRE](https://github.com/Tracer-Cloud/opensre)'s fix agent, which
  pushes a fix to the PR branch for review.
- **It runs without an AI key.** Offline rules handle the common failures for
  free. With an Anthropic key, Claude reads the log and writes a specific root
  cause and fix.
- **It works outside GitHub too.** `ci-triage log build.log` triages a saved
  log from GitLab, Jenkins or anything else.

## How it works

![Architecture: CI fails → triage workflow → collect, extract signal, classify (Claude or rules), verify evidence → PR comment, job summary, Slack, re-run, OpenSRE hand-off](docs/svlynna-ci-triage-architecture.svg)

1. **Collect.** The triage reads the failed run and its failed jobs. It
   reviews "CI gate" jobs last, because they fail only when other jobs did.
   It also reads the failed steps, each job's log, the files the commit
   changed, and the branch history, including whether this exact commit
   passed elsewhere.
2. **Extract the signal.** It strips timestamps and colour codes, then scores
   every line for failure signals: assertions, compiler errors, out of
   memory, 403s, network resets and so on. It keeps numbered windows around
   the strongest lines, plus the tail, within 12,000 characters. The model
   never sees the full log.
3. **Classify.**
   - **With a key:** Claude (`claude-haiku-5-5`) answers in a strict JSON
     schema with the category, the verdict, evidence lines, a fix, the
     re-run decision and an owner.
   - **Without a key, or if Claude fails:** the offline rules answer in the
     same format.
4. **Verify the evidence.** Every quoted line has to exist in the real log.
   If a line number is off by up to two, it is corrected. Anything else is
   dropped, and confidence is lowered.
5. **Report.** The triage writes a Markdown incident report, a Slack message,
   JSON, and step outputs (`category`, `ci-caused`) for later steps to use.

See the [sample incident reports](docs/sample-reports) for each kind of
failure.

## Set it up in a repository

Copy [ci-triage/templates/ci-triage.yml](ci-triage/templates/ci-triage.yml) to
`.github/workflows/`, and list the workflows to watch:

```yaml
on:
  workflow_run:
    workflows: ["CI"]
    types: [completed]
permissions:
  actions: write          # read logs; write only for auto-rerun
  contents: read
  pull-requests: write
  issues: write
jobs:
  triage:
    if: github.event.workflow_run.conclusion == 'failure'
    runs-on: ubuntu-latest
    steps:
      - uses: savonlynna/svlynna_devops-ai-agent/ci-triage@main
        with:
          anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}   # optional
          slack-webhook: ${{ secrets.CI_TRIAGE_SLACK_WEBHOOK }} # optional
          flaky-label: "ci: flaky"
          auto-rerun: "true"
```

For the Monday report, add
[ci-weekly-digest.yml](ci-triage/templates/ci-weekly-digest.yml).

Every input of the action is listed in [ci-triage/action.yml](ci-triage/action.yml).

**Safe on public repositories.** `workflow_run` runs the workflow from the
default branch, not from the pull request. The triage never checks out or
runs PR code; it only reads logs through the API. That means it can comment
on pull requests from forks without exposing secrets to their code.

### From the command line

```bash
cd ci-triage && npm install
export GITHUB_TOKEN=…            # actions:read; GitHub serves job logs only to signed-in requests
export ANTHROPIC_API_KEY=…       # optional
node bin/ci-triage.mjs run --repo owner/name --run-id 1234567890 --out ./report
node bin/ci-triage.mjs log path/to/build.log
node bin/ci-triage.mjs digest --repo owner/name --days 7
```

## The desktop demo

| | |
|---|---|
| ![Flaky failure with the annotated log](screenshots/2b-flaky-annotated-log.png) | ![PR comment preview](screenshots/4-pr-comment-preview.png) |
| The same commit passed elsewhere, so the failure is flaky. The evidence is highlighted in the log | The comment the action posts on the pull request |
| ![Weekly reliability](screenshots/5-weekly-reliability.png) | ![A real public GitHub run, triaged](screenshots/7b-real-run-annotated-log.png) |
| Weekly reliability: CI-caused versus code-caused failures | A real run from a public repository. The offline rules found the undefined name that both ruff and mypy reported |

- **Demo mode** (default): the sample failures and any log you paste are
  triaged by the offline rules.
- **Live mode**: Claude triages them, using the same prompt and schema as
  the action. Your Anthropic key and your optional GitHub token are encrypted
  with Windows' secure storage, and the window never sees them.

From source:

```bash
cd desktop-demo
npm install
npm start          # or: npm run dist  → dist/svlynna-CI-Triage-Desk-Demo-1.0.0.exe
```

## What's in this repo

| Folder | What it is |
|---|---|
| [ci-triage/](ci-triage) | The triage engine, CLI and GitHub Action (Docker), workflow templates, sample logs and tests. Node 22; its only dependency is the Anthropic SDK. |
| [desktop-demo/](desktop-demo) | The Windows demo app (Electron). It runs the same engine. |
| [docs/sample-reports/](docs/sample-reports) | One incident report for each sample failure. |
| [docs/svlynna-ci-triage-architecture.svg](docs/svlynna-ci-triage-architecture.svg) | The architecture diagram. |
| everything else | [OpenSRE](https://github.com/Tracer-Cloud/opensre), unchanged. Its README is in [OPENSRE.md](OPENSRE.md). |

## Built to be trusted

- **The triage never makes a build redder.** If the triage itself fails, it
  logs why and exits cleanly, unless you set `fail-on-error`.
- **It can't invent evidence.** Every quote is matched against the real log
  before it is shown.
- **It is bounded.**
  - It reads at most three failed jobs.
  - It sends about 12,000 characters per run to the model.
  - It re-runs at most once, only on the first attempt, and only for
    CI-caused failures.
- **It never sends a secret to the model.** GitHub masks secrets in logs.
  The prompt also tells the model never to repeat tokens, and the API token
  never leaves GitHub's own hosts.
- **Its inputs are validated.** Repository names and run ids are checked
  before any API call. The desktop app renders all log content as text,
  never as HTML.

## Tests

```bash
cd ci-triage && npm install && npm test   # 15 tests
```

The tests cover:

- log cleaning and signal extraction
- the evidence check
- the rules on seven sample failures
- the Claude call: schema, refusal and fallback
- run collection, including gate jobs, startup failures and unreadable logs
- the report, including escaping
- publishing: comment upsert, label, single re-run
- the digest's CI-versus-code split
- the GitHub client
- the CLI

GitHub Actions runs these tests, checks that the sample reports are up to
date, and builds the action's container
([.github/workflows/ci-triage-tests.yml](.github/workflows/ci-triage-tests.yml)).
This repository also triages its own failed runs with the action
([ci-triage-on-failure.yml](.github/workflows/ci-triage-on-failure.yml)).
OpenSRE's own workflows are kept, inactive, in `.github/upstream-workflows/`.

## Credits and license

Built alongside **[OpenSRE](https://github.com/Tracer-Cloud/opensre)** by
Tracer Cloud, the open-source agent for CI/CD reliability (Apache-2.0).

- OpenSRE's code here is upstream and unchanged.
- The test for CI-caused versus code-caused failures follows OpenSRE's CI
  analytics.
- Code failures are handed to OpenSRE's fix agent.

svlynna's additions are released under Apache-2.0 (see [LICENSE](LICENSE) and
[NOTICE](NOTICE)):

- the triage engine, the action, the templates and the digest
- the sample logs and reports
- the diagram
- the desktop demo

The sample repository (acme/storefront), its people and its logs are fictional.

---

Made by **svlynna**: AI agents, DevOps automation and software integration.
More work at [github.com/savonlynna](https://github.com/savonlynna).
