<!-- svlynna-ci-triage -->
## 🔴 CI triage: Dependencies could not be installed

**Code problem**: this change needs a fix · Dependency · confidence medium

| | |
|---|---|
| Workflow | [CI #12849120](https://github.com/acme/storefront/actions/runs/12849120) |
| Branch | `main` at `b71e0f3` |
| Commit | chore(deps): update react to v19 |
| Trigger | push by renovate[bot] |
| Failed | [build](https://github.com/acme/storefront/actions/runs/12849120/job/1) → Run npm ci |
| History | Last 10 runs on main: pass, pass, pass, pass, pass, pass, pass, pass, pass, pass. |

### What happened
Dependencies could not be installed. In job "build", step "Run npm ci", the log shows: "npm error code ERESOLVE" and "npm error ERESOLVE could not resolve". This commit changed dependency files.

### Evidence from the log
**build**, line 23: The package manager couldn't resolve the dependency tree.
```
npm error code ERESOLVE
```

**build**, line 24: The package manager couldn't resolve the dependency tree.
```
npm error ERESOLVE could not resolve
```

### What to do
Reproduce the install locally with a clean cache, then pin or update the conflicting package and commit the lockfile.

Owner: the PR author. A re-run alone is unlikely to fix this.

<sub>Triaged by svlynna CI Triage · rules</sub>
