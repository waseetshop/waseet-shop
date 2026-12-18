import assert from "node:assert/strict";
import test from "node:test";
import { classifyIp } from "../src/security/ip-policy.mjs";
import { normalizePublicUrl } from "../src/security/url-policy.mjs";
import { resolveAndValidate, safeFetchHtml } from "../src/security/safe-fetch.mjs";

test("normalizes a public domain and strips fragments", () => {
  assert.equal(normalizePublicUrl("Example.COM/path#secret").toString(), "https://example.com/path");
});

for (const value of ["file:///etc/passwd", "ftp://example.com", "http://localhost", "http://user:pass@example.com", "https://example.com:8443"]) {
  test(`rejects unsafe URL: ${value}`, () => assert.throws(() => normalizePublicUrl(value)));
}

for (const value of ["127.0.0.1", "10.0.0.1", "172.20.1.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1"]) {
  test(`blocks internal address: ${value}`, () => assert.equal(classifyIp(value).allowed, false));
}

test("allows representative public addresses", () => {
  assert.equal(classifyIp("1.1.1.1").allowed, true);
  assert.equal(classifyIp("2606:4700:4700::1111").allowed, true);
});

test("rejects a hostname when any DNS answer is private", async () => {
  const resolver = async () => [{ address: "1.1.1.1", family: 4 }, { address: "127.0.0.1", family: 4 }];
  await assert.rejects(() => resolveAndValidate("example.com", resolver), /Blocked destination IP/);
});

test("pins the validated DNS address into the request", async () => {
  let observed;
  const resolver = async () => [{ address: "93.184.216.34", family: 4 }];
  const requester = async (url, record) => {
    observed = { hostname: url.hostname, record };
    return {
      statusCode: 200,
      headers: { "content-type": "text/html" },
      on(event, callback) { if (event === "end") queueMicrotask(callback); return this; },
    };
  };
  const result = await safeFetchHtml("https://example.com", { resolver, requester });
  assert.equal(observed.hostname, "example.com");
  assert.equal(observed.record.address, "93.184.216.34");
  assert.equal(result.status, 200);
});

test("the pinned lookup supports Node's all-address callback contract", async () => {
  const resolver = async () => [{ address: "93.184.216.34", family: 4 }];
  const requester = async (_url, record) => {
    assert.deepEqual(record, { address: "93.184.216.34", family: 4 });
    return { statusCode: 200, headers: { "content-type": "text/html" }, on(event, callback) { if (event === "end") queueMicrotask(callback); return this; } };
  };
  await safeFetchHtml("https://example.com", { resolver, requester });
});

test("revalidates DNS after every redirect", async () => {
  const resolved = [];
  const resolver = async (hostname) => {
    resolved.push(hostname);
    return [{ address: "93.184.216.34", family: 4 }];
  };
  let count = 0;
  const requester = async () => {
    count += 1;
    if (count === 1) return { statusCode: 302, headers: { location: "https://www.example.com/final" }, resume() {} };
    return { statusCode: 200, headers: { "content-type": "text/html" }, on(event, callback) { if (event === "end") queueMicrotask(callback); return this; } };
  };
  await safeFetchHtml("https://example.com", { resolver, requester });
  assert.deepEqual(resolved, ["example.com", "www.example.com"]);
});
