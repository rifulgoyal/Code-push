const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const backgroundSource = fs.readFileSync(path.join(root, "background/background.js"), "utf8")
  .replace(/^import\s+[^\n]+;\s*\r?\n/gm, "");
const authSource = fs.readFileSync(path.join(root, "auth.js"), "utf8");
const authConfigSource = fs.readFileSync(path.join(root, "auth-config.js"), "utf8");
const popupHtml = fs.readFileSync(path.join(root, "popup/popup.html"), "utf8");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

function response(status, data) {
  return { ok: status >= 200 && status < 300, status, async json() { return data; } };
}

function makeContext(fetchImpl, initialStorage = {}) {
  const storage = { ...initialStorage };
  const chrome = {
    runtime: { onMessage: { addListener() {} } },
    storage: { local: {
      async get(keys) {
        const names = Array.isArray(keys) ? keys : [keys];
        return Object.fromEntries(names.map(key => [key, storage[key]]));
      },
      async set(values) { Object.assign(storage, values); },
      async remove(keys) { for (const key of keys) delete storage[key]; }
    } }
  };
  const context = {
    chrome, console, fetch: fetchImpl, URL, URLSearchParams, Promise, Date,
    globalThis: null, __PCS_TEST_MODE__: true
  };
  context.globalThis = context;
  vm.runInNewContext(backgroundSource, context);
  return { hooks: context.__PCS_TEST_HOOKS__, storage };
}

(async () => {
  assert.match(authSource, /scope:\s*"repo offline_access"/);
  assert.match(authSource, /authorization_pending/);
  assert.match(authSource, /slow_down/);
  assert.match(authSource, /expired_token/);
  assert.match(authSource, /verification_uri/);
  assert.match(authSource, /navigator\.clipboard\.writeText\(device\.user_code\)/);
  assert.match(authSource, /chrome\.tabs\.create\(\{ url: verificationUrl \}\)/);
  assert.match(authConfigSource, /CODE_PUSH_GITHUB_CLIENT_ID/);
  assert.match(backgroundSource, /GITHUB_OAUTH_CLIENT_ID/);
  assert.ok(manifest.permissions.includes("clipboardWrite"));
  assert.match(popupHtml, /fine-grained GitHub token/i);
  assert.match(popupHtml, /Contents/);
  assert.match(popupHtml, /Metadata/);
  assert.match(popupHtml, /Repository creation/);
  assert.doesNotMatch(authSource, /client_secret/i);
  assert.doesNotMatch(backgroundSource, /message\.clientSecret|authorizeGitHub|chrome\.identity|response_type=token/);
  assert.match(backgroundSource, /\}\)\(\)\.catch\(error =>/);
  assert.doesNotMatch(popupHtml, /client-secret-input|redirect-uri/);
  assert.equal(manifest.permissions.includes("identity"), false);

  const refreshCalls = [];
  const refreshContext = makeContext(async (url, options = {}) => {
    refreshCalls.push({ url, options });
    if (url === "https://github.com/login/oauth/access_token") {
      const params = new URLSearchParams(options.body);
      assert.equal(params.get("client_id"), "Iv1.test-client");
      assert.equal(params.get("grant_type"), "refresh_token");
      assert.equal(params.get("refresh_token"), "old-refresh-token");
      return response(200, {
        access_token: "new-access-token", expires_in: 28800,
        refresh_token: "new-refresh-token", refresh_token_expires_in: 15897600
      });
    }
    if (url === "https://api.github.com/user") {
      assert.equal(options.headers.Authorization, "Bearer new-access-token");
      return response(200, { login: "test-user", name: "Test User", avatar_url: "https://example.com/avatar.png" });
    }
    throw new Error("Unexpected request: " + url);
  }, {
    github_client_id: "Iv1.test-client",
    github_token: "old-access-token",
    github_token_expires_at: Date.now() + 1000,
    github_refresh_token: "old-refresh-token",
    github_refresh_token_expires_at: Date.now() + 1000000
  });

  assert.equal(await refreshContext.hooks.getGitHubToken(), "new-access-token");
  assert.equal(refreshContext.storage.github_token, "new-access-token");
  assert.equal(refreshContext.storage.github_refresh_token, "new-refresh-token");
  assert.equal(refreshContext.storage.github_user, "test-user");
  assert.ok(refreshContext.storage.github_token_expires_at > Date.now());
  assert.equal(refreshCalls.length, 2, "refresh exchange is followed by identity validation");

  let unnecessaryCalls = 0;
  const validContext = makeContext(async () => {
    unnecessaryCalls++;
    throw new Error("A non-expiring PAT should not be refreshed.");
  }, { github_token: "pat-token", github_auth_type: "pat" });
  assert.equal(await validContext.hooks.getGitHubToken(), "pat-token");
  assert.equal(unnecessaryCalls, 0);

  const missingRefreshContext = makeContext(async () => {
    throw new Error("No refresh request should be made.");
  }, {
    github_token: "expired-token",
    github_token_expires_at: Date.now() - 1000
  });
  await assert.rejects(
    () => missingRefreshContext.hooks.getGitHubToken(),
    /authorization expired\. Reconnect GitHub/
  );

  const saveContext = makeContext(async url => {
    assert.equal(url, "https://api.github.com/user");
    return response(200, { login: "oauth-user", name: "OAuth User", avatar_url: "https://example.com/oauth.png" });
  });
  const saved = await saveContext.hooks.saveOAuthToken({
    access_token: "oauth-access", expires_in: 28800,
    refresh_token: "oauth-refresh", refresh_token_expires_in: 15897600
  });
  assert.equal(saved.success, true);
  assert.equal(saveContext.storage.github_user, "oauth-user");
  assert.equal(saveContext.storage.github_auth_type, "oauth_device");
  assert.equal(saveContext.storage.github_refresh_token, "oauth-refresh");
  assert.ok(saveContext.storage.github_token_expires_at > Date.now());

  console.log("GitHub OAuth: Device Flow setup, token persistence, refresh rotation, and PAT compatibility checks passed.");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
