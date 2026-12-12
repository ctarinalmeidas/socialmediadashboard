"use client";
import { useStore } from "@/lib/store";
import { Campaigns } from "@/components/campaigns";

/** Campanhas da marca: página própria na barra lateral (saiu da Marca). */
export default function CampaignsPage() {
  const { brand } = useStore();
  if (!brand) return <div className="card pad"><h1 style={{ margin: 0 }}>Campanhas</h1><p className="small muted">Selecione uma marca no menu.</p></div>;
  return (
    <>
      <div className="page-head"><div><h1>Campanhas</h1></div></div>
      <Campaigns brand={brand} />
    </>
  );
}
