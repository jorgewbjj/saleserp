"use client";

import { useEffect } from "react";

/** Abre a janela de impressão (onde se escolhe "Salvar como PDF") assim que o relatório carrega. */
export function Imprimir({ automatico }: { automatico: boolean }) {
  useEffect(() => {
    if (!automatico) return;
    const t = setTimeout(() => window.print(), 600);
    return () => clearTimeout(t);
  }, [automatico]);
  return (
    <button type="button" onClick={() => window.print()} className="btn px-4">Salvar PDF / Imprimir</button>
  );
}
