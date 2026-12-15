// background.js - Background service worker for managing JSONDebugger background network requests

const MAX_STORED_REQUESTS = 15;
const MAX_TRACKED_DOMAINS = 10;
const MAX_STORED_PAYLOAD_CHARS = 256 * 1024;
const TRACKED_DOMAINS_KEY = "trackedJsonDomains";
const CAPTURE_ENABLED_KEY = "jsonDebuggerCaptureEnabled";
const UNINSTALL_FEEDBACK_URL = "https://docs.google.com/forms/d/e/1FAIpQLSeptij_MzKS8HR4KtcY7xGre2tK3DSRDmJ86pZsxw6XGVzmAQ/viewform?usp=publish-editor";

let captureEnabled = true;
let capturePrefLoaded = false;

function getCaptureStorage() {
  return globalThis.chrome?.storage?.session || globalThis.chrome?.storage?.local;
}

async function loadCapturePreference() {
  if (!globalThis.chrome?.storage?.local) {
    capturePrefLoaded = true;
    return captureEnabled;
  }
  try {
    const res = await chrome.storage.local.get([CAPTURE_ENABLED_KEY]);
    captureEnabled = res?.[CAPTURE_ENABLED_KEY] !== false;
  } catch {
    captureEnabled = true;
  }
  capturePrefLoaded = true;
  return captureEnabled;
}

async function clearCaptureStorage() {
  const captureStorage = getCaptureStorage();
  if (!captureStorage) return;
  try {
    const items = await captureStorage.get(null);
    if (!items) return;
    const keysToRemove = Object.keys(items).filter(
      (key) => key.startsWith("recentTabJson_") || key.startsWith("domainJson_") || key === TRACKED_DOMAINS_KEY
    );
    if (keysToRemove.length > 0) {
      await captureStorage.remove(keysToRemove);
    }
  } catch {}
}

loadCapturePreference();

if (globalThis.chrome?.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && Object.hasOwn(changes, CAPTURE_ENABLED_KEY)) {
      captureEnabled = changes[CAPTURE_ENABLED_KEY].newValue !== false;
      capturePrefLoaded = true;
      if (!captureEnabled) {
        clearCaptureStorage();
      }
    }
  });
}

if (globalThis.chrome?.runtime?.setUninstallURL) {
  try {
    chrome.runtime.setUninstallURL(UNINSTALL_FEEDBACK_URL);
  } catch (err) {
    // Silently ignore URL setting errors
  }
}

const CONTEXT_MENU_ID = "jsonDebuggerInspectSelection";

if (globalThis.chrome?.runtime?.onInstalled) {
  chrome.runtime.onInstalled.addListener((details) => {
    if (details.reason === "install") {
      try {
        chrome.tabs.create({
          url: chrome.runtime.getURL("pages/welcome.html")
        });
      } catch (err) {
        // Silently ignore tab creation errors
      }
    }

    // Register Context Menu for text selections
    if (globalThis.chrome?.contextMenus) {
      chrome.contextMenus.removeAll(() => {
        chrome.contextMenus.create({
          id: CONTEXT_MENU_ID,
          title: "Inspect in JSON Debugger",
          contexts: ["selection"]
        }, () => {
          if (chrome.runtime.lastError) {
            // Ignore duplicate menu errors
          }
        });
      });
    }

    // Clean up legacy captured request keys from chrome.storage.local
    if (globalThis.chrome?.storage?.local) {
      try {
        chrome.storage.local.get(null, (items) => {
          if (chrome.runtime?.lastError || !items) return;
          const legacyKeys = Object.keys(items).filter(
            (key) => key.startsWith("recentTabJson_") || key.startsWith("domainJson_")
          );
          if (legacyKeys.length > 0) {
            chrome.storage.local.remove(legacyKeys);
          }
        });
      } catch {}
    }
  });
}

// Handle Context Menu clicks
if (globalThis.chrome?.contextMenus?.onClicked) {
  chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    if (info.menuItemId === CONTEXT_MENU_ID && info.selectionText) {
      try {
        await chrome.storage.local.set({ jsonDebuggerPendingInspect: info.selectionText });

        if (tab?.windowId && globalThis.chrome?.sidePanel?.open) {
          try {
            await chrome.sidePanel.open({ windowId: tab.windowId });
            return;
          } catch {
            // Fallback to opening popup in tab
          }
        }

        chrome.tabs.create({
          url: chrome.runtime.getURL("popup/popup.html")
        });
      } catch {
        // Silently ignore navigation errors
      }
    }
  });
}

function generateKey(reqData) {
  const snippet = typeof reqData.rawText === "string"
    ? reqData.rawText.slice(0, 100)
    : JSON.stringify(reqData.data || {}).slice(0, 100);
  return `${reqData.method || "GET"}-${reqData.url}-${snippet}`;
}

async function handleCapturedRequest(sender, reqData) {
  if (!capturePrefLoaded) {
    await loadCapturePreference();
  }
  if (!captureEnabled) return;
  if (!reqData || !reqData.url) return;
  if (reqData.url.startsWith("chrome-extension://") || reqData.url.startsWith("data:")) return;

  const rawText = typeof reqData.rawText === "string"
    ? reqData.rawText
    : JSON.stringify(reqData.data || {});
  if (!rawText || rawText.length > MAX_STORED_PAYLOAD_CHARS) return;

  const captureStorage = getCaptureStorage();
  if (!captureStorage) return;

  const tabId = sender.tab?.id;
  let hostname = "";
  try {
    hostname = new URL(reqData.url).hostname;
  } catch {
    return;
  }

  const key = reqData._key || generateKey(reqData);
  const compactEntry = {
    _key: key,
    url: reqData.url,
    method: reqData.method || "GET",
    status: Number(reqData.status || 200),
    time: reqData.time || new Date().toLocaleTimeString(),
    rawText
  };

  const storageKeys = [];
  if (tabId) {
    storageKeys.push(`recentTabJson_${tabId}`);
  }
  if (hostname) {
    storageKeys.push(`domainJson_${hostname}`);
  }

  if (storageKeys.length === 0) return;

  try {
    const keysToFetch = hostname ? [...storageKeys, TRACKED_DOMAINS_KEY] : storageKeys;
    const currentStorage = await captureStorage.get(keysToFetch);

    const updateObj = {};
    for (const sKey of storageKeys) {
      const existingList = Array.isArray(currentStorage[sKey]) ? currentStorage[sKey] : [];
      if (!existingList.some(r => r._key === key)) {
        const updatedList = [...existingList, compactEntry].slice(-MAX_STORED_REQUESTS);
        updateObj[sKey] = updatedList;
      }
    }

    const keysToRemove = [];
    if (hostname) {
      const prevDomains = Array.isArray(currentStorage[TRACKED_DOMAINS_KEY])
        ? currentStorage[TRACKED_DOMAINS_KEY]
        : [];
      const nextDomains = [...prevDomains.filter(d => d !== hostname), hostname];
      while (nextDomains.length > MAX_TRACKED_DOMAINS) {
        const evictedHost = nextDomains.shift();
        if (evictedHost) {
          keysToRemove.push(`domainJson_${evictedHost}`);
        }
      }
      updateObj[TRACKED_DOMAINS_KEY] = nextDomains;
    }

    if (Object.keys(updateObj).length > 0) {
      await captureStorage.set(updateObj);
    }
    if (keysToRemove.length > 0) {
      await captureStorage.remove(keysToRemove);
    }
  } catch (err) {
    // Silently ignore storage errors
  }
}

if (globalThis.chrome?.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "CAPTURED_JSON_REQUEST" && message.data) {
      handleCapturedRequest(sender, message.data);
    }
  });
}

if (globalThis.chrome?.tabs?.onUpdated) {
  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.url) {
      try {
        getCaptureStorage()?.remove(`recentTabJson_${tabId}`);
      } catch {}
    }
  });
}

if (globalThis.chrome?.tabs?.onRemoved) {
  chrome.tabs.onRemoved.addListener((tabId) => {
    try {
      getCaptureStorage()?.remove(`recentTabJson_${tabId}`);
    } catch { }
  });
}
