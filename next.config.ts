import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: { unoptimized: true },
  async redirects() {
    return [
      { source: "/producao", destination: "/criacao", permanent: true },
      { source: "/desempenho", destination: "/analitica", permanent: true },
      { source: "/blogs", destination: "/calendario", permanent: false },
    ];
  },
};

export default nextConfig;
