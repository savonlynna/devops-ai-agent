<!-- svlynna-ci-triage -->
## 🟡 CI triage: Same commit passed in another run: flaky, not the code

**CI problem**: the code change is probably not at fault · Flaky (passes on re-run) · confidence medium

| | |
|---|---|
| Workflow | [API tests #12850977](https://github.com/acme/storefront/actions/runs/12850977) |
| Branch | `chore/bump-httpx` at `9c01d5a` |
| Commit | Bump httpx to 0.28.1 |
| Trigger | pull_request by li-wei |
| Failed | [integration (3.12)](https://github.com/acme/storefront/actions/runs/12850977/job/1) → Run pytest -q --timeout=30 |
| History | This exact commit passed in another run of this workflow. Last 8 runs on chore/bump-httpx: pass, failure, pass, pass, pass, pass, failure, pass. |

### What happened
This exact commit passed in an earlier run, so the code is unlikely to be at fault. The failure shows up at line 27.

### Evidence from the log
**integration (3.12)**, line 22: The failing step's output at this point.
```
E   TimeoutError: receiver got 0 of 1 requests after 2.0s
```

**integration (3.12)**, line 27: The failing step's output at this point.
```
FAILED tests/integration/test_webhooks.py::test_webhook_retry_delivers - TimeoutError: receiver got 0 of 1 requests after 2.0s
```

### What to do
Re-run the failed jobs. If the same step fails intermittently again, quarantine it (or the test) and fix its timing, shared state or outside dependency.

Owner: the platform / DevOps team. A re-run of the failed jobs is likely to pass.

<sub>Triaged by svlynna CI Triage · rules</sub>
