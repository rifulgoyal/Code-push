const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const listeners = {};
const processed = [];
const notices = [];
const windowStub = {
  __PCS_TEST_MODE__: true,
  addEventListener(type, callback) { listeners[type] = callback; },
  CodePushSubmissionWorkflow: {
    processSubmission(submission, key) { processed.push({ submission, key }); },
    showToast(message, type) { notices.push({ message, type }); }
  }
};
const location = { origin: "https://leetcode.com", href: "https://leetcode.com/problems/two-sum/" };
class MockDOMParser {
  parseFromString(value) {
    const text = String(value).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    return { body: { innerText: text, textContent: text } };
  }
}
const context = {
  window: windowStub, location, URL, DOMParser: MockDOMParser,
  Date, Map, Set, Promise, console,
  setTimeout() { return 1; },
  clearTimeout() {}
};
vm.runInNewContext(
  fs.readFileSync(path.join(__dirname, "../content/leetcode.js"), "utf8"),
  context
);
const hooks = windowStub.__PCS_TEST_HOOKS__;
const listener = listeners.message;
const send = data => listener({ source: windowStub, origin: location.origin, data });

const metadataFor = (slug, questionId, title = "Two Sum", questionFrontendId = questionId) => ({
  source: "code-push-leetcode",
  type: "leetcode-network-response",
  requestInfo: { kind: "questionDetail", slug },
  requestBody: { variables: { titleSlug: slug } },
  requestUrl: "https://leetcode.com/graphql/",
  response: { data: { question: {
    questionId, questionFrontendId, title,
    titleSlug: slug, difficulty: "Easy", content: "<p>Given an array.</p>",
    topicTags: [{ name: "Array" }, { name: "Hash Table" }]
  } } }
});
const submit = (id, slug = "two-sum", questionId = "1", code = "class Solution {}") => ({
  source: "code-push-leetcode",
  type: "leetcode-network-response",
  requestInfo: { kind: "submit", slug },
  requestUrl: "https://leetcode.com/problems/" + slug + "/submit/",
  requestBody: { lang: "java", question_id: questionId, typed_code: code },
  response: { submission_id: id }
});
const check = (id, questionId = "1", overrides = {}) => ({
  source: "code-push-leetcode",
  type: "leetcode-network-response",
  requestInfo: { kind: "check", submissionId: id },
  requestUrl: "https://leetcode.com/submissions/detail/" + id + "/v2/check/",
  requestBody: {},
  response: {
    submission_id: id, question_id: questionId, finished: true,
    status_code: 10, status_msg: "Accepted", state: "SUCCESS",
    run_success: true, total_correct: 66, total_testcases: 66,
    status_runtime: "45 ms", status_memory: "46.9 MB", lang: "java",
    ...overrides
  }
});

assert.equal(hooks.getSubmissionIdFromCheckUrl("https://leetcode.com/submissions/detail/2227684293/v2/check/"), "2227684293");
assert.equal(hooks.getSubmissionIdFromCheckUrl("https://evil.example/submissions/detail/1/v2/check/"), "");
assert.equal(hooks.isAcceptedVerdict(check("11").response, "11", "1"), true);
assert.equal(hooks.isAcceptedVerdict(
  { ...check("11").response, status_code: 11 }, "11", "1"
), false);

// A final check can arrive before the submit response has been published.
send(metadataFor("two-sum", "1"));
send(check("2227684293"));
send(submit("2227684293"));
assert.equal(processed.length, 1, "a buffered final Accepted check should process after its submit record arrives");
assert.equal(processed[0].key, "leetcode:2227684293");

// Later repeated polls for a completed submission must not be buffered again.
send(check("2227684293"));
assert.equal(hooks.pendingChecks.size, 0, "completed submission checks must be ignored");

// A pending check must not be processed; its later accepted check should be.
send({
  ...check("2227684294"),
  response: { submission_id: "2227684294", question_id: "1", state: "pending", finished: false }
});
send(submit("2227684294"));
assert.equal(processed.length, 1, "pending verdicts must not reach shared workflow");
send(check("2227684294"));
send(check("2227684294"));
assert.equal(processed.length, 2, "same accepted submission is only processed once");

// Rejected submissions and mismatched question IDs must not be forwarded.
send(submit("2227684295"));
send(check("2227684295", "1", { status_code: 11, status_msg: "Wrong Answer", state: "FAILURE", run_success: false }));
assert.equal(processed.length, 2, "rejected submissions must never be forwarded");

send(submit("2227684296"));
send(check("2227684296", "999"));
assert.equal(processed.length, 2, "a check result for another question must not be forwarded");

// Independent concurrent submissions must not cross-match their source code.
send(metadataFor("two-sum", "1"));
send(metadataFor("add-two-numbers", "2", "Add Two Numbers", "2235"));
send(submit("2227684297", "two-sum", "1", "class TwoSum {}"));
send(submit("2227684298", "add-two-numbers", "2", "class AddTwoNumbers {}"));
send(check("2227684298", "2"));
send(check("2227684297", "1"));
assert.equal(processed.length, 4);
assert.equal(processed[2].submission.code, "class AddTwoNumbers {}");
assert.equal(processed[2].submission.problemSlug, "add-two-numbers");
assert.equal(processed[2].submission.platformProblemId, "2");
assert.equal(processed[2].submission.platformProblemNumber, "2235");
assert.equal(processed[3].submission.code, "class TwoSum {}");
assert.equal(processed[3].submission.problemSlug, "two-sum");

console.log("LeetCode submission lifecycle: correlation, buffering, Accepted, rejected, dedupe and concurrent submissions passed.");
