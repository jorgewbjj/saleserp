import Link from "next/link";

export default function SemAcesso() {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="card max-w-sm space-y-3 text-center">
        <h1 className="text-lg font-extrabold">Sem acesso</h1>
        <p className="text-sm text-slate-600">Seu usuário não tem permissão para esta tela. Fale com o administrador.</p>
        <Link href="/" className="btn-sec">Voltar ao início</Link>
      </div>
    </main>
  );
}
