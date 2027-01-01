import dotenv from "dotenv";

dotenv.config();

// The prompt asks for at most 4096. This only stops a text that tricks the AI into writing without end.
const MAX_COMPLETION_TOKENS = 16000;
// gpt-5.1 is shut down on 1 April 2027. Tried on 8 stored articles (1 January 2027): the nearest to its scores of the newer, cheaper
// models, about 25 times cheaper and twice as fast. It thinks before it answers, so it takes no temperature.
export const MODEL = "gpt-6-luna";
const REASONING_EFFORT = "low";

export const OPEN_AI_REQUEST = {
  response_format: { type: "json_object" },
  method: "POST",
  headers: {
    Accept: "application/json",
    "Content-Type": "application/json",
    Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
  },
  body: {
    model: MODEL,
    messages: [
      { role: "system", content: "" },
      { role: "user", content: "" },
    ],
    reasoning_effort: REASONING_EFFORT,
    max_completion_tokens: MAX_COMPLETION_TOKENS,
  },
};
