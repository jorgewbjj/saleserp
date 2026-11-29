import { exigir } from "@/lib/sessao";
import { GestaoEquipe } from "./gestao";

export default async function Equipe() {
  await exigir("equipe.gerenciar");
  return <GestaoEquipe />;
}
