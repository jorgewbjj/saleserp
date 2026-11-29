/**
 * Carrega o histórico das fotos diárias (set/2022 a nov/2026) em historico_diario e historico_mensal.
 * Pode rodar quantas vezes quiser: atualiza o que já existe.
 * Uso: npm run db:historico
 */
import { PrismaClient } from "@prisma/client";
import { readFileSync } from "node:fs";
import path from "node:path";

const prisma = new PrismaClient();

interface Diario { data: string; meta: number | null; prog: number | null; faturado: number; forecast: number | null }
interface Mensal { ano: number; mes: number; diasUteis: number | null; meta: number | null; faturado: number | null; situacao: string | null }

async function main() {
  const arq = JSON.parse(readFileSync(path.join(__dirname, "dados", "historico-fotos.json"), "utf8")) as { diario: Diario[]; mensal: Mensal[] };
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.escopo_tudo', '1', true)`;
    for (const d of arq.diario) {
      const data = new Date(`${d.data}T00:00:00Z`);
      const v = { meta: d.meta, faturado: d.faturado, programado: d.prog, forecast: d.forecast };
      await tx.historicoDiario.upsert({ where: { data }, create: { data, ...v }, update: v });
    }
    for (const m of arq.mensal) {
      const v = { meta: m.meta, faturado: m.faturado, diasUteis: m.diasUteis, situacao: m.situacao };
      await tx.historicoMensal.upsert({ where: { ano_mes: { ano: m.ano, mes: m.mes } }, create: { ano: m.ano, mes: m.mes, ...v }, update: v });
      // Meta da empresa do mês, se ainda não cadastrada
      if (m.meta && !(await tx.meta.findFirst({ where: { ano: m.ano, mes: m.mes, vendedorId: null } }))) {
        await tx.meta.create({ data: { ano: m.ano, mes: m.mes, valor: m.meta } });
      }
    }
  }, { timeout: 120_000 });
  console.log(`Histórico carregado: ${arq.diario.length} dias, ${arq.mensal.length} meses.`);
}

main().finally(() => prisma.$disconnect());
