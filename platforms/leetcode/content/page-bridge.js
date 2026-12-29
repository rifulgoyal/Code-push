(() => {
  if (window.__codePushLeetCodeBridge) return;
  window.__codePushLeetCodeBridge = true;

  const SOURCE = "code-push-leetcode";
  const LEETCODE_ORIGIN = "https://leetcode.com";

  function toUrl(value) {
    try { return new URL(value, window.location.href); }
    catch (_) { return null; }
  }

  function parseRequestBody(body) {
    if (body == null) return {};
    if (typeof body === "string") {
      try { return JSON.parse(body); } catch (_) {}
      try { return Object.fromEntries(new URLSearchParams(body).entries()); } catch (_) { return {}; }
    }
    if (typeof URLSearchParams !== "undefined" && body instanceof URLSearchParams) {
      return Object.fromEntries(body.entries());
    }
    if (typeof FormData !== "undefined" && body instanceof FormData) {
      return Object.fromEntries(body.entries());
    }
    return typeof body === "object" && !Array.isArray(body) ? body : {};
  }

  function classifyRequest(requestUrl, method, requestBody) {
    const url = toUrl(requestUrl);
    if (!url || url.origin !== LEETCODE_ORIGIN) return null;
    const verb = String(method || "GET").toUpperCase();

    if (verb === "POST") {
      const submit = url.pathname.match(/^\/problems\/([^/]+)\/submit\/?$/);
      if (submit) return { kind: "submit", slug: decodeURIComponent(submit[1]) };

      if (url.pathname === "/graphql/") {
        const body = parseRequestBody(requestBody);
        if (
          body.operationName === "questionDetail" &&
          typeof body.variables?.titleSlug === "string" &&
          body.variables.titleSlug.trim()
        ) {
          return { kind: "questionDetail", slug: body.variables.titleSlug.trim().toLowerCase() };
        }
      }
    }

    if (verb === "GET") {
      const check = url.pathname.match(/^\/submissions\/detail\/(\d+)\/v2\/check\/?$/);
      if (check) return { kind: "check", submissionId: check[1] };
    }

    return null;
  }

  function isPotentialRequest(requestUrl, method) {
    const url = toUrl(requestUrl);
    if (!url || url.origin !== LEETCODE_ORIGIN) return false;
    const verb = String(method || "GET").toUpperCase();
    if (verb === "POST" && (
      /^\/problems\/[^/]+\/submit\/?$/.test(url.pathname) ||
      url.pathname === "/graphql/"
    )) return true;
    return verb === "GET" && /^\/submissions\/detail\/\d+\/v2\/check\/?$/.test(url.pathname);
  }

  function publish(requestInfo, requestUrl, requestBody, response) {
    window.postMessage({
      source: SOURCE,
      type: "leetcode-network-response",
      requestInfo,
      requestUrl: String(requestUrl),
      requestBody: requestBody || {},
      response
    }, window.location.origin);
  }

  function readFetchBody(input, init) {
    if (init && Object.prototype.hasOwnProperty.call(init, "body")) {
      return Promise.resolve(parseRequestBody(init.body));
    }
    if (input && typeof input.clone === "function") {
      try { return input.clone().text().then(parseRequestBody); }
      catch (_) { return Promise.resolve({}); }
    }
    return Promise.resolve({});
  }

  const originalFetch = window.fetch;
  window.fetch = function (...args) {
    const input = args[0];
    const init = args[1] || {};
    const requestUrl = typeof input === "string" ? input : input?.url;
    const method = String(init.method || input?.method || "GET").toUpperCase();
    if (!isPotentialRequest(requestUrl, method)) return originalFetch.apply(this, args);

    const bodyPromise = readFetchBody(input, init);
    const responsePromise = originalFetch.apply(this, args);
    return responsePromise.then(response => {
      let responseCopy;
      try {
        responseCopy = response.clone();
      } catch (_) {
        return response;
      }
      bodyPromise.then(requestBody => {
        const requestInfo = classifyRequest(requestUrl, method, requestBody);
        if (!requestInfo) return;
        responseCopy.json()
          .then(result => publish(requestInfo, requestUrl, requestBody, result))
          .catch(error => console.warn("[Code-push] Could not read LeetCode response.", error));
      }).catch(error => console.warn("[Code-push] Could not inspect LeetCode request.", error));
      return response;
    });
  };

  function parseXhrResponse(xhr) {
    const responseType = xhr.responseType || "";
    if (responseType === "json") return xhr.response;
    if (responseType === "" || responseType === "text") return JSON.parse(xhr.responseText);
    if (responseType === "blob" && xhr.response && typeof xhr.response.text === "function") {
      return xhr.response.text().then(text => JSON.parse(text));
    }
    return undefined;
  }

  const XHR = window.XMLHttpRequest;
  const originalOpen = XHR.prototype.open;
  const originalSend = XHR.prototype.send;

  XHR.prototype.open = function (method, url, ...rest) {
    this.__codePushLeetCodeMethod = String(method || "GET").toUpperCase();
    this.__codePushLeetCodeUrl = String(url);
    return originalOpen.call(this, method, url, ...rest);
  };

  XHR.prototype.send = function (body) {
    const requestUrl = this.__codePushLeetCodeUrl;
    const method = this.__codePushLeetCodeMethod;
    if (isPotentialRequest(requestUrl, method)) {
      const requestBody = parseRequestBody(body);
      this.addEventListener("load", function () {
        const requestInfo = classifyRequest(requestUrl, method, requestBody);
        if (!requestInfo) return;
        try {
          Promise.resolve(parseXhrResponse(this)).then(result => {
            if (result !== undefined) publish(requestInfo, requestUrl, requestBody, result);
          }).catch(error => console.warn("[Code-push] Could not read LeetCode XHR response.", error));
        } catch (error) {
          console.warn("[Code-push] Could not read LeetCode XHR response.", error);
        }
      }, { once: true });
    }
    return originalSend.call(this, body);
  };

  if (window.__PCS_TEST_MODE__) {
    window.__PCS_TEST_HOOKS__ = { parseRequestBody, classifyRequest, isPotentialRequest, parseXhrResponse };
  }

  console.info("[Code-push] LeetCode MAIN-world network bridge active.");
})();