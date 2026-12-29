import { parse as parsePython } from "../vendor/python-ast.mjs";
import "../analysis/fingerprints.js";
import "../analysis/approach-detector.js";

// ==========================================
// Code-push - Background Service Worker
// Handles GitHub OAuth & API communication
// ==========================================

const GITHUB_API = "https://api.github.com";

// Serialize pushes across every AlgoMaster tab. A per-tab flag alone cannot
// prevent two tabs from racing GitHub Contents API SHA updates.
let pushQueue = Promise.resolve();

function enqueueGitHubPush(submission) {
  const job = pushQueue.then(() => pushToGitHub(submission), () => pushToGitHub(submission));
  pushQueue = job.then(() => undefined, () => undefined);
  return job;
}

// ── GitHub OAuth token handling ────────────────────────────────────────────

const GITHUB_OAUTH_TOKEN_URL = "https://github.com/login/oauth/access_token";
let tokenRefreshPromise = null;

function getOAuthErrorMessage(data, fallback) {
  const messages = {
    bad_refresh_token: "Your GitHub authorization expired. Reconnect GitHub to continue.",
    incorrect_client_credentials: "The saved OAuth Client ID is incorrect. Check your GitHub OAuth App settings.",
    device_flow_disabled: "Device Flow is not enabled for this GitHub OAuth App. Enable it in the app settings and try again.",
    access_denied: "GitHub authorization was denied.",
    expired_token: "The GitHub verification code expired. Start authorization again."
  };
  return messages[data?.error] || data?.error_description || data?.message || fallback;
}

async function saveOAuthToken(tokenData) {
  const token = tokenData?.access_token;
  if (!token) return { error: "GitHub did not return an access token." };

  try {
    const userResponse = await fetch(`${GITHUB_API}/user`, {
      headers: { Authorization: `Bearer ${token}`, "User-Agent": "Code-push" }
    });
    const user = await userResponse.json().catch(() => ({}));
    if (!userResponse.ok || !user.login) {
      return { error: user.message || "Could not verify the GitHub account for this authorization." };
    }

    const values = {
      github_token: token,
      github_user: user.login,
      github_avatar: user.avatar_url,
      github_name: user.name || user.login,
      github_auth_type: "oauth_device"
    };
    const removeKeys = [];

    if (Number(tokenData.expires_in) > 0) {
      values.github_token_expires_at = Date.now() + Number(tokenData.expires_in) * 1000;
    } else {
      removeKeys.push("github_token_expires_at");
    }

    if (tokenData.refresh_token) {
      values.github_refresh_token = tokenData.refresh_token;
      if (Number(tokenData.refresh_token_expires_in) > 0) {
        values.github_refresh_token_expires_at =
          Date.now() + Number(tokenData.refresh_token_expires_in) * 1000;
      } else {
        removeKeys.push("github_refresh_token_expires_at");
      }
    } else {
      removeKeys.push("github_refresh_token", "github_refresh_token_expires_at");
    }

    await chrome.storage.local.set(values);
    if (removeKeys.length) await chrome.storage.local.remove(removeKeys);
    return { success: true, user: user.login };
  } catch (error) {
    return { error: error.message || "Could not save the GitHub authorization." };
  }
}

async function getGitHubToken() {
  const stored = await chrome.storage.local.get([
    "github_token", "github_client_id", "github_refresh_token",
    "github_token_expires_at", "github_refresh_token_expires_at"
  ]);
  if (!stored.github_token) return null;

  const expiresAt = Number(stored.github_token_expires_at) || 0;
  if (!expiresAt || expiresAt > Date.now() + 60_000) return stored.github_token;

  if (!stored.github_refresh_token
    || (Number(stored.github_refresh_token_expires_at) > 0
      && Number(stored.github_refresh_token_expires_at) <= Date.now())) {
    throw new Error("Your GitHub authorization expired. Reconnect GitHub to continue.");
  }

  if (tokenRefreshPromise) return tokenRefreshPromise;

  tokenRefreshPromise = (async () => {
    const response = await fetch(GITHUB_OAUTH_TOKEN_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        client_id: stored.github_client_id || "",
        grant_type: "refresh_token",
        refresh_token: stored.github_refresh_token
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.error || !data.access_token) {
      throw new Error(getOAuthErrorMessage(data, "Could not refresh your GitHub authorization."));
    }

    const userResponse = await fetch(`${GITHUB_API}/user`, {
      headers: { Authorization: `Bearer ${data.access_token}`, "User-Agent": "Code-push" }
    });
    const user = await userResponse.json().catch(() => ({}));
    if (!userResponse.ok || !user.login) {
      throw new Error(user.message || "Could not verify the refreshed GitHub authorization.");
    }

    const values = {
      github_token: data.access_token,
      github_user: user.login,
      github_avatar: user.avatar_url,
      github_name: user.name || user.login
    };
    const removeKeys = [];

    if (Number(data.expires_in) > 0) {
      values.github_token_expires_at = Date.now() + Number(data.expires_in) * 1000;
    } else {
      removeKeys.push("github_token_expires_at");
    }

    if (data.refresh_token) {
      values.github_refresh_token = data.refresh_token;
      if (Number(data.refresh_token_expires_in) > 0) {
        values.github_refresh_token_expires_at =
          Date.now() + Number(data.refresh_token_expires_in) * 1000;
      } else {
        removeKeys.push("github_refresh_token_expires_at");
      }
    }

    await chrome.storage.local.set(values);
    if (removeKeys.length) await chrome.storage.local.remove(removeKeys);
    return data.access_token;
  })();

  try {
    return await tokenRefreshPromise;
  } finally {
    tokenRefreshPromise = null;
  }
}



// Alternative: Use a Personal Access Token directly
async function savePersonalAccessToken(token) {
  try {
    const userRes = await fetch(`${GITHUB_API}/user`, {
      headers: { Authorization: `Bearer ${token}`, "User-Agent": "Code-push" }
    });
    const user = await userRes.json().catch(() => ({}));
    if (!userRes.ok || !user.login) throw new Error(user.message || "Invalid token");

    await chrome.storage.local.set({
      github_token: token,
      github_user: user.login,
      github_avatar: user.avatar_url,
      github_name: user.name || user.login,
      github_auth_type: "pat"
    });
    await chrome.storage.local.remove([
      "github_token_expires_at", "github_refresh_token", "github_refresh_token_expires_at"
    ]);
    return { success: true, user: user.login };
  } catch (error) {
    return { error: error.message };
  }
}

async function logout() {
  await chrome.storage.local.remove([
    "github_token", "github_user", "github_avatar", "github_name",
    "github_auth_type", "github_token_expires_at", "github_refresh_token",
    "github_refresh_token_expires_at", "selected_repo", "stats", "statsVersion", "syncedProblems"
  ]);
  return { success: true };
}

// ── GitHub Repo Operations ──────────────────────────────────────────────────

async function listRepos(token) {
  const repos = [];
  let page = 1;
  while (true) {
    const res = await fetch(
      `${GITHUB_API}/user/repos?per_page=100&page=${page}&sort=updated&type=all`,
      { headers: { Authorization: `token ${token}`, "User-Agent": "Code-push" } }
    );
    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) break;
    repos.push(...data.map(r => ({ name: r.full_name, private: r.private, url: r.html_url })));
    if (data.length < 100) break;
    page++;
  }
  return repos;
}

async function createRepo(token, repoName, isPrivate = true) {
  const res = await fetch(`${GITHUB_API}/user/repos`, {
    method: "POST",
    headers: {
      Authorization: `token ${token}`,
      "User-Agent": "Code-push",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      name: repoName,
      description: "My coding practice solutions - auto-synced by Code-push 🚀",
      private: isPrivate,
      auto_init: true
    })
  });
  const data = await res.json();
  if (data.full_name) return { success: true, repo: data.full_name };
  return { error: data.message || "Failed to create repo" };
}

// ── File Upload to GitHub ───────────────────────────────────────────────────

async function getSubmissionFingerprints(code, language) {
  return globalThis.CodePushFingerprints.compute(code, language, parsePython);
}

async function readRepositoryTextFile(token, repo, path) {
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  const response = await fetch(GITHUB_API + "/repos/" + repo + "/contents/" + encodedPath, {
    headers: { Authorization: "token " + token, "User-Agent": "Code-push" }
  });
  if (response.status === 404) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Could not read " + path + " (HTTP " + response.status + ").");
  if (typeof data.content !== "string" || data.encoding !== "base64") {
    throw new Error("GitHub did not return base64 content for " + path + ".");
  }
  const binary = atob(data.content.replace(/\s/g, ""));
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function findDuplicateSolution(candidate, records, language) {
  const sameLanguage = records.filter(record =>
    String(record.language || "").toLowerCase() === String(language || "").toLowerCase()
  );
  const exact = sameLanguage.find(record => candidate.exactFingerprint &&
    record.exactFingerprint === candidate.exactFingerprint);
  if (exact) return { type: "exact", filename: exact.filename, approachName: exact.approachName || "" };
  const structural = sameLanguage.find(record => candidate.astFingerprint &&
    record.astFingerprint === candidate.astFingerprint);
  if (structural) return { type: "ast", filename: structural.filename, approachName: structural.approachName || "" };
  return null;
}

function getNextSolutionFileName(extension, existingFiles = []) {
  const names = new Set(existingFiles.map(name => String(name).toLowerCase()));
  const primary = "solution." + extension;
  if (!names.has(primary.toLowerCase())) return primary;
  let number = 1;
  while (names.has("solution_" + number + "." + extension) || names.has("solution-" + number + "." + extension)) number++;
  return "solution_" + number + "." + extension;
}

function validateSolutionFileName(filename, extension) {
  const value = String(filename || "").trim();
  if (!/^solution(?:[_-][a-z0-9_-]+)?\.[a-z0-9]+$/i.test(value)) {
    throw new Error("Filename must start with solution and contain only letters, numbers, underscores or hyphens.");
  }
  if (!value.toLowerCase().endsWith("." + extension.toLowerCase())) {
    throw new Error("Filename must use the ." + extension + " extension for this language.");
  }
  return value;
}

async function loadExistingSolutionState(token, repo, folder, language) {
  const extension = languageExtension(language);
  const indexText = await readRepositoryTextFile(token, repo, folder + "/approaches.json");
  let index = { version: 1, platform: "AlgoMaster", problemId: folder.split("/").pop(), solutions: [] };
  if (indexText !== null) {
    try {
      const parsed = JSON.parse(indexText);
      if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.solutions)) throw new Error("approaches.json has an unsupported structure.");
      index = parsed;
    } catch (error) {
      throw new Error("Could not read approach metadata safely: " + error.message);
    }
  }
  const solutionFiles = await listSolutionFiles(token, repo, folder);
  const records = [...index.solutions];
  for (const filename of solutionFiles) {
    if (!filename.toLowerCase().endsWith("." + extension.toLowerCase())) continue;
    if (records.some(record => record.filename === filename &&
      String(record.language || "").toLowerCase() === String(language || "").toLowerCase())) continue;
    const existingSource = await readRepositoryTextFile(token, repo, folder + "/" + filename);
    if (existingSource === null) continue;
    const fingerprints = await getSubmissionFingerprints(existingSource, language);
    records.push({
      language: String(language || "").toLowerCase(), filename, approachName: "Existing solution",
      exactFingerprint: fingerprints.exactFingerprint, astFingerprint: fingerprints.astFingerprint,
      astStatus: fingerprints.astStatus, legacy: true
    });
  }
  index.solutions = records;
  return { index, solutionFiles };
}

async function detectSubmissionApproach(submission) {
  const language = String(submission.language || "").toLowerCase();
  if (language !== "python" && language !== "python3") {
    return { name: "Approach 1", catalogueLabel: null, confidence: "low", evidence: [], reason: "unsupported-language" };
  }
  return globalThis.CodePushApproachDetector.detect(submission.code, submission.approachCatalogue || [], parsePython);
}
async function analyzeSubmission(submission) {
  const storage = await chrome.storage.local.get(["selected_repo"]);
  const token = await getGitHubToken();
  const repo = storage.selected_repo;
  if (!token || !repo) return { error: "Connect GitHub and select a repository first." };
  try {
    const folder = getProblemFolder(submission).folder;
    const language = String(submission.language || "").toLowerCase();
    const extension = languageExtension(language);
    const fingerprints = await getSubmissionFingerprints(submission.code, language);
    const state = await loadExistingSolutionState(token, repo, folder, language);
    const duplicate = findDuplicateSolution(fingerprints, state.index.solutions, language);
    const approachSuggestion = await detectSubmissionApproach(submission);
    const names = state.solutionFiles.concat(state.index.solutions.map(solution => solution.filename).filter(Boolean));
    return { success: true, duplicate, fingerprints, suggestedFileName: getNextSolutionFileName(extension, names) };
  } catch (error) {
    return { error: error.message || "Could not compare the submitted solution." };
  }
}

async function pushToGitHub(submission) {
  const storage = await chrome.storage.local.get(["selected_repo"]);
  const token = await getGitHubToken();
  const repo = storage.selected_repo;
  if (!token || !repo) return { error: "Connect GitHub and select a destination repository first." };
  const folderInfo = getProblemFolder(submission);
  const folder = folderInfo.folder;
  const problemTitle = folderInfo.problemTitle;
  const language = String(submission.language || "").toLowerCase();
  const extension = languageExtension(language);
  try {
    const fingerprints = await getSubmissionFingerprints(submission.code, language);
    const state = await loadExistingSolutionState(token, repo, folder, language);
    const duplicate = findDuplicateSolution(fingerprints, state.index.solutions, language);
    if (duplicate) return { success: true, duplicate: true, duplicateType: duplicate.type, existingFile: duplicate.filename };
    const knownFiles = state.solutionFiles.concat(state.index.solutions.map(solution => solution.filename).filter(Boolean));
    const solutionFileName = validateSolutionFileName(submission.solutionFileName || getNextSolutionFileName(extension, knownFiles), extension);
    if (knownFiles.some(filename => String(filename).toLowerCase() === solutionFileName.toLowerCase())) {
      return { error: "The filename " + solutionFileName + " already exists. Choose another filename." };
    }
    const savedForLanguage = state.index.solutions.filter(solution => String(solution.language || "").toLowerCase() === language);
    const suggestedApproach = submission.approachSuggestion || await detectSubmissionApproach(submission);
    const approachName = String(submission.approachName || suggestedApproach.name || "").trim() || "Approach " + (savedForLanguage.length + 1);
    state.index.version = 1;
    state.index.platform = String(submission.platform || "AlgoMaster");
    state.index.problemId = submission.problemSlug || submission.problemId;
    state.index.solutions.push({
      language, filename: solutionFileName, approachName,
      exactFingerprint: fingerprints.exactFingerprint, astFingerprint: fingerprints.astFingerprint,
      astStatus: fingerprints.astStatus, createdAt: new Date(submission.timestamp || Date.now()).toISOString()
    });
    const solutionPath = folder + "/" + solutionFileName;
    const readmePath = folder + "/README.md";
    const metadataPath = folder + "/approaches.json";
    const solution = buildSolutionFile(submission);
    const readme = await buildReadme(Object.assign({}, submission, { approachName }), token, repo, folder, solutionFileName);
    const metadata = JSON.stringify(state.index, null, 2) + "\n";
    const commit = await createSubmissionCommit(token, repo, [
      { path: solutionPath, content: solution },
      { path: readmePath, content: readme },
      { path: metadataPath, content: metadata }
    ], "Save " + approachName + " for " + problemTitle + " (" + language + ")");
    await updateStats(submission);
    return {
      success: true, warning: folderInfo.classificationWarning, approachName, solutionFileName,
      url: "https://github.com/" + repo + "/blob/" + commit.branch + "/" + solutionPath
    };
  } catch (error) {
    return { error: error.message || "GitHub sync failed." };
  }
}

function getProblemFolder(submission) {
  const platform = String(submission.platform || "AlgoMaster").trim() || "AlgoMaster";
  const platformFolder = platform === "AlgoMaster" ? "AlgoMaster" : toSlug(platform);
  const mainTopic = String(submission.mainTopic || "").trim();
  const subtopic = String(submission.subtopic || "").trim();
  const topicFolder = toSlug(mainTopic || "Uncategorized");
  const subtopicFolder = toSlug(subtopic || "General");
  const isMapped = submission.classificationStatus === "mapped" && Boolean(mainTopic);
  const classificationWarning = isMapped
    ? ""
    : `No static ${platform} curriculum mapping was found. Saved under ${platformFolder}/Uncategorized/General; review the problem README metadata.`;
  const problemTitle = String(submission.problemTitle || submission.problemId || "Unknown Problem").trim();
  const problemSlug = toSlug(submission.problemSlug || submission.problemId || "")
    .replace(/^dsa-/, "") || toSlug(problemTitle) || "unknown-problem";

  return {
    folder: `${platformFolder}/${topicFolder}/${subtopicFolder}/${problemSlug}`,
    problemTitle,
    classificationWarning
  };
}

async function createSubmissionCommit(token, repo, files, message) {
  const headers = {
    Authorization: `token ${token}`,
    "User-Agent": "Code-push",
    "Content-Type": "application/json"
  };

  async function request(path, options = {}) {
    const response = await fetch(`${GITHUB_API}/repos/${repo}${path}`, {
      ...options,
      headers
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.message || `GitHub API request failed (HTTP ${response.status}).`);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  const repository = await request("");
  const branch = repository.default_branch || "main";

  // Build from the latest branch head. If another client pushes before the
  // ref update, retry against that newer head instead of overwriting it.
  for (let attempt = 0; attempt < 3; attempt++) {
    const ref = await request(`/git/ref/heads/${branch}`);
    const parentSha = ref.object?.sha;
    if (!parentSha) throw new Error("GitHub did not return the selected branch head.");

    const parent = await request(`/git/commits/${parentSha}`);
    const blobs = [];
    for (const file of files) {
      const blob = await request("/git/blobs", {
        method: "POST",
        body: JSON.stringify({ content: file.content, encoding: "utf-8" })
      });
      blobs.push({
        path: file.path,
        mode: "100644",
        type: "blob",
        sha: blob.sha
      });
    }

    const tree = await request("/git/trees", {
      method: "POST",
      body: JSON.stringify({ base_tree: parent.tree.sha, tree: blobs })
    });
    const commit = await request("/git/commits", {
      method: "POST",
      body: JSON.stringify({ message, tree: tree.sha, parents: [parentSha] })
    });

    const response = await fetch(`${GITHUB_API}/repos/${repo}/git/refs/heads/${branch}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ sha: commit.sha, force: false })
    });
    const result = await response.json().catch(() => ({}));
    if (response.ok) return { sha: commit.sha, branch };

    const conflict = response.status === 409
      || (response.status === 422 && /not a fast.forward|reference update failed|out of date/i.test(result.message || ""));
    if (!conflict || attempt === 2) {
      throw new Error(result.message || `Could not update the ${branch} branch (HTTP ${response.status}).`);
    }
  }

  throw new Error("Could not publish the submission after repeated branch updates.");
}


// ── Stats Tracking ──────────────────────────────────────────────────────────

async function updateStats(submission) {
  const stored = await chrome.storage.local.get(["stats", "statsVersion", "syncedProblems"]);
  // Version 4 scopes canonical problem slugs by platform. Version 3 contained only AlgoMaster slugs.
  const problems = stored.statsVersion === 4
    ? (stored.syncedProblems || {})
    : stored.statsVersion === 3
      ? Object.fromEntries(Object.entries(stored.syncedProblems || {}).map(([key, value]) => ["algomaster:" + key, value]))
      : {};
  const platform = toSlug(submission.platform || "AlgoMaster") || "algomaster";
  const canonicalProblemId = toSlug(submission.problemSlug || submission.problemId || submission.problemTitle || "unknown").replace(/^dsa-/, "");
  const problemId = platform + ":" + canonicalProblemId;
  const difficulty = ["Easy", "Medium", "Hard"].includes(submission.difficulty)
    ? submission.difficulty.toLowerCase()
    : "unknown";
  const language = String(submission.language || "unknown").toLowerCase();
  const existing = problems[problemId] || { difficulty: "unknown", languages: [] };
  existing.difficulty = difficulty;
  existing.languages = [...new Set([...(existing.languages || []), language])];
  problems[problemId] = existing;

  const stats = { easy: 0, medium: 0, hard: 0, total: 0, languages: {}, lastSolvedAt: new Date().toISOString() };
  for (const problem of Object.values(problems)) {
    stats.total++;
    if (["easy", "medium", "hard"].includes(problem.difficulty)) stats[problem.difficulty]++;
    for (const item of problem.languages || []) {
      stats.languages[item] = (stats.languages[item] || 0) + 1;
    }
  }

  await chrome.storage.local.set({ stats, statsVersion: 4, syncedProblems: problems });
}

async function getStats() {
  const stored = await chrome.storage.local.get(["stats", "statsVersion"]);
  return [3, 4].includes(stored.statsVersion) && stored.stats
    ? stored.stats
    : { easy: 0, medium: 0, hard: 0, total: 0, languages: {}, lastSolvedAt: null };
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function toSlug(title) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function languageExtension(lang) {
  const map = {
    python: "py", python3: "py", javascript: "js", typescript: "ts",
    java: "java", cpp: "cpp", "c++": "cpp", c: "c", cs: "cs", csharp: "cs", "c#": "cs", golang: "go",
    mysql: "sql", mssql: "sql", oraclesql: "sql",
    ruby: "rb", swift: "swift", kotlin: "kt", go: "go", rust: "rs",
    scala: "scala", php: "php", dart: "dart", r: "r"
  };
  return map[(lang || "").toLowerCase()] || "txt";
}

function buildSolutionFile(sub) {
  // Keep solution files byte-for-byte focused on the submitted source code.
  return (sub.code || "").replace(/^\uFEFF/, "").trimEnd() + "\n";
}

function markdownCell(value) {
  return String(value ?? "Not available").replace(/\|/g, "\\|").replace(/[\r\n]+/g, " ").trim() || "Not available";
}

async function buildReadme(sub, token, repo, folder, submittedSolutionFile) {
  const platformName = String(sub.platform || "AlgoMaster");
  const date = new Date(sub.timestamp || Date.now()).toISOString().slice(0, 10);
  const solutionFiles = await listSolutionFiles(token, repo, folder);
  if (submittedSolutionFile && !solutionFiles.includes(submittedSolutionFile)) {
    solutionFiles.push(submittedSolutionFile);
    solutionFiles.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }
  const description = String(sub.description || "").trim()
    || "The problem statement could not be extracted. Use the original problem page for the full statement.";
  const title = markdownCell(sub.problemTitle || "Untitled problem");
  const language = String(sub.language || "text").toLowerCase();
  const code = String(sub.code || "").replace(/^\uFEFF/, "").trimEnd();
  const fenceLength = Math.max(3, ...((code.match(/`+/g) || []).map(value => value.length + 1)));
  const fence = "`".repeat(fenceLength);
  const difficulty = markdownCell(sub.difficulty || "Unknown");
  const difficultyColor = ({ Easy: "2ea44f", Medium: "d29922", Hard: "d73a49" })[difficulty] || "6e7781";
  const platformBadgeLabel = encodeURIComponent(platformName);
  const platformBadge = `[![${platformName}](https://img.shields.io/badge/${platformBadgeLabel}-Problem%20page-2563eb?style=for-the-badge)](${sub.url})`;
  let originalBadge = "";
  if (sub.externalUrl) {
    let host = "Original problem";
    let logo = "";
    try {
      const url = new URL(sub.externalUrl);
      if (/leetcode\.com$/i.test(url.hostname)) { host = "LeetCode"; logo = "&logo=leetcode&logoColor=white"; }
      else if (/geeksforgeeks\.org$/i.test(url.hostname)) { host = "GeeksforGeeks"; logo = "&logo=geeksforgeeks&logoColor=white"; }
      else if (/codechef\.com$/i.test(url.hostname)) { host = "CodeChef"; logo = "&logo=codechef&logoColor=white"; }
      else host = url.hostname.replace(/^www\./, "");
    } catch (_) {}
    const label = encodeURIComponent(host);
    originalBadge = `[![${host}](https://img.shields.io/badge/${label}-Original%20problem-111827?style=for-the-badge${logo})](${sub.externalUrl})`;
  }

  const statement = description
    .replace(/^Example\s+(\d+)\s*:/gim, "### Example $1")
    .replace(/^Constraints\s*:/gim, "## Constraints");
  const metadata = [
    ["Platform", platformName],
    ["Platform problem ID", sub.platformProblemId || sub.problemId],
    ["Canonical problem ID", sub.problemSlug || sub.problemId || toSlug(sub.problemTitle)],
    ["Difficulty", sub.difficulty || "Unknown"],
    ["Main topic", sub.mainTopic],
    ["Subtopic", sub.subtopic || "General (no named subtopic)"],
    ["Phase", sub.phase],
    ["Classification status", sub.classificationStatus === "mapped" ? "Mapped" : "Needs review"],
    ["Classification source", sub.classificationSource],
    ["Topics", (sub.topics || []).join(", ")],
    ["Company tags", (sub.companies || []).join(", ")],
    ["Frequency", sub.frequency],
    ["Platform page", sub.url],
    ["Original problem", sub.externalUrl],
    ["Language", sub.language],
    ["Approach", sub.approachName],
    ["Verdict", "Accepted"],
    ["Tests passed", sub.passedTests == null ? null : `${sub.passedTests}/${sub.totalTests ?? "N/A"}`],
    ["Failed tests", sub.failedTests],
    ["Runtime", sub.runtime == null ? null : `${sub.runtime} ms`],
    ["Memory", sub.memory == null ? null : `${sub.memory} MB`],
    ["Last synced", date]
  ].filter(([, value]) => value != null && String(value).trim() !== "")
    .map(([key, value]) => `| **${key}** | ${markdownCell(value)} |`).join("\n");

  return `<div align="center">

# ${title}

![Difficulty](https://img.shields.io/badge/Difficulty-${encodeURIComponent(difficulty)}-${difficultyColor}?style=flat-square) ${platformBadge} ${originalBadge}

</div>

## 📝 Problem statement

${statement}

## 💻 Accepted solution

**${markdownCell(sub.language || "Source")}**

${fence}${language}
${code || "No source code was included in this submission."}
${fence}

## 📂 Solution files

<!-- SOLUTION-FILES:START -->
${solutionFiles.map(file => `- [\`${file}\`](./${file})`).join("\n") || "- No solution files found."}
<!-- SOLUTION-FILES:END -->

<details>
<summary>📋 Problem and submission metadata</summary>

| Field | Value |
|---|---|
${metadata}

</details>

---
*Automatically synced by Code-push.*
`;
}

async function listSolutionFiles(token, repo, folder) {
  const path = folder.split("/").map(encodeURIComponent).join("/");
  const response = await fetch(`${GITHUB_API}/repos/${repo}/contents/${path}`, {
    headers: { Authorization: `token ${token}`, "User-Agent": "Code-push" }
  });
  if (!response.ok) {
    if (response.status === 404) return [];
    const detail = await response.json().catch(() => ({}));
    throw new Error(detail.message || `Could not list existing solution files (HTTP ${response.status}).`);
  }
  const files = await response.json();
  return Array.isArray(files)
    ? files.filter(file => file.type === "file" && /^solution(?:[_-][a-z0-9_-]+)?\./i.test(file.name))
      .map(file => file.name).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    : [];
}


// ── Message Router ──────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    switch (message.action) {
      case "complete_oauth":
        sendResponse(await saveOAuthToken(message.tokenData));
        break;
      case "save_pat":
        sendResponse(await savePersonalAccessToken(message.token));
        break;
      case "logout":
        sendResponse(await logout());
        break;
      case "list_repos": {
        const token = await getGitHubToken();
        if (!token) { sendResponse({ error: "Not authenticated" }); break; }
        sendResponse({ repos: await listRepos(token) });
        break;
      }
      case "create_repo": {
        const token = await getGitHubToken();
        if (!token) { sendResponse({ error: "Not authenticated" }); break; }
        sendResponse(await createRepo(token, message.repoName, message.isPrivate));
        break;
      }
      case "set_repo":
        await chrome.storage.local.set({ selected_repo: message.repo });
        sendResponse({ success: true });
        break;
      case "set_auto_push": {
        const enabled = message.enabled === true;
        await chrome.storage.local.set({ auto_push: enabled });
        sendResponse({ success: true, auto_push: enabled });
        break;
      }
      case "analyze_submission":
        sendResponse(await analyzeSubmission(message.submission));
        break;
      case "push_submission":
        sendResponse(await enqueueGitHubPush(message.submission));
        break;
      case "get_stats":
        sendResponse(await getStats());
        break;
      case "get_status": {
        const data = await chrome.storage.local.get([
          "github_token", "github_user", "github_avatar",
          "github_name", "selected_repo", "statsVersion", "syncedProblems", "auto_push"
        ]);
        data.auto_push = data.auto_push === true;
        data.stats = await getStats();
        sendResponse(data);
        break;
      }
      case "save_settings": {
        const clientId = String(message.clientId || "").trim();
        if (!clientId) {
          sendResponse({ error: "Enter your GitHub OAuth App Client ID." });
          break;
        }
        await chrome.storage.local.set({ github_client_id: clientId });
        await chrome.storage.local.remove(["github_client_secret"]);
        sendResponse({ success: true });
        break;
      }
      default:
        sendResponse({ error: "Unknown action" });
    }
  })().catch(error => {
    sendResponse({ error: error.message || "Unexpected extension error." });
  });
  return true; // keep message channel open for async
});

if (globalThis.__PCS_TEST_MODE__) {
  globalThis.__PCS_TEST_HOOKS__ = {
    updateStats, getStats, buildSolutionFile, getProblemFolder,
    languageExtension, toSlug, createSubmissionCommit, buildReadme, listSolutionFiles, enqueueGitHubPush,
    getSubmissionFingerprints, detectSubmissionApproach, findDuplicateSolution, getNextSolutionFileName,
    validateSolutionFileName, loadExistingSolutionState, analyzeSubmission, pushToGitHub,
    saveOAuthToken, getGitHubToken, logout
  };
}
