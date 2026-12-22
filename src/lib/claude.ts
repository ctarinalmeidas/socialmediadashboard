import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { BrandField } from "./types";
import { BRAND_FIELDS } from "./constants";

export const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
export const BETAS: Anthropic.Beta.AnthropicBeta[] = ["server-side-fallback-2026-07-01"];

export function anthropic() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY em falta");
  return new Anthropic();
}

export function textOf(content: Anthropic.Beta.BetaContentBlock[]): string {
  return content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("");
}

export { brandContext } from "./brand-context";
export const FIELD_KEYS = BRAND_FIELDS.map((f) => f.key) as BrandField[];

export { PT_STYLE } from "./brand-context";
