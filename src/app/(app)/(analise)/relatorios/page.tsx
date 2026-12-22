"use client";
import Link from "next/link";
import { CalendarRange, Lock } from "lucide-react";
import { ReportArchive } from "@/components/monthly-report";
import { useStore } from "@/lib/store";

/** Arquivo dos relatórios mensais. Privado: sem botão de partilha nem link para o cliente. */
export default function ReportsPage() {
  const { brand } = useStore();
  return (
    <>
      <div className="page-head">
        <div><h1>Relatórios mensais</h1>{brand && <p className="mr-lock"><Lock size={13} aria-hidden /> {brand.name}, uso interno</p>}</div>
        <span className="spacer" />
        <Link className="btn" href="/relatorios/periodo"><CalendarRange /> Relatório por datas</Link>
      </div>
      {brand && <ReportArchive key={brand.id} brand={brand} />}
    </>
  );
}
