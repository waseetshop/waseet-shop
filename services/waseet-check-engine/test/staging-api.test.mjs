import assert from "node:assert/strict";
import test from "node:test";
import handler from "../api/index.mjs";

function invoke({ path = "/health", method = "GET", headers = {} } = {}) {
  return new Promise((resolve) => {
    const responseHeaders = {};
    const response = {
      statusCode: 200,
      setHeader(name, value) { responseHeaders[name] = value; },
      end(body) { resolve({ status: this.statusCode, headers: responseHeaders, body: JSON.parse(body) }); },
    };
    handler({ url: path, method, headers: { host: "test.local", ...headers } }, response);
  });
}

test("health endpoint identifies Node runtime", async () => {
  const response = await invoke();
  assert.equal(response.status, 200);
  assert.match(response.body.runtime, /^v\d+/);
  assert.equal(response.body.scoreVersion, "1.0");
});

test("gate endpoints are closed without the staging token", async () => {
  const response = await invoke({ path: "/gate/security-tests", method: "POST" });
  assert.equal(response.status, 401);
});

test("deployed security suite passes through the protected endpoint", async () => {
  const before = process.env.STAGING_GATE_TOKEN;
  process.env.STAGING_GATE_TOKEN = "test-gate-token";
  try {
    const response = await invoke({ path: "/gate/security-tests", method: "POST", headers: { "x-gate-token": "test-gate-token" } });
    assert.equal(response.status, 200);
    assert.equal(response.body.passed, true);
  } finally {
    if (before === undefined) delete process.env.STAGING_GATE_TOKEN;
    else process.env.STAGING_GATE_TOKEN = before;
  }
});
