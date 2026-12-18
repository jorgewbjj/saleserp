"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { eInstalado, eIOS } from "@/components/app-instalado";

type Estado = "carregando" | "sem-suporte" | "instalar" | "bloqueado" | "desligado" | "ligado";

/** Chave pública VAPID (base64url) no formato que o navegador pede. */
function chaveBytes(b64: string) {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

async function registro() {
  return (await navigator.serviceWorker.getRegistration("/")) ?? navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

/** Botão Ativar/Testar/Desativar notificações neste aparelho. */
export function Notificacoes({ servidorLigado }: { servidorLigado: boolean }) {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>("carregando");
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    (async () => {
      // iPhone pelo Safari: notificação só existe com o app instalado na Tela de Início
      if (eIOS() && !eInstalado()) return setEstado("instalar");
      const suporta = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      if (!suporta) return setEstado("sem-suporte");
      if (Notification.permission === "denied") return setEstado("bloqueado");
      const sub = await (await registro()).pushManager.getSubscription().catch(() => null);
      setEstado(sub && Notification.permission === "granted" ? "ligado" : "desligado");
    })();
  }, []);

  async function ativar() {
    setOcupado(true); setMsg(null);
    try {
      // No iPhone o pedido de permissão precisa sair direto do toque no botão
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setEstado(perm === "denied" ? "bloqueado" : "desligado"); return; }
      const { chave } = (await (await fetch("/api/push", { cache: "no-store" })).json()) as { chave: string | null };
      if (!chave) throw new Error("Notificações ainda não configuradas no servidor.");
      const reg = await registro();
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveBytes(chave) }));
      const r = await fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { erro?: string }).erro ?? "Não deu para ativar.");
      setEstado("ligado");
      setMsg({ ok: true, texto: "Pronto! Os avisos vão chegar neste aparelho." });
      router.refresh();
    } catch (e) {
      setMsg({ ok: false, texto: (e as Error).message || "Não deu para ativar." });
    } finally {
      setOcupado(false);
    }
  }

  async function testar() {
    setOcupado(true); setMsg(null);
    try {
      const r = await fetch("/api/push/teste", { method: "POST" });
      const j = (await r.json().catch(() => ({}))) as { erro?: string };
      setMsg(r.ok ? { ok: true, texto: "Teste enviado. Deve chegar em alguns segundos." } : { ok: false, texto: j.erro ?? "Não deu para enviar." });
    } finally {
      setOcupado(false);
    }
  }

  async function desativar() {
    setOcupado(true); setMsg(null);
    try {
      const sub = await (await registro()).pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
      setEstado("desligado");
      router.refresh();
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="space-y-3">
      {estado === "carregando" && <p className="text-sm text-slate-500">Verificando este aparelho…</p>}
      {estado === "instalar" && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          No iPhone, as notificações só funcionam com o app instalado. Siga os passos abaixo e depois abra o <b>Sales ERP</b> pelo ícone da Tela de Início.
        </p>
      )}
      {estado === "sem-suporte" && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Este navegador não aceita notificações. No iPhone, precisa do iOS 16.4 ou mais novo (Ajustes › Geral › Atualização de Software).
        </p>
      )}
      {estado === "bloqueado" && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          As notificações foram bloqueadas neste aparelho.{" "}
          {eIOS()
            ? <>No iPhone: <b>Ajustes › Notificações › Sales ERP</b> e ligue <b>Permitir Notificações</b>.</>
            : <>Toque no cadeado ao lado do endereço › <b>Notificações</b> › <b>Permitir</b>.</>}{" "}
          Depois volte aqui.
        </p>
      )}
      {!servidorLigado && estado !== "carregando" && (
        <p className="text-sm text-slate-500">As notificações ainda não foram ligadas no servidor. Fale com o administrador.</p>
      )}

      {estado === "desligado" && (
        <button type="button" className="btn w-full sm:w-auto" disabled={ocupado || !servidorLigado} onClick={ativar}>
          {ocupado ? "Ativando…" : "🔔 Ativar notificações"}
        </button>
      )}
      {estado === "ligado" && (
        <div className="space-y-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Notificações ativas neste aparelho
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" className="btn" disabled={ocupado} onClick={testar}>Enviar teste</button>
            <button type="button" className="btn-sec" disabled={ocupado} onClick={desativar}>Desativar neste aparelho</button>
          </div>
        </div>
      )}
      {msg && <p role="status" className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{msg.texto}</p>}
    </div>
  );
}
