import { exigir } from "@/lib/sessao";
import { GestaoEquipe } from "./gestao";

export default async function Equipe({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  await exigir("equipe.gerenciar");
  const { msg } = await searchParams;
  return <GestaoEquipe origem="/equipe" msg={msg?.slice(0, 300)} />;
}
