<!-- svlynna-ci-triage -->
## 🟡 CI triage: A network call to an outside service failed

**CI problem**: the code change is probably not at fault · Runner or network · confidence medium

| | |
|---|---|
| Workflow | [CI #12852210](https://github.com/acme/storefront/actions/runs/12852210) |
| Branch | `fix/cart-badge` at `7a55e01` |
| Commit | Fix cart badge count on mobile |
| Trigger | pull_request by dana-k |
| Failed | [lint](https://github.com/acme/storefront/actions/runs/12852210/job/1) → Run npm ci |
| History | Last 4 runs on fix/cart-badge: pass, pass, pass, pass. |

### What happened
A network call to an outside service failed. In job "lint", step "Run npm ci", the log shows: "npm error errno ECONNRESET" and "npm error network request to https://registry.npmjs.org/@swc%2fcore failed, reason: read ECONNRESET".

### Evidence from the log
**lint**, line 27: A download or API call failed at the network level.
```
npm error errno ECONNRESET
```

**lint**, line 28: A download or API call failed at the network level.
```
npm error network request to https://registry.npmjs.org/@swc%2fcore failed, reason: read ECONNRESET
```

### What to do
Re-run. If it keeps happening, add retries or a cache for that download, or mirror the registry.

Owner: the platform / DevOps team. A re-run of the failed jobs is likely to pass.

<sub>Triaged by svlynna CI Triage · rules</sub>
