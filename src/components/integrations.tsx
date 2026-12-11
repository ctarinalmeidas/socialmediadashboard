"use client";
import { useState } from "react";
import { MessageSquare, Send } from "lucide-react";
import { useStore } from "@/lib/store";
import { PlatformIcon } from "@/components/platform-icon";
import { BrandAvatar } from "@/components/ui";
import { authHeader } from "@/lib/supabase";

export function IntegrationsPanel() {
  const { db, brandId, toast } = useStore();
  const [testing, setTesting] = useState(false);
  const brands = db.brands.filter((b) => brandId === "all" || b.id === brandId);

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
        <p className="small muted">Configura-se no servidor com a variável <code>SLACK_WEBHOOK_URL</code> (um Incoming Webhook do canal). Mais tarde pode passar a uma app do Slack com botões que abrem o painel.</p>
      </div>

      <div className="card pad col" style={{ gap: 10 }}>
        <div className="section-title"><h2>Redes sociais, sem entrar nas contas</h2></div>
        <p className="muted">O painel lê o que é público no Instagram, TikTok e Facebook da marca e dos concorrentes (gostos, comentários, partilhas, visualizações e seguidores), através do Apify. Basta ter os links na ficha da marca. Atualiza ao abrir, quando os dados têm mais de uma hora, e todas as manhãs.</p>
        <div className="grid g3" style={{ gap: 8 }}>
          {brands.map((b) => (
            <div key={b.id} className="card" style={{ padding: 12, boxShadow: "none" }}>
              <div className="row small" style={{ gap: 8 }}><BrandAvatar brand={b} /><b>{b.name}</b></div>
              <div className="row wrap tiny muted" style={{ gap: 8, marginTop: 8 }}>
                {(["instagram", "tiktok", "facebook"] as const).map((k) => (
                  <span key={k} className={`chip ${b.links[k] || (k === "instagram" && b.handle) ? "t-sage" : ""}`}><PlatformIcon name={k === "tiktok" ? "TikTok" : k[0].toUpperCase() + k.slice(1)} size={11} /> {b.links[k] || (k === "instagram" && b.handle) ? "com link" : "sem link"}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="small muted">Alcance, guardados e dados do público (idade, cidades) só a própria conta os vê. Esses ficam de fora enquanto não houver acesso às contas.</p>
      </div>
    </>
  );
}
