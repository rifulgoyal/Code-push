(() => {
  const SOURCE = "code-push-leetcode";
  const RECORD_TTL_MS = 120000;
  const records = new Map();
  const metadataBySlug = new Map();
  const pendingChecks = new Map();
  const processedSubmissionIds = new Set();

  function getSubmissionIdFromCheckUrl(value) {
    try {
      const url = new URL(value, location.href);
      if (url.origin !== "https://leetcode.com") return "";
      const match = url.pathname.match(/^\/submissions\/detail\/(\d+)\/v2\/check\/?$/);
      return match ? match[1] : "";
    } catch (_) {
      return "";
    }
  }

  function parseQuestionDetail(requestBody, response) {
    const question = response?.data?.question;
    if (!question || typeof question !== "object") return null;
    const slug = String(question.titleSlug || requestBody?.variables?.titleSlug || "").trim().toLowerCase();
    const questionId = String(question.questionId || "").trim();
    if (!slug || !questionId) return null;
    return {
      slug,
      questionId,
      questionFrontendId: String(question.questionFrontendId || "").trim(),
      title: String(question.title || question.questionTitle || "").trim(),
      difficulty: String(question.difficulty || "Unknown"),
      content: String(question.content || ""),
      topicTags: Array.isArray(question.topicTags)
        ? question.topicTags.map(tag => String(tag?.name || "").trim()).filter(Boolean)
        : []
    };
  }

  function htmlToText(html) {
    if (!html) return "";
    try {
      const parsed = new DOMParser().parseFromString(String(html), "text/html");
      return String(parsed.body?.innerText || parsed.body?.textContent || "")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    } catch (_) {
      return String(html).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    }
  }

  function isAcceptedVerdict(result, expectedSubmissionId, expectedQuestionId) {
    if (!result || typeof result !== "object") return false;
    if (String(result.submission_id || "") !== String(expectedSubmissionId || "")) return false;
    if (String(result.question_id || "") !== String(expectedQuestionId || "")) return false;
    if (result.finished !== true) return false;
    if (Number(result.status_code) !== 10) return false;
    if (String(result.state || "").toUpperCase() !== "SUCCESS") return false;
    if (result.run_success !== true) return false;
    if (String(result.status_msg || "").trim().toLowerCase() !== "accepted") return false;
    return true;
  }

  function parseNumber(value) {
    const match = String(value ?? "").match(/-?\d+(?:\.\d+)?/);
    return match ? Number(match[0]) : null;
  }

  function normalizeSubmission(record, metadata, result) {
    const totalValue = Number(result.total_testcases);
    const passedValue = Number(result.total_correct);
    const totalTests = Number.isInteger(totalValue) && result.total_testcases != null ? totalValue : null;
    const passedTests = Number.isInteger(passedValue) && result.total_correct != null ? passedValue : null;
    const memoryFromLabel = parseNumber(result.status_memory);
    const memory = memoryFromLabel !== null
      ? memoryFromLabel
      : Number.isFinite(Number(result.memory)) && result.memory != null ? Number(result.memory) / 1000000 : null;

    return {
      platform: "LeetCode",
      problemId: metadata.slug,
      problemSlug: metadata.slug,
      platformProblemId: metadata.questionId,
      platformProblemNumber: metadata.questionFrontendId,
      problemTitle: metadata.title || metadata.slug.replace(/-/g, " ").replace(/\b\w/g, value => value.toUpperCase()),
      difficulty: ["Easy", "Medium", "Hard"].includes(metadata.difficulty) ? metadata.difficulty : "Unknown",
      classificationStatus: "needs-review",
      classificationSource: "leetcode-topic-tags",
      description: htmlToText(metadata.content),
      topics: metadata.topicTags,
      companies: [],
      approachCatalogue: [],
      language: record.language,
      code: record.code,
      totalTests,
      passedTests,
      failedTests: totalTests !== null && passedTests !== null ? Math.max(0, totalTests - passedTests) : null,
      runtime: parseNumber(result.status_runtime) ?? parseNumber(result.display_runtime),
      memory,
      url: "https://leetcode.com/problems/" + metadata.slug + "/",
      submissionId: record.submissionId,
      timestamp: record.timestamp
    };
  }

  function rememberProcessed(id) {
    processedSubmissionIds.add(String(id));
    if (processedSubmissionIds.size > 200) {
      processedSubmissionIds.delete(processedSubmissionIds.values().next().value);
    }
  }

  function clearRecord(record) {
    if (record.expiryTimer) clearTimeout(record.expiryTimer);
    records.delete(record.submissionId);
    pendingChecks.delete(record.submissionId);
  }

  function maybeProcess(record) {
    if (!record || record.processing || !record.accepted || !record.metadata) return;
    if (processedSubmissionIds.has(record.submissionId)) return;

    if (String(record.metadata.questionId) !== record.questionId) {
      rememberProcessed(record.submissionId);
      clearRecord(record);
      window.CodePushSubmissionWorkflow.showToast("LeetCode submission metadata did not match its question ID. Nothing was saved.", "warning");
      return;
    }

    const submission = normalizeSubmission(record, record.metadata, record.finalResult);
    record.processing = true;
    rememberProcessed(record.submissionId);
    clearRecord(record);

    const workflow = window.CodePushSubmissionWorkflow;
    if (!workflow || typeof workflow.processSubmission !== "function") {
      console.error("[Code-push] Shared submission workflow is unavailable.");
      return;
    }
    workflow.processSubmission(submission, "leetcode:" + record.submissionId);
  }

  function handleCheck(record, result) {
    if (String(result?.submission_id || "") !== record.submissionId) return;
    if (String(result?.question_id || "") !== record.questionId) return;
    if (result?.finished !== true) return;

    if (!isAcceptedVerdict(result, record.submissionId, record.questionId)) {
      rememberProcessed(record.submissionId);
      clearRecord(record);
      return;
    }

    if (!record.accepted) {
      record.accepted = true;
      window.CodePushSubmissionWorkflow.showToast("Problem solved! Code-push is preparing your solution…", "info", "", 0);
    }
    record.finalResult = result;
    maybeProcess(record);
  }

  function handleNetworkEvent(event) {
    if (event.source !== window || event.origin !== location.origin) return;
    const data = event.data;
    if (data?.source !== SOURCE || data.type !== "leetcode-network-response") return;
    const info = data.requestInfo || {};

    if (info.kind === "questionDetail") {
      const metadata = parseQuestionDetail(data.requestBody, data.response);
      if (!metadata || (info.slug && metadata.slug !== String(info.slug).toLowerCase())) return;
      metadataBySlug.set(metadata.slug, metadata);
      if (metadataBySlug.size > 30) metadataBySlug.delete(metadataBySlug.keys().next().value);
      for (const record of records.values()) {
        if (record.slug === metadata.slug) {
          record.metadata = metadata;
          maybeProcess(record);
        }
      }
      return;
    }

    if (info.kind === "submit") {
      const request = data.requestBody || {};
      const submissionId = String(data.response?.submission_id || "").trim();
      const slug = String(info.slug || "").trim().toLowerCase();
      const questionId = String(request.question_id || "").trim();
      const code = request.typed_code;
      const language = String(request.lang || "").trim().toLowerCase();

      if (!/^\d+$/.test(submissionId) || !slug || !questionId || typeof code !== "string" || !code.trim() || !language) return;
      if (records.has(submissionId) || processedSubmissionIds.has(submissionId)) return;

      const record = {
        submissionId,
        slug,
        questionId,
        code,
        language,
        timestamp: Date.now(),
        metadata: metadataBySlug.get(slug) || null,
        accepted: false,
        finalResult: null,
        processing: false,
        expiryTimer: null
      };
      record.expiryTimer = setTimeout(() => {
        if (!record.processing && records.has(submissionId)) {
          clearRecord(record);
          if (record.accepted && !record.metadata) {
            window.CodePushSubmissionWorkflow.showToast("Accepted LeetCode submission could not be matched with problem details. Refresh the problem and submit again.", "warning");
          }
        }
      }, RECORD_TTL_MS);
      records.set(submissionId, record);

      const buffered = pendingChecks.get(submissionId);
      if (buffered) handleCheck(record, buffered);
      maybeProcess(record);
      return;
    }

    if (info.kind === "check") {
      const submissionId = getSubmissionIdFromCheckUrl(data.requestUrl);
      if (!submissionId || String(info.submissionId || "") !== submissionId) return;
      if (processedSubmissionIds.has(submissionId)) return;
      const result = data.response || {};
      if (String(result.submission_id || submissionId) !== submissionId) return;

      const record = records.get(submissionId);
      if (!record) {
        const existing = pendingChecks.get(submissionId);
        if (!existing || result.finished === true || existing.finished !== true) pendingChecks.set(submissionId, result);
        if (pendingChecks.size > 50) pendingChecks.delete(pendingChecks.keys().next().value);
        return;
      }
      handleCheck(record, result);
    }
  }

  window.addEventListener("message", handleNetworkEvent);

  if (window.__PCS_TEST_MODE__) {
    window.__PCS_TEST_HOOKS__ = {
      getSubmissionIdFromCheckUrl,
      parseQuestionDetail,
      htmlToText,
      isAcceptedVerdict,
      normalizeSubmission,
      handleNetworkEvent,
      records,
      metadataBySlug,
      pendingChecks,
      processedSubmissionIds
    };
  }

  console.info("[Code-push] LeetCode integration loaded. Waiting for accepted submissions.");
})();