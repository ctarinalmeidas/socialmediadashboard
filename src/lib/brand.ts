import type { Brand } from "./types";

export function fieldValue(b: Brand, key: string): string {
  const v = b[key as keyof Brand];
  return Array.isArray(v) ? v.join(", ") : String(v ?? "");
}

export function setField(b: Brand, key: string, value: string): Brand {
  if (key === "pillars" || key === "palette") return { ...b, [key]: value.split(",").map((s) => s.trim()).filter(Boolean) };
  return { ...b, [key]: value };
}

