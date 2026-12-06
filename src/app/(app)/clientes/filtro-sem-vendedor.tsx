"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** Marcar "só sem vendedor" já filtra, sem botão. */
export function FiltroSemVendedor({ marcado }: { marcado: boolean }) {
  const router = useRouter(), path = usePathname(), sp = useSearchParams();
  return (
    <label className="flex items-center gap-1.5 text-sm">
      <input type="checkbox" defaultChecked={marcado} onChange={(e) => {
        const q = new URLSearchParams(sp.toString());
        if (e.target.checked) q.set("sem", "1"); else q.delete("sem");
        q.delete("ok");
        router.replace(`${path}${q.size ? `?${q}` : ""}`, { scroll: false });
      }} /> só sem vendedor
    </label>
  );
}
