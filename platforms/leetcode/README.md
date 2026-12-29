# LeetCode integration

This folder contains the LeetCode-specific network bridge and submission adapter.

- \`content/page-bridge.js\` observes only the LeetCode submit, submission-check and \`questionDetail\` requests in the page's MAIN world.
- \`content/leetcode.js\` correlates source code, submission IDs, final verdicts and question metadata, then emits the normalized Code-push submission.
- \`tests/\` covers endpoint matching and the submission lifecycle.

The adapter does not implement GitHub operations, duplicate detection, approach management, review UI or statistics. Those remain shared Code-push responsibilities.
