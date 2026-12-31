const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../background/background.js"), "utf8")
  .replace(/^import\s+[^\n]+;\s*\r?\n/gm, "");
const context = {
  __PCS_TEST_MODE__: true,
  chrome: { runtime: { onMessage: { addListener() {} } }, storage: { local: { async get() { return {}; } } } },
  console,
  URL,
  Date,
  Promise,
  Set
};
context.globalThis = context;
vm.runInNewContext(source, context);
const { getProblemFolder } = context.__PCS_TEST_HOOKS__;

const algoMaster = getProblemFolder({
  platform: "AlgoMaster",
  problemSlug: "max-consecutive-ones",
  problemTitle: "Max Consecutive Ones",
  mainTopic: "Arrays and Strings Basics",
  subtopic: "Traversal and Counting",
  classificationStatus: "mapped"
});
assert.equal(algoMaster.folder, "AlgoMaster/arrays-and-strings-basics/traversal-and-counting/max-consecutive-ones");

const leetCode = getProblemFolder({
  platform: "LeetCode",
  platformProblemNumber: "1",
  problemSlug: "two-sum",
  problemTitle: "Two Sum",
  difficulty: "Easy",
  classificationStatus: "needs-review"
});
assert.equal(leetCode.folder, "leetcode/easy/0001-two-sum");
assert.equal(leetCode.classificationWarning, "");

const leetCodeAdd = getProblemFolder({
  platform: "LeetCode",
  platformProblemNumber: "2235",
  problemSlug: "add-two-integers",
  problemTitle: "Add Two Integers",
  difficulty: "Easy"
});
assert.equal(leetCodeAdd.folder, "leetcode/easy/2235-add-two-integers");

const leetCodeMedium = getProblemFolder({
  platform: "LeetCode",
  platformProblemNumber: "2",
  problemSlug: "add-two-numbers",
  problemTitle: "Add Two Numbers",
  difficulty: "Medium"
});
assert.equal(leetCodeMedium.folder, "leetcode/medium/0002-add-two-numbers");

const missingNumber = getProblemFolder({
  platform: "LeetCode",
  problemSlug: "example",
  problemTitle: "Example",
  difficulty: "Hard"
});
assert.equal(missingNumber.folder, "leetcode/hard/example");
assert.match(missingNumber.classificationWarning, /problem number was unavailable/);

console.log("Platform routing: existing AlgoMaster layout preserved and future LeetCode folder routing verified.");
