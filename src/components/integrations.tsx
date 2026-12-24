"use client";
import { useState } from "react";
import { MessageSquare, Send } from "lucide-react";
import { useStore } from "@/lib/store";
import { authHeader } from "@/lib/supabase";

export function IntegrationsPanel() {
  const { toast } = useStore();
  const [testing, setTesting] = useState(false);

  const testSlack = async () => {
    setTesting(true);
    const r = await fetch("/api/notify", { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ text: "👋 Ligação de teste do painel de social media." }) }).catch(() => null);
    const data = r ? await r.json().catch(() => ({})) : {};
    toast(r?.ok && data.slack ? "Mensagem de teste enviada para o Slack." : data.error || "O Slack ainda não está configurado no servidor.");
    setTesting(false);
  };

  return (
    <>
      <div className="card pad col" style={{ gap: 12 }}>
        <div className="row"><MessageSquare size={18} /><h2>Slack da agência</h2><span className="spacer" /><button className="btn sm" onClick={testSlack} disabled={testing}><Send /> Enviar teste</button></div>
        <p className="muted">Avisos no canal quando o cliente aprova ou pede alterações, quando um criativo carrega uma versão e quando uma publicação é enviada para aprovação.</p>
        <p className="small muted">Configura-se no servidor com a variável <code>SLACK_WEBHOOK_URL</code> (um Incoming Webhook do canal).</p>
      </div>
    </>
  );
}
