const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "../popup/popup.js"), "utf8");

assert.doesNotMatch(source, /\.innerHTML\s*=\s*`[\s\S]*?\$\{/,
  "dynamic profile and repository data must never be interpolated into HTML");
assert.match(source, /name\.textContent = String\(status\.github_name/,
  "GitHub display names must be assigned as text");
assert.match(source, /username\.textContent = "@" \+ String\(status\.github_user/,
  "GitHub usernames must be assigned as text");
assert.match(source, /name\.textContent = String\(repo\.name/,
  "repository names must be assigned as text");
assert.match(source, /url\.hostname === "avatars\.githubusercontent\.com"/,
  "profile avatar URLs must be restricted to GitHub's avatar host");
assert.match(source, /link\.rel = "noopener noreferrer"/,
  "repository links opened in new tabs must be isolated");

console.log("Popup rendering security: dynamic GitHub profile and repository data use safe DOM APIs.");
