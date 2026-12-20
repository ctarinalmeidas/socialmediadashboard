"use client";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { CalendarGenerator } from "@/components/calendar-generator";

/** Gerar calendário: propostas do mês a partir da estratégia, auditoria, Analítica, concorrentes e tendências. */
export default function GeneratePage() {
  const { brand } = useStore();
  if (!brand) return <div className="empty"><h3>Escolhe uma marca</h3><Link className="btn" href="/">Voltar</Link></div>;
  return <CalendarGenerator key={brand.id} brand={brand} />;
}
