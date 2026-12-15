// network-interceptor.js - MAIN world network inspector helper
(() => {
  try {
    const EVENT_NAME = "__JSON_DEBUGGER_CAPTURED_REQUEST__";
    const SET_CAPTURE_EVENT = "__JSON_DEBUGGER_SET_CAPTURE__";
    const MAX_AUTO_DETECT_CHARS = 256 * 1024;
    let captureEnabled = true;

    if (typeof window.addEventListener === "function") {
      window.addEventListener(SET_CAPTURE_EVENT, (event) => {
        captureEnabled = event?.detail?.enabled !== false;
      });
    }

    function scheduleIdle(fn) {
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(fn, { timeout: 1000 });
      } else {
        fn();
      }
    }

    function isJsonLikeContentType(contentType) {
      if (!contentType) return true;
      if (/text\/event-stream/i.test(contentType)) return false;
      return /json|\+json|text\/plain/i.test(contentType);
    }

    function processResponseText(text, rawUrl, method, status) {
      if (!text || typeof text !== "string" || text.length > MAX_AUTO_DETECT_CHARS) return;
      const trimmed = text.trim();
      if (!/^[\s\n\r]*[{[]/.test(trimmed)) return;

      try {
        const value = JSON.parse(trimmed);
        if (!value || typeof value !== "object") return;

        let url = String(rawUrl || "");
        if (url.startsWith("/")) {
          url = window.location.origin + url;
        }

        if (!url || url.startsWith("chrome-extension://") || url.startsWith("data:")) return;

        const reqData = {
          url,
          method: String(method || "GET").toUpperCase(),
          status: Number(status || 200),
          time: new Date().toLocaleTimeString(),
          data: value,
          rawText: trimmed
        };

        window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: reqData }));
      } catch (e) {
        // Silently ignore parse errors for non-JSON responses
      }
    }

    // Intercept window.fetch
    if (typeof window.fetch === "function") {
      const originalFetch = window.fetch;
      window.fetch = async function (...args) {
        if (!captureEnabled) {
          return originalFetch.apply(this, args);
        }
        const response = await originalFetch.apply(this, args);
        try {
          if (captureEnabled && response && response.type !== "opaque" && response.status >= 200 && response.status < 600) {
            const contentType = response.headers?.get?.("content-type") || "";
            const contentLength = Number(response.headers?.get?.("content-length") || 0);
            if (isJsonLikeContentType(contentType) && contentLength <= MAX_AUTO_DETECT_CHARS) {
              const rawUrl = typeof args[0] === "string" ? args[0] : args[0]?.url;
              const method = args[1]?.method || (typeof args[0] === "object" ? args[0]?.method : "GET") || "GET";
              const cloned = response.clone();
              cloned.text().then(text => {
                if (!captureEnabled || text.length > MAX_AUTO_DETECT_CHARS) return;
                scheduleIdle(() => processResponseText(text, rawUrl, method, response.status));
              }).catch(() => {});
            }
          }
        } catch (e) {
          // Non-intrusive safety catch
        }
        return response;
      };
    }

    // Intercept XMLHttpRequest
    if (typeof XMLHttpRequest !== "undefined") {
      const originalOpen = XMLHttpRequest.prototype.open;
      const originalSend = XMLHttpRequest.prototype.send;

      XMLHttpRequest.prototype.open = function (method, url, ...rest) {
        this._jdMethod = method;
        this._jdUrl = url;
        return originalOpen.apply(this, [method, url, ...rest]);
      };

      XMLHttpRequest.prototype.send = function (...args) {
        if (!captureEnabled) {
          return originalSend.apply(this, args);
        }
        this.addEventListener("load", function () {
          try {
            if (!captureEnabled) return;
            if (
              (!this.responseType || this.responseType === "text") &&
              this.status >= 200 &&
              this.status < 600 &&
              this.responseText &&
              this.responseText.length <= MAX_AUTO_DETECT_CHARS
            ) {
              const contentType = typeof this.getResponseHeader === "function"
                ? (this.getResponseHeader("content-type") || "")
                : "";
              if (isJsonLikeContentType(contentType)) {
                const text = this.responseText;
                const reqUrl = this._jdUrl;
                const reqMethod = this._jdMethod || "GET";
                const reqStatus = this.status;
                scheduleIdle(() => processResponseText(text, reqUrl, reqMethod, reqStatus));
              }
            }
          } catch (e) {
            // Non-intrusive safety catch
          }
        });
        return originalSend.apply(this, args);
      };
    }
  } catch (e) {
    // Non-intrusive safety catch for entire script initialization
  }
})();
