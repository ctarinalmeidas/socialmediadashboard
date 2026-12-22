import { SubNav } from "@/components/subnav";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SubNav items={[{ href: "/analitica", label: "Analítica" }, { href: "/relatorios", label: "Relatórios" }]} />
      {children}
    </>
  );
}
