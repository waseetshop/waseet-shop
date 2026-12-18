const blockedHostnames = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata.google.internal.",
]);

export function normalizePublicUrl(input) {
  const raw = String(input ?? "").trim();
  if (!raw) throw new Error("URL is required");

  const withProtocol = /^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  let url;
  try {
    url = new URL(withProtocol);
  } catch {
    throw new Error("Invalid URL");
  }

  if (!new Set(["http:", "https:"]).has(url.protocol)) throw new Error("Only HTTP and HTTPS are allowed");
  if (url.username || url.password) throw new Error("URL credentials are not allowed");
  if (blockedHostnames.has(url.hostname.toLowerCase()) || url.hostname.toLowerCase().endsWith(".localhost")) {
    throw new Error("Local destinations are not allowed");
  }

  const port = url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80;
  if (![80, 443].includes(port)) throw new Error("Only ports 80 and 443 are allowed");

  url.hash = "";
  url.hostname = url.hostname.toLowerCase();
  if ((url.protocol === "https:" && url.port === "443") || (url.protocol === "http:" && url.port === "80")) url.port = "";
  return url;
}
