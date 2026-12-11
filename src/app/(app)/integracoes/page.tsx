"use client";
import { useState } from "react";
import { MessageSquare, Send } from "lucide-react";
import { useStore } from "@/lib/store";
import { PlatformIcon } from "@/components/platform-icon";
import { BrandAvatar } from "@/components/ui";
import { authHeader } from "@/lib/supabase";
import type { Connection } from "@/lib/types";

const PROVIDERS: { id: Connection["provider"]; name: string; icon: string; what: string }[] = [
  { id: "meta", name: "Meta (Instagram e Facebook)", icon: "Instagram", what: "Seguidores, alcance e resultados de cada publicação, através da Instagram Graph API." },
  { id: "tiktok", name: "TikTok", icon: "TikTok", what: "Visualizações e interações dos vídeos, através da TikTok Business API." },
  { id: "linkedin", name: "LinkedIn", icon: "LinkedIn", what: "Resultados da página da empresa, através da LinkedIn Marketing API." },
];

export default function IntegrationsPage() {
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
      <div className="page-head">
        <div>
          <h1>Integrações</h1>
          <p>Onde o painel vai buscar e enviar informação. Os números só aparecem quando houver uma ligação real: nada é inventado.</p>
        </div>
      </div>

      <div className="card pad col" style={{ gap: 12 }}>
        <div className="row"><MessageSquare size={18} /><h2>Slack da agência</h2><span className="spacer" /><button className="btn sm" onClick={testSlack} disabled={testing}><Send /> Enviar teste</button></div>
        <p className="muted">Avisos no canal quando o cliente aprova ou pede alterações, quando um criativo carrega uma versão e quando uma publicação é enviada para aprovação.</p>
        <p className="small muted">Configura-se no servidor com a variável <code>SLACK_WEBHOOK_URL</code> (um Incoming Webhook do canal). Mais tarde pode passar a uma app do Slack com botões que abrem o painel.</p>
      </div>

      <div className="card pad">
        <div className="section-title"><h2>Redes sociais por marca</h2></div>
        <div className="col" style={{ gap: 0 }}>
          {brands.map((b) => (
            <div key={b.id} className="list-row" style={{ alignItems: "flex-start" }}>
              <BrandAvatar brand={b} />
              <div className="col" style={{ flex: 1, gap: 8 }}>
                <b>{b.name}</b>
                <div className="grid g3" style={{ gap: 8 }}>
                  {PROVIDERS.map((p) => {
                    const c = b.connections.find((x) => x.provider === p.id);
                    return (
                      <div key={p.id} className="card" style={{ padding: 12, boxShadow: "none" }}>
                        <div className="row small" style={{ gap: 6 }}><PlatformIcon name={p.icon} size={14} /> <b>{p.name}</b></div>
                        <div className="tiny muted" style={{ margin: "4px 0 8px" }}>{p.what}</div>
                        <span className={`chip ${c?.status === "ligado" ? "t-sage" : ""}`}>{c?.status === "ligado" ? `Ligado${c.account ? ` · ${c.account}` : ""}` : "Por ligar"}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>
        <p className="small muted" style={{ marginTop: 12 }}>
          A estrutura de dados já guarda o estado de cada ligação por marca. Para ligar a Meta é preciso uma app no Meta for Developers e acesso de administrador às contas de cada cliente. Quando tiveres esses acessos, este é o sítio onde se ligam.
        </p>
      </div>
    </>
  );
}
