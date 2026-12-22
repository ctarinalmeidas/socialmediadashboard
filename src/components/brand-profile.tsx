"use client";
import type { Brand, BrandProfile } from "@/lib/types";

export const profileOf = (b: Brand): BrandProfile => b.profile ?? {};
