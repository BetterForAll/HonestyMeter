import { createHmac } from "node:crypto";
import { getLimits } from "../settings/limits.js";

export const LIMIT_COLLECTION = "daily_limit";

const DAY_MS = 24 * 60 * 60 * 1000;
const DUPLICATE_KEY = 11000;

let isIndexRequested = false;

/**
 * Takes one report from each count: person, connection, everybody. Returns { refund } when all three
 * had room, { refusedBy, limit, retryAt } when one had not. Throws when the counting cannot be reached.
 */
export async function takeReport(db, { userId, connection }) {
  const limits = getLimits();

  return take(db, [
    // Without sign-in the connection stands for the person
    ["person", userId || `signed-out ${connection}`, limits.reportsPerPerson],
    ["connection", connection, limits.reportsPerConnection],
    ["total", "everybody", limits.reportsTotal],
  ]);
}

export async function takeFeedback(db, connection) {
  return take(db, [["feedback", connection, getLimits().feedbackPerConnection]]);
}

async function take(db, counts) {
  const collection = db.collection(LIMIT_COLLECTION);
  const today = Math.floor(Date.now() / DAY_MS);
  const retryAt = new Date((today + 1) * DAY_MS);
  const taken = [];

  try {
    for (const [name, who, limit] of counts) {
      const _id = getCountId(name, who, today);

      if (!(await takeOne(collection, _id, limit, retryAt))) {
        await giveBack(collection, taken);

        return { refusedBy: name, limit, retryAt };
      }

      taken.push({ _id, name, limit });
    }
  } catch (error) {
    await giveBack(collection, taken);
    throw error;
  }

  await requestCleanupIndex(collection);

  return { refund: () => refund(collection, taken) };
}

/** One atomic step in the database, so requests at the same moment cannot pass the limit together. */
async function takeOne(collection, _id, limit, retryAt) {
  if (limit < 1) return false;

  const hasRoom = { _id, count: { $lt: limit } };
  const addOne = { $inc: { count: 1 } };
  const firstOfDay = { refunds: 0, expiresAt: new Date(retryAt.getTime() + DAY_MS) };

  try {
    await collection.updateOne(
      hasRoom,
      { ...addOne, $setOnInsert: firstOfDay },
      { upsert: true }
    );

    return true;
  } catch (error) {
    if (error?.code !== DUPLICATE_KEY) throw error;
  }

  // The count exists already: it is full, or another request created it just now
  const { modifiedCount } = await collection.updateOne(hasRoom, addOne);

  return modifiedCount === 1;
}

/** For requests that were refused, so nothing was paid. */
async function giveBack(collection, taken) {
  for (const { _id } of taken) {
    await collection.updateOne({ _id }, { $inc: { count: -1 } }).catch(console.error);
  }
}

/**
 * For reports that failed. The count for everybody is never given back, and the others only as many
 * times a day as their limit, because a failed report may have been paid for.
 */
async function refund(collection, taken) {
  for (const { _id, name, limit } of taken) {
    if (name === "total") continue;

    await collection
      .updateOne(
        { _id, count: { $gt: 0 }, refunds: { $lt: limit } },
        { $inc: { count: -1, refunds: 1 } }
      )
      .catch(console.error);
  }
}

/** No address or account id is stored, only a keyed fingerprint that changes every day. */
function getCountId(name, who, today) {
  // Names nobody, and must not start again when a key is changed during the day
  if (name === "total") return `total:${today}`;

  const secret = `${process.env.OPENAI_API_KEY}|${process.env.MONGODB_URI}`;
  const fingerprint = createHmac("sha256", secret).update(`${today}|${name}|${who}`).digest("hex");

  return `${name}:${today}:${fingerprint}`;
}

/** Only for tidiness: lets the database delete old counts. The limits work without it. */
async function requestCleanupIndex(collection) {
  if (isIndexRequested) return;

  isIndexRequested = true;
  await collection
    .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
    .catch((error) => console.error("Cleanup index for daily limits:", error?.message));
}
