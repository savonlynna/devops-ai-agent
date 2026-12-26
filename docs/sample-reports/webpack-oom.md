<!-- svlynna-ci-triage -->
## 🟡 CI triage: The runner ran out of resources or went away

**CI problem**: the code change is probably not at fault · Runner or network · confidence low

| | |
|---|---|
| Workflow | [Release #12851402](https://github.com/acme/storefront/actions/runs/12851402) |
| Branch | `main` at `e2d4c88` |
| Commit | Add product video carousel |
| Trigger | push by sam-o |
| Failed | [build](https://github.com/acme/storefront/actions/runs/12851402/job/1) → Run npm run build |
| History | Last 10 runs on main: failure, pass, pass, pass, pass, pass, pass, pass, pass, pass. The branch has failed 2 times in a row. |

### What happened
The runner ran out of resources or went away. In job "build", step "Run npm run build", the log shows: "FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory".

### Evidence from the log
**build**, line 35: The runner ran out of memory or disk, or lost contact.
```
FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory
```

### What to do
Re-run once. If it repeats, give the job a larger runner, free disk space, or raise the memory limit (for Node: NODE_OPTIONS=--max-old-space-size).

Owner: the platform / DevOps team. A re-run of the failed jobs is likely to pass.

<sub>Triaged by svlynna CI Triage · rules</sub>
