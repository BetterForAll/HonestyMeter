import assert from "node:assert/strict";
import { test } from "node:test";
import { calls, request, resetOutside, setInventedEnvironment } from "./support/stand_ins.mjs";

// Nothing listens on port 1
setInventedEnvironment("mongodb://127.0.0.1:1/?serverSelectionTimeoutMS=300");
resetOutside();

const report = await import("../src/app/api/report/route.ts");
const feedback = await import("../src/app/api/feedback/route.ts");

test("counting not reachable: no paid call, and a plain sentence", async () => {
  for (const text of ["An invented article.", "https://news.example/a"]) {
    const response = await report.POST(request({ text }));
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /cannot count today's reports.*no new report was started/);
  }
  const response = await feedback.POST(request({ feedback: "Good" }));
  assert.equal(response.status, 503);
  assert.deepEqual(calls, { ai: 0, moderation: 0, news: 0 });
});
