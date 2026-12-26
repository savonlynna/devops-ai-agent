// Run metadata for the sample logs, so the demo and the sample reports show full
// context. Fictional repository (acme/storefront) and people; synthetic logs.
export const SCENARIOS = [
  { id: "jest-assertion", log: "jest-assertion.log", job: "test (node 22)", step: "Run npm test -- --ci",
    run: { id: 12850331, workflow: "CI", event: "pull_request", branch: "feature/member-discount", sha: "4f2a9c1e7b", attempt: 1, actor: "dana-k", commit_message: "Apply member discount before tax", pull_requests: [412] },
    changed_files: ["src/checkout/pricing.ts", "src/checkout/__tests__/pricing.test.ts"], history: { same_sha_passed: false, failing_streak: 0, summary: "Last 5 runs on feature/member-discount: pass, pass, pass, pass, pass." } },
  { id: "pytest-flaky", log: "pytest-flaky-timeout.log", job: "integration (3.12)", step: "Run pytest -q --timeout=30",
    run: { id: 12850977, workflow: "API tests", event: "pull_request", branch: "chore/bump-httpx", sha: "9c01d5aa21", attempt: 1, actor: "li-wei", commit_message: "Bump httpx to 0.28.1", pull_requests: [415] },
    changed_files: ["requirements-dev.txt"], history: { same_sha_passed: true, failing_streak: 0, summary: "This exact commit passed in another run of this workflow. Last 8 runs on chore/bump-httpx: pass, failure, pass, pass, pass, pass, failure, pass." } },
  { id: "npm-eresolve", log: "npm-eresolve.log", job: "build", step: "Run npm ci",
    run: { id: 12849120, workflow: "CI", event: "push", branch: "main", sha: "b71e0f3c90", attempt: 1, actor: "renovate[bot]", commit_message: "chore(deps): update react to v19", pull_requests: [] },
    changed_files: ["package.json", "package-lock.json"], history: { same_sha_passed: false, failing_streak: 0, summary: "Last 10 runs on main: pass, pass, pass, pass, pass, pass, pass, pass, pass, pass." } },
  { id: "webpack-oom", log: "webpack-oom.log", job: "build", step: "Run npm run build",
    run: { id: 12851402, workflow: "Release", event: "push", branch: "main", sha: "e2d4c8810f", attempt: 1, actor: "sam-o", commit_message: "Add product video carousel", pull_requests: [] },
    changed_files: ["src/catalog/VideoCarousel.tsx", "src/catalog/index.ts"], history: { same_sha_passed: false, failing_streak: 1, summary: "Last 10 runs on main: failure, pass, pass, pass, pass, pass, pass, pass, pass, pass. The branch has failed 2 times in a row." } },
  { id: "ghcr-denied", log: "ghcr-push-denied.log", job: "docker", step: "Run docker/build-push-action@v6",
    run: { id: 12851877, workflow: "Publish image", event: "push", branch: "main", sha: "e2d4c8810f", attempt: 1, actor: "sam-o", commit_message: "Add product video carousel", pull_requests: [] },
    changed_files: ["src/catalog/VideoCarousel.tsx"], history: { same_sha_passed: false, failing_streak: 3, summary: "Last 10 runs on main: failure, failure, failure, pass, pass, pass, pass, pass, pass, pass. The branch has failed 4 times in a row." } },
  { id: "registry-reset", log: "registry-econnreset.log", job: "lint", step: "Run npm ci",
    run: { id: 12852210, workflow: "CI", event: "pull_request", branch: "fix/cart-badge", sha: "7a55e01b3d", attempt: 1, actor: "dana-k", commit_message: "Fix cart badge count on mobile", pull_requests: [418] },
    changed_files: ["src/cart/CartBadge.tsx"], history: { same_sha_passed: false, failing_streak: 0, summary: "Last 4 runs on fix/cart-badge: pass, pass, pass, pass." } },
  { id: "tsc-error", log: "tsc-type-error.log", job: "typecheck", step: "Run npm run typecheck",
    run: { id: 12852530, workflow: "CI", event: "pull_request", branch: "feature/member-discount", sha: "c3f9a0d417", attempt: 1, actor: "dana-k", commit_message: "Handle guest checkout in pricing", pull_requests: [412] },
    changed_files: ["src/checkout/pricing.ts"], history: { same_sha_passed: false, failing_streak: 1, summary: "Last 6 runs on feature/member-discount: failure, pass, pass, pass, pass, pass. The branch has failed 2 times in a row." } },
];

export function scenarioContext(s, extractSignal, readLog) {
  return {
    run: { repo: "acme/storefront", url: `https://github.com/acme/storefront/actions/runs/${s.run.id}`, ...s.run },
    jobs: [{ name: s.job, failed_step: s.step, url: `https://github.com/acme/storefront/actions/runs/${s.run.id}/job/1`, signal: extractSignal(readLog(s.log)) }],
    changed_files: s.changed_files,
    history: s.history,
  };
}
