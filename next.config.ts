import type { NextConfig } from "next";
import { execSync } from "node:child_process";

/** Versão no ar (commit curto + data), mostrada no rodapé do menu para conferir se a atualização já entrou. */
function versao() {
  try {
    return execSync('git log -1 --format="%h · %cd" --date=format-local:"%d/%m %H:%M"', { encoding: "utf8", env: { ...process.env, TZ: "America/Sao_Paulo" } }).trim();
  } catch {
    return "local";
  }
}

const nextConfig: NextConfig = {
  serverExternalPackages: ["pdfjs-dist"],
  experimental: { serverActions: { bodySizeLimit: "60mb" } },
  env: { NEXT_PUBLIC_VERSAO: versao() },
};

export default nextConfig;
