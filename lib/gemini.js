import { GoogleGenAI } from "@google/genai";
import { INTENT_RESPONSE_INSTRUCTION, parseIntentResponse, ruleBasedIntent } from "./intent.js";

// Distinct text-generation models with free-tier input and output in Google's pricing.
// The legacy 2.5 Flash-Lite endpoint requires prior usage and rejects this project.
// Moving aliases and retired endpoints are omitted because they route to these models.
const FALLBACK_MODELS = [
  { name: "gemini-3.5-flash-lite", timeoutMs: 10_000 },
  { name: "gemini-3.1-flash-lite", timeoutMs: 10_000 },
  { name: "gemini-3-flash-preview", timeoutMs: 10_000 },
  { name: "gemini-2.5-flash-lite", timeoutMs: 8_000 },
  { name: "gemini-2.5-flash", timeoutMs: 8_000 },
  { name: "gemini-helium", timeoutMs: 8_000 },
  { name: "gemini-4-hydrogen", timeoutMs: 10_000 },
  { name: "gemini-3.6-flash", timeoutMs: 10_000 },
  { name: "gemini-3.8-flash", timeoutMs: 10_000 },
  { name: "auto-chat:free", timeoutMs: 12_000 },
  { name: "cheaperinference-nemotron-3.5-lightning-free", timeoutMs: 12_000 },
];

// Leave time for the rest of the Amplify server request, including saving the chat.
const GENERATION_BUDGET_MS = 42_000;
const cooldowns = new Map();

function errorCategory(error) {
  const message = String(error.message || "");
  if (/API_KEY_INVALID|API key not valid|API key is invalid/i.test(message)) return "invalid_api_key";
  if (/location is not supported|unsupported location|region is not supported/i.test(message)) return "unsupported_region";
  if (/quota|rate limit|resource exhausted/i.test(message)) return "quota";
  if (/thinking/i.test(message)) return "thinking_config";
  if (/token|context length/i.test(message)) return "token_limit";
  if (/system instruction|systemInstruction/i.test(message)) return "system_instruction";
  if (/contents|content.*required/i.test(message)) return "request_content";
  return "provider_error";
}

function cooldownDuration(error) {
  const status = Number(error.status || error.code);
  if (status === 429) {
    // Honor a model-specific RetryInfo delay when Google supplies one.
    try {
      const details = JSON.parse(error.message)?.error?.details || [];
      const retry = details.find(detail => detail.retryDelay)?.retryDelay;
      if (typeof retry === "string" && /^\d+(\.\d+)?s$/.test(retry)) {
        return Math.max(60_000, Math.ceil(parseFloat(retry) * 1000));
      }
    } catch {}
    return 60_000;
  }
  if (status === 403 || status === 404) return 15 * 60_000;
  return 15_000;
}

let embeddingUnavailableUntil = 0;

export async function generateEmbedding(text, { timeoutMs = 12000 } = {}) {
  if (Date.now() < embeddingUnavailableUntil) return null;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not defined in environment");

  const cleanInput = text.slice(0, 8000).trim();
  if (!cleanInput) return null;

  const ai = new GoogleGenAI({ apiKey });
  let response;
  try {
    response = await ai.models.embedContent({
    model: "gemini-embedding-001",
    contents: cleanInput,
    config: {
      outputDimensionality: 768,
      ...(timeoutMs ? { httpOptions: { timeout: timeoutMs, retryOptions: { attempts: 1 } } } : {}),
    },
  });
  } catch (error) {
    if ([404, 429, 503, 504].includes(Number(error.status))) {
      embeddingUnavailableUntil = Date.now() + 60000;
      return null;
    }
    throw error;
  }
  const vector = response.embeddings?.[0]?.values;
  if (!Array.isArray(vector) || vector.length !== 768 || !vector.every(Number.isFinite) || !vector.some(v => v !== 0)) throw new Error("Invalid 768-dimensional embedding");
  return vector;
}

export async function generateChatResponse({ systemPrompt, messages, contextDocs = [] }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is missing");

  const ai = new GoogleGenAI({ apiKey });
  const contextSnippet = contextDocs.length > 0
    ? `\n\n### STORE KNOWLEDGE BASE (USE THIS TO ANSWER VISITOR QUESTIONS):\n` +
      contextDocs.slice(0, 4).map((doc, idx) => `[Source ${idx + 1}: ${doc.title || doc.url}]\n${(doc.markdown_content || "").slice(0, 6000)}`).join("\n\n---\n\n")
    : "";

  const finalSystemInstruction = (systemPrompt || "You are an autonomous AI sales assistant.") + contextSnippet + "\n\n" + INTENT_RESPONSE_INSTRUCTION;
  const contents = messages.map(m => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  const deadline = Date.now() + GENERATION_BUDGET_MS;
  const candidates = FALLBACK_MODELS.filter(model => (cooldowns.get(model.name) || 0) <= Date.now());
  for (const [index, model] of candidates.entries()) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const timeout = Math.min(model.timeoutMs, remaining, Math.max(8_000, Math.floor(remaining / (candidates.length - index)) + 1500));
    try {
      const response = await ai.models.generateContent({
        model: model.name,
        contents,
        config: {
          systemInstruction: finalSystemInstruction,
          temperature: 0.65,
          maxOutputTokens: 700,
          httpOptions: { timeout, retryOptions: { attempts: 1 } },
        },
      });
      const text = response.text?.trim();
      if (text) {
        const parsed = parseIntentResponse(text, messages);
        cooldowns.delete(model.name);
        return { ...parsed, modelUsed: response.modelVersion || model.name };
      }
      const finishReason = response.candidates?.[0]?.finishReason;
      if (response.promptFeedback?.blockReason || ["SAFETY", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "RECITATION"].includes(finishReason)) {
        return { text: "I can help with questions about this business. Please try asking in a different way.", modelUsed: model.name, classification: ruleBasedIntent(messages) };
      }
      throw new Error("Model returned no text");
    } catch (error) {
      // A bad API key cannot be repaired by switching models.
      if (Number(error.status) === 401 || /API_KEY_INVALID|API key not valid/i.test(error.message || "")) {
        throw new Error("Gemini API authentication failed");
      }
      cooldowns.set(model.name, Date.now() + cooldownDuration(error));
      let reason = "";
      try { reason = JSON.parse(error.message)?.error?.status || ""; } catch {}
      console.warn(`[Gemini Fallback] ${model.name} failed (${error.status || error.name || "unknown"}${reason ? ` ${reason}` : ""}; ${errorCategory(error)}); trying the next available model`);
    }
  }

  const error = new Error("AI service is temporarily unavailable. Please try again shortly.");
  error.status = 503;
  throw error;
}
