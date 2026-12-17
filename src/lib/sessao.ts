import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { prisma, type Escopo } from "./db";
import { escopoDoUsuario } from "./escopo";
import { pode, permissoesEfetivas, type Permissao } from "./rbac";

export const COOKIE_SESSAO = "hanier_sessao";
const DURACAO_HORAS = 12;

function segredo() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET ausente ou curto (mínimo 32 caracteres)");
  return new TextEncoder().encode(s);
}

export async function criarTokenSessao(usuarioId: string) {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(usuarioId)
    .setIssuedAt()
    .setExpirationTime(`${DURACAO_HORAS}h`)
    .sign(segredo());
}

export async function lerTokenSessao(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, segredo());
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

export async function gravarCookieSessao(usuarioId: string) {
  const token = await criarTokenSessao(usuarioId);
  (await cookies()).set(COOKIE_SESSAO, token, {
    httpOnly: true,
    sameSite: "lax",
    // Em produção o cookie só trafega por HTTPS. COOKIE_SECURE=false apenas para acesso provisório por http://IP:porta
    secure: process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "false",
    path: "/",
    maxAge: DURACAO_HORAS * 3600,
  });
}

export async function apagarCookieSessao() {
  (await cookies()).delete(COOKIE_SESSAO);
}

export type Sessao = Awaited<ReturnType<typeof obterSessao>>;

/**
 * Usuário logado (relido do banco a cada requisição, então desativar um usuário corta o acesso na hora).
 * cache(): o menu (layout) e a página chamam exigir() na mesma requisição; assim o banco é consultado uma vez só.
 */
export const obterSessao = cache(async function obterSessao() {
  const id = await lerTokenSessao((await cookies()).get(COOKIE_SESSAO)?.value);
  if (!id) return null;
  const usuario = await prisma.usuario.findUnique({
    where: { id },
    select: {
      id: true, nome: true, email: true, papel: true, ativo: true, vendedorId: true,
      permissoesExtra: true, permissoesRemovidas: true,
    },
  });
  if (!usuario || !usuario.ativo) return null;
  const escopo: Escopo = await escopoDoUsuario(usuario);
  return { usuario, escopo, permissoes: permissoesEfetivas(usuario) };
});

/** Use no topo de cada página/ação: redireciona se não logado ou sem permissão. */
export async function exigir(permissao?: Permissao) {
  const sessao = await obterSessao();
  if (!sessao) redirect("/login");
  if (permissao && !pode(sessao.usuario, permissao)) redirect("/sem-acesso");
  return sessao;
}
