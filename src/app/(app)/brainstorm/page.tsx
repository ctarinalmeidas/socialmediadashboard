"use client";
import Link from "next/link";
import { Suspense } from "react";
import { useStore } from "@/lib/store";
import { BrainstormPage } from "@/components/brainstorm";

/** Brainstorm de conteúdo: pontos da Analítica, das Tendências, dos Concorrentes, do banco de ideias e da equipa combinados em publicações completas. */
export default function Page() {
  const { brand } = useStore();
  if (!brand) return <div className="empty"><h3>Escolhe uma marca</h3><Link className="btn" href="/">Voltar</Link></div>;
  return <Suspense><BrainstormPage key={brand.id} brand={brand} /></Suspense>;
}
