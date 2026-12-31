const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../background/readme.js"), "utf8")
  .replace("export function buildReadme", "function buildReadme");
const context = { URL, Date, encodeURIComponent };
vm.runInNewContext(source + "\nthis.buildReadme = buildReadme;", context);
const readme = context.buildReadme({
  platform: "AlgoMaster",
  problemTitle: "Max Consecutive Ones",
  problemSlug: "max-consecutive-ones",
  problemId: "max-consecutive-ones",
  difficulty: "Easy",
  mainTopic: "Arrays and Strings Basics",
  subtopic: "Traversal and Counting",
  classificationStatus: "mapped",
  url: "https://algomaster.io/learn/dsa/max-consecutive-ones",
  externalUrl: "https://leetcode.com/problems/max-consecutive-ones/",
  language: "python",
  code: "print(1)",
  description: "Given an array.\nExample 1:",
  timestamp: Date.UTC(2026, 11, 30)
}, ["solution.py"]);

assert.match(readme, /AlgoMaster-Problem%20page/);
assert.match(readme, /LeetCode-Original%20problem/);
assert.match(readme, /\*\*Main topic\*\*/);
assert.match(readme, /\*\*Original problem\*\*/);
assert.match(readme, /solution\.py/);
console.log("AlgoMaster README generator: existing platform links, curriculum metadata and solution files preserved.");
