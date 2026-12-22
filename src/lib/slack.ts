import "server-only";

/** Mensagem simples para o canal da agência (Slack Incoming Webhook). */
export async function postSlack(text: string) {
  const url = process.env.SLACK_WEBHOOK_URL;
  if (!url || !url.startsWith("https://hooks.slack.com/")) return;
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  try {
    await fetch(url, {
      method: "POST",
      signal: AbortSignal.timeout(5000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: site ? `${text}\n<${site}|Abrir o painel>` : text }),
    });
  } catch {
    /* o Slack nunca pode bloquear o trabalho */
  }
}
