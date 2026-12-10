# Implantação: Supabase + Render + Vercel

```
Navegador da recepção ── site (Vercel) ──► leitura direto no Supabase (login + RLS)
        │  fila local (localStorage + IndexedDB)
        └──HTTPS──► API (Render) ──► Supabase (Postgres + Storage)
Celular do visitante ── /assinar/?t=… ──► API (rotas públicas, token do QR)
```

| Pasta | O que é | Onde roda |
|---|---|---|
| `web/` | Site: landing (`/`), manual (`/manual/`), sistema (`/app/`) e página do celular (`/assinar/`) | Vercel |
| `api/` | API Node/Express: escrita, QR, upload de assinaturas, usuários | Render (free) |
| `supabase/migrations/` | Tabelas, histórico, permissões (RLS), sessões do QR | Supabase |

A ordem abaixo serve tanto para um projeto novo quanto para quem já tem a nuvem da versão 0.2.

---

## 1. Supabase

**Projeto novo:**

1. Crie o projeto em <https://supabase.com/dashboard>, região **South America (São Paulo)**.
2. **SQL Editor → New query**: rode, nesta ordem,
   `supabase/migrations/20261207120000_nuvem_inicial.sql` e `supabase/migrations/20261209120000_site_web.sql`.
3. **Authentication → Sign In / Providers**: desligue **Allow new users to sign up** (só entra quem for
   convidado) e deixe **Email** ligado.
4. **Authentication → Emails → SMTP Settings**: configure um SMTP próprio (Brevo, Resend ou o e-mail
   institucional). Sem isso, o Supabase só envia convites para a própria equipe do projeto.
5. **Project Settings → API Keys**: anote a **Publishable key** (vai no site) e crie uma **Secret key**
   (vai só na API; nunca no site).

**Já usava a nuvem da 0.2:** rode só `20261209120000_site_web.sql`. Ele acrescenta o papel **Recepção**,
a autoria dos registros, as sessões do QR no banco e o índice da busca incremental. Nada do que existe
deixa de funcionar.

## 2. Render (API)

1. Render → **New → Blueprint** → este repositório (lê o `render.yaml`).
2. Variáveis da API:

   | Variável | Valor |
   |---|---|
   | `SUPABASE_URL` | `https://<projeto>.supabase.co` |
   | `SUPABASE_SECRET_KEY` | a Secret key |
   | `ESTACAO_ID` | já vem `ure-leste3-recepcao` (mantenha: é a mesma do `.exe`) |
   | `SITE_URL` | o endereço do site na Vercel (passo 3). Aceita vários, separados por vírgula |
   | `ESTACAO_TOKEN_SHA256` | só enquanto o `.exe` antigo ainda estiver instalado (veja o passo 5) |

3. Teste: `https://<api>.onrender.com/health` responde `{"ok":true}`.

> Se você criou o painel antigo (`sistema-protocolo-painel`) pelo Blueprint, apague esse serviço no
> Render: a pasta `painel/` não existe mais e o build dele vai falhar. O site novo substitui o painel.

## 3. Vercel (site)

1. Vercel → **Add New → Project** → importe este repositório do GitHub.
2. Em **Root Directory**, escolha `web`. O resto (Vite, `npm run build`, saída `dist`, Node 22) vem de
   `web/vercel.json` e `web/package.json`.
3. **Environment Variables** (marque Production e Preview):

   | Variável | Valor |
   |---|---|
   | `VITE_SUPABASE_URL` | `https://<projeto>.supabase.co` |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | a Publishable key |
   | `VITE_API_URL` | `https://<api>.onrender.com` (sem barra no fim) |

   As variáveis `VITE_*` entram no código na hora do build: se mudar alguma depois, faça **Redeploy**.
4. Depois do primeiro deploy, copie o endereço (ex.: `https://sistema-protocolo.vercel.app`) e:
   - no **Render**, ponha em `SITE_URL` (a API reinicia sozinha);
   - no **Supabase → Authentication → URL Configuration**: **Site URL** = o endereço do site, e em
     **Redirect URLs** adicione `https://<site>/app/` (é para onde vão os links de convite e de
     "Esqueci minha senha").

Os cabeçalhos de segurança e de cache estão em `web/vercel.json`.

> **Plano da Vercel:** o plano gratuito (Hobby) é só para uso pessoal e não comercial. Para um sistema
> usado pela URE em produção, confira se ele se enquadra ou use o plano Pro.
>
> **Deploys de preview:** cada branch ganha um endereço próprio (`…-git-<branch>-….vercel.app`). Ele só
> consegue falar com a API se estiver em `SITE_URL`; para testar um preview, acrescente o endereço lá
> (separado por vírgula).

## 4. Primeiro administrador

1. Supabase → **Authentication → Users → Invite user** com o seu e-mail.
2. **SQL Editor**:

   ```sql
   insert into public.perfis (user_id, email, nome, papel)
   select id, email, 'Seu Nome', 'admin' from auth.users where email = 'seu@email';
   ```

3. Abra o link do e-mail, crie a senha e entre em `https://<site>/app/`. Os próximos usuários você
   convida pelo próprio site, em **Usuários** (permissão **Recepção** para quem atende).

## 5. Saída do `.exe` antigo

1. No computador da recepção, abra o `.exe` (versão 0.2) com internet e espere a **Nuvem** ficar verde,
   sem pendentes. Tudo o que estava só no computador sobe, inclusive registros e assinaturas antigos.
2. Confira no site (`/app/` → Histórico) que os atendimentos estão lá, e desinstale o `.exe`.
3. No Render, apague a variável `ESTACAO_TOKEN_SHA256`. A partir daí, só quem entra com login escreve.

---

## Como funciona

- **Escrita pela API, leitura direto no Supabase.** Cadastrar, excluir, anexar e gerar QR passam pela
  API (que valida tudo). O histórico é lido direto do Supabase, protegido por RLS.
- **Fila no navegador.** Cada alteração entra em `localStorage` (`protocolo:fila:v1`) e sobe assim que
  possível: a cada 30 s, ao voltar a internet e ao voltar para a aba. Arquivos anexados esperam no
  IndexedDB (banco `protocolo`) e só saem de lá quando a API confirma. O navegador é avisado para não
  apagar esses dados por falta de espaço (`navigator.storage.persist`).
- **Sem duplicar.** O id do atendimento é gerado no navegador, então reenviar não cria registro novo.
  Arquivos são identificados pelo SHA-256: o mesmo arquivo nunca é gravado duas vezes.
- **Última escrita vence**, por `updated_at`. "Concluído" nunca volta a "pendente" e uma exclusão nunca
  é desfeita.
- **Busca incremental.** A primeira carga traz a lista inteira; as seguintes (a cada 20 s) só o que a
  nuvem recebeu depois da última consulta, pela coluna `recebido_em` (hora do servidor, com 2 min de
  folga). A cada 6 h a lista é refeita do zero. Isso mantém o tráfego do Supabase muito abaixo do
  limite gratuito.
- **QR do celular.** Token aleatório de 32 bytes; o banco guarda só o hash. Vale 5 min e uma vez; um QR
  novo cancela o anterior. O celular vê CPF e telefone mascarados. As rotas públicas têm limite de 60
  requisições por minuto por IP.
- **Histórico.** `atendimentos_eventos` registra criação, assinatura, alteração e exclusão, com autoria
  (`criado_por`, `atualizado_por`). Triggers impedem apagar ou alterar eventos, assinaturas e o log de
  acessos. Excluir no site só marca `deleted_at`.
- **Log de acessos (LGPD).** Abrir assinatura, imprimir e exportar ficam registrados; administradores
  veem em **Acessos**.

| Rota da API | Quem | Para quê |
|---|---|---|
| `POST /v1/sync/atendimentos` | recepção/admin (ou `.exe`, na transição) | cadastrar/alterar/excluir |
| `POST /v1/atendimentos/:id/assinaturas` | recepção/admin (ou `.exe`) | anexar página assinada |
| `POST /v1/atendimentos/:id/sessao` | recepção/admin (ou `.exe`) | gerar QR |
| `GET /v1/atendimentos/:id/status` | recepção/admin (ou `.exe`) | acompanhar até o celular assinar |
| `GET /v1/assinar/:token` | celular (público) | dados do atendimento, mascarados |
| `POST /v1/assinar/:token` | celular (público) | enviar o PNG e concluir |
| `GET/POST/DELETE /v1/painel/usuarios` | admin | convidar, listar e remover usuários |

## Limites dos planos gratuitos

- **Render (free):** a API dorme após 15 min sem uso e leva ~1 min para acordar. Com o site aberto, ele
  chama `/health` a cada 10 min e a mantém acordada; o primeiro QR do dia pode demorar.
- **Supabase (free):** o projeto pausa após 7 dias sem atividade (não acontece com uso em dias úteis).
  Não há backup diário no plano gratuito; exporte o CSV periodicamente se precisar de cópia fora da nuvem.

## Desenvolvimento

```bash
npm install && npm test             # testes do banco (PGlite), da API, CPF e setores
cd api && npm install && npm run dev:memoria   # API de demonstração em memória (porta 10000)
cd web && npm install && npm run demo          # site em http://localhost:5173 (usa a API acima)
```

O modo demonstração não precisa de Supabase: a tela de entrada oferece os três papéis. Para testar o
QR com um celular de verdade, abra o site pelo IP da rede (`http://<ip>:5173/app/`), não por `localhost`.
