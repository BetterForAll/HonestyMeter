import dotenv from "dotenv";

dotenv.config();

const TEMPERATURE = 0;
const TOP_P = 1;
const FREQUENCY_PENALTY = 0.0;
const PRESENCE_PENALTY = 0.0;
// The prompt asks for at most 4096. This only stops a text that tricks the AI into writing without end.
const MAX_COMPLETION_TOKENS = 16000;
export const MODEL = "gpt-5.1";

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
    temperature: TEMPERATURE,
    top_p: TOP_P,
    frequency_penalty: FREQUENCY_PENALTY,
    presence_penalty: PRESENCE_PENALTY,
    max_completion_tokens: MAX_COMPLETION_TOKENS,
  },
};
