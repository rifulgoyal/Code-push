const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function FakeXHR() {}
FakeXHR.prototype.open = function () {};
FakeXHR.prototype.send = function () {};

const source = fs.readFileSync(path.join(__dirname, "../content/page-bridge.js"), "utf8");
const windowStub = {
  __PCS_TEST_MODE__: true,
  location: { href: "https://leetcode.com/problems/two-sum/", origin: "https://leetcode.com" },
  fetch: async () => ({ clone: () => ({ json: async () => ({}) }) }),
  XMLHttpRequest: FakeXHR,
  postMessage() {}
};
vm.runInNewContext(source, { window: windowStub, URL, URLSearchParams, Promise, console });
const hooks = windowStub.__PCS_TEST_HOOKS__;

assert.deepEqual(
  JSON.parse(JSON.stringify(hooks.classifyRequest(
    "https://leetcode.com/problems/two-sum/submit/",
    "POST",
    { lang: "java", question_id: "1", typed_code: "class Solution {}" }
  ))),
  { kind: "submit", slug: "two-sum" }
);
assert.deepEqual(
  JSON.parse(JSON.stringify(hooks.classifyRequest(
    "https://leetcode.com/submissions/detail/2227684293/v2/check/",
    "GET",
    {}
  ))),
  { kind: "check", submissionId: "2227684293" }
);
assert.deepEqual(
  JSON.parse(JSON.stringify(hooks.classifyRequest(
    "https://leetcode.com/graphql/",
    "POST",
    { operationName: "questionDetail", variables: { titleSlug: "two-sum" } }
  ))),
  { kind: "questionDetail", slug: "two-sum" }
);
assert.equal(hooks.classifyRequest(
  "https://leetcode.com/graphql/",
  "POST",
  { operationName: "globalData", variables: {} }
), null);
assert.equal(hooks.classifyRequest(
  "https://evil.example/problems/two-sum/submit/",
  "POST",
  { lang: "java", question_id: "1", typed_code: "x" }
), null);
assert.equal(hooks.classifyRequest(
  "https://leetcode.com/problems/two-sum/submit/",
  "GET",
  {}
), null);


assert.deepEqual(
  JSON.parse(JSON.stringify(hooks.parseXhrResponse({ responseType: "json", response: { state: "SUCCESS" } }))),
  { state: "SUCCESS" }
);
assert.deepEqual(
  JSON.parse(JSON.stringify(hooks.parseXhrResponse({ responseType: "text", responseText: JSON.stringify({ state: "SUCCESS" }) }))),
  { state: "SUCCESS" }
);
assert.deepEqual(
  JSON.parse(JSON.stringify(hooks.parseXhrResponse({ responseType: "", responseText: JSON.stringify({ state: "SUCCESS" }) }))),
  { state: "SUCCESS" }
);

(async () => {
  const blobResult = await hooks.parseXhrResponse({
    responseType: "blob",
    response: { text: async () => JSON.stringify({ submission_id: 123 }) }
  });
  assert.deepEqual(JSON.parse(JSON.stringify(blobResult)), { submission_id: 123 });

  const unsupportedResponse = { responseType: "arraybuffer" };
  Object.defineProperty(unsupportedResponse, "responseText", {
    get() { throw new Error("responseText must not be accessed for unsupported response types"); }
  });
  assert.equal(hooks.parseXhrResponse(unsupportedResponse), undefined);

  const sent = [];
  const response = { clone: () => ({ json: async () => ({ submission_id: 123 }) }) };
  const secondWindow = {
    __PCS_TEST_MODE__: true,
    location: { href: "https://leetcode.com/problems/two-sum/", origin: "https://leetcode.com" },
    fetch: async () => response,
    XMLHttpRequest: FakeXHR,
    postMessage(message) { sent.push(message); }
  };
  vm.runInNewContext(source, { window: secondWindow, URL, URLSearchParams, Promise, console });
  await secondWindow.fetch(
    "https://leetcode.com/problems/two-sum/submit/",
    { method: "POST", body: JSON.stringify({ lang: "java", question_id: "1", typed_code: "class Solution {}" }) }
  );
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].requestInfo.kind, "submit");
  assert.equal(sent[0].response.submission_id, 123);
  console.log("LeetCode network bridge: endpoint filtering and fetch response capture passed.");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});