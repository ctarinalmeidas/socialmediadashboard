import { NextResponse } from "next/server";
import { withBudget } from "@/lib/apify";
import { liveServer } from "@/lib/server";
import { aiReady } from "@/lib/claude-run";
import { dailyAll } from "@/lib/brainstorm-daily";

export const maxDuration = 300;

/** Ideias da manhã de todas as marcas: chamada no fim da leitura das 7h00 e, para o que faltar, pelo cron das 8h00 (vercel.json). */
async function handleGET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  if (!liveServer || !aiReady()) return NextResponse.json({ skipped: true });
  return NextResponse.json(await dailyAll());
}

export const GET = (req: Request) => withBudget(285_000, () => handleGET(req));
