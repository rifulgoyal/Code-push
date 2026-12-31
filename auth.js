const DEVICE_CODE_URL = "https://github.com/login/device/code";
const ACCESS_TOKEN_URL = "https://github.com/login/oauth/access_token";
const DEVICE_VERIFICATION_URL = "https://github.com/login/device";
const BUILT_IN_CLIENT_ID = String(globalThis.CODE_PUSH_GITHUB_CLIENT_ID || "").trim();

const statusEl = document.getElementById("auth-status");
const codePanel = document.getElementById("code-panel");
const codeInput = document.getElementById("user-code");
const copyButton = document.getElementById("btn-copy");
const retryButton = document.getElementById("btn-retry");
const closeButton = document.getElementById("btn-close");

let cancelled = false;

function setStatus(message, state = "info") {
  statusEl.textContent = message;
  statusEl.style.color = state === "error" ? "#ff7b72" : state === "success" ? "#7ee787" : "#c9d1d9";
}

function wait(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

async function postForm(url, values) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams(values)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error_description || data.message || `GitHub request failed (HTTP ${response.status}).`);
  }
  return data;
}

function describeOAuthError(data) {
  const messages = {
    device_flow_disabled: "Device Flow is not enabled for this OAuth App. Enable it in GitHub Developer settings, then try again.",
    incorrect_client_credentials: "GitHub rejected this Client ID. Check that you copied the Client ID from the correct OAuth App.",
    access_denied: "Authorization was denied in GitHub.",
    expired_token: "This verification code expired. Start a new authorization request.",
    incorrect_device_code: "GitHub rejected the verification request. Start again."
  };
  return messages[data.error] || data.error_description || data.error || "GitHub authorization failed.";
}

async function pollForAuthorization(clientId, device) {
  let interval = Math.max(1, Number(device.interval) || 5);
  const deadline = Date.now() + Math.max(1, Number(device.expires_in) || 900) * 1000;

  while (Date.now() < deadline && !cancelled) {
    await wait(interval * 1000);
    if (cancelled) return;
    if (Date.now() >= deadline) break;

    const data = await postForm(ACCESS_TOKEN_URL, {
      client_id: clientId,
      device_code: device.device_code,
      grant_type: "urn:ietf:params:oauth:grant-type:device_code"
    });

    if (data.access_token) {
      const result = await chrome.runtime.sendMessage({
        action: "complete_oauth",
        tokenData: data
      });
      if (!result?.success) {
        throw new Error(result?.error || "GitHub authorized the app, but Code-push could not save the connection.");
      }
      setStatus(`Connected to GitHub as @${result.user}. You can close this tab and return to Code-push.`, "success");
      codePanel.hidden = true;
      closeButton.hidden = false;
      retryButton.hidden = true;
      return;
    }

    if (data.error === "authorization_pending") {
      setStatus("Waiting for approval in GitHub… Keep this tab open.");
      continue;
    }
    if (data.error === "slow_down") {
      interval = Math.max(interval + 5, Number(data.interval) || 0);
      setStatus("GitHub asked Code-push to slow down. Still waiting for your approval…");
      continue;
    }
    throw new Error(describeOAuthError(data));
  }

  if (!cancelled) throw new Error("The verification code expired after 15 minutes. Start authorization again.");
  setStatus("Authorization cancelled. You can close this tab or try again.");
  retryButton.hidden = false;
  closeButton.hidden = false;
}

async function startAuthorization() {
  cancelled = false;
  retryButton.hidden = true;
  closeButton.hidden = true;
  codePanel.hidden = true;
  setStatus("Requesting a verification code from GitHub…");

  try {
    const settings = await chrome.storage.local.get("github_client_id");
    const clientId = BUILT_IN_CLIENT_ID || String(settings.github_client_id || "").trim();
    if (!clientId) throw new Error("The Code-push OAuth Client ID is not configured. Use a PAT or configure an OAuth App Client ID.");
    if (BUILT_IN_CLIENT_ID) {
      const saved = await chrome.runtime.sendMessage({ action: "save_settings", clientId });
      if (!saved?.success) throw new Error(saved?.error || "Could not save the publisher OAuth Client ID.");
    }

    const device = await postForm(DEVICE_CODE_URL, {
      client_id: clientId,
      scope: "repo offline_access"
    });
    if (device.error) throw new Error(describeOAuthError(device));
    if (!device.device_code || !device.user_code) {
      throw new Error("GitHub did not return a verification code. Check the OAuth App configuration and try again.");
    }

    codeInput.value = device.user_code;
    const verificationUrl = device.verification_uri || DEVICE_VERIFICATION_URL;
    document.getElementById("verification-link").href = verificationUrl;
    codePanel.hidden = false;

    let copied = false;
    try {
      await navigator.clipboard.writeText(device.user_code);
      copied = true;
    } catch (error) {
      console.warn("[Code-push] Automatic verification-code copy failed.", error);
    }

    setStatus(copied
      ? "Code copied. GitHub is opening in a new tab; paste it there and approve Code-push."
      : "Code ready. Use Copy if needed, open GitHub, and approve Code-push.");
    try {
      await chrome.tabs.create({ url: verificationUrl });
    } catch (error) {
      console.warn("[Code-push] Could not open the GitHub verification page.", error);
    }
    await pollForAuthorization(clientId, device);
  } catch (error) {
    if (!cancelled) {
      setStatus(error.message || "Could not start GitHub authorization.", "error");
      retryButton.hidden = false;
      closeButton.hidden = false;
    }
  }
}

copyButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(codeInput.value);
    copyButton.textContent = "Copied";
    setTimeout(() => { copyButton.textContent = "Copy"; }, 1500);
  } catch {
    codeInput.select();
    setStatus("Select and copy the verification code manually.");
  }
});

retryButton.addEventListener("click", startAuthorization);
closeButton.addEventListener("click", () => {
  chrome.tabs.getCurrent(tab => {
    if (tab?.id !== undefined) chrome.tabs.remove(tab.id);
  });
});

startAuthorization();
