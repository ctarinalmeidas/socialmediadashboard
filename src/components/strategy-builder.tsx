"use client";
import { PLATFORMS } from "@/lib/constants";
import type { Brand, ChannelPlan } from "@/lib/types";

export function channelsOf(brand: Brand): ChannelPlan[] {
  const saved = brand.channels ?? [];
  return PLATFORMS.map((pf) => saved.find((c) => c.platform === pf) ?? { platform: pf, role: "fora", perWeek: null, why: "" });
}
