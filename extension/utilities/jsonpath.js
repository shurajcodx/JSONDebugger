/**
 * JSON Debugger JSONPath & Query Utility
 */

/**
 * Parse dot/bracket JSONPath query into typed traversal segments
 * Supports: $, $.a.b[0].c, $[0], $.users[*].name, $.obj.*, a.b["c.d"]
 */
const parseJSONPathSegments = (queryStr) => {
  let path = queryStr.trim();
  if (path === "$") return [];
  if (path.startsWith("$.")) {
    path = path.slice(2);
  } else if (path.startsWith("$[")) {
    path = path.slice(1);
  } else if (path.startsWith("$")) {
    path = path.slice(1);
  }

  const segments = [];
  const tokenRegex = /\[(\*|\d+|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\]|\.?([^.\[\]]+)/g;
  let match;

  while ((match = tokenRegex.exec(path)) !== null) {
    if (match[1] !== undefined) {
      const inner = match[1];
      if (inner === "*") {
        segments.push({ type: "wildcard" });
      } else if (/^\d+$/.test(inner)) {
        segments.push({ type: "index", key: Number(inner) });
      } else {
        const unquoted = inner.slice(1, -1).replace(/\\(["'\\])/g, "$1");
        segments.push({ type: "prop", key: unquoted });
      }
    } else if (match[2] !== undefined) {
      const prop = match[2];
      if (prop === "*") {
        segments.push({ type: "wildcard" });
      } else {
        segments.push({ type: "prop", key: prop });
      }
    }
  }

  return segments;
};

/**
 * Evaluate dot/bracket/wildcard JSONPath against an object or array
 */
const evaluateJSONPath = (data, queryStr) => {
  if (!queryStr || !queryStr.trim()) return data;

  const trimmed = queryStr.trim();
  if (trimmed === "$") return data;

  const segments = parseJSONPathSegments(trimmed);
  if (segments.length === 0) return undefined;

  const hasWildcard = segments.some((seg) => seg.type === "wildcard");

  const traverse = (curr, idx) => {
    if (idx === segments.length) return [curr];
    if (curr === null || curr === undefined || typeof curr !== "object") return [];

    const seg = segments[idx];
    if (seg.type === "wildcard") {
      const children = Array.isArray(curr) ? curr : Object.values(curr);
      const out = [];
      for (const child of children) {
        out.push(...traverse(child, idx + 1));
      }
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

/**
 * Construct dot/bracket notation JSON path from a key sequence
 */
const buildJSONPath = (segments) => {
  if (!segments || segments.length === 0) return "$";

  let result = "$";
  for (const seg of segments) {
    if (typeof seg === "number" || /^\d+$/.test(seg)) {
      result += `[${seg}]`;
    } else if (/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(seg)) {
      result += `.${seg}`;
    } else {
      result += `["${seg.replace(/"/g, '\\"')}"]`;
    }
  }
  return result;
};

export {
  evaluateJSONPath,
  buildJSONPath
};
