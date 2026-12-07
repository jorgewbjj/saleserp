/**
 * Nome curto do cliente: o "nome chave" mostrado nas telas ("JH INDUSTRIA TEXTIL LTDA." -> "JH").
 * A razão social continua sendo a chave para casar os relatórios importados (Relatório 12,
 * pedidos em aberto); o nome curto é só para exibir e para buscar.
 */
import { normalizarNome } from "./importacao/texto";

/** Nome para mostrar: o curto, se houver; senão a razão social. */
export function nomeCliente(c: { razaoSocial: string; nomeCurto?: string | null }): string {
  return c.nomeCurto?.trim() || c.razaoSocial;
}

// Palavras que descrevem o tipo de empresa e não identificam o cliente
const GENERICAS = new Set([
  "LTDA", "LTD", "LIMITADA", "ME", "EPP", "EIRELI", "MEI", "SA", "CIA", "COMPANHIA", "SOCIEDADE", "ANONIMA",
  "IND", "INDS", "INDUSTRIA", "INDUSTRIAS", "INDUSTRIAL", "COM", "COMERCIO", "COMERCIAL", "COMERCIAIS",
  "TEXTIL", "TEXTEIS", "TEXT", "TEX", "CONFECCOES", "CONFECCAO", "CONFEC", "CONF", "MALHAS", "MALHA", "MALHARIA",
  "TECIDOS", "TECELAGEM", "FIACAO", "FIOS", "BENEFICIAMENTO", "TINTURARIA", "ESTAMPARIA", "LAVANDERIA",
  "VESTUARIO", "ROUPAS", "MODAS", "MODA", "ARTIGOS", "ARTEFATOS", "PRODUTOS", "SERVICOS", "SERV",
  "IMPORTACAO", "EXPORTACAO", "IMPORTADORA", "EXPORTADORA", "IMPORT", "EXPORT", "IMP", "EXP", "DISTRIBUIDORA", "DIST",
  "REPRESENTACOES", "REPRESENTACAO", "REPRES", "PARTICIPACOES", "EMPREENDIMENTOS", "NEGOCIOS", "GRUPO", "HOLDING",
  "FILIAL", "MATRIZ", "DE", "DA", "DO", "DOS", "DAS", "E", "EM", "THE", "AND",
]);

const MAX = 24;

/** Palavras da razão social (mantém acentos), com a forma normalizada para comparar. */
function palavras(razao: string): { txt: string; norm: string }[] {
  const t = razao.toUpperCase()
    .replace(/\bS\s*[/.]\s*A\b\.?/g, " ")   // S/A, S.A.
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return t ? t.split(" ").map((txt) => ({ txt, norm: normalizarNome(txt) })) : [];
}

/** Junta letras soltas do começo: "J H" -> "JH". */
function juntarSiglas(ws: { txt: string; norm: string }[]) {
  let i = 0;
  while (i < ws.length && ws[i].txt.length === 1 && /\p{L}/u.test(ws[i].txt)) i++;
  if (i < 2) return ws;
  const sigla = ws.slice(0, i).map((w) => w.txt).join("");
  return [{ txt: sigla, norm: normalizarNome(sigla) }, ...ws.slice(i)];
}

/** Palavras que identificam o cliente, na ordem; se todas forem genéricas, usa as originais. */
function significativas(razao: string): string[] {
  const todas = juntarSiglas(palavras(razao));
  const boas = todas.filter((w) => w.norm && !GENERICAS.has(w.norm));
  return (boas.length ? boas : todas).map((w) => w.txt);
}

const cortar = (s: string) => (s.length > MAX ? s.slice(0, MAX).trim() : s);

/** Sugestão para um nome só (sem olhar os outros clientes). */
export function sugerirNomeCurto(razao: string): string {
  const ws = significativas(razao);
  return cortar(ws[0] ?? razao.trim());
}

/**
 * Sugestões para uma lista inteira, sem repetir nome:
 * quando dois clientes dariam o mesmo nome, acrescenta a palavra seguinte de cada um
 * até ficarem diferentes; se ainda assim repetir, acrescenta a cidade ou um número.
 * `ocupados` = nomes curtos que já existem (de clientes fora da lista) e não podem ser repetidos.
 */
export function sugerirNomesCurtos(
  clientes: { id: string; razaoSocial: string; cidade?: string | null }[],
  ocupados: Iterable<string> = [],
): Map<string, string> {
  const ws = new Map(clientes.map((c) => [c.id, significativas(c.razaoSocial)]));
  const qtd = new Map(clientes.map((c) => [c.id, 1]));
  const nome = (id: string) => cortar((ws.get(id)!.slice(0, qtd.get(id)).join(" ")) || clientes.find((c) => c.id === id)!.razaoSocial);
  const bloqueados = new Set([...ocupados].map(normalizarNome));

  for (let volta = 0; volta < 8; volta++) {
    const grupos = new Map<string, string[]>();
    for (const c of clientes) {
      const k = normalizarNome(nome(c.id));
      grupos.set(k, [...(grupos.get(k) ?? []), c.id]);
    }
    let mudou = false;
    for (const [k, ids] of grupos) {
      if (ids.length < 2 && !bloqueados.has(k)) continue;
      for (const id of ids) {
        if (qtd.get(id)! < ws.get(id)!.length) { qtd.set(id, qtd.get(id)! + 1); mudou = true; }
      }
    }
    if (!mudou) break;
  }

  // Ainda repetido (razões sociais quase iguais): cidade, depois número
  const final = new Map<string, string>();
  const usados = new Set(bloqueados);
  for (const c of clientes) {
    let n = nome(c.id);
    if (usados.has(normalizarNome(n)) && c.cidade) n = `${n} ${c.cidade.toUpperCase()}`;
    const base = n;
    for (let i = 2; usados.has(normalizarNome(n)); i++) n = `${base} ${i}`;
    usados.add(normalizarNome(n));
    final.set(c.id, n);
  }
  return final;
}
