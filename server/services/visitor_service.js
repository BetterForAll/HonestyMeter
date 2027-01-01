import { createPublicKey } from "node:crypto";
import { isIP } from "node:net";
import { verifyToken } from "@clerk/nextjs/server";

const KEYS_MAX_AGE_MS = 10 * 60 * 1000;
const KEYS_TIMEOUT_MS = 5000;
const UNKNOWN_CONNECTION = "unknown";

let cachedKeys = null;

/**
 * The id of the signed-in person, or null. Checked with the public keys of the site's own Clerk
 * instance, whose address is part of the publishable key, so no further secret or middleware is needed.
 */
export async function getUserId(request) {
  const token = getSessionToken(request);

  if (!token) return null;

  try {
    const claims = await verifyToken(token, { jwtKey: await getClerkKeys() });
    const isSignedIn = claims.sub?.startsWith("user_") && claims.sts !== "pending";

    return isSignedIn ? claims.sub : null;
  } catch (error) {
    console.error("Sign-in could not be verified:", error?.reason || error?.message);

    return null;
  }
}

function getSessionToken(request) {
  const bearer = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  const cookie = request.headers.get("cookie")?.match(/(?:^|;\s*)__session=([^;]+)/)?.[1];

  return bearer || cookie;
}

async function getClerkKeys() {
  if (cachedKeys && Date.now() - cachedKeys.loadedAt < KEYS_MAX_AGE_MS) {
    return cachedKeys.pems;
  }

  try {
    cachedKeys = { pems: await fetchClerkKeys(), loadedAt: Date.now() };
  } catch (error) {
    // Older keys still prove a sign-in while Clerk cannot be reached
    if (!cachedKeys) throw error;
  }

  return cachedKeys.pems;
}

async function fetchClerkKeys() {
  const encodedHost = (process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || "").split("_")[2] || "";
  const host = Buffer.from(encodedHost, "base64").toString().replace(/\$$/, "");
  const response = await fetch(`https://${host}/.well-known/jwks.json`, {
    signal: AbortSignal.timeout(KEYS_TIMEOUT_MS),
  });
  const { keys } = await response.json();

  return keys.map((key) =>
    createPublicKey({ key, format: "jwk" }).export({ type: "spki", format: "pem" })
  );
}

/**
 * Vercel writes this header itself and overwrites whatever a visitor sends. On any other host a
 * visitor could invent it, so there everybody shares one count until this is adapted to that host.
 */
export function getConnection(request) {
  const isVercel = Boolean(process.env.VERCEL || process.env.BUILT_ON_VERCEL);
  const header = isVercel && request.headers.get("x-vercel-forwarded-for");
  const address = (header || "").split(",")[0].trim();
  const connection = normalizeAddress(address);

  if (connection === UNKNOWN_CONNECTION) {
    console.error("Visitor's connection is unknown: all such visitors share one daily count");
  }

  return connection;
}

/** IPv4 as it is; IPv6 cut to its first 64 bits, which is what one household gets. */
export function normalizeAddress(address) {
  if (isIP(address) === 4) return address;
  if (isIP(address) !== 6) return UNKNOWN_CONNECTION;

  const mappedIpv4 = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1];

  if (mappedIpv4) return mappedIpv4;

  const [head, tail] = address.split("%")[0].split("::");
  const headGroups = head ? head.split(":") : [];
  const tailGroups = tail ? tail.split(":") : [];
  // An IPv4 ending ("::1.2.3.4") stands for two groups
  const tailLength = tailGroups.length + (tail?.includes(".") ? 1 : 0);
  const zeros = tail === undefined ? 0 : 8 - headGroups.length - tailLength;
  const groups = [...headGroups, ...Array(zeros).fill("0"), ...tailGroups];

  return groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(":");
}
