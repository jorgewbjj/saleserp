import { NextResponse } from "next/server";
import { obterSessao } from "./sessao";
import { pode, type Permissao } from "./rbac";

/** Sessão para rotas de API: responde 401/403 em JSON em vez de redirecionar. */
export async function sessaoApi(permissao: Permissao) {
  const s = await obterSessao();
  if (!s) return { erro: NextResponse.json({ erro: "Sessão expirada. Entre de novo." }, { status: 401 }) } as const;
  if (!pode(s.usuario, permissao)) return { erro: NextResponse.json({ erro: "Sem permissão." }, { status: 403 }) } as const;
  return { s } as const;
}
