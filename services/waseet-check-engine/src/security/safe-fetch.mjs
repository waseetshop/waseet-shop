import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { checkConfig } from "../config.mjs";
import { assertPublicIp } from "./ip-policy.mjs";
import { normalizePublicUrl } from "./url-policy.mjs";

export async function resolveAndValidate(hostname, resolver = dns.lookup) {
  if (net.isIP(hostname)) {
    assertPublicIp(hostname);
    return [{ address: hostname, family: net.isIP(hostname) }];
  }
  const records = await resolver(hostname, { all: true, verbatim: true });
  if (!records.length) throw new Error("DNS returned no addresses");
  for (const record of records) assertPublicIp(record.address);
  return records;
}

function readLimitedResponse(response, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    response.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        response.destroy(new Error("Response exceeded size limit"));
        return;
      }
      chunks.push(chunk);
    });
    response.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    response.on("error", reject);
  });
}

async function requestPinned(url, record, options) {
  const transport = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const request = transport.request(url, {
      method: "GET",
      headers: {
        Accept: "text/html,application/xhtml+xml;q=0.9",
        "Accept-Encoding": "identity",
        "User-Agent": "WaseetCheckBot/0.1 (+https://www.waseet-shop.com/check)",
      },
      lookup: (_hostname, lookupOptions, callback) => {
        if (lookupOptions?.all) {
          callback(null, [{ address: record.address, family: record.family }]);
          return;
        }
        callback(null, record.address, record.family);
      },
      servername: url.hostname,
      timeout: options.timeoutMs,
      agent: false,
    }, (response) => resolve(response));
    request.on("timeout", () => request.destroy(new Error("Request timed out")));
    request.on("error", reject);
    request.end();
  });
}

export async function safeFetchHtml(input, overrides = {}) {
  const options = { ...checkConfig.fetch, ...overrides };
  let url = normalizePublicUrl(input);
  const redirects = [];

  for (let attempt = 0; attempt <= options.maxRedirects; attempt += 1) {
    const records = await resolveAndValidate(url.hostname, options.resolver);
    // Pin one already-validated address into the socket lookup. DNS cannot change it mid-request.
    const response = await (options.requester ?? requestPinned)(url, records[0], options);
    const status = response.statusCode ?? 0;

    if ([301, 302, 303, 307, 308].includes(status)) {
      response.resume?.();
      const location = response.headers.location;
      if (!location) throw new Error("Redirect response has no Location header");
      if (attempt === options.maxRedirects) throw new Error("Redirect limit exceeded");
      const next = normalizePublicUrl(new URL(location, url).toString());
      redirects.push({ from: url.toString(), to: next.toString(), status });
      url = next;
      continue;
    }

    const contentType = String(response.headers["content-type"] ?? "").toLowerCase();
    if (!contentType.includes("text/html") && !contentType.includes("application/xhtml+xml")) {
      response.destroy?.();
      throw new Error("Destination did not return HTML");
    }
    const body = await readLimitedResponse(response, options.maxResponseBytes);
    return {
      requestedUrl: normalizePublicUrl(input).toString(),
      finalUrl: url.toString(),
      status,
      headers: response.headers,
      body,
      bytes: Buffer.byteLength(body),
      redirects,
      connectedAddress: records[0].address,
    };
  }
  throw new Error("Unexpected redirect state");
}
