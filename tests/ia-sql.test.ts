import { describe, expect, it } from "vitest";
import { validarSql } from "@/lib/telegram/ia-sql";

describe("validarSql (consulta livre do acesso total)", () => {
  it("aceita SELECT e WITH comerciais", () => {
    expect(validarSql("SELECT ano, mes, SUM(valor) FROM venda_mensal GROUP BY 1,2")).toBeNull();
    expect(validarSql("with x as (select * from cliente) select count(*) from x;")).toBeNull();
    expect(validarSql("SELECT importacao_id FROM venda_mensal")).toBeNull();
  });
  it("recusa escrita, várias consultas e comentários", () => {
    expect(validarSql("DELETE FROM cliente")).toMatch(/SELECT/);
    expect(validarSql("UPDATE cliente SET nome='x'")).toMatch(/SELECT/);
    expect(validarSql("SELECT 1; DROP TABLE cliente")).toMatch(/uma consulta/);
    expect(validarSql("SELECT 1 -- x")).toMatch(/coment/);
    expect(validarSql("SELECT * INTO t2 FROM cliente")).not.toBeNull();
  });
  it("recusa tabelas de sistema e senhas", () => {
    expect(validarSql("SELECT * FROM usuario")).not.toBeNull();
    expect(validarSql("SELECT senha_hash FROM \"usuario\"")).not.toBeNull();
    expect(validarSql("SELECT * FROM auditoria")).not.toBeNull();
    expect(validarSql("SELECT * FROM pg_user")).not.toBeNull();
    expect(validarSql("SELECT set_config('app.escopo_tudo','1',false)")).not.toBeNull();
    expect(validarSql("SELECT * FROM ia_pergunta")).not.toBeNull();
  });
});

import { melhores, notaBusca } from "@/lib/telegram/busca";
describe("busca aproximada", () => {
  it("acha produto escrito de outro jeito", () => {
    expect(notaBusca("ts 1079 lf conc", "TS 1079 LF CONC.", "000123")).toBeGreaterThanOrEqual(90);
    expect(notaBusca("ts1079", "TS 1079 LF CONC")).toBe(90);
    expect(notaBusca("produto ts 1079 conc", "TS 1079 LF CONC")).toBe(80);
    expect(notaBusca("karsten", "KARSTEN S/A")).toBe(90);
    expect(notaBusca("malwee", "KARSTEN S/A")).toBe(0);
  });
  it("fica só com os de nota mais alta", () => {
    const r = melhores(["TS 1079 LF CONC", "TS 1079 LF", "SOLV 1004"], (x) => notaBusca("ts 1079 lf conc", x));
    expect(r.map((x) => x.item)).toEqual(["TS 1079 LF CONC"]);
  });
});
describe("busca aproximada (razão social)", () => {
  it("ignora S/A e LTDA no que a pessoa falou", () => {
    expect(notaBusca("rovitex s/a", "Rovitex")).toBeGreaterThanOrEqual(80);
    expect(notaBusca("karsten sa", "KARSTEN S/A")).toBeGreaterThanOrEqual(80);
  });
});

import { pareceConsulta, separarAgenda } from "@/lib/telegram/agenda-dia";
describe("programação do dia pelo Telegram", () => {
  it("separa empresa e assunto sem IA", () => {
    expect(separarAgenda("Karsten - apresentar TS 1079\nMalwee: cobrar amostra; Escritório")).toEqual([
      { empresa: "Karsten", assunto: "apresentar TS 1079" },
      { empresa: "Malwee", assunto: "cobrar amostra" },
      { empresa: "Escritório", assunto: null },
    ]);
    expect(separarAgenda("1) Rovitex - visita técnica")).toEqual([{ empresa: "Rovitex", assunto: "visita técnica" }]);
  });
  it("reconhece pergunta ao bot", () => {
    expect(pareceConsulta("quanto faturou a karsten?")).toBe(true);
    expect(pareceConsulta("Quais clientes caíram")).toBe(true);
    expect(pareceConsulta("/faturado")).toBe(true);
    expect(pareceConsulta("Karsten - apresentar TS 1079")).toBe(false);
  });
});

import { lerResposta } from "@/lib/telegram/amostras-cobranca";
describe("resposta da cobrança de amostra (sem IA)", () => {
  const hoje = new Date(Date.UTC(2026, 11, 8));
  it("entende situação e data", () => {
    expect(lerResposta("Aprovou, vai fazer pedido", hoje).status).toBe("APROVADA");
    expect(lerResposta("não aprovou, ficou manchado", hoje).status).toBe("REPROVADA");
    expect(lerResposta("cliente sem retorno", hoje).status).toBe("SEM_RETORNO");
    const r = lerResposta("ainda testando, cobrar dia 20/12", hoje);
    expect(r.status).toBe("EM_TESTE");
    expect(r.cobrarEm?.toISOString().slice(0, 10)).toBe("2026-12-20");
    expect(lerResposta("cobrar 05/01", hoje).cobrarEm?.toISOString().slice(0, 10)).toBe("2027-01-05");
  });
});

describe("busca tolerante a erro do áudio", () => {
  it("Lully Polyester acha Luli Malhas", () => {
    expect(notaBusca("Lully Polyester", "LULI MALHAS LTDA", "Luli")).toBeGreaterThan(0);
    expect(notaBusca("luli", "LULI MALHAS LTDA")).toBeGreaterThanOrEqual(90);
    expect(notaBusca("Carsten", "KARSTEN S/A")).toBeGreaterThanOrEqual(90);
    expect(notaBusca("Lully Polyester", "MALWEE MALHAS")).toBe(0);
  });
});
