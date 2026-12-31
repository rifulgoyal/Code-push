const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const searchRoots = ["tests", "platforms", "shared"];
const testFiles = [];

function collect(directory) {
  if (!fs.existsSync(directory)) return;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) collect(fullPath);
    else if (entry.isFile() && /^test-.*\.js$/.test(entry.name)) testFiles.push(fullPath);
  }
}

for (const directory of searchRoots) collect(path.join(root, directory));
testFiles.sort();

if (testFiles.length === 0) {
  console.error("No test files were discovered.");
  process.exit(1);
}

for (const file of testFiles) {
  const relative = path.relative(root, file);
  console.log("\n==> " + relative);
  const result = spawnSync(process.execPath, [file], { cwd: root, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}

console.log("\nAll " + testFiles.length + " test files passed.");
