import { SubNav } from "@/components/subnav";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SubNav items={[{ href: "/desempenho", label: "Desempenho" }, { href: "/relatorios", label: "Relatório" }]} />
      {children}
    </>
  );
}
