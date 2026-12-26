<!-- svlynna-ci-triage -->
## 🔴 CI triage: Tests or checks fail on this change

**Code problem**: this change needs a fix · Code change · confidence medium

| | |
|---|---|
| Workflow | [CI #12852530](https://github.com/acme/storefront/actions/runs/12852530) |
| Branch | `feature/member-discount` at `c3f9a0d` |
| Commit | Handle guest checkout in pricing |
| Trigger | pull_request by dana-k |
| Failed | [typecheck](https://github.com/acme/storefront/actions/runs/12852530/job/1) → Run npm run typecheck |
| History | Last 6 runs on feature/member-discount: failure, pass, pass, pass, pass, pass. The branch has failed 2 times in a row. |

### What happened
Tests or checks fail on this change. In job "typecheck", step "Run npm run typecheck", the log shows: "src/checkout/pricing.ts(31,22): error TS2345: Argument of type 'string | undefined' is not assignable to parameter of type 'string'." and "src/checkout/pricing.ts(58,5): error TS2322: Type 'number | null' is not assignable to type 'number'.".

### Evidence from the log
**typecheck**, line 28: The test, compiler or linter output naming the failure.
```
src/checkout/pricing.ts(31,22): error TS2345: Argument of type 'string | undefined' is not assignable to parameter of type 'string'.
```

**typecheck**, line 30: The test, compiler or linter output naming the failure.
```
src/checkout/pricing.ts(58,5): error TS2322: Type 'number | null' is not assignable to type 'number'.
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
