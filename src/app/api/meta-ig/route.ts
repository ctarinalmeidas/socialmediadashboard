import { NextResponse } from "next/server";
import { metaIgCheck } from "@/lib/meta-ig";

export const dynamic = "force-dynamic";

/** Diz se o Instagram oficial da Meta está ligado (só o @ da conta, nunca o token). */
export async function GET() {
  return NextResponse.json(await metaIgCheck());
}
