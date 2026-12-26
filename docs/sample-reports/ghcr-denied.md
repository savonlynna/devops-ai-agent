<!-- svlynna-ci-triage -->
## 🟡 CI triage: A secret or token is missing or lacks permission

**CI problem**: the code change is probably not at fault · Permissions or secrets · confidence medium

| | |
|---|---|
| Workflow | [Publish image #12851877](https://github.com/acme/storefront/actions/runs/12851877) |
| Branch | `main` at `e2d4c88` |
| Commit | Add product video carousel |
| Trigger | push by sam-o |
| Failed | [docker](https://github.com/acme/storefront/actions/runs/12851877/job/1) → Run docker/build-push-action@v6 |
| History | Last 10 runs on main: failure, failure, failure, pass, pass, pass, pass, pass, pass, pass. The branch has failed 4 times in a row. |

### What happened
A secret or token is missing or lacks permission. In job "docker", step "Run docker/build-push-action@v6", the log shows: "ERROR: failed to solve: failed to push ghcr.io/acme/storefront:4f2a9c1: unexpected status from POST request to https://ghcr.io/v2/acme/store" and "##[error]buildx failed with: ERROR: failed to solve: failed to push ghcr.io/acme/storefront:4f2a9c1: unexpected status from POST request to ".

### Evidence from the log
**docker**, line 22: The service refused the credentials this job used.
```
ERROR: failed to solve: failed to push ghcr.io/acme/storefront:4f2a9c1: unexpected status from POST request to https://ghcr.io/v2/acme/storefront/blobs/uploads/: 403 Forbidden
```

**docker**, line 23: The service refused the credentials this job used.
```
##[error]buildx failed with: ERROR: failed to solve: failed to push ghcr.io/acme/storefront:4f2a9c1: unexpected status from POST request to https://ghcr.io/v2/acme/storefront/blobs/uploads/: 403 Forbidden
```

### What to do
Check that the secret exists for this repository/environment and that the workflow's permissions block grants the scope used. Forked PRs don't receive secrets.

Owner: the platform / DevOps team. A re-run alone is unlikely to fix this.

<sub>Triaged by svlynna CI Triage · rules</sub>
