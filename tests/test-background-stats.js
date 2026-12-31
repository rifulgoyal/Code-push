const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const storage = {};
let backgroundMessageListener;
const chrome = {
  runtime: { onMessage: { addListener(listener) { backgroundMessageListener = listener; } } },
  storage: {
    local: {
      async get(keys) {
        const names = Array.isArray(keys) ? keys : [keys];
        return Object.fromEntries(names.map(key => [key, storage[key]]));
      },
      async set(values) { Object.assign(storage, values); },
    },
  },
};
const context = { chrome, console, fetch: async () => {}, URL, Promise, Date, globalThis: null, __PCS_TEST_MODE__: true };
context.globalThis = context;
const source = fs.readFileSync(path.join(__dirname, "../background/background.js"), "utf8")
  .replace(/^import\s+[^\n]+;\s*\r?\n/gm, "");
vm.runInNewContext(source, context);
const { updateStats, getStats, buildSolutionFile, getProblemFolder, findDuplicateSolution, getNextSolutionFileName, validateSolutionFileName } = context.__PCS_TEST_HOOKS__;

(async () => {
  storage.statsVersion = 3;
  storage.syncedProblems = {
    "max-consecutive-ones": { difficulty: "easy", languages: ["python"] },
    "length-of-last-word": { difficulty: "easy", languages: ["python"] }
  };
  storage.stats = { easy: 2, medium: 0, hard: 0, total: 2, languages: { python: 2 }, lastSolvedAt: "2026-12-29T00:00:00.000Z" };

  await updateStats({ platform: "LeetCode", problemId: "two-sum", problemSlug: "two-sum", difficulty: "Easy", language: "java" });
  await updateStats({ platform: "LeetCode", problemId: "two-sum", problemSlug: "two-sum", difficulty: "Easy", language: "python" });
  await updateStats({ platform: "AlgoMaster", problemId: "max-consecutive-ones", problemSlug: "max-consecutive-ones", difficulty: "Easy", language: "java" });
  await updateStats({ platform: "AlgoMaster", problemId: "length-of-last-word", problemSlug: "length-of-last-word", difficulty: "Easy", language: "python" });

  assert.equal(storage.statsVersion, 4, "stats should migrate to the platform-scoped version");
  assert.deepEqual(
    Object.keys(storage.syncedProblems).sort(),
    ["algomaster:length-of-last-word", "algomaster:max-consecutive-ones", "leetcode:two-sum"]
  );
  assert.equal(storage.syncedProblems["leetcode:two-sum"].languages.length, 2, "languages for one platform problem are grouped");
  assert.equal(storage.stats.total, 3, "the same slug on different platforms must remain separate");
  assert.equal(storage.stats.easy, 3);
  assert.equal(storage.stats.languages.python, 3);
  assert.equal(storage.stats.languages.java, 2);

  const getStatus = () => new Promise(resolve => backgroundMessageListener({ action: "get_status" }, {}, resolve));
  const setAutoPush = enabled => new Promise(resolve => backgroundMessageListener({ action: "set_auto_push", enabled }, {}, resolve));
  const initialStatus = await getStatus();
  assert.equal(initialStatus.auto_push, false, "automatic push must default to off");
  const enabledStatus = await setAutoPush(true);
  assert.equal(enabledStatus.auto_push, true);
  assert.equal((await getStatus()).auto_push, true, "automatic push preference must persist");
  const disabledStatus = await setAutoPush(false);
  assert.equal(disabledStatus.auto_push, false);
  assert.equal((await getStatus()).auto_push, false, "automatic push can be disabled again");
  const stats = await getStats();
  assert.equal(stats.total, 3, "problems remain unique within each platform");
  assert.equal(stats.easy, 3);
  assert.equal(stats.languages.python, 3, "same problem/language pair counts once within a platform");
  assert.equal(stats.languages.java, 2, "languages from both platforms are counted");
  assert.equal(buildSolutionFile({ code: "print('solution')\n\n" }), "print('solution')\n");
  assert.equal(findDuplicateSolution(
    { exactFingerprint: "same", astFingerprint: "new-tree" },
    [{ language: "python", filename: "solution.py", exactFingerprint: "same", astFingerprint: "old-tree" }],
    "python"
  ).type, "exact", "exact source match is checked first");
  assert.equal(findDuplicateSolution(
    { exactFingerprint: "new-source", astFingerprint: "same-tree" },
    [{ language: "python", filename: "solution.py", exactFingerprint: "old-source", astFingerprint: "same-tree" }],
    "python"
  ).type, "ast", "AST match catches formatting-only changes");
  assert.equal(findDuplicateSolution(
    { exactFingerprint: "same", astFingerprint: "same-tree" },
    [{ language: "javascript", filename: "solution.js", exactFingerprint: "same", astFingerprint: "same-tree" }],
    "python"
  ), null, "different languages must not be compared");
  assert.equal(getNextSolutionFileName("py", ["solution.py"]), "solution_1.py");
  assert.equal(getNextSolutionFileName("py", ["solution.py", "solution_1.py", "solution-2.py"]), "solution_3.py");
  assert.equal(validateSolutionFileName("solution_hash_map.py", "py"), "solution_hash_map.py");
  assert.throws(() => validateSolutionFileName("../solution.py", "py"), /Filename must/);
  assert.throws(() => validateSolutionFileName("solution.js", "py"), /must use the .py extension/);
  assert.equal(
    getProblemFolder({ mainTopic: "Arrays and Strings Basics", subtopic: "Traversal and Counting", classificationStatus: "mapped", difficulty: "Easy", problemTitle: "Max Consecutive Ones" }).folder,
    "AlgoMaster/arrays-and-strings-basics/traversal-and-counting/max-consecutive-ones"
  );
  assert.equal(
    getProblemFolder({ mainTopic: "Arrays and Strings Basics", subtopic: "", classificationStatus: "mapped", problemTitle: "No Subtopic" }).folder,
    "AlgoMaster/arrays-and-strings-basics/general/no-subtopic",
    "problems without a named subtopic use the General folder"
  );
  assert.equal(
    getProblemFolder({ mainTopic: "Arrays and Strings Basics", subtopic: "Traversal and Counting", classificationStatus: "mapped", difficulty: "Easy", problemTitle: "Incorrect DOM Heading", problemId: "dsa-max-consecutive-ones" }).folder,
    "AlgoMaster/arrays-and-strings-basics/traversal-and-counting/max-consecutive-ones",
    "stable platform problem ID must take priority over a potentially incorrect page heading"
  );
  assert.equal(
    getProblemFolder({ mainTopic: "", subtopic: "", classificationStatus: "needs-review", difficulty: "Easy", problemTitle: "New Problem" }).folder,
    "AlgoMaster/uncategorized/general/new-problem"
  );
  console.log("Extension background stats: 8 checks passed.");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
