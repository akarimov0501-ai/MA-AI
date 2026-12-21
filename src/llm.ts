// One-shot requests to the loaded model through the streaming `chat` command.

import { Channel, invoke } from "@tauri-apps/api/core";

type ChatEvent = { type: "delta"; text: string } | { type: "reasoning"; text: string } | { type: "done"; stopped: boolean };

/**
 * Sends one user message (optionally with images) and returns the full answer.
 * `onText` gets the answer as it grows, for live display.
 */
export async function ask(
  prompt: string,
  opts: { images?: string[]; temperature?: number; maxTokens?: number; system?: string; onText?: (soFar: string) => void } = {},
): Promise<string> {
  let text = "";
  const channel = new Channel<ChatEvent>();
  channel.onmessage = (ev) => {
    if (ev.type === "delta") {
      text += ev.text;
      opts.onText?.(text);
    }
  };
  await invoke("chat", {
    messages: [{ role: "user", content: prompt, images: opts.images ?? [], audio: [] }],
    system: opts.system ?? null,
    temperature: opts.temperature ?? 0.3,
    thinking: false,
    maxTokens: opts.maxTokens ?? null,
    onEvent: channel,
  });
  return text.trim();
}

export type ApiConfig = {
  enabled: boolean;
  baseUrl: string;
  model: string;
};

/**
 * Sends one user message (optionally with images) to an external OpenAI-compatible API
 * and returns the full answer. `onText` receives partial text while streaming.
 */
export async function apiAsk(
  api: ApiConfig,
  prompt: string,
  opts: { images?: string[]; temperature?: number; maxTokens?: number; system?: string; onText?: (soFar: string) => void } = {},
): Promise<string> {
  let text = "";
  const channel = new Channel<ChatEvent>();
  channel.onmessage = (ev) => {
    if (ev.type === "delta") {
      text += ev.text;
      opts.onText?.(text);
    }
  };
  await invoke("api_chat", {
    baseUrl: api.baseUrl,
    model: api.model,
    messages: [{ role: "user", content: prompt, images: opts.images ?? [], audio: [] }],
    system: opts.system ?? null,
    temperature: opts.temperature ?? 0,
    maxTokens: opts.maxTokens ?? null,
    onEvent: channel,
  });
  return text.trim();
}

export function stopAsk() {
  return invoke("stop_chat").catch(() => {});
}
