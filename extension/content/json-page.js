(() => {
  try {
    const ROOT_ID = "json-debugger-page-viewer";
  const STYLE_ID = "json-debugger-page-style";
  const MENU_ID = "json-debugger-menu-button";
  const MENU_PANEL_ID = "json-debugger-menu-panel";
  const MAX_AUTO_DETECT_CHARS = 5 * 1024 * 1024;
  const MAX_HIGHLIGHT_CHARS = 512 * 1024;
  const THEME_STORAGE_KEY = "jsonDebuggerTheme";

  const isRawDocumentShape = (doc) => {
    const body = doc.body;
    const elementChildren = [...body.children].filter((child) => {
      const tag = child.tagName;
      return tag !== "SCRIPT" && tag !== "STYLE";
    });

    if (elementChildren.length === 0) {
      return true;
    }

    if (elementChildren.length === 1) {
      return ["PRE", "TEXTAREA", "CODE"].includes(elementChildren[0].tagName);
    }

    return false;
  };

  const getRawPageText = (doc) => {
    const body = doc.body;
    const onlyPre = body.children.length === 1 && body.firstElementChild?.tagName === "PRE";
    const source = onlyPre ? body.firstElementChild.textContent : body.innerText || body.textContent;
    return source.trim();
  };

  const detectJsonPage = (doc) => {
    if (!doc.body) {
      return { ok: false };
    }

    const contentType = doc.contentType || "";
    const likelyJsonMime = /(^|[/+])json\b/i.test(contentType);
    const rawDocumentShape = isRawDocumentShape(doc);

    if (!likelyJsonMime && !rawDocumentShape) {
      return { ok: false };
    }

    const rawText = getRawPageText(doc);

    if (!rawText || rawText.length > MAX_AUTO_DETECT_CHARS) {
      return { ok: false };
    }

    const likelyJsonText = /^[\s\n\r]*[{[]/.test(rawText);

    if (!likelyJsonMime && !likelyJsonText) {
      return { ok: false };
    }

    try {
      const value = JSON.parse(rawText);

      if (value === null || typeof value !== "object") {
        return { ok: false };
      }

      return {
        ok: true,
        rawText,
        value
      };
    } catch {
      return { ok: false };
    }
  };

  const isExtensionValid = () => {
    try {
      return typeof chrome !== "undefined" && Boolean(chrome.runtime?.id);
    } catch {
      return false;
    }
  };

  const loadThemePreference = (callback) => {
    if (!isExtensionValid() || !globalThis.chrome?.storage?.local) {
      callback("dark");
      return;
    }

    try {
      chrome.storage.local.get([THEME_STORAGE_KEY], (result) => {
        if (!isExtensionValid() || chrome.runtime.lastError) {
          callback("dark");
          return;
        }
        const theme = result && result[THEME_STORAGE_KEY] === "light" ? "light" : "dark";
        callback(theme);
      });
    } catch (e) {
      callback("dark");
    }
  };

  const saveThemePreference = (theme) => {
    if (!isExtensionValid() || !globalThis.chrome?.storage?.local) {
      return;
    }

    try {
      chrome.storage.local.set({ [THEME_STORAGE_KEY]: theme });
    } catch {}
  };

  const injectStyles = () => {
    if (document.getElementById(STYLE_ID)) {
      return;
    }

    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      html.json-debugger-active {
        --jd-bg: #1e1e2e;
        --jd-surface: #11111b;
        --jd-panel: #181825;
        --jd-border: #313244;
        --jd-text: #cdd6f4;
        --jd-muted: #a6adc8;
        --jd-key: #89b4fa;
        --jd-string: #a6e3a1;
        --jd-number: #fab387;
        --jd-boolean: #f38ba8;
        --jd-null: #cba6f7;
      }

      html.json-debugger-active[data-json-debugger-theme="light"] {
        --jd-bg: #f8fafc;
        --jd-surface: #ffffff;
        --jd-panel: #eef2f7;
        --jd-border: #d9e1ec;
        --jd-text: #172033;
        --jd-muted: #68768c;
        --jd-key: #2563eb;
        --jd-string: #15803d;
        --jd-number: #b45309;
        --jd-boolean: #be123c;
        --jd-null: #7c3aed;
      }

      html.json-debugger-active,
      html.json-debugger-active body {
        min-height: 100%;
        margin: 0 !important;
        background: var(--jd-bg) !important;
      }

      html.json-debugger-active body {
        color: var(--jd-text) !important;
        font: 13px/1.55 ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace !important;
      }

      #${ROOT_ID} {
        min-height: 100vh;
        padding: 0;
        background: var(--jd-bg);
        display: flex;
        flex-direction: column;
      }

      #json-debugger-toolbar {
        position: sticky;
        top: 0;
        z-index: 2147483640;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        padding: 8px 16px;
        background: var(--jd-panel);
        border-bottom: 1px solid var(--jd-border);
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }

      .jd-tb-brand {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 12.5px;
        font-weight: 700;
        color: var(--jd-text);
        white-space: nowrap;
      }

      .jd-tb-logo {
        padding: 2px 6px;
        border-radius: 5px;
        background: var(--jd-surface);
        border: 1px solid var(--jd-border);
        color: var(--jd-key);
        font-family: ui-monospace, monospace;
        font-size: 11px;
      }

      #json-debugger-stats {
        font-size: 11px;
        color: var(--jd-muted);
        padding: 2px 8px;
        border-radius: 999px;
        background: var(--jd-surface);
        border: 1px solid var(--jd-border);
        white-space: nowrap;
      }

      .jd-tb-search-wrap {
        flex: 1;
        min-width: 200px;
        display: flex;
        align-items: center;
        gap: 6px;
      }

      #json-debugger-search {
        flex: 1;
        height: 28px;
        padding: 0 10px;
        border-radius: 6px;
        border: 1px solid var(--jd-border);
        background: var(--jd-surface);
        color: var(--jd-text);
        font: 12px/1 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        outline: none;
      }

      #json-debugger-search:focus {
        border-color: var(--jd-key);
      }

      #json-debugger-search-status {
        font-size: 11px;
        color: var(--jd-muted);
        white-space: nowrap;
      }

      .jd-tb-actions {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }

      .jd-tb-seg {
        display: inline-flex;
        border: 1px solid var(--jd-border);
        border-radius: 6px;
        overflow: hidden;
        background: var(--jd-surface);
      }

      .jd-tb-btn {
        height: 28px;
        padding: 0 10px;
        border: 1px solid var(--jd-border);
        border-radius: 6px;
        background: var(--jd-surface);
        color: var(--jd-text);
        font: 11.5px/1 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        font-weight: 500;
        cursor: pointer;
        white-space: nowrap;
      }

      .jd-tb-seg .jd-tb-btn {
        border: 0;
        border-radius: 0;
        height: 26px;
      }

      .jd-tb-btn:hover {
        border-color: var(--jd-key);
        color: var(--jd-key);
      }

      .jd-tb-btn.is-active {
        background: rgba(137, 180, 250, 0.18);
        color: var(--jd-key);
        font-weight: 700;
      }

      #json-debugger-tree-controls {
        display: inline-flex;
        gap: 4px;
      }

      #json-debugger-drawer {
        margin: 12px 16px 0;
        padding: 12px 14px;
        border-radius: 8px;
        border: 1px solid var(--jd-border);
        background: var(--jd-panel);
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }

      .jd-drawer-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
        margin-bottom: 8px;
      }

      .jd-drawer-title {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 12.5px;
        font-weight: 700;
        color: var(--jd-key);
      }

      .jd-drawer-controls {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }

      #json-debugger-drawer-code {
        margin: 0;
        padding: 10px 12px;
        border-radius: 6px;
        border: 1px solid var(--jd-border);
        background: var(--jd-surface);
        color: var(--jd-text);
        max-height: 260px;
        overflow: auto;
        font: 12px/1.55 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        white-space: pre;
      }

      .jd-output {
        max-width: none;
        min-height: calc(100vh - 96px);
        margin: 0;
        padding: 18px 26px 72px;
        overflow: auto;
        border: 0;
        background: transparent;
        color: var(--jd-text);
        white-space: pre;
        font: 13px/1.58 ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
        tab-size: 2;
      }

      .jd-link {
        color: var(--jd-string);
        text-decoration: underline;
        text-underline-offset: 2px;
      }

      .jd-link:hover {
        color: var(--jd-key);
      }

      .jd-jwt-badge {
        display: inline-block;
        margin-left: 6px;
        padding: 1px 6px;
        border-radius: 4px;
        border: 1px solid rgba(137, 180, 250, 0.35);
        background: rgba(137, 180, 250, 0.14);
        color: var(--jd-key);
        font: 700 10px/1.3 system-ui, sans-serif;
        cursor: pointer;
        vertical-align: middle;
      }

      .jd-jwt-badge:hover {
        background: rgba(137, 180, 250, 0.25);
      }

      .jd-jwt-exp-valid,
      .jd-jwt-exp-expired {
        font-size: 10.5px;
        font-weight: 600;
        padding: 2px 8px;
        border-radius: 999px;
      }

      .jd-jwt-exp-valid {
        background: rgba(166, 227, 161, 0.15);
        color: var(--jd-string);
        border: 1px solid rgba(166, 227, 161, 0.35);
      }

      .jd-jwt-exp-expired {
        background: rgba(243, 139, 168, 0.15);
        color: var(--jd-boolean);
        border: 1px solid rgba(243, 139, 168, 0.35);
      }

      .jd-copy-path {
        opacity: 0;
        margin-left: 8px;
        padding: 1px 6px;
        border-radius: 4px;
        border: 1px solid var(--jd-border);
        background: var(--jd-surface);
        color: var(--jd-muted);
        font: 10px/1.3 ui-monospace, monospace;
        cursor: pointer;
        transition: opacity 0.12s ease;
      }

      .jd-tree summary:hover .jd-copy-path,
      .jd-tree-row:hover .jd-copy-path,
      .jd-copy-path:focus-visible {
        opacity: 1;
      }

      .jd-copy-path:hover {
        color: var(--jd-key);
        border-color: var(--jd-key);
      }

      #json-debugger-toast {
        position: fixed;
        bottom: 18px;
        left: 18px;
        z-index: 2147483647;
        padding: 7px 12px;
        border-radius: 6px;
        border: 1px solid var(--jd-border);
        background: var(--jd-panel);
        color: var(--jd-key);
        font: 600 12px/1.2 system-ui, sans-serif;
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
      }

      .jd-pretty {
        padding-left: 2px;
      }

      .jd-punctuation {
        color: var(--jd-muted);
      }

      .jd-key {
        color: var(--jd-key);
        font-weight: 700;
      }

      .jd-string {
        color: var(--jd-string);
      }

      .jd-number {
        color: var(--jd-number);
        font-weight: 700;
      }

      .jd-boolean {
        color: var(--jd-boolean);
        font-weight: 700;
      }

      .jd-null {
        color: var(--jd-null);
        font-weight: 700;
      }

      .jd-tree {
        white-space: normal;
        padding-bottom: 48px;
      }

      .jd-tree details {
        position: relative;
        margin-left: 20px;
        padding-left: 12px;
        border-left: 1px solid color-mix(in srgb, var(--jd-key) 22%, transparent);
      }

      .jd-tree > details,
      .jd-tree > .jd-tree-row {
        margin-left: 0;
        border-left: 0;
        padding-left: 0;
      }

      .jd-tree summary {
        min-height: 28px;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 2px 8px;
        border-radius: 6px;
        cursor: pointer;
        white-space: nowrap;
      }

      .jd-tree summary:hover,
      .jd-tree-row:hover {
        background: rgba(255, 255, 255, 0.05);
      }

      .jd-tree summary::marker {
        color: #6c7086;
      }

      .jd-tree-row {
        min-height: 28px;
        display: flex;
        align-items: center;
        gap: 8px;
        margin-left: 20px;
        padding: 2px 8px;
        border-radius: 6px;
        white-space: nowrap;
      }

      .jd-label {
        color: var(--jd-key);
        font-weight: 700;
      }

      .jd-type {
        padding: 1px 6px;
        border: 1px solid rgba(166, 173, 200, 0.2);
        border-radius: 999px;
        color: var(--jd-muted);
        background: color-mix(in srgb, var(--jd-muted) 10%, transparent);
        font: 11px/1.4 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }

      .jd-type-object {
        border-color: rgba(137, 180, 250, 0.3);
        color: var(--jd-key);
      }

      .jd-type-array {
        border-color: rgba(203, 166, 247, 0.3);
        color: var(--jd-null);
      }

      .jd-value {
        min-width: 0;
        color: var(--jd-text);
      }

      #${MENU_ID} {
        position: fixed;
        z-index: 2147483647;
        bottom: 18px;
        right: 18px;
        width: 42px;
        height: 42px;
        display: flex;
        align-items: center;
        justify-content: center;
        border: 1px solid var(--jd-border);
        border-radius: 8px;
        background: var(--jd-surface);
        color: var(--jd-key);
        font-size: 16px;
        font-weight: 700;
        font-family: ui-monospace, monospace;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.5);
        cursor: pointer;
        transition: all 0.2s;
      }

      #${MENU_ID}:hover {
        background: var(--jd-bg);
        border-color: var(--jd-key);
      }

      .jd-menu-logo {
        width: 24px;
        height: 24px;
        display: block;
      }

      .jd-menu-logo-fallback {
        color: var(--jd-key);
        font: 700 13px/1 ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
      }

      #${MENU_PANEL_ID} {
        position: fixed;
        z-index: 2147483647;
        bottom: 68px;
        right: 18px;
        width: 150px;
        padding: 6px;
        border: 1px solid var(--jd-border);
        border-radius: 8px;
        background: var(--jd-panel);
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
      }

      #${MENU_PANEL_ID}[hidden] {
        display: none !important;
      }

      #${MENU_PANEL_ID} button {
        width: 100%;
        min-height: 32px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--jd-text);
        cursor: pointer;
        font: 13px/1 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        text-align: left;
        padding: 0 10px;
        transition: background 0.2s;
      }

      .jd-menu-divider {
        height: 1px;
        background: var(--jd-border);
        margin: 4px 0;
      }

      #${MENU_PANEL_ID} button:hover {
        background: var(--jd-border);
      }

      #${MENU_PANEL_ID} button.is-active {
        background: rgba(137, 180, 250, 0.15);
        color: var(--jd-key);
        font-weight: 700;
      }

      #${MENU_PANEL_ID} button.is-active::after {
        content: "active";
        float: right;
        color: var(--jd-muted);
        font-size: 11px;
        font-weight: 600;
      }
    `;

    document.documentElement.append(style);
  };

  const getExtensionAssetUrl = (path) => {
    try {
      return globalThis.chrome?.runtime?.getURL?.(path) || "";
    } catch {
      return "";
    }
  };

  const formatJSON = (value) => {
    return JSON.stringify(value, null, 2);
  };

  const escapeHtml = (value) => {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  };

  const formatBytes = (bytes) => {
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB`;
    return `${(kb / 1024).toFixed(1)} MB`;
  };

  const countStats = (value, rawText) => {
    let keys = 0;
    let items = 0;
    const walk = (node) => {
      if (node === null || typeof node !== "object") return;
      if (Array.isArray(node)) {
        items += node.length;
        for (const el of node) walk(el);
        return;
      }
      const entries = Object.entries(node);
      keys += entries.length;
      for (const [, child] of entries) walk(child);
    };
    walk(value);
    const bytes = typeof Blob !== "undefined" ? new Blob([rawText]).size : rawText.length;
    return { keys, items, size: formatBytes(bytes) };
  };

  const JWT_REGEX = /^eyJ[a-zA-Z0-9_-]+\.eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/;

  const isJWT = (val) => {
    return typeof val === "string" && JWT_REGEX.test(val.trim());
  };

  const decodeBase64Url = (str) => {
    let base64 = str.replace(/-/g, "+").replace(/_/g, "/");
    while (base64.length % 4) base64 += "=";
    try {
      return decodeURIComponent(
        atob(base64)
          .split("")
          .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
          .join("")
      );
    } catch {
      return atob(base64);
    }
  };

  const decodeJWT = (token) => {
    if (!isJWT(token)) return null;
    try {
      const parts = token.trim().split(".");
      return {
        header: JSON.parse(decodeBase64Url(parts[0])),
        payload: JSON.parse(decodeBase64Url(parts[1])),
        signature: parts[2]
      };
    } catch {
      return null;
    }
  };

  const isHttpUrl = (val) => {
    return typeof val === "string" && /^https?:\/\/\S+$/i.test(val.trim());
  };

  const buildJSONPath = (segments) => {
    if (!segments || segments.length === 0) return "$";
    let result = "$";
    for (const seg of segments) {
      if (typeof seg === "number" || /^\d+$/.test(String(seg))) {
        result += `[${seg}]`;
      } else if (/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(seg)) {
        result += `.${seg}`;
      } else {
        result += `["${String(seg).replace(/"/g, '\\"')}"]`;
      }
    }
    return result;
  };

  const evaluateJSONPath = (data, queryStr) => {
    if (!queryStr || !queryStr.trim()) return data;
    let path = queryStr.trim();
    if (path === "$") return data;
    if (path.startsWith("$.")) path = path.slice(2);
    else if (path.startsWith("$[")) path = path.slice(1);
    else if (path.startsWith("$")) path = path.slice(1);

    const segments = [];
    const tokenRegex = /\[(\*|\d+|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\]|\.?([^.\[\]]+)/g;
    let match;
    while ((match = tokenRegex.exec(path)) !== null) {
      if (match[1] !== undefined) {
        const inner = match[1];
        if (inner === "*") segments.push({ type: "wildcard" });
        else if (/^\d+$/.test(inner)) segments.push({ type: "index", key: Number(inner) });
        else segments.push({ type: "prop", key: inner.slice(1, -1).replace(/\\(["'\\])/g, "$1") });
      } else if (match[2] !== undefined) {
        if (match[2] === "*") segments.push({ type: "wildcard" });
        else segments.push({ type: "prop", key: match[2] });
      }
    }
    if (segments.length === 0) return undefined;

    const hasWildcard = segments.some((s) => s.type === "wildcard");
    const traverse = (curr, idx) => {
      if (idx === segments.length) return [curr];
      if (curr === null || curr === undefined || typeof curr !== "object") return [];
      const seg = segments[idx];
      if (seg.type === "wildcard") {
        const list = Array.isArray(curr) ? curr : Object.values(curr);
        const out = [];
        for (const item of list) out.push(...traverse(item, idx + 1));
        return out;
      }
      if (Array.isArray(curr)) {
        const index = seg.type === "index" ? seg.key : (/^\d+$/.test(seg.key) ? Number(seg.key) : -1);
        if (index < 0 || index >= curr.length) return [];
        return traverse(curr[index], idx + 1);
      }
      const key = String(seg.key);
      if (!Object.hasOwn(curr, key)) return [];
      return traverse(curr[key], idx + 1);
    };

    const matches = traverse(data, 0);
    if (matches.length === 0) return undefined;
    return hasWildcard ? matches : matches[0];
  };

  const filterByText = (value, term) => {
    const q = term.trim().toLowerCase();
    if (!q) return value;
    if (value === null || typeof value !== "object") {
      return String(value).toLowerCase().includes(q) ? value : undefined;
    }
    if (Array.isArray(value)) {
      const next = [];
      for (const item of value) {
        const filtered = filterByText(item, q);
        if (filtered !== undefined) next.push(filtered);
      }
      return next.length > 0 ? next : undefined;
    }
    const nextObj = {};
    let hasMatch = false;
    for (const [k, v] of Object.entries(value)) {
      if (k.toLowerCase().includes(q)) {
        nextObj[k] = v;
        hasMatch = true;
      } else {
        const filtered = filterByText(v, q);
        if (filtered !== undefined) {
          nextObj[k] = filtered;
          hasMatch = true;
        }
      }
    }
    return hasMatch ? nextObj : undefined;
  };

  const capitalizeWord = (str) => {
    if (!str) return "Item";
    const clean = str.replace(/[^a-zA-Z0-9]/g, "");
    return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : "Item";
  };

  const singularizeWord = (word) => {
    if (!word) return "Item";
    let str = word.trim();
    if (str.endsWith("ies") && str.length > 3) str = str.slice(0, -3) + "y";
    else if (str.endsWith("es") && str.length > 3 && !/status|class|bus|glass|address/i.test(str)) str = str.slice(0, -2);
    else if (str.endsWith("s") && str.length > 2 && !/status|class|bus|glass|address|news/i.test(str)) str = str.slice(0, -1);
    return capitalizeWord(str);
  };

  const toVarName = (key) => {
    let clean = key.replace(/[^a-zA-Z0-9_]/g, "_");
    if (/^[0-9]/.test(clean)) clean = "_" + clean;
    return clean || "key";
  };

  const inferRootName = (rawUrl, fallback = "Response") => {
    try {
      const url = new URL(rawUrl);
      const segs = url.pathname.split("/").filter(
        (s) => Boolean(s) && !/^\d+$/.test(s) && !/^[0-9a-fA-F-]{36}$/.test(s) && s !== "v1" && s !== "v2" && s !== "api"
      );
      if (segs.length > 0) return singularizeWord(segs[segs.length - 1]);
    } catch {}
    return capitalizeWord(fallback);
  };

  const generateCode = (data, lang, sourceUrl) => {
    const rootName = inferRootName(sourceUrl, "Response");
    if (lang === "zod") {
      const schemaName = rootName.toLowerCase() + "Schema";
      const walkZod = (val) => {
        if (val === null || val === undefined) return "z.any()";
        if (typeof val === "boolean") return "z.boolean()";
        if (typeof val === "number") return "z.number()";
        if (typeof val === "string") return "z.string()";
        if (Array.isArray(val)) return `z.array(${val.length ? walkZod(val[0]) : "z.any()"})`;
        const fields = Object.entries(val).map(([k, v]) => {
          const prop = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(k) ? k : JSON.stringify(k);
          return `  ${prop}: ${walkZod(v)},`;
        });
        return `z.object({\n${fields.join("\n")}\n})`;
      };
      return `import { z } from "zod";\n\nexport const ${schemaName} = ${walkZod(data)};`;
    }

    if (lang === "go") {
      const structs = new Map();
      const walkGo = (val, name, parent = "") => {
        if (val === null || val === undefined) return "interface{}";
        if (typeof val === "boolean") return "bool";
        if (typeof val === "number") return Number.isInteger(val) ? "int" : "float64";
        if (typeof val === "string") return "string";
        if (Array.isArray(val)) return `[]${val.length ? walkGo(val[0], singularizeWord(name), parent) : "interface{}"}`;
        let typeName = capitalizeWord(name);
        if (structs.has(typeName) && parent) typeName = capitalizeWord(parent) + typeName;
        if (structs.has(typeName)) return typeName;
        const fields = Object.entries(val).map(([k, v]) => `\t${capitalizeWord(k)} ${walkGo(v, k, typeName)} \`json:"${k}"\``);
        structs.set(typeName, `type ${typeName} struct {\n${fields.join("\n")}\n}`);
        return typeName;
      };
      const rootType = walkGo(data, rootName);
      if (structs.size === 0) return `type ${rootName} ${rootType}`;
      return [...structs.values()].reverse().join("\n\n");
    }

    if (lang === "py") {
      const models = new Map();
      const pyRoot = rootName + "Model";
      const walkPy = (val, name, parent = "") => {
        if (val === null || val === undefined) return "Optional[Any]";
        if (typeof val === "boolean") return "bool";
        if (typeof val === "number") return Number.isInteger(val) ? "int" : "float";
        if (typeof val === "string") return "str";
        if (Array.isArray(val)) return `List[${val.length ? walkPy(val[0], singularizeWord(name), parent) : "Any"}]`;
        let typeName = capitalizeWord(name);
        if (models.has(typeName) && parent) typeName = capitalizeWord(parent) + typeName;
        if (models.has(typeName)) return typeName;
        const fields = Object.entries(val).map(([k, v]) => `    ${toVarName(k)}: ${walkPy(v, k, typeName)}`);
        models.set(typeName, `class ${typeName}(BaseModel):\n${fields.join("\n")}`);
        return typeName;
      };
      const rootType = walkPy(data, pyRoot);
      const header = "from typing import List, Optional, Any\nfrom pydantic import BaseModel";
      if (models.size === 0) return `${header}\n\n${pyRoot} = ${rootType}`;
      return [header, ...[...models.values()].reverse()].join("\n\n");
    }

    const interfaces = new Map();
    const walkTs = (val, name, parent = "") => {
      if (val === null || val === undefined) return "any";
      if (typeof val === "boolean") return "boolean";
      if (typeof val === "number") return "number";
      if (typeof val === "string") return "string";
      if (Array.isArray(val)) {
        if (!val.length) return "any[]";
        const types = new Set(val.map((item) => walkTs(item, singularizeWord(name), parent)));
        const joined = [...types].join(" | ");
        return types.size > 1 ? `(${joined})[]` : `${joined}[]`;
      }
      let typeName = capitalizeWord(name);
      if (interfaces.has(typeName) && parent) typeName = capitalizeWord(parent) + typeName;
      if (interfaces.has(typeName)) return typeName;
      const fields = Object.entries(val).map(([k, v]) => {
        const prop = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(k) ? k : JSON.stringify(k);
        return `  ${prop}${v === null ? "?" : ""}: ${walkTs(v, k, typeName)};`;
      });
      interfaces.set(typeName, `export interface ${typeName} {\n${fields.join("\n")}\n}`);
      return typeName;
    };
    const rootType = walkTs(data, rootName);
    if (interfaces.size === 0) return `export type ${rootName} = ${rootType};`;
    return [...interfaces.values()].reverse().join("\n\n");
  };

  const highlightPunctuation = (value) => {
    return escapeHtml(value).replace(/([{}[\],:])/g, '<span class="jd-punctuation">$1</span>');
  };

  const syntaxHighlightJSON = (json) => {
    const tokenPattern = /"(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(?:\s*:)?|\btrue\b|\bfalse\b|\bnull\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?/g;
    let highlighted = "";
    let lastIndex = 0;

    json.replace(tokenPattern, (token, offset) => {
      highlighted += highlightPunctuation(json.slice(lastIndex, offset));

      let className = "jd-number";

      if (token.startsWith("\"")) {
        className = token.endsWith(":") ? "jd-key" : "jd-string";
      } else if (token === "true" || token === "false") {
        className = "jd-boolean";
      } else if (token === "null") {
        className = "jd-null";
      }

      if (className === "jd-string") {
        let rendered = `<span class="${className}">${escapeHtml(token)}</span>`;
        try {
          const unquoted = JSON.parse(token);
          if (isHttpUrl(unquoted)) {
            rendered = `<a class="jd-link" href="${escapeHtml(unquoted)}" target="_blank" rel="noopener noreferrer">${escapeHtml(token)}</a>`;
          } else if (isJWT(unquoted)) {
            rendered += `<button type="button" class="jd-jwt-badge" data-jwt="${escapeHtml(unquoted)}" title="Decode JWT">JWT</button>`;
          }
        } catch {}
        highlighted += rendered;
      } else {
        highlighted += `<span class="${className}">${escapeHtml(token)}</span>`;
      }

      lastIndex = offset + token.length;
      return token;
    });

    return highlighted + highlightPunctuation(json.slice(lastIndex));
  };

  const renderKey = (key, isRoot) => {
    if (isRoot) {
      return "";
    }

    return `<span class="jd-label">${escapeHtml(String(key))}</span>`;
  };

  const renderLeaf = (value) => {
    if (typeof value === "string") {
      if (isHttpUrl(value)) {
        return `<span class="jd-type">string</span><a class="jd-value jd-link" href="${escapeHtml(value)}" target="_blank" rel="noopener noreferrer">${escapeHtml(JSON.stringify(value))}</a>`;
      }
      const jwtBtn = isJWT(value)
        ? `<button type="button" class="jd-jwt-badge" data-jwt="${escapeHtml(value)}" title="Decode JWT">JWT</button>`
        : "";
      return `<span class="jd-type">string</span><span class="jd-value jd-string">${escapeHtml(JSON.stringify(value))}</span>${jwtBtn}`;
    }

    if (typeof value === "number") {
      return `<span class="jd-type">number</span><span class="jd-value jd-number">${value}</span>`;
    }

    if (typeof value === "boolean") {
      return `<span class="jd-type">boolean</span><span class="jd-value jd-boolean">${value}</span>`;
    }

    return `<span class="jd-type">null</span><span class="jd-value jd-null">null</span>`;
  };

  const renderNode = (value, key, isRoot = false, depth = 0, pathSegments = []) => {
    const nodePath = buildJSONPath(pathSegments);
    const copyBtn = isRoot
      ? ""
      : `<button type="button" class="jd-copy-path" data-copy-path="${escapeHtml(nodePath)}" title="Copy path: ${escapeHtml(nodePath)}">path</button>`;

    if (value === null || typeof value !== "object") {
      return `<div class="jd-tree-row" data-path="${escapeHtml(nodePath)}">${renderKey(key, isRoot)}${isRoot ? "" : '<span class="jd-punctuation">:</span>'}${renderLeaf(value)}${copyBtn}</div>`;
    }

    const isArray = Array.isArray(value);
    const entries = isArray ? value.map((item, index) => [index, item]) : Object.entries(value);
    const type = isArray ? "array" : "object";
    const label = `${isArray ? "Array" : "Object"}(${entries.length})`;
    const children = entries
      .map(([childKey, child]) => renderNode(child, childKey, false, depth + 1, [...pathSegments, childKey]))
      .join("");
    const openAttr = depth < 2 ? " open" : "";

    return `
      <details${openAttr}>
        <summary data-path="${escapeHtml(nodePath)}">${renderKey(key, isRoot)}${isRoot ? "" : '<span class="jd-punctuation">:</span>'}<span class="jd-type jd-type-${type}">${escapeHtml(label)}</span>${copyBtn}</summary>
        ${children}
      </details>
    `;
  };

  const renderTree = (value) => {
    return `<div class="jd-tree-root">${renderNode(value, "root", true)}</div>`;
  };

  const updateActiveMenu = (buttons, activeAction) => {
    for (const button of buttons) {
      const isMode = button.dataset.action === "pretty" || button.dataset.action === "tree" || button.dataset.action === "raw";
      button.classList.toggle("is-active", isMode && button.dataset.action === activeAction);
    }
  };

  const copyText = async (text) => {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }

    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.append(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  };

  const renderJsonPage = (detectedJson, theme) => {
    const stats = countStats(detectedJson.value, detectedJson.rawText);
    const state = {
      mode: "pretty",
      theme: theme === "light" ? "light" : "dark",
      pretty: formatJSON(detectedJson.value),
      raw: detectedJson.rawText,
      value: detectedJson.value,
      filteredValue: detectedJson.value,
      searchQuery: "",
      codegenLang: "ts",
      drawerMode: null
    };
    const logoUrl = getExtensionAssetUrl("icons/logo.png");
    const logoMarkup = logoUrl
      ? `<img class="jd-menu-logo" src="${escapeHtml(logoUrl)}" alt="" aria-hidden="true">`
      : `<span class="jd-menu-logo-fallback" aria-hidden="true">{ }</span>`;
    const isLargePretty = state.pretty.length > MAX_HIGHLIGHT_CHARS;
    const statsText = `${stats.keys} keys · ${stats.size}${isLargePretty ? " · plain (large)" : ""}`;

    document.documentElement.classList.add("json-debugger-active");
    document.documentElement.dataset.jsonDebuggerTheme = state.theme;
    document.body.innerHTML = `
      <main id="${ROOT_ID}" class="jd-page">
        <header id="json-debugger-toolbar">
          <div class="jd-tb-brand">
            <span class="jd-tb-logo">{ }</span>
            <span>JSON Debugger</span>
            <span id="json-debugger-stats">${escapeHtml(statsText)}</span>
          </div>
          <div class="jd-tb-search-wrap">
            <input id="json-debugger-search" type="text" placeholder="Search keys/values or JSONPath ($.items[*].id)..." spellcheck="false" />
            <button type="button" class="jd-tb-btn" id="json-debugger-search-clear" hidden>Clear</button>
            <span id="json-debugger-search-status"></span>
          </div>
          <div class="jd-tb-actions">
            <div class="jd-tb-seg" id="json-debugger-mode-seg">
              <button type="button" class="jd-tb-btn is-active" id="json-debugger-mode-pretty" data-action="pretty">Pretty</button>
              <button type="button" class="jd-tb-btn" id="json-debugger-mode-tree" data-action="tree">Tree</button>
              <button type="button" class="jd-tb-btn" id="json-debugger-mode-raw" data-action="raw">Raw</button>
            </div>
            <div id="json-debugger-tree-controls" hidden>
              <button type="button" class="jd-tb-btn" id="json-debugger-expand-all">Expand</button>
              <button type="button" class="jd-tb-btn" id="json-debugger-collapse-all">Collapse</button>
            </div>
            <button type="button" class="jd-tb-btn" id="json-debugger-copy-btn">Copy</button>
            <button type="button" class="jd-tb-btn" id="json-debugger-download-btn">Download</button>
            <button type="button" class="jd-tb-btn" id="json-debugger-codegen-btn">Code Gen</button>
            <button type="button" class="jd-tb-btn" id="json-debugger-theme-btn" title="Toggle theme">${state.theme === "dark" ? "☾" : "☀"}</button>
          </div>
        </header>
        <section id="json-debugger-drawer" hidden>
          <div class="jd-drawer-header">
            <div class="jd-drawer-title" id="json-debugger-drawer-title">Code Generator</div>
            <div class="jd-drawer-controls">
              <div id="json-debugger-cg-langs" class="jd-tb-seg">
                <button type="button" class="jd-tb-btn is-active" id="json-debugger-lang-ts">TS</button>
                <button type="button" class="jd-tb-btn" id="json-debugger-lang-zod">Zod</button>
                <button type="button" class="jd-tb-btn" id="json-debugger-lang-go">Go</button>
                <button type="button" class="jd-tb-btn" id="json-debugger-lang-py">Python</button>
              </div>
              <button type="button" class="jd-tb-btn" id="json-debugger-drawer-copy">Copy Code</button>
              <button type="button" class="jd-tb-btn" id="json-debugger-drawer-close">✕</button>
            </div>
          </div>
          <pre id="json-debugger-drawer-code"></pre>
        </section>
        <pre class="jd-output jd-pretty" data-view="pretty"></pre>
        <div class="jd-output jd-tree" data-view="tree" hidden></div>
        <div id="json-debugger-toast" hidden></div>
        <button type="button" id="${MENU_ID}" aria-label="JSON Debugger menu" title="JSON Debugger menu">
          ${logoMarkup}
        </button>
        <div id="${MENU_PANEL_ID}" hidden>
          <button type="button" class="is-active" data-action="pretty">Pretty</button>
          <button type="button" data-action="tree">Tree</button>
          <button type="button" data-action="raw">Raw</button>
          <div class="jd-menu-divider"></div>
          <button type="button" data-action="copy">Copy</button>
        </div>
      </main>
    `;

    const rootEl = document.getElementById(ROOT_ID);
    if (rootEl) rootEl.dataset.rawJson = state.raw;

    const prettyView = document.querySelector("[data-view='pretty']");
    const treeView = document.querySelector("[data-view='tree']");
    const menuButton = document.getElementById(MENU_ID);
    const menuPanel = document.getElementById(MENU_PANEL_ID);
    const modeButtons = menuPanel ? [...menuPanel.querySelectorAll("[data-action]")] : [];
    const toolbarPrettyBtn = document.getElementById("json-debugger-mode-pretty");
    const toolbarTreeBtn = document.getElementById("json-debugger-mode-tree");
    const toolbarRawBtn = document.getElementById("json-debugger-mode-raw");
    const treeControls = document.getElementById("json-debugger-tree-controls");
    const expandAllBtn = document.getElementById("json-debugger-expand-all");
    const collapseAllBtn = document.getElementById("json-debugger-collapse-all");
    const searchInput = document.getElementById("json-debugger-search");
    const searchClearBtn = document.getElementById("json-debugger-search-clear");
    const searchStatus = document.getElementById("json-debugger-search-status");
    const copyToolbarBtn = document.getElementById("json-debugger-copy-btn");
    const downloadBtn = document.getElementById("json-debugger-download-btn");
    const codegenBtn = document.getElementById("json-debugger-codegen-btn");
    const themeBtn = document.getElementById("json-debugger-theme-btn");
    const drawer = document.getElementById("json-debugger-drawer");
    const drawerTitle = document.getElementById("json-debugger-drawer-title");
    const drawerCode = document.getElementById("json-debugger-drawer-code");
    const drawerCopyBtn = document.getElementById("json-debugger-drawer-copy");
    const drawerCloseBtn = document.getElementById("json-debugger-drawer-close");
    const cgLangs = document.getElementById("json-debugger-cg-langs");
    const langBtns = {
      ts: document.getElementById("json-debugger-lang-ts"),
      zod: document.getElementById("json-debugger-lang-zod"),
      go: document.getElementById("json-debugger-lang-go"),
      py: document.getElementById("json-debugger-lang-py")
    };
    const toastEl = document.getElementById("json-debugger-toast");
    let treeRendered = false;
    let toastTimer = null;
    let searchTimer = null;

    const showToast = (msg) => {
      if (!toastEl) return;
      toastEl.textContent = msg;
      toastEl.hidden = false;
      window.clearTimeout?.(toastTimer);
      toastTimer = window.setTimeout(() => {
        toastEl.hidden = true;
      }, 1500);
    };

    const renderPrettyContent = (prettyViewEl, formattedJson) => {
      if (formattedJson.length > MAX_HIGHLIGHT_CHARS) {
        prettyViewEl.textContent = formattedJson;
      } else {
        prettyViewEl.innerHTML = syntaxHighlightJSON(formattedJson);
      }
    };

    const renderActiveView = () => {
      const targetVal = state.filteredValue;
      const hasNoMatch = state.searchQuery && targetVal === undefined;
      if (state.mode === "raw") {
        prettyView.textContent = state.raw;
        prettyView.hidden = false;
        treeView.hidden = true;
      } else if (state.mode === "tree") {
        prettyView.hidden = true;
        treeView.hidden = false;
        if (hasNoMatch) {
          treeView.innerHTML = `<span class="jd-boolean">No matches found for "${escapeHtml(state.searchQuery)}"</span>`;
        } else {
          treeView.innerHTML = renderTree(targetVal);
          treeRendered = true;
        }
      } else {
        prettyView.hidden = false;
        treeView.hidden = true;
        if (hasNoMatch) {
          prettyView.innerHTML = `<span class="jd-boolean">No matches found for "${escapeHtml(state.searchQuery)}"</span>`;
        } else {
          const formatted = state.searchQuery ? formatJSON(targetVal) : state.pretty;
          renderPrettyContent(prettyView, formatted);
        }
      }
      if (treeControls) {
        treeControls.hidden = state.mode !== "tree";
      }
    };

    const setMode = (action) => {
      state.mode = action;
      toolbarPrettyBtn?.classList.toggle("is-active", action === "pretty");
      toolbarTreeBtn?.classList.toggle("is-active", action === "tree");
      toolbarRawBtn?.classList.toggle("is-active", action === "raw");
      updateActiveMenu(modeButtons, action);
      renderActiveView();
    };

    const renderCodegenDrawer = () => {
      if (!drawer || !drawerCode || !drawerTitle) return;
      state.drawerMode = "codegen";
      drawer.hidden = false;
      if (cgLangs) cgLangs.hidden = false;
      drawerTitle.textContent = "Code Generator";
      if (drawerCopyBtn) drawerCopyBtn.textContent = "Copy Code";
      Object.entries(langBtns).forEach(([lang, btn]) => {
        btn?.classList.toggle("is-active", lang === state.codegenLang);
      });
      const sourceData = state.filteredValue !== undefined ? state.filteredValue : state.value;
      drawerCode.textContent = generateCode(sourceData, state.codegenLang, globalThis.location?.href || "");
    };

    const renderJwtDrawer = (token) => {
      if (!drawer || !drawerCode || !drawerTitle) return;
      const decoded = decodeJWT(token);
      if (!decoded) return;
      state.drawerMode = "jwt";
      drawer.hidden = false;
      if (cgLangs) cgLangs.hidden = true;
      let expMarkup = "";
      if (typeof decoded.payload?.exp === "number") {
        const expDate = new Date(decoded.payload.exp * 1000);
        const expired = expDate.getTime() < Date.now();
        expMarkup = ` <span class="${expired ? "jd-jwt-exp-expired" : "jd-jwt-exp-valid"}">${expired ? "Expired" : "Active"} (${escapeHtml(expDate.toLocaleDateString())})</span>`;
      }
      drawerTitle.innerHTML = `JWT Decoded${expMarkup}`;
      if (drawerCopyBtn) drawerCopyBtn.textContent = "Copy Payload";
      drawerCode.dataset.payloadJson = formatJSON(decoded.payload);
      drawerCode.innerHTML = syntaxHighlightJSON(formatJSON({ header: decoded.header, payload: decoded.payload }));
    };

    renderPrettyContent(prettyView, state.pretty);

    menuButton.addEventListener("click", (event) => {
      event?.stopPropagation?.();
      menuPanel.hidden = !menuPanel.hidden;
    });

    if (typeof document.addEventListener === "function") {
      document.addEventListener("click", (event) => {
        if (menuPanel.hidden) return;
        const target = event?.target;
        if (target === menuButton || menuButton.contains?.(target) || menuPanel.contains?.(target)) {
          return;
        }
        menuPanel.hidden = true;
      });

      document.addEventListener("keydown", (event) => {
        if (event?.key === "Escape") {
          if (!menuPanel.hidden) menuPanel.hidden = true;
          if (drawer && !drawer.hidden) drawer.hidden = true;
        }
      });
    }

    toolbarPrettyBtn?.addEventListener("click", () => setMode("pretty"));
    toolbarTreeBtn?.addEventListener("click", () => setMode("tree"));
    toolbarRawBtn?.addEventListener("click", () => setMode("raw"));

    expandAllBtn?.addEventListener("click", () => {
      treeView.querySelectorAll?.("details")?.forEach((d) => { d.open = true; });
    });

    collapseAllBtn?.addEventListener("click", () => {
      const detailsList = treeView.querySelectorAll?.("details");
      if (!detailsList) return;
      detailsList.forEach((d, idx) => { d.open = idx === 0; });
    });

    copyToolbarBtn?.addEventListener("click", async () => {
      const textToCopy = state.mode === "raw"
        ? state.raw
        : (state.searchQuery && state.filteredValue !== undefined ? formatJSON(state.filteredValue) : state.pretty);
      await copyText(textToCopy);
      showToast("Copied JSON");
    });

    downloadBtn?.addEventListener("click", () => {
      if (typeof Blob === "undefined" || typeof URL === "undefined" || !URL.createObjectURL) return;
      const content = state.mode === "raw" ? state.raw : state.pretty;
      const blob = new Blob([content], { type: "application/json" });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const seg = (globalThis.location?.pathname || "").split("/").filter(Boolean).pop() || "data";
      a.href = blobUrl;
      a.download = seg.endsWith(".json") ? seg : `${seg}.json`;
      document.body.append(a);
      a.click?.();
      a.remove?.();
      URL.revokeObjectURL?.(blobUrl);
      showToast(`Downloaded ${a.download}`);
    });

    codegenBtn?.addEventListener("click", () => {
      if (drawer && !drawer.hidden && state.drawerMode === "codegen") {
        drawer.hidden = true;
      } else {
        renderCodegenDrawer();
      }
    });

    themeBtn?.addEventListener("click", () => {
      state.theme = state.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.jsonDebuggerTheme = state.theme;
      themeBtn.textContent = state.theme === "dark" ? "☾" : "☀";
      saveThemePreference(state.theme);
    });

    Object.entries(langBtns).forEach(([lang, btn]) => {
      btn?.addEventListener("click", () => {
        state.codegenLang = lang;
        renderCodegenDrawer();
      });
    });

    drawerCopyBtn?.addEventListener("click", async () => {
      if (!drawerCode) return;
      const payload = state.drawerMode === "jwt" ? (drawerCode.dataset.payloadJson || drawerCode.textContent) : drawerCode.textContent;
      await copyText(payload);
      showToast(state.drawerMode === "jwt" ? "Copied JWT payload" : "Copied code");
    });

    drawerCloseBtn?.addEventListener("click", () => {
      if (drawer) drawer.hidden = true;
    });

    const runSearch = () => {
      const q = searchInput ? searchInput.value.trim() : "";
      state.searchQuery = q;
      if (searchClearBtn) searchClearBtn.hidden = !q;

      if (!q) {
        state.filteredValue = state.value;
        if (searchStatus) searchStatus.textContent = "";
        renderActiveView();
        return;
      }

      if (q.startsWith("$")) {
        state.filteredValue = evaluateJSONPath(state.value, q);
      } else {
        state.filteredValue = filterByText(state.value, q);
      }

      if (searchStatus) {
        searchStatus.textContent = state.filteredValue === undefined ? "No matches" : "Filtered";
      }
      if (state.mode === "raw") state.mode = "pretty";
      setMode(state.mode);
      if (drawer && !drawer.hidden && state.drawerMode === "codegen") {
        renderCodegenDrawer();
      }
    };

    searchInput?.addEventListener("input", () => {
      window.clearTimeout?.(searchTimer);
      searchTimer = window.setTimeout(runSearch, 150);
    });

    searchClearBtn?.addEventListener("click", () => {
      if (searchInput) searchInput.value = "";
      runSearch();
    });

    rootEl?.addEventListener?.("click", async (event) => {
      const copyPathBtn = event?.target?.closest?.(".jd-copy-path");
      if (copyPathBtn) {
        event.preventDefault();
        event.stopPropagation();
        const path = copyPathBtn.dataset.copyPath;
        if (path) {
          await copyText(path);
          showToast(`Copied ${path}`);
        }
        return;
      }

      const jwtBtn = event?.target?.closest?.(".jd-jwt-badge");
      if (jwtBtn) {
        event.preventDefault();
        event.stopPropagation();
        const token = jwtBtn.dataset.jwt;
        if (token) renderJwtDrawer(token);
      }
    });

    menuPanel.addEventListener("click", async (event) => {
      const action = event.target?.dataset?.action;

      if (!action) {
        return;
      }

      if (action === "copy") {
        await copyText(state.mode === "raw" ? state.raw : state.pretty);
        event.target.textContent = "Copied";
        window.setTimeout(() => {
          event.target.textContent = "Copy";
        }, 1200);
        return;
      }

      setMode(action);
      menuPanel.hidden = true;
    });
  };

  // --- Run ---
  if (document.getElementById(ROOT_ID)) {
    return;
  }

  const detected = detectJsonPage(document);

  if (!detected.ok) {
    return;
  }

  loadThemePreference((theme) => {
    injectStyles();
    renderJsonPage(detected, theme);
  });
  } catch (e) {
    // Silently suppress top-level context invalidation or execution errors
  }
})();
