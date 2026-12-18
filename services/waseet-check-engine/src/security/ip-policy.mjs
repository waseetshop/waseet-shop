import net from "node:net";

function ipv4ToInt(address) {
  return address.split(".").reduce((value, part) => ((value << 8) | Number(part)) >>> 0, 0);
}

function inV4Cidr(address, base, prefix) {
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (ipv4ToInt(address) & mask) === (ipv4ToInt(base) & mask);
}

const blockedV4 = [
  ["0.0.0.0", 8, "unspecified/current network"],
  ["10.0.0.0", 8, "private network"],
  ["100.64.0.0", 10, "carrier-grade NAT"],
  ["127.0.0.0", 8, "loopback"],
  ["169.254.0.0", 16, "link-local or metadata"],
  ["172.16.0.0", 12, "private network"],
  ["192.0.0.0", 24, "IETF protocol assignment"],
  ["192.0.2.0", 24, "documentation network"],
  ["192.168.0.0", 16, "private network"],
  ["198.18.0.0", 15, "benchmark network"],
  ["198.51.100.0", 24, "documentation network"],
  ["203.0.113.0", 24, "documentation network"],
  ["224.0.0.0", 4, "multicast"],
  ["240.0.0.0", 4, "reserved network"],
];

export function classifyIp(address) {
  const version = net.isIP(address);
  if (!version) return { allowed: false, reason: "invalid IP address" };

  if (version === 4) {
    const match = blockedV4.find(([base, prefix]) => inV4Cidr(address, base, prefix));
    return match ? { allowed: false, reason: match[2] } : { allowed: true };
  }

  const normalized = address.toLowerCase().split("%")[0];
  if (normalized === "::" || normalized === "::1") return { allowed: false, reason: "IPv6 loopback/unspecified" };
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return { allowed: false, reason: "IPv6 unique-local" };
  if (/^fe[89ab]/.test(normalized)) return { allowed: false, reason: "IPv6 link-local" };
  if (normalized.startsWith("ff")) return { allowed: false, reason: "IPv6 multicast" };

  const mapped = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return classifyIp(mapped[1]);
  return { allowed: true };
}

export function assertPublicIp(address) {
  const result = classifyIp(address);
  if (!result.allowed) throw new Error(`Blocked destination IP (${result.reason})`);
}
