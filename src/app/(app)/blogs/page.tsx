"use client";
import Link from "next/link";
import { Suspense } from "react";
import { useStore } from "@/lib/store";
import { BlogsPage } from "@/components/blogs";

/** Blogs do setor: artigos adaptados à marca, prontos a guardar no banco de ideias. Atualizam-se com o botão da página. */
export default function Page() {
  const { brand } = useStore();
  if (!brand) return <div className="empty"><h3>Escolhe uma marca</h3><Link className="btn" href="/">Voltar</Link></div>;
  return <Suspense><BlogsPage key={brand.id} brand={brand} /></Suspense>;
}
