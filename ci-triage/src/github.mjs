// Minimal GitHub REST client for what triage needs. Works with GitHub Enterprise
// Server through GITHUB_API_URL. fetch drops the Authorization header on the
// cross-origin redirect to the log storage URL, so the token never leaves GitHub.

export class GitHubError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

export function createGitHub({ token, apiUrl = "https://api.github.com", fetchImpl = fetch, userAgent = "svlynna-ci-triage" } = {}) {
  const base = apiUrl.replace(/\/$/, "");
  async function request(method, path, { body, accept = "application/vnd.github+json", raw = false } = {}) {
    const res = await fetchImpl(base + path, {
      method,
      headers: {
        Accept: accept,
        "User-Agent": userAgent,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      let msg = text;
      try { msg = JSON.parse(text).message || text; } catch {}
      if (res.status === 401) throw new GitHubError("GitHub rejected the token (401).", 401);
      if (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0") throw new GitHubError("GitHub API rate limit reached. Use a token or wait for the reset.", 403);
      if (res.status === 403 && !token && /\/logs$/.test(path)) throw new GitHubError("GitHub only serves job logs to signed-in requests; add a token with actions:read", 403);
      if (res.status === 403) throw new GitHubError(`GitHub refused access (403): ${msg}. The token may lack the actions:read or pull-requests:write permission.`, 403);
      if (res.status === 404) throw new GitHubError(`Not found on GitHub (404): ${path}. Check the repository and run id, and that the token can see the repository.`, 404);
      throw new GitHubError(`GitHub API ${res.status}: ${String(msg).slice(0, 200)}`, res.status);
    }
    if (raw) return res.text();
    return res.status === 204 ? null : res.json();
  }
  const get = (p, o) => request("GET", p, o);
  return {
    request,
    run: (repo, id) => get(`/repos/${repo}/actions/runs/${id}`),
    jobs: (repo, id) => get(`/repos/${repo}/actions/runs/${id}/jobs?filter=latest&per_page=100`),
    jobLog: (repo, jobId) => get(`/repos/${repo}/actions/jobs/${jobId}/logs`, { raw: true, accept: "application/vnd.github+json" }),
    commit: (repo, sha) => get(`/repos/${repo}/commits/${sha}`),
    workflowRuns: (repo, workflowId, q = "") => get(`/repos/${repo}/actions/workflows/${workflowId}/runs?per_page=30${q}`),
    repoRuns: (repo, q = "") => get(`/repos/${repo}/actions/runs?per_page=100${q}`),
    comments: (repo, issue) => get(`/repos/${repo}/issues/${issue}/comments?per_page=100`),
    createComment: (repo, issue, body) => request("POST", `/repos/${repo}/issues/${issue}/comments`, { body: { body } }),
    updateComment: (repo, id, body) => request("PATCH", `/repos/${repo}/issues/comments/${id}`, { body: { body } }),
    rerunFailed: (repo, id) => request("POST", `/repos/${repo}/actions/runs/${id}/rerun-failed-jobs`),
    addLabels: (repo, issue, labels) => request("POST", `/repos/${repo}/issues/${issue}/labels`, { body: { labels } }),
    issues: (repo, q) => get(`/repos/${repo}/issues?${q}`),
    createIssue: (repo, body) => request("POST", `/repos/${repo}/issues`, { body }),
    updateIssue: (repo, n, body) => request("PATCH", `/repos/${repo}/issues/${n}`, { body }),
  };
}

const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
export function checkRepo(repo) {
  if (!REPO.test(String(repo || "")) || /(^|\/)\.+(\/|$)/.test(repo)) throw new GitHubError(`"${repo}" isn't a repository name like owner/name.`, 400);
  return repo;
}
