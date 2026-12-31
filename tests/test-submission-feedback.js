const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const workflow = fs.readFileSync(path.join(root, "shared/content/submission-workflow.js"), "utf8");
const algoMaster = fs.readFileSync(path.join(root, "platforms/algomaster/content/algomaster.js"), "utf8");
const leetCode = fs.readFileSync(path.join(root, "platforms/leetcode/content/leetcode.js"), "utf8");

assert.match(algoMaster, /showToast\("Problem solved! Code-push is checking your solution…", "info", "", 0\)/,
  "AlgoMaster should notify the user as soon as its accepted response is verified");
assert.match(leetCode, /showToast\("Problem solved! Code-push is preparing your solution…", "info", "", 0\)/,
  "LeetCode should notify the user as soon as the final accepted verdict is verified");
assert.match(workflow, /showToast\("Problem solved! Code-push is checking your solution…", "info", "", 0\)/,
  "queued analysis should keep the user informed");
assert.match(workflow, /function showToast\(message, type = "info", link = "", duration = 7000\)/);
assert.match(workflow, /if \(duration > 0\) setTimeout\(\(\) => toast\.remove\(\), duration\)/);
assert.match(workflow, /push-code-solutions-toast.*?remove\(\)/s,
  "review UI replaces the progress toast");

console.log("Accepted submission feedback: immediate acceptance and processing notices are wired.");
