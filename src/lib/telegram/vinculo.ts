/** Vínculo entre usuário do sistema e chat privado do Telegram, por código de uso único. */
import { randomInt } from "node:crypto";
import { prisma } from "../db";
import { ALFABETO_CODIGO } from "./formato";

export const VALIDADE_CODIGO_MIN = 30;
/** Código gerado pelo administrador para outra pessoa: dura mais, para dar tempo de mandar e a pessoa abrir. */
export const VALIDADE_CODIGO_ADMIN_MIN = 24 * 60;

export function novoCodigo() {
  let s = "";
  for (let i = 0; i < 8; i++) s += ALFABETO_CODIGO[randomInt(ALFABETO_CODIGO.length)];
  return s;
}

/** Gera (ou troca) o código do usuário. Vale 30 minutos (ou o tempo pedido) e só uma vez. */
export async function gerarCodigo(usuarioId: string, validadeMin = VALIDADE_CODIGO_MIN) {
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const codigo = novoCodigo();
    try {
      await prisma.usuario.update({
        where: { id: usuarioId },
        data: { telegramCodigo: codigo, telegramCodigoExpira: new Date(Date.now() + validadeMin * 60_000) },
      });
      return codigo;
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002") throw e; // P2002 = código repetido: tenta outro
    }
  }
  throw new Error("Não foi possível gerar o código");
}

/** Liga o chat ao usuário dono do código. Um chat só fica ligado a um usuário. */
export async function vincularPorCodigo(codigo: string, chatId: bigint, nomeTelegram: string) {
  const u = await prisma.usuario.findUnique({
    where: { telegramCodigo: codigo.trim().toUpperCase() },
    select: { id: true, nome: true, ativo: true, telegramCodigoExpira: true },
  });
  if (!u || !u.ativo || !u.telegramCodigoExpira || u.telegramCodigoExpira < new Date()) return null;
  await prisma.$transaction([
    prisma.usuario.updateMany({ where: { telegramChatId: chatId, id: { not: u.id } }, data: { telegramChatId: null, telegramNome: null, telegramVinculadoEm: null } }),
    prisma.usuario.update({
      where: { id: u.id },
      data: { telegramChatId: chatId, telegramNome: nomeTelegram.slice(0, 120), telegramVinculadoEm: new Date(), telegramCodigo: null, telegramCodigoExpira: null },
    }),
    prisma.auditoria.create({ data: { usuarioId: u.id, acao: "telegram.vincular", entidade: "usuario", entidadeId: u.id, dados: { telegram: nomeTelegram.slice(0, 120) } } }),
  ]);
  return u;
}

export async function desvincular(usuarioId: string, porId: string | null) {
  await prisma.usuario.update({
    where: { id: usuarioId },
    data: { telegramChatId: null, telegramNome: null, telegramVinculadoEm: null, telegramCodigo: null, telegramCodigoExpira: null },
  });
  await prisma.auditoria.create({ data: { usuarioId: porId, acao: "telegram.desvincular", entidade: "usuario", entidadeId: usuarioId } });
}
