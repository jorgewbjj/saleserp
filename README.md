# Sales ERP

ERP comercial, multiusuário, com permissões por papel e por carteira.
Fase 1: login, usuários e permissões, clientes, metas, faturado e programado, painel de meta e importação dos PDFs do sistema atual.

## Regras de negócio já embutidas

- **Atingimento = FATURADO / META.** O programado aparece separado e nunca soma no atingido.
- **Forecast** = faturado até hoje ÷ dias úteis decorridos × dias úteis do mês.
- **Dias úteis**: segunda a sexta, menos feriados nacionais, Carnaval e Corpus Christi; 20/11 só a partir de 2026; férias coletivas e outros dias na tabela `dia_nao_util`.

## Permissões

| Papel | Enxerga | Destaques |
| --- | --- | --- |
| Administrador | tudo | único que gerencia usuários |
| Diretor | tudo | define metas, vê margem |
| Gerente comercial | vendedores das equipes que gerencia | vê margem da equipe |
| Vendedor | só a própria carteira | não vê custo/margem |
| Financeiro | tudo | importa PDFs, vê margem e financeiro |
| Faturamento | tudo (operacional) | importa PDFs, lança programado |

- Permissões no formato `modulo.acao` em `src/lib/rbac.ts`. Exceções por usuário pela tela **Usuários**.
- O escopo de carteira é aplicado **no PostgreSQL com Row Level Security** (`prisma/migrations/*_rls_carteira`).
  Toda consulta a clientes, notas, programado e metas deve passar por `comEscopo(...)` (`src/lib/db.ts`);
  fora dele essas tabelas retornam vazio.
- Toda alteração de permissão, login e importação vai para a tabela `auditoria`.

## Importação de PDF

Tela **Importar PDF** → escolhe o tipo (Faturamento, Programado, Clientes) → o sistema lê o PDF e mostra uma prévia
com as linhas reconhecidas e as ignoradas → só grava depois de **Confirmar**. Clientes que não existem são criados pelo nome.
As regras de leitura ficam em `src/lib/importacao/parsers.ts` e serão ajustadas com os PDFs reais.
Há um exemplo em `exemplos/faturamento-exemplo.pdf`.

## Rodar localmente

Requisitos: Node 20+ e PostgreSQL 14+.

```bash
cp .env.example .env          # preencha DATABASE_URL e SESSION_SECRET
npm install
npx prisma migrate deploy     # cria as tabelas e as políticas de segurança
npm run db:seed               # 15 usuários, 10 vendedores em 2 equipes
npm run db:demo               # opcional: clientes e notas de demonstração no mês atual
npm run dev                   # http://localhost:3000
```

Usuários do seed: `<nome>@hanier.local` (ex.: `jorge@hanier.local`, `mauro@hanier.local`, `diretoria@hanier.local`),
senha `SEED_SENHA_INICIAL` (padrão `Hanier@2026`). **Troque e-mails e senhas antes de usar de verdade.**
O usuário do banco usado pela aplicação **não pode ser superusuário**, senão o PostgreSQL ignora o RLS.

## Testes

```bash
npm test          # regras de meta, calendário, permissões e leitura de PDF
npm run typecheck
```

## Levar para o VPS

1. Instale Node 20+, PostgreSQL e um proxy (Nginx ou Caddy com HTTPS).
2. Crie um usuário de banco comum (sem superuser) e o banco `hanier_erp`.
3. `npm ci && npx prisma migrate deploy && npm run db:seed && npm run build`.
4. Rode `npm start` com PM2 ou systemd, atrás do proxy com HTTPS.
5. Gere `SESSION_SECRET` com `openssl rand -hex 32`.

## Atualização automática no VPS

O VPS verifica a branch `main` do GitHub a cada 5 minutos (`deploy/atualizar.sh`, via systemd timer).
Quando há versão nova: backup do banco em `~/backups-erp` (guarda os 20 últimos), baixa o código,
reconstrói e sobe. Se o build falhar, volta para a versão anterior. Histórico em `~/saleserp-deploy.log`.

Instalação (uma vez): chave de leitura no GitHub (Deploy key), `git clone` em `~/saleserp` e
`bash ~/saleserp/deploy/instalar-auto-update.sh`. Forçar agora: `~/saleserp/deploy/atualizar.sh --forcar`.

## Telegram (avisos e consultas)

O bot roda dentro do próprio app (long polling: não precisa abrir porta nem mexer no proxy).

1. No Telegram, fale com o **@BotFather**, mande `/newbot` e guarde o token.
2. No `.env` do servidor: `TELEGRAM_BOT_TOKEN=<token>` e reinicie (`docker compose up -d`).
3. Cada pessoa abre o menu **Telegram** no sistema, toca em **Gerar código** e manda o código ao bot (ou toca no link).

- Consultas: `/faturado`, `/programado`, `/agenda`, `/aniversariantes`, `/tarefas`, `/amostras`, `/cliente nome`, também em frases simples.
  Cada resposta usa o papel e a carteira do usuário (mesmo RLS das telas). Só conversa privada; grupos são ignorados.
- Avisos (dias úteis): manhã (aniversariantes, tarefas do Planejamento vencendo, amostras a cobrar), fim da tarde (resumo do faturado x meta;
  programado separado, nunca como atingido) e programado novo na hora. Horários na tela Telegram (administrador); cada pessoa desliga o que não quer.
- Aviso manual: quem tem `telegram.avisar` (admin, diretor, gerente) escolhe as pessoas e envia pela tela.
- Perguntas livres (opcional): texto sem barra vai para uma IA. Com `GROQ_API_KEY` (plano grátis do Groq, modelo `openai/gpt-oss-120b`)
  ou `ANTHROPIC_API_KEY` (Claude, `claude-opus-5-5`); `IA_PROVEDOR` escolhe se houver as duas e `IA_MODELO` troca o modelo.
  A IA só consulta o banco por ferramentas fixas (`src/lib/telegram/ia-ferramentas.ts`) rodando com o papel e a carteira de quem perguntou.
  Plano grátis do Groq (dez/2026): ~30 pedidos/min, 1.000/dia, 8 mil tokens/min e 200 mil tokens/dia por conta.
  Limite por pessoa por dia em `IA_LIMITE_DIARIO` (padrão 40). Uso e custo estimado na tela Telegram (admin), tabela `ia_pergunta`.
- Áudio: mensagem de voz (até 2 minutos) é transcrita pelo Whisper do Groq (`whisper-large-v3-turbo`, mesma `GROQ_API_KEY`;
  `VOZ_MODELO` troca) e respondida como pergunta escrita, com a mesma carteira e as mesmas travas. O bot mostra o que entendeu.
  Sem `GROQ_API_KEY` o bot pede a pergunta escrita. Plano grátis do Whisper: ~20 áudios/min e 2.000/dia por conta.
- Perguntas de produto: `produtos_do_cliente` (o que o cliente comprou) e `clientes_do_produto` (quem compra o produto), com busca
  aproximada do nome (acentos, espaços, pontuação e S/A não importam).
- **Acesso total no bot** (opção por usuário, o admin liga na tela Telegram): empresa toda, todos os assuntos, sem limite diário,
  inclusive para vendedor ou técnico, e consulta livre só de leitura (`esquema_banco` + `consulta_sql`: transação READ ONLY, 8 s,
  200 linhas, só tabelas comerciais; usuário, auditoria, configuração e registros do bot ficam de fora). Não muda as telas do sistema.
- **Programação do dia** (opção por usuário na tela Telegram): nos dias úteis, no horário do aviso da manhã, o bot pergunta empresa e
  assunto das visitas de hoje. A resposta (texto ou áudio, até 13h, que não pareça pergunta) é entendida pela IA (sem IA: uma visita
  por linha, "empresa - assunto"), a empresa é buscada na lista de clientes (busca aproximada) e as visitas vão para a agenda de hoje.
- **Cobrança de amostras**: no horário de cobrança (padrão 14:00, configurável na tela Telegram), cada amostra (enviada/em teste) que chegou na data de cobrar gera uma mensagem
  para o vendedor dono da amostra (até 8 por pessoa por dia). A resposta (texto ou áudio, de preferência com "Responder" na mensagem)
  atualiza situação, observação (em resultado) e nova data de cobrança (em teste sem data = +7 dias), com confirmação.
  Amostras de quem não tem Telegram ligado vão num aviso diário para quem tem `telegram.avisar`.
- **Amostras pendentes a pedido**: `/amostras`, "quais amostras tenho pendentes?", "amostras do Sandro" ou "da Karsten" trazem a lista numerada (20 por vez, `mais` continua).
  A pessoa responde por texto ou áudio ("1 aprovada, 2 em teste até 10/01, 3 reprovada cor fraca") ou direto ("amostra da Karsten aprovada"): atualiza situação, comentário e data de cobrança.
- **Técnicos** (pessoa da Equipe com tipo Técnico) nunca recebem valores pelo Telegram: faturado, metas, programado, preços e margem
  são cortados no servidor (comandos, avisos e IA), seja qual for o papel do usuário.
- Código em `src/lib/telegram/`. Para testes, `TELEGRAM_API_URL`, `GROQ_BASE_URL` e `ANTHROPIC_BASE_URL` apontam para servidores falsos.

## Próximos passos

- Ajustar os leitores com os PDFs reais do sistema atual.
- Telas de metas por vendedor e de cadastro/edição de cliente e transferência de carteira.
- Troca de senha e redefinição por e-mail.
- Fase 2: pedidos, agenda de visitas e CRM.
