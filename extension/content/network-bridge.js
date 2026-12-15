// network-bridge.js - ISOLATED world bridge forwarding captured JSON requests to background service worker
(() => {
  try {
    const EVENT_NAME = "__JSON_DEBUGGER_CAPTURED_REQUEST__";
    const SET_CAPTURE_EVENT = "__JSON_DEBUGGER_SET_CAPTURE__";
    const CAPTURE_ENABLED_KEY = "jsonDebuggerCaptureEnabled";
    let captureEnabled = true;

    function syncCaptureStateToPage(enabled) {
      captureEnabled = enabled !== false;
      try {
        if (typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
          window.dispatchEvent(new CustomEvent(SET_CAPTURE_EVENT, { detail: { enabled: captureEnabled } }));
        }
      } catch {}
    }

    if (globalThis.chrome?.storage?.local?.get) {
      try {
        chrome.storage.local.get([CAPTURE_ENABLED_KEY], (res) => {
          if (!chrome.runtime?.lastError) {
            syncCaptureStateToPage(res?.[CAPTURE_ENABLED_KEY] !== false);
          }
        });
      } catch {}
    }

    if (globalThis.chrome?.storage?.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && Object.hasOwn(changes, CAPTURE_ENABLED_KEY)) {
          syncCaptureStateToPage(changes[CAPTURE_ENABLED_KEY].newValue !== false);
        }
      });
    }

    window.addEventListener(EVENT_NAME, (event) => {
      if (!captureEnabled || !event || !event.detail) return;
      try {
        if (globalThis.chrome?.runtime?.sendMessage) {
          const detail = event.detail;
          const compactPayload = {};
          if (detail.url !== undefined) compactPayload.url = detail.url;
          if (detail.method !== undefined) compactPayload.method = detail.method;
          if (detail.status !== undefined) compactPayload.status = detail.status;
          if (detail.time !== undefined) compactPayload.time = detail.time;
          if (detail.rawText !== undefined) compactPayload.rawText = detail.rawText;

          chrome.runtime.sendMessage({
            type: "CAPTURED_JSON_REQUEST",
            data: compactPayload
          }).catch(() => {
            // Silently handle context invalidation or unhandled message
          });
        }
      } catch (e) {
        // Silently handle any messaging errors
      }
    });
  } catch (e) {
    // Silently handle top-level initialization
  }
})();
