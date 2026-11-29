/**
 * Dados iniciais: 15 usuários com papéis, 10 vendedores em 2 equipes,
 * férias coletivas e (com SEED_DEMO=1) clientes e notas de demonstração.
 * Senha inicial de todos: SEED_SENHA_INICIAL (padrão "Hanier@2026"). Troque após o primeiro acesso.
 * E-mails são provisórios (@hanier.local): ajuste para os reais.
 */
import { PrismaClient, type Papel } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const VENDEDORES = ["Mauro", "Sandro", "Beto", "Felipe", "Jorge", "Mada", "GB", "Otti", "Fred", "Luis"];
const EQUIPE_A = ["Mauro", "Sandro", "Beto", "Felipe", "Mada"];

const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");

async function main() {
  const senhaHash = await bcrypt.hash(process.env.SEED_SENHA_INICIAL ?? "Hanier@2026", 10);

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.escopo_tudo', '1', true)`;

    const usuario = (nome: string, papel: Papel, vendedorId?: string) =>
      tx.usuario.upsert({
        where: { email: `${slug(nome)}@hanier.local` },
        update: { papel, vendedorId: vendedorId ?? null },
        create: { nome, email: `${slug(nome)}@hanier.local`, senhaHash, papel, vendedorId },
      });

    const gerenteA = await usuario("Gerente Comercial 1", "GERENTE");
    const gerenteB = await usuario("Gerente Comercial 2", "GERENTE");
    const equipeA = await tx.equipe.upsert({ where: { nome: "Equipe 1" }, update: { gerenteId: gerenteA.id }, create: { nome: "Equipe 1", gerenteId: gerenteA.id } });
    const equipeB = await tx.equipe.upsert({ where: { nome: "Equipe 2" }, update: { gerenteId: gerenteB.id }, create: { nome: "Equipe 2", gerenteId: gerenteB.id } });

    const vendedorPorNome = new Map<string, string>();
    for (const [ordem, nome] of VENDEDORES.entries()) {
      const equipeId = EQUIPE_A.includes(nome) ? equipeA.id : equipeB.id;
      // Ordem das colunas igual à foto diária
      const v = await tx.vendedor.upsert({
        where: { codigo: nome.toUpperCase() },
        update: { nome, equipeId, ordem },
        create: { nome, codigo: nome.toUpperCase(), equipeId, ordem },
      });
      vendedorPorNome.set(nome, v.id);
      // Jorge é o administrador e também tem carteira própria
      await usuario(nome, nome === "Jorge" ? "ADMIN" : "VENDEDOR", v.id);
    }
    await usuario("Diretoria", "DIRETOR");
    await usuario("Financeiro", "FINANCEIRO");
    await usuario("Faturamento", "FATURAMENTO");

    // Férias coletivas de dezembro/2026 (ajuste as datas reais)
    for (let d = 17; d <= 31; d++) {
      const data = new Date(Date.UTC(2026, 11, d));
      await tx.diaNaoUtil.upsert({ where: { data }, update: {}, create: { data, descricao: "Férias coletivas" } });
    }

    // Metas históricas conhecidas (empresa)
    for (const [ano, mes, valor] of [[2022, 9, 11_433_000], [2023, 3, 14_895_000]] as const) {
      const existe = await tx.meta.findFirst({ where: { ano, mes, vendedorId: null } });
      if (!existe) await tx.meta.create({ data: { ano, mes, valor } });
    }

    if (process.env.SEED_DEMO === "1") {
      const hoje = new Date();
      const ano = hoje.getUTCFullYear(), mes = hoje.getUTCMonth() + 1;
      const clientes = [
        ["Malwee", "Mauro"], ["Rovitex", "Sandro"], ["Marisol", "GB"], ["Nanete", "Beto"],
        ["Farbe", "Felipe"], ["Pettenati", "Otti"], ["GS", "Fred"], ["Staack", "Luis"], ["Anselmi", "Mada"],
        ["Cliente Jorge", "Jorge"],
      ] as const;
      const metaEmpresa = await tx.meta.findFirst({ where: { ano, mes, vendedorId: null } });
      if (!metaEmpresa) await tx.meta.create({ data: { ano, mes, valor: 12_000_000 } });
      let n = 900000;
      for (const [nome, vend] of clientes) {
        const vendedorId = vendedorPorNome.get(vend)!;
        const cli = (await tx.cliente.findFirst({ where: { razaoSocial: nome } }))
          ?? (await tx.cliente.create({ data: { razaoSocial: nome, vendedorId, uf: "SC" } }));
        const metaV = await tx.meta.findFirst({ where: { ano, mes, vendedorId } });
        if (!metaV) await tx.meta.create({ data: { ano, mes, vendedorId, valor: 1_200_000 } });
        for (let dia = 1; dia <= Math.min(hoje.getUTCDate(), 28); dia += 3) {
          const numero = String(n++);
          await tx.notaFiscal.upsert({
            where: { numero_serie: { numero, serie: "1" } }, update: {},
            create: { numero, dataEmissao: new Date(Date.UTC(ano, mes - 1, dia)), valorTotal: 40_000 + ((n * 7919) % 90_000), clienteId: cli.id, vendedorId },
          });
        }
        await tx.programacao.create({
          data: { dataPrevista: new Date(Date.UTC(ano, mes - 1, 28)), valor: 30_000 + ((n * 104729) % 50_000), clienteId: cli.id, vendedorId },
        });
      }
      // Agenda de demonstração na semana atual
      const dow = hoje.getUTCDay();
      const seg = new Date(Date.UTC(ano, mes - 1, hoje.getUTCDate() + (dow === 0 ? 1 : dow === 6 ? 2 : 1 - dow)));
      for (const [i, [nome, vend]] of clientes.entries()) {
        await tx.agendaVisita.create({
          data: { data: new Date(seg.getTime() + (i % 5) * 86_400_000), pessoaId: vendedorPorNome.get(vend)!, descricao: nome },
        });
      }
    }
  }, { timeout: 60_000 });

  const total = await prisma.usuario.count();
  console.log(`Seed concluído: ${total} usuários.`);
}

main().finally(() => prisma.$disconnect());
