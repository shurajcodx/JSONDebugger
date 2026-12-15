import { syntaxHighlightJSON, formatJSON } from "../utilities/formatter.js";
import { parseInput } from "../utilities/parser.js";
import { generateTypeScript, generateZod, generateGo, generatePython } from "../utilities/generator.js";
import { getReviewUrl, getFeedbackUrl, openUrlInNewTab } from "../utilities/feedback.js";

const reqList = document.getElementById("reqList");
const dtOutput = document.getElementById("dtOutput");
const dtCopyBtn = document.getElementById("dtCopyBtn");

const dtSearchInput = document.getElementById("dtSearchInput");
const dtStatusSelect = document.getElementById("dtStatusSelect");
const dtClearBtn = document.getElementById("dtClearBtn");
const dtRateBtn = document.getElementById("dtRateBtn");

const dtCgOutput = document.getElementById("dtCgOutput");
const dtGenTS = document.getElementById("dtGenTS");
const dtGenZod = document.getElementById("dtGenZod");
const dtGenGo = document.getElementById("dtGenGo");
const dtGenPy = document.getElementById("dtGenPy");
const dtCgCopyBtn = document.getElementById("dtCgCopyBtn");

const dtExportOutput = document.getElementById("dtExportOutput");
const dtExportCurl = document.getElementById("dtExportCurl");
const dtExportFetch = document.getElementById("dtExportFetch");
const dtExportAxios = document.getElementById("dtExportAxios");
const dtExportCopyBtn = document.getElementById("dtExportCopyBtn");

const dtReqHeaders = document.getElementById("dtReqHeaders");
const dtResHeaders = document.getElementById("dtResHeaders");

const THEME_STORAGE_KEY = "jsonDebuggerTheme";
let allRequests = [];
let selectedRequest = null;
let currentCgLang = "ts";
let currentExportType = "curl";
let harFallbackSeq = 0;

function applyPanelTheme(theme) {
  document.documentElement.dataset.theme = theme === "light" ? "light" : "dark";
}

function initPanelTheme() {
  const defaultTheme = globalThis.chrome?.devtools?.panels?.themeName === "default" ? "light" : "dark";
  if (globalThis.chrome?.storage?.local) {
    try {
      chrome.storage.local.get([THEME_STORAGE_KEY], (res) => {
        if (chrome.runtime?.lastError) {
          applyPanelTheme(defaultTheme);
          return;
        }
        applyPanelTheme(res?.[THEME_STORAGE_KEY] || defaultTheme);
      });
    } catch {
      applyPanelTheme(defaultTheme);
    }
  } else {
    applyPanelTheme(defaultTheme);
  }

  if (globalThis.chrome?.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes[THEME_STORAGE_KEY]?.newValue) {
        applyPanelTheme(changes[THEME_STORAGE_KEY].newValue);
      }
    });
  }
}

initPanelTheme();

function isSameRequest(a, b) {
  if (!a || !b) return false;
  if (a.id !== undefined && b.id !== undefined) {
    return a.id === b.id;
  }
  if (a._key && b._key) {
    return a._key === b._key && a.time === b.time;
  }
  return a.url === b.url && a.method === b.method && a.time === b.time;
}

// Window callbacks exported for devtools.js background capture
window.initCapturedRequests = (requests) => {
  if (Array.isArray(requests)) {
    requests.forEach(r => {
      if (!allRequests.some(existing => isSameRequest(existing, r))) {
        allRequests.push(r);
      }
    });
    renderRequestList();
  }
};

window.addCapturedRequest = (req) => {
  if (req && !allRequests.some(existing => isSameRequest(existing, req))) {
    allRequests.push(req);
    renderRequestList();
  }
};

// Filter and render list
function renderRequestList() {
  const query = dtSearchInput ? dtSearchInput.value.toLowerCase().trim() : "";
  const statusFilter = dtStatusSelect ? dtStatusSelect.value : "all";

  const filtered = allRequests.filter(item => {
    // Status filter
    if (statusFilter === "2xx" && (item.status < 200 || item.status >= 300)) return false;
    if (statusFilter === "error" && item.status < 400) return false;

    // Search query filter
    if (query) {
      const matchUrl = item.url.toLowerCase().includes(query);
      const matchData = JSON.stringify(item.data).toLowerCase().includes(query);
      if (!matchUrl && !matchData) return false;
    }

    return true;
  });

  if (filtered.length === 0) {
    reqList.innerHTML = `<div style="color:var(--color-text-tertiary);font-size:11px;padding:8px;">No matching network JSON requests.</div>`;
    return;
  }

  reqList.innerHTML = "";
  filtered.slice().reverse().forEach(itemData => {
    const item = document.createElement("div");
    item.className = "req-item";
    if (isSameRequest(selectedRequest, itemData)) {
      item.classList.add("active");
    }

    let path = itemData.url;
    try {
      const urlObj = new URL(itemData.url);
      path = urlObj.pathname + urlObj.search;
    } catch {}

    const shortPath = path.length > 32 ? path.substring(0, 32) + "…" : path;
    const statusColor = itemData.status >= 200 && itemData.status < 300 ? "var(--color-success)" : "var(--color-danger)";

    item.innerHTML = `
      <div style="display:flex;gap:6px;align-items:center;overflow:hidden;">
        <span style="font-weight:bold;color:var(--color-accent);font-size:10px;">${escapeHtml(itemData.method)}</span>
        <span style="color:${statusColor};font-weight:bold;font-size:10px;">${itemData.status}</span>
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(shortPath)}</span>
      </div>
      <span style="opacity:0.5;font-size:10px;flex-shrink:0;">${itemData.time}</span>
    `;

    item.onclick = () => {
      document.querySelectorAll(".req-item").forEach(el => el.classList.remove("active"));
      item.classList.add("active");
      selectRequestItem(itemData);
    };

    reqList.appendChild(item);
  });

  if (!selectedRequest && filtered.length > 0) {
    selectRequestItem(filtered[filtered.length - 1]);
  }
}

function selectRequestItem(itemData) {
  selectedRequest = itemData;

  // Render Response Payload
  const formatted = formatJSON(itemData.data);
  dtOutput.innerHTML = syntaxHighlightJSON(formatted);

  // Update Code Gen
  updateCodeGenOutput();

  // Update Export Snippet
  updateExportOutput();

  // Update Headers
  updateHeadersTables();
}

function updateCodeGenOutput() {
  if (!selectedRequest?.data) {
    dtCgOutput.textContent = "Select a request to generate code.";
    return;
  }
  const val = selectedRequest.data;
  const url = selectedRequest.url;
  let code = "";
  if (currentCgLang === "ts") code = generateTypeScript(val, "Response", url);
  else if (currentCgLang === "zod") code = generateZod(val, "responseSchema", url);
  else if (currentCgLang === "go") code = generateGo(val, "Response", url);
  else if (currentCgLang === "py") code = generatePython(val, "ResponseModel", url);
  dtCgOutput.textContent = code;
}

function getSafeHeaders(headers) {
  if (!Array.isArray(headers)) return [];
  return headers.filter(
    h => h?.name && !/^(sec-|user-agent|accept-encoding|cookie|host|content-length|:)/i.test(h.name)
  );
}

function escapeDoubleQuotes(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function updateExportOutput() {
  if (!selectedRequest) {
    dtExportOutput.textContent = "Select a request to export snippet.";
    return;
  }
  const item = selectedRequest;
  const safeHeaders = getSafeHeaders(item.headers);
  const bodyText = item.postData?.text || "";
  let code = "";

  if (currentExportType === "curl") {
    code = `curl -X ${item.method} "${escapeDoubleQuotes(item.url)}"`;
    safeHeaders.forEach(h => {
      code += ` \\\n  -H "${escapeDoubleQuotes(h.name)}: ${escapeDoubleQuotes(h.value)}"`;
    });
    if (bodyText) {
      code += ` \\\n  -d "${escapeDoubleQuotes(bodyText)}"`;
    }
  } else if (currentExportType === "fetch") {
    const opts = { method: item.method };
    if (safeHeaders.length > 0) {
      opts.headers = Object.fromEntries(safeHeaders.map(h => [h.name, h.value]));
    }
    if (bodyText) {
      opts.body = bodyText;
    }
    code = `fetch(${JSON.stringify(item.url)}, ${JSON.stringify(opts, null, 2)});`;
  } else if (currentExportType === "axios") {
    const cfg = {
      method: item.method.toLowerCase(),
      url: item.url
    };
    if (safeHeaders.length > 0) {
      cfg.headers = Object.fromEntries(safeHeaders.map(h => [h.name, h.value]));
    }
    if (bodyText) {
      try {
        cfg.data = JSON.parse(bodyText);
      } catch {
        cfg.data = bodyText;
      }
    }
    code = `axios.request(${JSON.stringify(cfg, null, 2)});`;
  }
  dtExportOutput.textContent = code;
}

function updateHeadersTables() {
  if (!selectedRequest) return;
  const reqH = selectedRequest.headers || [];
  const resH = selectedRequest.responseHeaders || [];

  dtReqHeaders.innerHTML = reqH.length > 0
    ? reqH.map(h => `<tr><td class="h-key">${escapeHtml(h.name)}</td><td>${escapeHtml(h.value)}</td></tr>`).join("")
    : `<tr><td style="color:var(--color-text-tertiary);">No request headers captured.</td></tr>`;

  dtResHeaders.innerHTML = resH.length > 0
    ? resH.map(h => `<tr><td class="h-key">${escapeHtml(h.name)}</td><td>${escapeHtml(h.value)}</td></tr>`).join("")
    : `<tr><td style="color:var(--color-text-tertiary);">No response headers captured.</td></tr>`;
}

// Sub-tab Navigation
document.querySelectorAll(".details-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".details-tab").forEach(t => t.classList.remove("active"));
    document.querySelectorAll(".dtab-panel").forEach(p => { p.classList.remove("active"); p.hidden = true; });

    tab.classList.add("active");
    const panel = document.getElementById("dsub-" + tab.dataset.dtab);
    if (panel) {
      panel.classList.add("active");
      panel.hidden = false;
    }
  });
});

// Event Listeners for Filters
dtSearchInput.addEventListener("input", renderRequestList);
dtStatusSelect.addEventListener("change", renderRequestList);
dtClearBtn.onclick = () => {
  allRequests = [];
  selectedRequest = null;
  if (window.parent && window.parent.capturedJsonRequests) {
    window.parent.capturedJsonRequests = [];
  }
  dtOutput.textContent = "Select a request above to inspect payload.";
  dtCgOutput.textContent = "Select a request to generate code.";
  dtExportOutput.textContent = "Select a request to export snippet.";
  dtReqHeaders.innerHTML = "";
  dtResHeaders.innerHTML = "";
  renderRequestList();
};

// Code Gen Language Buttons
const dtCgBtns = [dtGenTS, dtGenZod, dtGenGo, dtGenPy];
function setCgActive(btn) {
  dtCgBtns.forEach(b => b?.classList.remove("primary"));
  btn?.classList.add("primary");
}
dtGenTS.onclick = () => { currentCgLang = "ts"; setCgActive(dtGenTS); updateCodeGenOutput(); };
dtGenZod.onclick = () => { currentCgLang = "zod"; setCgActive(dtGenZod); updateCodeGenOutput(); };
dtGenGo.onclick = () => { currentCgLang = "go"; setCgActive(dtGenGo); updateCodeGenOutput(); };
dtGenPy.onclick = () => { currentCgLang = "py"; setCgActive(dtGenPy); updateCodeGenOutput(); };

// Export Snippet Buttons
const dtExpBtns = [dtExportCurl, dtExportFetch, dtExportAxios];
function setExpActive(btn) {
  dtExpBtns.forEach(b => b?.classList.remove("primary"));
  btn?.classList.add("primary");
}
dtExportCurl.onclick = () => { currentExportType = "curl"; setExpActive(dtExportCurl); updateExportOutput(); };
dtExportFetch.onclick = () => { currentExportType = "fetch"; setExpActive(dtExportFetch); updateExportOutput(); };
dtExportAxios.onclick = () => { currentExportType = "axios"; setExpActive(dtExportAxios); updateExportOutput(); };

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fallback for DevTools panel focus restrictions
    }
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

function flashCopied(btn) {
  if (!btn) return;
  const old = btn.dataset.origLabel || btn.textContent;
  btn.dataset.origLabel = old;
  btn.textContent = "Copied!";
  setTimeout(() => {
    btn.textContent = old;
  }, 1500);
}

dtCopyBtn.onclick = async () => {
  if (selectedRequest?.data) {
    await copyText(JSON.stringify(selectedRequest.data, null, 2));
    flashCopied(dtCopyBtn);
  }
};

if (dtCgCopyBtn) {
  dtCgCopyBtn.onclick = async () => {
    if (selectedRequest?.data && dtCgOutput?.textContent) {
      await copyText(dtCgOutput.textContent);
      flashCopied(dtCgCopyBtn);
    }
  };
}

if (dtExportCopyBtn) {
  dtExportCopyBtn.onclick = async () => {
    if (selectedRequest && dtExportOutput?.textContent) {
      await copyText(dtExportOutput.textContent);
      flashCopied(dtExportCopyBtn);
    }
  };
}

if (dtRateBtn) {
  dtRateBtn.onclick = () => openUrlInNewTab(getReviewUrl());
}

function escapeHtml(val) {
  return String(val).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

// Initial direct check of background captured requests
if (globalThis.chrome && chrome.devtools && chrome.devtools.network) {
  chrome.devtools.network.getHAR((harLog) => {
    if (harLog && harLog.entries) {
      window.initCapturedRequests(harLog.entries.map(e => ({
        id: `har-${++harFallbackSeq}`,
        url: e.request.url,
        method: e.request.method,
        status: e.response?.status,
        time: new Date().toLocaleTimeString(),
        headers: e.request.headers,
        responseHeaders: e.response?.headers,
        postData: e.request.postData || null,
        data: tryParseData(e)
      })).filter(e => e.data));
    }
  });
}

function tryParseData(entry) {
  if (!entry || !entry.response || !entry.response.content) return null;
  const text = entry.response.content.text;
  if (!text) return null;
  const parseResult = parseInput(text);
  return parseResult.ok && typeof parseResult.value === "object" ? parseResult.value : null;
}
