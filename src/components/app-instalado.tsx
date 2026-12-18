"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/** iPhone/iPad (o iPad novo se apresenta como Mac com toque). */
export function eIOS() {
  if (typeof navigator === "undefined") return false;
  return /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

/** Aberto pelo ícone da Tela de Início (app instalado), e não pelo navegador. */
export function eInstalado() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

const CHAVE_FECHADO = "sales-erp.convite-instalar";

/**
 * Liga o service worker (notificações) e, no iPhone aberto pelo Safari, mostra um convite discreto
 * para instalar o app. Fechou o convite: não aparece de novo por 30 dias.
 */
export function AppInstalado() {
  const path = usePathname();
  const [convite, setConvite] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    const fechado = Number(localStorage.getItem(CHAVE_FECHADO) ?? 0);
    if (eIOS() && !eInstalado() && Date.now() - fechado > 30 * 86400_000) setConvite(true);
  }, []);

  if (!convite || path === "/app") return null;
  const fechar = () => { localStorage.setItem(CHAVE_FECHADO, String(Date.now())); setConvite(false); };
  return (
    <div className="mb-3 flex items-center gap-3 rounded-xl border border-blue-100 bg-blue-50 px-3 py-2.5 text-sm text-blue-900 lg:hidden">
      <span className="flex-1">Instale o <b>Sales ERP</b> no iPhone para abrir como app e receber avisos.</span>
      <Link href="/app" className="shrink-0 font-semibold text-blue-700">Ver como</Link>
      <button type="button" onClick={fechar} aria-label="Fechar" className="-mr-1 shrink-0 px-1 text-lg leading-none text-blue-400">×</button>
    </div>
  );
}
