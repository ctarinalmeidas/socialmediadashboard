"use client";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { RadarPage } from "@/components/trends-radar";

/** Tendências do mercado: TikTok, Google, Instagram e anúncios novos dos concorrentes. Recolha semanal, sem botões. */
export default function TrendsPage() {
  const { brand } = useStore();
  if (!brand) return <div className="empty"><h3>Escolhe uma marca</h3><Link className="btn" href="/">Voltar</Link></div>;
  return (
    <>
      <div className="page-head"><div><h1>Tendências</h1></div></div>
      <RadarPage brand={brand} />
    </>
  );
}
