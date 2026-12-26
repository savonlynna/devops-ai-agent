# Sample incident reports

What the triage posts for each sample failure. Fictional repository, synthetic logs (in [ci-triage/fixtures/logs](../../ci-triage/fixtures/logs)), classified by the **offline rules**; with an Anthropic key, Claude writes a more specific root cause and fix in the same format.

| Report | Verdict | Category |
|---|---|---|
| [jest-assertion](jest-assertion.md) | Code problem | code_change |
| [pytest-flaky](pytest-flaky.md) | CI problem | flaky_test |
| [npm-eresolve](npm-eresolve.md) | Code problem | dependency |
| [webpack-oom](webpack-oom.md) | CI problem | infrastructure |
| [ghcr-denied](ghcr-denied.md) | CI problem | permissions_secrets |
| [registry-reset](registry-reset.md) | CI problem | infrastructure |
| [tsc-error](tsc-error.md) | Code problem | code_change |
