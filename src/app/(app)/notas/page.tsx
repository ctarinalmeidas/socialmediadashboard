"use client";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { NotesPage } from "@/components/notes";

/** Notas da marca: texto corrido ou checklist, com estado e, se fizer sentido, uma reunião. */
export default function Page() {
  const { brand } = useStore();
  if (!brand) return <div className="empty"><h3>Escolher uma marca</h3><Link className="btn" href="/">Voltar</Link></div>;
  return <NotesPage key={brand.id} brand={brand} />;
}
