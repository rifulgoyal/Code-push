(() => {
  if (window.CodePushSubmissionWorkflow) return;
  const pendingSubmissionKeys = new Set();
  const completedSubmissionKeys = new Set();
  let submissionQueue = Promise.resolve();

  function processSubmission(submission, key) {
    const submissionKey = String(key || "");
    if (!submissionKey || !submission || typeof submission !== "object") return Promise.resolve(false);
    if (completedSubmissionKeys.has(submissionKey) || pendingSubmissionKeys.has(submissionKey)) return Promise.resolve(false);
    pendingSubmissionKeys.add(submissionKey);
    showToast("Problem solved! Code-push is checking your solution…", "info", "", 0);
    const job = submissionQueue.then(async () => {
      let keepPending = false;
      try {
        const analysis = await chrome.runtime.sendMessage({ action: "analyze_submission", submission });
        if (!analysis?.success) {
          showToast("Could not prepare solution: " + (analysis?.error || "Unknown error"), "error");
          return false;
        }
        if (analysis.duplicate) {
          completedSubmissionKeys.add(submissionKey);
          showToast("Already saved as " + analysis.duplicate.filename + ". No new GitHub commit was created.", "info");
          return true;
        }
        const preparedSubmission = {
          ...submission,
          approachSuggestion: analysis.approachSuggestion,
          approachName: analysis.approachSuggestion?.name || "",
          solutionFileName: analysis.suggestedFileName
        };
        const status = await chrome.runtime.sendMessage({ action: "get_status" });
        if (status?.auto_push === true) {
          showToast("Accepted! Auto-pushing new solution…", "info", "", 0);
          const response = await chrome.runtime.sendMessage({ action: "push_submission", submission: preparedSubmission });
          handlePushResponse(response, submissionKey);
          return true;
        }
        keepPending = showReviewCard(preparedSubmission, analysis, submissionKey);
        return true;
      } catch (error) {
        console.error("[Code-push]", error);
        showToast("Sync preparation failed: " + error.message, "error");
        return false;
      } finally {
        if (!keepPending) pendingSubmissionKeys.delete(submissionKey);
      }
    });
    submissionQueue = job.then(() => undefined, () => undefined);
    return job;
  }

  function handlePushResponse(response, key) {
    if (response?.duplicate) {
      completedSubmissionKeys.add(key);
      showToast(`Already saved as ${response.existingFile}. No new GitHub commit was created.`, "info");
    } else if (response?.success) {
      completedSubmissionKeys.add(key);
      if (response.warning) showToast(`Solution synced. ${response.warning}`, "warning", response.url);
      else showToast(`Solution saved as ${response.solutionFileName || "solution file"}.`, "success", response.url);
    } else {
      showToast(`GitHub sync failed: ${response?.error || "Unknown error"}`, "error");
    }
  }

  function ensureReviewCardStyles() {
    if (document.getElementById("code-push-review-styles")) return;
    const style = document.createElement("style");
    style.id = "code-push-review-styles";
    style.textContent = `
      #code-push-review-stack { display:grid; gap:12px; margin-top:16px; width:100%; }
      .cp-review-card { background:#111820; color:#e8edf2; border:1px solid #34404c; border-radius:12px; padding:14px; box-shadow:0 12px 32px #0005; font:13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; }
      .cp-review-top { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px; }
      .cp-review-brand { font-size:11px; font-weight:700; letter-spacing:.08em; color:#70d6c4; text-transform:uppercase; }
      .cp-review-state { font-size:10px; font-weight:700; color:#7ee2ac; background:#123526; border-radius:20px; padding:3px 8px; }
      .cp-review-title { font-size:15px; font-weight:700; margin-bottom:3px; }
      .cp-review-subtitle { color:#a7b4c0; font-size:11px; margin-bottom:12px; }
      .cp-review-hint { background:#17232e; border:1px solid #2d4050; border-radius:8px; padding:9px 10px; margin-bottom:10px; color:#c2d5e5; font-size:11px; }
      .cp-review-field { display:block; margin:9px 0; }
      .cp-review-field span { display:block; margin-bottom:4px; color:#9cabb8; font-size:10px; font-weight:700; letter-spacing:.06em; text-transform:uppercase; }
      .cp-review-field input { width:100%; box-sizing:border-box; color:#f3f6f9; background:#0b1118; border:1px solid #3b4856; border-radius:7px; padding:8px 9px; outline:none; font:inherit; font-size:12px; }
      .cp-review-field input:focus { border-color:#62cbbb; box-shadow:0 0 0 2px #62cbbb22; }
      .cp-review-actions { display:flex; align-items:center; gap:8px; margin-top:12px; }
      .cp-review-actions button { border:0; border-radius:7px; padding:8px 10px; font:inherit; font-size:11px; font-weight:600; cursor:pointer; }
      .cp-review-save { flex:1; color:#06231d; background:#69d5bc; }
      .cp-review-save:hover { background:#8ae5d0; }
      .cp-review-discard { color:#c3ccd5; background:#26323e; }
      .cp-review-timer { display:inline-flex; align-items:center; gap:6px; margin-left:auto; color:#a8b5c0; font-size:10px; font-variant-numeric:tabular-nums; }
      .cp-review-timer-dot { width:7px; height:7px; flex:0 0 7px; border-radius:50%; background:#8797a6; }
      .cp-review-timer.cp-expiring { color:#ffaaa5; }
      .cp-review-timer.cp-expiring .cp-review-timer-dot { background:#ff7068; box-shadow:0 0 0 2px #ff706833; animation:cp-review-pulse .75s ease-in-out infinite; }
      .cp-review-timer.cp-disarmed .cp-review-timer-dot { background:#62cbbb; opacity:.65; }
      @keyframes cp-review-pulse { 50% { transform:scale(.65); opacity:.4; } }
      @media (prefers-reduced-motion:reduce) { .cp-review-timer.cp-expiring .cp-review-timer-dot { animation:none; } }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function getReviewCardStack() {
    let stack = document.getElementById("code-push-review-stack");
    if (stack) return stack;
    stack = document.createElement("div");
    stack.id = "code-push-review-stack";
    const sidebars = [...document.querySelectorAll("aside, [role=complementary], [class*=sidebar]")];
    const sidebar = sidebars.find(element => /TABLE OF CONTENTS/i.test(element.innerText || ""));
    if (sidebar) sidebar.appendChild(stack);
    else {
      stack.style.position = "fixed";
      stack.style.right = "18px";
      stack.style.bottom = "78px";
      stack.style.width = "320px";
      stack.style.maxWidth = "calc(100vw - 36px)";
      stack.style.zIndex = "999998";
      document.body.appendChild(stack);
    }
    return stack;
  }

  function createReviewCountdown(timer, timerValue, card, onExpire) {
    let remaining = 15;
    let disarmed = false;
    let stopped = false;
    const interval = setInterval(() => {
      if (disarmed || stopped) return;
      remaining -= 1;
      timerValue.textContent = remaining + "s";
      if (remaining <= 5) timer.classList.add("cp-expiring");
      if (remaining <= 0) {
        stop();
        onExpire();
      }
    }, 1000);
    const stop = () => {
      if (stopped) return;
      stopped = true;
      clearInterval(interval);
    };
    const disarm = () => {
      if (disarmed || stopped) return;
      disarmed = true;
      stop();
      timer.classList.remove("cp-expiring");
      timer.classList.add("cp-disarmed");
    };
    ["pointerdown", "keydown", "focusin", "click"].forEach(type => {
      card.addEventListener(type, disarm, true);
    });
    return { stop, disarm };
  }

  function showReviewCard(submission, analysis, key) {
    ensureReviewCardStyles();
    const stack = getReviewCardStack();
    const card = document.createElement("section");
    card.className = "cp-review-card";
    card.innerHTML = `<div class="cp-review-top"><span class="cp-review-brand">Code-push</span><span class="cp-review-state">ACCEPTED</span></div>
      <div class="cp-review-title">New implementation detected</div>
      <div class="cp-review-subtitle"></div>
      <div class="cp-review-hint"></div>
      <label class="cp-review-field"><span>Approach name</span><input class="cp-review-approach" maxlength="80" /></label>
      <label class="cp-review-field"><span>Solution filename</span><input class="cp-review-filename" maxlength="80" /></label>
      <div class="cp-review-actions"><button type="button" class="cp-review-discard">Don’t save</button><button type="button" class="cp-review-save">Push to GitHub</button><span class="cp-review-timer"><span class="cp-review-timer-dot" aria-hidden="true"></span><span class="cp-review-timer-value">15s</span></span></div>`;
    card.querySelector(".cp-review-subtitle").textContent = `${submission.problemTitle} · ${submission.language}`;
    const suggestion = analysis.approachSuggestion || { name: "New Approach", confidence: "low" };
    card.querySelector(".cp-review-hint").textContent = suggestion.catalogueLabel
      ? `Suggested from problem catalogue: ${suggestion.catalogueLabel} · ${suggestion.confidence} confidence`
      : `No confident catalogue match · edit the suggested name before saving`;
    const approachInput = card.querySelector(".cp-review-approach");
    const filenameInput = card.querySelector(".cp-review-filename");
    const timer = card.querySelector(".cp-review-timer");
    const timerValue = card.querySelector(".cp-review-timer-value");
    const saveButton = card.querySelector(".cp-review-save");
    approachInput.value = submission.approachName || suggestion.name || "New Approach";
    filenameInput.value = submission.solutionFileName || analysis.suggestedFileName || "solution.py";

    let finished = false;
    let countdown;
    const finish = () => {
      if (finished) return;
      finished = true;
      countdown?.stop();
      card.remove();
      pendingSubmissionKeys.delete(key);
    };
    countdown = createReviewCountdown(timer, timerValue, card, () => {
      finish();
      showToast("Time expired. This accepted solution was not saved.", "info");
    });
    const push = async () => {
      const approachName = approachInput.value.trim();
      const solutionFileName = filenameInput.value.trim();
      if (!approachName || !solutionFileName) { showToast("Enter both an approach name and filename.", "warning"); return; }
      editing = true;
      saveButton.disabled = true;
      saveButton.textContent = "Pushing…";
      try {
        const response = await chrome.runtime.sendMessage({
          action: "push_submission",
          submission: Object.assign({}, submission, { approachName, solutionFileName })
        });
        if (response?.success || response?.duplicate) {
          handlePushResponse(response, key);
          finish();
        } else {
          showToast(`GitHub sync failed: ${response?.error || "Unknown error"}`, "error");
          editing = false;
          saveButton.disabled = false;
          saveButton.textContent = "Push to GitHub";
        }
      } catch (error) {
        showToast(`Sync error: ${error.message}`, "error");
        editing = false;
        saveButton.disabled = false;
        saveButton.textContent = "Push to GitHub";
      }
    };
    saveButton.addEventListener("click", push);
    card.querySelector(".cp-review-discard").addEventListener("click", () => {
      finish();
      showToast("Solution not saved.", "info");
    });
    [approachInput, filenameInput].forEach(input => input.addEventListener("keydown", event => {
      if (event.key === "Enter") { event.preventDefault(); push(); }
    }));
    document.getElementById("push-code-solutions-toast")?.remove();
    stack.appendChild(card);
    return true;
  }

  function showToast(message, type = "info", link = "", duration = 7000) {
    document.getElementById("push-code-solutions-toast")?.remove();
    const colors = { info: "#2563eb", success: "#16a34a", warning: "#d97706", error: "#dc2626" };
    const toast = document.createElement("div");
    toast.id = "push-code-solutions-toast";
    toast.style.cssText = `position:fixed;right:24px;bottom:24px;z-index:999999;background:#111827;color:#fff;border:1px solid ${colors[type]};padding:12px 16px;border-radius:9px;font:14px sans-serif;box-shadow:0 8px 28px #0005;max-width:380px;`;
    toast.textContent = message + " ";
    if (link) {
      const anchor = document.createElement("a");
      anchor.href = link; anchor.target = "_blank"; anchor.textContent = "Open GitHub";
      anchor.style.cssText = "color:#93c5fd;margin-left:8px";
      toast.appendChild(anchor);
    }
    document.body.appendChild(toast);
    if (duration > 0) setTimeout(() => toast.remove(), duration);
  }

  window.CodePushSubmissionWorkflow = { processSubmission, showToast };
  if (window.__PCS_TEST_MODE__) window.__PCS_TEST_HOOKS__ = { createReviewCountdown, processSubmission };
  console.info("[Code-push] Shared submission workflow loaded.");
})();
