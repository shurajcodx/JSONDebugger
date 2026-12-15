import assert from "node:assert";
import { test } from "node:test";
import { generateTypeScript, generateZod, generateGo, generatePython, inferRootName } from "../extension/utilities/generator.js";
import { evaluateJSONPath, buildJSONPath } from "../extension/utilities/jsonpath.js";
import { isJWT, decodeJWT, isBase64, decodeBase64 } from "../extension/utilities/decoder.js";
import { diffJSON, renderDiffHTML } from "../extension/utilities/differ.js";
import { getReviewUrl, getFeedbackUrl, shouldShowReviewPrompt } from "../extension/utilities/feedback.js";

test("Smart URL & Type Naming Generator Utility", () => {
  assert.strictEqual(inferRootName("https://jsonplaceholder.typicode.com/users/1"), "User");
  assert.strictEqual(inferRootName("https://api.github.com/repos"), "Repo");

  const sample = {
    name: "John Doe",
    address: { street: "123 Main St", city: "NYC" },
    posts: [{ title: "First Post" }]
  };

  const ts = generateTypeScript(sample, "User", "https://jsonplaceholder.typicode.com/users/1");
  assert.match(ts, /export interface Address/);
  assert.match(ts, /export interface Post/);
  assert.match(ts, /export interface User/);

  const zod = generateZod(sample, "userSchema", "https://jsonplaceholder.typicode.com/users/1");
  assert.match(zod, /export const userSchema/);

  const py = generatePython(sample, "UserModel", "https://jsonplaceholder.typicode.com/users/1");
  const importIdx = py.indexOf("from pydantic import BaseModel");
  const classIdx = py.indexOf("class UserModel(BaseModel):");
  assert.ok(importIdx !== -1 && classIdx !== -1 && importIdx < classIdx, "Python imports must appear before classes");

  const rootArr = [1, 2, 3];
  assert.strictEqual(generateTypeScript(rootArr, "Numbers"), "export type Numbers = number[];");
  assert.strictEqual(generateGo(rootArr, "Numbers"), "type Numbers []int");
  assert.match(generatePython(rootArr, "Numbers"), /from pydantic import BaseModel[\s\S]*Numbers = List\[int\]/);
});

test("JSONPath Evaluator Utility", () => {
  const sample = { store: { books: [{ title: "Book A" }, { title: "Book B" }] } };

  assert.strictEqual(evaluateJSONPath(sample, "$.store.books[0].title"), "Book A");
  assert.strictEqual(evaluateJSONPath(sample, "store.books[1].title"), "Book B");
  assert.deepStrictEqual(evaluateJSONPath(sample, "$.store.books[*].title"), ["Book A", "Book B"]);
  assert.deepStrictEqual(evaluateJSONPath([{ title: "First" }, { title: "Second" }], "$[0]"), { title: "First" });
  assert.strictEqual(evaluateJSONPath([{ title: "First" }, { title: "Second" }], "$[0].title"), "First");
  assert.strictEqual(buildJSONPath(["store", "books", 0, "title"]), "$.store.books[0].title");
});

test("JWT & Base64 Decoder Utility", () => {
  const mockJwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";
  assert.strictEqual(isJWT(mockJwt), true);

  const decoded = decodeJWT(mockJwt);
  assert.strictEqual(decoded.payload.name, "John Doe");

  const b64 = btoa('{"foo":"bar"}');
  assert.strictEqual(isBase64(b64), true);
  assert.deepStrictEqual(decodeBase64(b64), { foo: "bar" });
});

test("Side-by-Side Visual Diff Utility", () => {
  const obj1 = { name: "Alice", age: 30 };
  const obj2 = { name: "Alice", age: 31, city: "NYC" };

  const diffs = diffJSON(obj1, obj2);
  const { leftHTML, rightHTML } = renderDiffHTML(diffs);

  assert.match(rightHTML, /NYC/);
  assert.match(leftHTML, /diff-modified/);

  const changesOnlyHTML = renderDiffHTML(diffs, { onlyChanges: true });
  assert.strictEqual(changesOnlyHTML.leftHTML.includes("diff-unchanged"), false);
  assert.strictEqual(changesOnlyHTML.rightHTML.includes("diff-unchanged"), false);

  const typeMismatch = diffJSON([1, 2], { "0": 1, "1": 2 });
  assert.strictEqual(typeMismatch.length, 1);
  assert.strictEqual(typeMismatch[0].status, "modified");
});

test("Feedback & Rating Review Milestone Utility", () => {
  assert.match(getReviewUrl("kdkpefhcmjklhbfhbbogehnbcdlgmbii"), /chromewebstore\.google\.com\/detail\/kdkpefhcmjklhbfhbbogehnbcdlgmbii\/reviews/);
  assert.match(getFeedbackUrl("kdkpefhcmjklhbfhbbogehnbcdlgmbii"), /chromewebstore\.google\.com\/detail\/kdkpefhcmjklhbfhbbogehnbcdlgmbii\/support/);
  assert.strictEqual(getReviewUrl(""), "https://chromewebstore.google.com");

  // Less than 5 usages -> do not show prompt
  assert.strictEqual(shouldShowReviewPrompt({ count: 4, state: "unprompted", dismissTime: 0 }), false);

  // 5 or more usages and unprompted -> show prompt
  assert.strictEqual(shouldShowReviewPrompt({ count: 5, state: "unprompted", dismissTime: 0 }), true);
  assert.strictEqual(shouldShowReviewPrompt({ count: 12, state: "unprompted", dismissTime: 0 }), true);

  // Already rated -> never show prompt again
  assert.strictEqual(shouldShowReviewPrompt({ count: 20, state: "rated", dismissTime: 0 }), false);

  // Dismissed recently (within 14 days) -> do not show prompt
  const recentDismiss = Date.now() - (2 * 24 * 60 * 60 * 1000);
  assert.strictEqual(shouldShowReviewPrompt({ count: 10, state: "dismissed", dismissTime: recentDismiss }), false);

  // Dismissed long ago (after 14 days) -> show prompt again
  const oldDismiss = Date.now() - (15 * 24 * 60 * 60 * 1000);
  assert.strictEqual(shouldShowReviewPrompt({ count: 15, state: "dismissed", dismissTime: oldDismiss }), true);
});

console.log("All growth suite tests passed.");
