<!-- svlynna-ci-triage -->
## 🔴 CI triage: Tests or checks fail on this change

**Code problem**: this change needs a fix · Code change · confidence medium

| | |
|---|---|
| Workflow | [CI #12850331](https://github.com/acme/storefront/actions/runs/12850331) |
| Branch | `feature/member-discount` at `4f2a9c1` |
| Commit | Apply member discount before tax |
| Trigger | pull_request by dana-k |
| Failed | [test (node 22)](https://github.com/acme/storefront/actions/runs/12850331/job/1) → Run npm test -- --ci |
| History | Last 5 runs on feature/member-discount: pass, pass, pass, pass, pass. |

### What happened
Tests or checks fail on this change. In job "test (node 22)", step "Run npm test -- --ci", the log shows: "Expected: 89.1" and "Received: 90".

### Evidence from the log
**test (node 22)**, line 36: The test, compiler or linter output naming the failure.
```
Expected: 89.1
```

**test (node 22)**, line 37: The test, compiler or linter output naming the failure.
```
Received: 90
```

### What to do
Run the failing test or check locally on this commit and fix the code or the test it broke.

Owner: the PR author. A re-run alone is unlikely to fix this.

<details><summary>Let an agent fix it</summary>

With [OpenSRE](https://github.com/Tracer-Cloud/opensre) installed, run `opensre` and ask:

```
fix failing checks on acme/storefront#412
```

It pushes a fix to the PR branch for review and never pushes to a protected branch.
</details>

<sub>Triaged by svlynna CI Triage · rules</sub>
