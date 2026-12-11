import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Digital Connection · Social",
  description: "Planeamento de conteúdo, briefs para criativos e aprovação de clientes.",
};

export const viewport: Viewport = { themeColor: "#f5f4f1" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-PT">
      <body>
        <div className="ambient" aria-hidden>
          <span />
        </div>
        {children}
      </body>
    </html>
  );
}
