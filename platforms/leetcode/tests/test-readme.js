const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../background/readme.js"), "utf8")
  .replace("export function buildReadme", "function buildReadme");
const context = { URL, Date, encodeURIComponent };
vm.runInNewContext(source + "\nthis.buildReadme = buildReadme;", context);
const readme = context.buildReadme({
  platform: "LeetCode",
  platformProblemId: "2",
  platformProblemNumber: "2235",
  problemTitle: "Add Two Integers",
  problemSlug: "add-two-integers",
  problemId: "add-two-integers",
  difficulty: "Easy",
  topics: ["Math", "Programming"],
  language: "python3",
  code: "class Solution:\n    def sum(self, num1: int, num2: int) -> int:\n        return num1 + num2",
  description: "Given two integers num1 and num2, return the sum of the two integers.\nExample 1:",
  url: "https://leetcode.com/problems/add-two-integers/",
  externalUrl: "https://leetcode.com/problems/add-two-integers/",
  passedTests: 3,
  totalTests: 3,
  failedTests: 0,
  runtime: 40,
  memory: 16.2,
  timestamp: Date.UTC(2026, 11, 30)
}, ["solution.py", "solution2.java"]);

assert.match(readme, /LeetCode-Problem%20page/);
assert.equal(readme.split("https://leetcode.com/problems/add-two-integers/").length - 1, 1);
assert.doesNotMatch(readme, /Original problem/);
assert.doesNotMatch(readme, /Platform page/);
assert.doesNotMatch(readme, /Main topic|Subtopic|Classification status|Company tags|Frequency/);
assert.match(readme, /\*\*Problem number\*\* \| 2235/);
assert.match(readme, /\*\*Topics\*\* \| Math, Programming/);
assert.match(readme, /solution2\.java/);
assert.match(readme, /\*\*Tests passed\*\* \| 3\/3/);
console.log("LeetCode README generator: single problem link, LeetCode metadata and solution list passed.");
