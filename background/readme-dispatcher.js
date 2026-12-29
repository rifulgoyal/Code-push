import { buildReadme as buildAlgoMasterReadme } from "../platforms/algomaster/background/readme.js";
import { buildReadme as buildLeetCodeReadme } from "../platforms/leetcode/background/readme.js";

export function buildReadme(submission, solutionFiles) {
  const platform = String(submission.platform || "AlgoMaster").trim().toLowerCase();
  if (platform === "leetcode") return buildLeetCodeReadme(submission, solutionFiles);
  if (platform === "algomaster") return buildAlgoMasterReadme(submission, solutionFiles);
  throw new Error("No README generator registered for platform: " + platform);
}
