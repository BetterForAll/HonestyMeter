// Stand-ins for everything outside this machine. Any address not named here fails the test.
import { generateKeyPairSync, sign } from "node:crypto";

const CLERK_HOST = "clerk.example.test";
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const strangerKey = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;

export const calls = { ai: 0, moderation: 0, news: 0 };
export const outside = {};

export function resetOutside() {
  Object.assign(calls, { ai: 0, moderation: 0, news: 0 });
  Object.assign(outside, {
    aiAnswer: JSON.stringify({ score: 90, explanation: "invented" }),
    article: { title: "Invented", text: "Invented article.", url: "https://news.example/a" },
    areClerkKeysReachable: true,
  });
}

export function setInventedEnvironment(mongoUri) {
  Object.assign(process.env, {
    MONGODB_URI: mongoUri,
    OPENAI_API_KEY: "invented",
    WORLD_NEWS_API_KEY: "invented",
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: `pk_test_${Buffer.from(`${CLERK_HOST}$`).toString("base64")}`,
    VERCEL: "1",
  });
}

globalThis.fetch = async (input) => {
  const { host, pathname } = new URL(input);

  if (host === CLERK_HOST && outside.areClerkKeysReachable) {
    return Response.json({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "k1" }] });
  }
  if (host === "api.worldnewsapi.com") {
    calls.news++;
    return Response.json(outside.article);
  }
  if (host === "api.openai.com" && pathname.endsWith("/moderations")) {
    calls.moderation++;
    return Response.json({});
  }
  if (host === "api.openai.com") {
    calls.ai++;
    return Response.json({ choices: [{ message: { content: outside.aiAnswer } }] });
  }

  throw new Error(`Not reachable in tests: ${host}`);
};

export function signInAs(userId, { isForged = false, isExpired = false, ...claims } = {}) {
  const now = Math.floor(Date.now() / 1000) - (isExpired ? 3600 : 0);
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const content = [
    encode({ alg: "RS256", typ: "JWT", kid: "k1" }),
    encode({ sub: userId, sid: "sess_1", iss: `https://${CLERK_HOST}`, iat: now, nbf: now - 10, exp: now + 60, ...claims }),
  ].join(".");
  const signature = sign("RSA-SHA256", Buffer.from(content), isForged ? strangerKey : privateKey);

  return `${content}.${signature.toString("base64url")}`;
}

export function request(body, { address = "203.0.113.1", token, headers } = {}) {
  return new Request("http://localhost/api", {
    method: "POST",
    headers: {
      "x-vercel-forwarded-for": address,
      ...(token && { authorization: `Bearer ${token}` }),
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}
