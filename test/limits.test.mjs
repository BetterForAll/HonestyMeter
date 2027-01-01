import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { calls, outside, request, resetOutside, setInventedEnvironment, signInAs } from "./support/stand_ins.mjs";

const uri = process.env.TEST_MONGODB_URI || "";

if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(uri)) {
  throw new Error("Set TEST_MONGODB_URI to an empty scratch database on this machine, e.g. mongodb://127.0.0.1:27017");
}

setInventedEnvironment(uri);

const report = await import("../src/app/api/report/route.ts");
const feedback = await import("../src/app/api/feedback/route.ts");
const { default: clientPromise, dbName } = await import("../server/mongodb/mongodb.js");
const { getConnection, normalizeAddress } = await import("../server/services/visitor_service.js");

const SETTINGS = {
  REPORTS_PER_PERSON_PER_DAY: "3",
  REPORTS_PER_CONNECTION_PER_DAY: "5",
  REPORTS_TOTAL_PER_DAY: "8",
  REPORT_MAX_CHARACTERS: "1000",
  REPORT_SIGN_IN_REQUIRED: "",
  FEEDBACK_PER_CONNECTION_PER_DAY: "2",
  FEEDBACK_MAX_CHARACTERS: "50",
};
const ARTICLE = { text: "An invented article with a few words." };
let client, db;

const ask = async (body = ARTICLE, options) => {
  const response = await report.POST(request(body, options));
  return { ...(await response.json()), status: response.status };
};
const sendFeedback = async (body, options) => {
  const response = await feedback.POST(request(body, options));
  return { ...(await response.json()), status: response.status };
};
const statuses = (answers) => answers.map(({ status }) => status);
const countOf = (answers, status) => statuses(answers).filter((s) => s === status).length;
const address = (number) => `198.51.100.${number}`;

before(async () => {
  client = await clientPromise;
  db = client.db(dbName);
  const existing = await db.listCollections().toArray();
  if (existing.length) {
    await client.close();
    throw new Error(`The database "${dbName}" is not empty. Nothing was touched; use an empty one.`);
  }
  db.isScratch = true;
});
beforeEach(async () => {
  await db.dropDatabase();
  Object.assign(process.env, SETTINGS);
  resetOutside();
});
after(async () => {
  if (db?.isScratch) await db.dropDatabase();
  await client?.close();
});

test("per person: the limit holds on changing connections, others go on", async () => {
  const token = signInAs("user_a");
  for (let i = 1; i <= 3; i++) assert.equal((await ask(ARTICLE, { token, address: address(i) })).status, 200);

  const refused = await ask(ARTICLE, { token, address: address(4) });
  assert.equal(refused.status, 429);
  assert.match(refused.error, /3 reports per person/);
  assert.equal(new Date(refused.retryAt).getUTCHours(), 0);
  assert.ok(new Date(refused.retryAt) > new Date());
  assert.equal(calls.ai, 3);
  assert.equal((await ask(ARTICLE, { token: signInAs("user_b") })).status, 200);
});

test("per connection: the limit holds for changing people", async () => {
  for (let i = 1; i <= 5; i++) assert.equal((await ask(ARTICLE, { token: signInAs(`user_${i}`) })).status, 200);

  const refused = await ask(ARTICLE, { token: signInAs("user_6") });
  assert.equal(refused.status, 429);
  assert.match(refused.error, /5 reports from one internet connection/);
  assert.equal(calls.ai, 5);
  // The refusal did not use up this person's day
  for (let i = 1; i <= 3; i++) {
    assert.equal((await ask(ARTICLE, { token: signInAs("user_6"), address: address(i) })).status, 200);
  }
});

test("everybody together: the last brake holds", async () => {
  for (let i = 1; i <= 8; i++) assert.equal((await ask(ARTICLE, { address: address(i) })).status, 200);

  const refused = await ask(ARTICLE, { address: address(9) });
  assert.equal(refused.status, 429);
  assert.match(refused.error, /all the new reports it can make today/);
  assert.equal(calls.ai, 8);
});

test("many at the same moment: never more than each limit", async () => {
  const person = await Promise.all(
    Array.from({ length: 40 }, (_, i) => ask(ARTICLE, { token: signInAs("user_a"), address: address(i) }))
  );
  assert.equal(countOf(person, 200), 3);
  assert.equal(countOf(person, 429), 37);
  assert.equal(calls.ai, 3);

  await db.dropDatabase();
  const connection = await Promise.all(
    Array.from({ length: 40 }, (_, i) => ask(ARTICLE, { token: signInAs(`user_${i}`) }))
  );
  assert.equal(countOf(connection, 200), 5);

  await db.dropDatabase();
  const total = await Promise.all(Array.from({ length: 40 }, (_, i) => ask(ARTICLE, { address: address(i) })));
  assert.equal(countOf(total, 200), 8);
  assert.equal(calls.ai, 3 + 5 + 8);
});

test("not signed in: possible as before, counted by connection", async () => {
  for (let i = 1; i <= 3; i++) assert.equal((await ask()).status, 200);

  const refused = await ask();
  assert.equal(refused.status, 429);
  assert.match(refused.error, /without signing in/);
  assert.equal(calls.ai, 3);
  // Signing in on the same connection gives an own count
  assert.equal((await ask(ARTICLE, { token: signInAs("user_a") })).status, 200);
});

test("not signed in, when the owner requires it: refused, whatever is claimed", async () => {
  process.env.REPORT_SIGN_IN_REQUIRED = "true";
  const tokens = [
    undefined,
    "nonsense",
    signInAs("user_a", { isForged: true }),
    signInAs("user_a", { isExpired: true }),
    signInAs("user_a", { sts: "pending" }),
  ];
  for (const token of tokens) assert.equal((await ask(ARTICLE, { token })).status, 401);
  assert.deepEqual(calls, { ai: 0, moderation: 0, news: 0 });

  assert.equal((await ask(ARTICLE, { token: signInAs("user_a") })).status, 200);
  assert.equal((await ask(ARTICLE, { headers: { cookie: `a=b; __session=${signInAs("user_a")}` } })).status, 200);
});

test("a forged sign-in gets no count of its own", async () => {
  const answers = [];
  for (let i = 0; i < 4; i++) answers.push(await ask(ARTICLE, { token: signInAs(`user_${i}`, { isForged: true }) }));
  assert.deepEqual(statuses(answers), [200, 200, 200, 429]);
});

test("too long or empty: refused before anything is paid, and not counted", async () => {
  const tooLong = await ask({ text: "a".repeat(1001) });
  assert.equal(tooLong.status, 413);
  assert.match(tooLong.error, /1,001 characters.*up to 1,000/);
  for (const body of [{ text: " " }, { text: ["a"] }, { text: 5 }, {}, "null", "not json"]) {
    assert.equal((await ask(body)).status, 400);
  }
  process.env.REPORT_MAX_CHARACTERS = "5000";
  assert.equal((await ask({ text: `https://news.example/?a=${"a".repeat(2000)}` })).status, 422);
  process.env.REPORT_MAX_CHARACTERS = "1000";
  assert.deepEqual(calls, { ai: 0, moderation: 0, news: 0 });
  assert.equal(await db.collection("daily_limit").countDocuments(), 0);
  assert.equal((await ask({ text: "a".repeat(1000) })).status, 200);
});

test("links: too long or unreadable is refused without the AI; a known link stays free", async () => {
  outside.article.text = "a".repeat(1000);
  assert.equal((await ask({ text: "https://news.example/long" })).status, 413);
  outside.article = { message: "no article" };
  assert.equal((await ask({ text: "https://news.example/none" })).status, 422);
  assert.equal(calls.ai, 0);

  await db.collection("report").insertOne({ articleLink: "https://news.example/known" });
  for (let i = 0; i < 6; i++) assert.equal((await ask({ text: "https://news.example/known" })).status, 200);
  assert.deepEqual(calls, { ai: 0, moderation: 0, news: 2 });
});

test("a failed report does not eat the day, but is no way around the limits", async () => {
  const token = signInAs("user_a");
  outside.aiAnswer = "not json";
  assert.equal((await ask(ARTICLE, { token })).status, 500);
  outside.aiAnswer = "{}";
  for (let i = 1; i <= 3; i++) assert.equal((await ask(ARTICLE, { token })).status, 200);
  assert.equal((await ask(ARTICLE, { token })).status, 429);

  // Failing on purpose: at most twice the own limit
  await db.dropDatabase();
  calls.ai = 0;
  outside.aiAnswer = "not json";
  for (let i = 0; i < 20; i++) await ask(ARTICLE, { token, address: address(i) });
  assert.equal(calls.ai, 6);

  // ... and every failure stays in the count for everybody
  for (let i = 0; i < 20; i++) await ask(ARTICLE, { address: address(100 + i) });
  assert.equal(calls.ai, 8);
});

test("changing a key during the day does not start the count for everybody again", async () => {
  for (let i = 1; i <= 8; i++) await ask(ARTICLE, { address: address(i) });
  process.env.OPENAI_API_KEY = "changed";
  assert.equal((await ask(ARTICLE, { address: address(9) })).status, 429);
  process.env.OPENAI_API_KEY = "invented";
  assert.equal(calls.ai, 8);
});

test("zero closes, nonsense falls back to the default", async () => {
  process.env.REPORTS_TOTAL_PER_DAY = "0";
  assert.equal((await ask()).status, 429);
  process.env.REPORTS_TOTAL_PER_DAY = "";
  process.env.REPORTS_PER_PERSON_PER_DAY = "-1";
  process.env.REPORTS_PER_CONNECTION_PER_DAY = "many";
  const answers = await Promise.all(Array.from({ length: 30 }, () => ask()));
  assert.equal(countOf(answers, 200), 20);
});

test("sign-in keys not reachable: the visitor counts as not signed in", async (context) => {
  outside.areClerkKeysReachable = false;
  const fresh = await import("../server/services/visitor_service.js?fresh");
  const visitor = () => fresh.getUserId(request(ARTICLE, { token: signInAs("user_a") }));
  assert.equal(await visitor(), null);

  outside.areClerkKeysReachable = true;
  assert.equal(await visitor(), "user_a");

  // Keys that were loaded once still serve when they grow old during an outage
  outside.areClerkKeysReachable = false;
  context.mock.timers.enable({ apis: ["Date"], now: Date.now() + 11 * 60 * 1000 });
  assert.equal(await visitor(), "user_a");
});

test("connections: only the host's header counts, one household is one", () => {
  const from = (headers) => getConnection(new Request("http://localhost", { headers }));
  assert.equal(from({ "x-vercel-forwarded-for": "203.0.113.9", "x-forwarded-for": "1.1.1.1" }), "203.0.113.9");
  assert.equal(from({ "x-forwarded-for": "1.1.1.1", "x-real-ip": "1.1.1.1" }), "unknown");
  delete process.env.VERCEL;
  assert.equal(from({ "x-vercel-forwarded-for": "203.0.113.9" }), "unknown");
  process.env.VERCEL = "1";

  assert.equal(normalizeAddress("2001:db8:1:2:aaaa::1"), "2001:db8:1:2");
  assert.equal(normalizeAddress("2001:0DB8:1:2:bbbb:1:2:3"), "2001:db8:1:2");
  assert.notEqual(normalizeAddress("2001:db8:1:3::1"), "2001:db8:1:2");
  assert.equal(normalizeAddress("2001:db8::1"), "2001:db8:0:0");
  assert.equal(normalizeAddress("::ffff:203.0.113.9"), "203.0.113.9");
  assert.equal(normalizeAddress("nonsense"), "unknown");
});

test("neither address nor account is stored in the clear; old counts are cleaned up", async () => {
  await ask(ARTICLE, { token: signInAs("user_secret"), address: "203.0.113.77" });
  const stored = JSON.stringify(await db.collection("daily_limit").find().toArray());
  assert.doesNotMatch(stored, /user_secret|203\.0\.113/);
  assert.match(stored, /expiresAt/);
});

test("feedback: limit per connection, also at the same moment, and length", async () => {
  const message = { feedback: "Good", reportId: "abc" };
  const answers = await Promise.all(Array.from({ length: 20 }, () => sendFeedback(message)));
  assert.equal(countOf(answers, 200), 2);
  assert.equal(countOf(answers, 429), 18);
  assert.match(answers.find(({ status }) => status === 429).error, /2 feedback messages/);
  assert.equal(await db.collection("feedback").countDocuments(), 2);

  const other = { address: address(1) };
  assert.equal((await sendFeedback({ feedback: "a".repeat(51) }, other)).status, 413);
  assert.equal((await sendFeedback({ feedback: { $gt: "" } }, other)).status, 400);
  assert.equal((await sendFeedback({ ...message, extra: "a".repeat(9999) }, other)).status, 200);
  assert.equal(await db.collection("feedback").countDocuments({ extra: { $exists: true } }), 0);
});
