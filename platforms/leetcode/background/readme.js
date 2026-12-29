export function buildReadme(sub, solutionFiles = []) {
  const date = new Date(sub.timestamp || Date.now()).toISOString().slice(0, 10);
  const title = markdownCell(sub.problemTitle || "Untitled problem");
  const language = String(sub.language || "text").toLowerCase();
  const code = String(sub.code || "").replace(/^\uFEFF/, "").trimEnd();
  const fence = codeFence(code);
  const difficulty = markdownCell(sub.difficulty || "Unknown");
  const difficultyColor = ({ Easy: "2ea44a", Medium: "d29922", Hard: "d73a49" })[difficulty] || "6e7781";
  const problemUrl = sub.url || "https://leetcode.com/problems/" + (sub.problemSlug || sub.problemId || "") + "/";
  const problemBadge = "[![LeetCode](https://img.shields.io/badge/LeetCode-Problem%20page-2563eb?style=for-the-badge&logo=leetcode&logoColor=white)](" + problemUrl + ")";
  const description = String(sub.description || "").trim()
    || "The problem statement could not be extracted. Open the LeetCode problem page for the full statement.";
  const statement = formatStatement(description);
  const metadata = [
    ["Problem number", sub.platformProblemNumber],
    ["Problem slug", sub.problemSlug || sub.problemId],
    ["Difficulty", sub.difficulty || "Unknown"],
    ["Topics", (sub.topics || []).join(", ")],
    ["Language", sub.language],
    ["Approach", sub.approachName],
    ["Verdict", "Accepted"],
    ["Tests passed", sub.passedTests == null ? null : String(sub.passedTests) + "/" + (sub.totalTests ?? "N/A")],
    ["Failed tests", sub.failedTests],
    ["Runtime", sub.runtime == null ? null : sub.runtime + " ms"],
    ["Memory", sub.memory == null ? null : sub.memory + " MB"],
    ["Last synced", date]
  ].filter(([, value]) => value != null && String(value).trim() !== "")
    .map(([key, value]) => "| **" + key + "** | " + markdownCell(value) + " |").join("\n");

  return [
    '<div align="center">',
    "",
    "# " + title,
    "",
    "![Difficulty](https://img.shields.io/badge/Difficulty-" + encodeURIComponent(difficulty) + "-" + difficultyColor + "?style=flat-square) " + problemBadge,
    "",
    "</div>",
    "",
    "## 📝 Problem statement",
    "",
    statement,
    "",
    "## 💻 Accepted solution",
    "",
    "**" + markdownCell(sub.language || "Source") + "**",
    "",
    fence + language,
    code || "No source code was included in this submission.",
    fence,
    "",
    "## 📂 Solution files",
    "",
    solutionFilesSection(solutionFiles),
    "",
    "<details>",
    "<summary>📋 Problem and submission metadata</summary>",
    "",
    "| Field | Value |",
    "|---|---|",
    metadata,
    "",
    "</details>",
    "",
    "---",
    "*Automatically synced by Code-push.*"
  ].join("\n");
}

function markdownCell(value) {
  return String(value ?? "Not available").replace(/\|/g, "\\|").replace(/[\r\n]+/g, " ").trim() || "Not available";
}

function codeFence(code) {
  const tick = String.fromCharCode(96);
  const runs = code.match(new RegExp(tick + "+", "g")) || [];
  return tick.repeat(Math.max(3, ...runs.map(value => value.length + 1)));
}

function formatStatement(description) {
  return description
    .replace(/^Example\s+(\d+)\s*:/gim, "### Example $1")
    .replace(/^Constraints\s*:/gim, "## Constraints");
}

function solutionFilesSection(solutionFiles) {
  const tick = String.fromCharCode(96);
  const files = solutionFiles.map(file => "- [" + tick + file + tick + "](./" + file + ")").join("\n") || "- No solution files found.";
  return ["<!-- SOLUTION-FILES:START -->", files, "<!-- SOLUTION-FILES:END -->"].join("\n");
}
