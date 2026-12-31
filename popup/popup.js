// ==========================================
// Code-push — Popup Controller
// ==========================================

// ── Helpers ────────────────────────────────────────────────────────────────

function showView(id) {
  document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
  document.getElementById(id).classList.add("active");
}

function setAlert(id, msg, type = "info") {
  const el = document.getElementById(id);
  el.className = `alert alert-${type} show`;
  el.textContent = msg;
}

function clearAlert(id) {
  const el = document.getElementById(id);
  el.className = "alert";
  el.textContent = "";
}

function setLoading(btn, loading, label = "") {
  if (loading) {
    btn.disabled = true;
    const spinner = document.createElement("span");
    spinner.className = "spinner";
    btn.replaceChildren(spinner, document.createTextNode(label || "Loading…"));
  } else {
    btn.disabled = false;
  }
}

function msg(action, data = {}) {
  return chrome.runtime.sendMessage({ action, ...data });
}

// ── Tab Switching ───────────────────────────────────────────────────────────

document.querySelectorAll(".tab").forEach(tab => {
  tab.addEventListener("click", () => {
    const tabGroup = tab.closest(".view").querySelectorAll(".tab");
    tabGroup.forEach(t => t.classList.remove("active"));
    tab.classList.add("active");

    const id = tab.dataset.tab;
    // Hide all sibling tab panels
    tab.closest(".view").querySelectorAll("[id^='tab-']").forEach(p => (p.style.display = "none"));
    document.getElementById(`tab-${id}`).style.display = "";
  });
});

// ── Init ────────────────────────────────────────────────────────────────────

async function init() {
  const oauthSettings = await chrome.storage.local.get("github_client_id");
  const builtInClientId = String(globalThis.CODE_PUSH_GITHUB_CLIENT_ID || "").trim();
  const clientIdInput = document.getElementById("client-id-input");
  if (clientIdInput) clientIdInput.value = builtInClientId || oauthSettings.github_client_id || "";
  if (builtInClientId) {
    document.getElementById("oauth-setup-guide").hidden = true;
    document.getElementById("oauth-manual-steps").hidden = true;
    document.getElementById("oauth-client-field").hidden = true;
    document.getElementById("oauth-ready-hint").hidden = false;
  }

  const status = await msg("get_status");

  if (!status.github_token) {
    showView("view-auth");
    updateBadge("Setup", false);
    return;
  }

  if (!status.selected_repo) {
    showView("view-setup");
    renderProfile("profile-display", status);
    updateBadge("No Repo", false);
    return;
  }

  showView("view-dashboard");
  updateBadge("Active", true);
  renderProfile("dash-profile", status);
  renderDashboard(status);
}

function updateBadge(text, active) {
  const badge = document.getElementById("status-badge");
  badge.textContent = `● ${text}`;
  badge.style.color = active ? "var(--easy)" : "var(--medium)";
  badge.style.background = active ? "rgba(0,184,163,0.1)" : "rgba(255,161,22,0.1)";
  badge.style.borderColor = active ? "rgba(0,184,163,0.3)" : "rgba(255,161,22,0.3)";
}

function renderProfile(containerId, status) {
  const container = document.getElementById(containerId);
  const avatar = document.createElement("img");
  avatar.alt = "GitHub avatar";
  try {
    const url = new URL(String(status.github_avatar || ""));
    avatar.src = url.protocol === "https:" && url.hostname === "avatars.githubusercontent.com"
      ? url.href
      : "https://github.com/identicons/default.png";
  } catch {
    avatar.src = "https://github.com/identicons/default.png";
  }

  const identity = document.createElement("div");
  const name = document.createElement("div");
  name.className = "user-name";
  name.textContent = String(status.github_name || status.github_user || "GitHub User");
  const username = document.createElement("div");
  username.className = "user-sub";
  username.textContent = "@" + String(status.github_user || "");
  identity.append(name, username);

  const badge = document.createElement("span");
  badge.className = "connected-badge";
  badge.textContent = "✓ Connected";
  container.replaceChildren(avatar, identity, badge);
}

function renderDashboard(status) {
  const stats = status.stats || { easy: 0, medium: 0, hard: 0, total: 0 };
  document.getElementById("stat-easy").textContent = stats.easy || 0;
  document.getElementById("stat-medium").textContent = stats.medium || 0;
  document.getElementById("stat-hard").textContent = stats.hard || 0;
  document.getElementById("stat-total").textContent = stats.total || 0;
  document.getElementById("dash-repo").textContent = status.selected_repo || "Not set";

  const autoPushToggle = document.getElementById("auto-push-toggle");
  const autoPushStatus = document.getElementById("auto-push-status");
  if (autoPushToggle) autoPushToggle.checked = status.auto_push === true;
  if (autoPushStatus) {
    const enabled = status.auto_push === true;
    autoPushStatus.textContent = enabled ? "ON · Save accepted solutions automatically" : "OFF · Ask before saving";
    autoPushStatus.classList.toggle("enabled", enabled);
  }

  const repoLink = document.getElementById("dash-repo-link");
  repoLink.replaceChildren();
  if (status.selected_repo) {
    const parts = String(status.selected_repo).split("/");
    if (parts.length === 2 && parts.every(part => /^[A-Za-z0-9_.-]+$/.test(part))) {
      const link = document.createElement("a");
      link.href = "https://github.com/" + parts.map(encodeURIComponent).join("/");
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.style.cssText = "color: var(--accent); font-size: 11px; text-decoration: none;";
      link.textContent = "Open ↗";
      repoLink.appendChild(link);
    }
  }
}

// ── Auth: PAT Flow ──────────────────────────────────────────────────────────

document.getElementById("btn-save-pat").addEventListener("click", async () => {
  const token = document.getElementById("pat-input").value.trim();
  if (!token) {
    setAlert("auth-alert", "Please enter your GitHub Personal Access Token.", "error");
    return;
  }
  clearAlert("auth-alert");
  const btn = document.getElementById("btn-save-pat");
  const origHtml = btn.innerHTML;
  setLoading(btn, true, "Verifying…");

  const res = await msg("save_pat", { token });

  if (res?.success) {
    btn.innerHTML = origHtml;
    btn.disabled = false;
    showView("view-setup");
    const status = await msg("get_status");
    renderProfile("profile-display", status);
    updateBadge("No Repo", false);
  } else {
    setAlert("auth-alert", res?.error || "Authentication failed. Check your token.", "error");
    btn.innerHTML = origHtml;
    btn.disabled = false;
  }
});

// ── Auth: OAuth Flow ────────────────────────────────────────────────────────

document.getElementById("btn-oauth").addEventListener("click", async () => {
  const clientId = String(globalThis.CODE_PUSH_GITHUB_CLIENT_ID || document.getElementById("client-id-input").value || "").trim();
  if (!clientId) {
    setAlert("auth-alert", "Enter your GitHub OAuth App Client ID first.", "error");
    return;
  }

  const btn = document.getElementById("btn-oauth");
  const originalHtml = btn.innerHTML;
  setLoading(btn, true, "Opening authorization…");
  clearAlert("auth-alert");

  try {
    const saved = await msg("save_settings", { clientId });
    if (!saved?.success) throw new Error(saved?.error || "Could not save the OAuth Client ID.");
    await chrome.tabs.create({ url: chrome.runtime.getURL("auth.html") });
    window.close();
  } catch (error) {
    setAlert("auth-alert", error.message || "Could not start GitHub authorization.", "error");
    btn.innerHTML = originalHtml;
    btn.disabled = false;
  }
});

// ── Setup: Repo Selection ───────────────────────────────────────────────────

let selectedRepo = null;

document.getElementById("btn-load-repos").addEventListener("click", async () => {
  const btn = document.getElementById("btn-load-repos");
  const origHtml = btn.innerHTML;
  setLoading(btn, true, "Loading repos…");
  clearAlert("setup-alert");

  const res = await msg("list_repos");
  btn.innerHTML = origHtml;
  btn.disabled = false;

  if (res?.error) {
    setAlert("setup-alert", res.error, "error");
    return;
  }

  const list = document.getElementById("repo-list");
  list.style.display = "block";
  list.replaceChildren();

  if (!res.repos || res.repos.length === 0) {
    const empty = document.createElement("div");
    empty.className = "repo-item";
    empty.style.color = "var(--text2)";
    empty.textContent = "No repositories found";
    list.appendChild(empty);
    return;
  }

  res.repos.forEach(repo => {
    const item = document.createElement("div");
    item.className = "repo-item";
    const name = document.createElement("span");
    name.className = "ri-name";
    name.textContent = String(repo.name || "");
    const visibility = document.createElement("span");
    visibility.className = "ri-private";
    visibility.textContent = repo.private ? "🔒" : "🌍";
    item.append(name, visibility);
    item.addEventListener("click", () => {
      document.querySelectorAll(".repo-item").forEach(i => i.classList.remove("selected"));
      item.classList.add("selected");
      selectedRepo = repo.name;
      document.getElementById("btn-use-repo").disabled = false;
    });
    list.appendChild(item);
  });
});

document.getElementById("btn-use-repo").addEventListener("click", async () => {
  if (!selectedRepo) return;
  const res = await msg("set_repo", { repo: selectedRepo });
  if (res?.success) {
    showView("view-dashboard");
    updateBadge("Active", true);
    const status = await msg("get_status");
    renderProfile("dash-profile", status);
    renderDashboard(status);
  }
});

document.getElementById("btn-create-repo").addEventListener("click", async () => {
  const name = document.getElementById("new-repo-name").value.trim();
  const isPrivate = document.getElementById("new-repo-private").value === "true";
  if (!name) {
    setAlert("setup-alert", "Please enter a repository name.", "error");
    return;
  }
  const btn = document.getElementById("btn-create-repo");
  const origHtml = btn.innerHTML;
  setLoading(btn, true, "Creating…");
  clearAlert("setup-alert");

  const res = await msg("create_repo", { repoName: name, isPrivate });
  btn.innerHTML = origHtml;
  btn.disabled = false;

  if (res?.success) {
    await msg("set_repo", { repo: res.repo });
    showView("view-dashboard");
    updateBadge("Active", true);
    const status = await msg("get_status");
    renderProfile("dash-profile", status);
    renderDashboard(status);
  } else {
    setAlert("setup-alert", res?.error || "Failed to create repository.", "error");
  }
});

const autoPushToggle = document.getElementById("auto-push-toggle");
if (autoPushToggle) {
  autoPushToggle.addEventListener("change", async event => {
    const toggle = event.currentTarget;
    const previousValue = !toggle.checked;
    toggle.disabled = true;
    try {
      const result = await msg("set_auto_push", { enabled: toggle.checked });
      if (!result?.success) throw new Error(result?.error || "Could not save sync preference.");
      const status = await msg("get_status");
      renderDashboard(status);
    } catch (error) {
      toggle.checked = previousValue;
      setAlert("dash-alert", error.message || "Could not save sync preference.", "error");
    } finally {
      toggle.disabled = false;
    }
  });
}

// ── Dashboard Actions ───────────────────────────────────────────────────────

document.getElementById("btn-change-repo").addEventListener("click", () => {
  showView("view-setup");
  updateBadge("No Repo", false);
});

document.getElementById("btn-logout").addEventListener("click", async () => {
  if (!confirm("Disconnect GitHub? Your local stats will be cleared.")) return;
  await msg("logout");
  showView("view-auth");
  updateBadge("Setup", false);
  document.getElementById("pat-input").value = "";
});

// ── Boot ────────────────────────────────────────────────────────────────────

init();
