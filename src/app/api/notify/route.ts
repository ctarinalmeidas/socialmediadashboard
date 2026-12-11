import { NextResponse } from "next/server";
import { requireTeam } from "@/lib/server";
import { postSlack } from "@/lib/slack";

export async function POST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { text } = (await req.json().catch(() => ({}))) as { text?: string };
  if (text) await postSlack(String(text).slice(0, 1000));
  return NextResponse.json({ ok: true, slack: Boolean(process.env.SLACK_WEBHOOK_URL) });
}
