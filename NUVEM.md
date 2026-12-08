# Nuvem: Supabase + Render

O app continua funcionando 100% offline. Com a nuvem ligada, ele envia sozinho os registros e as
assinaturas (do celular ou PDF/foto anexada) assim que houver internet. A nuvem guarda tudo como
histórico: exclusões no app viram "excluído" na nuvem, nada é apagado.

```
App (.exe) ── SQLite local + fila ──HTTPS──► API (Render) ──► Supabase (Postgres + Storage)
                                                                  ▲
                                          Painel web (Render) ────┘ login + somente leitura
```

| Pasta | O que é |
|---|---|
| `supabase/migrations/` | Tabelas, auditoria, permissões (RLS) e bucket das assinaturas |
| `api/` | API Node/Express que recebe os dados do app (roda no Render) |
| `painel/` | Painel web React para consultar os registros (site estático no Render) |
| `src/main/sync.ts` | Envio em segundo plano dentro do app |
| `render.yaml` | Blueprint do Render (cria a API e o painel de uma vez) |

---

## 1. Supabase

1. Crie o projeto em <https://supabase.com/dashboard>, região **South America (São Paulo)**.
2. **SQL Editor → New query**: cole o conteúdo de
   `supabase/migrations/20261207120000_nuvem_inicial.sql` e clique em **Run**.
3. **Authentication → Sign In / Providers**:
   - desligue **Allow new users to sign up** (só entra quem for convidado);
   - deixe **Email** ligado.
4. **Authentication → Emails → SMTP Settings**: configure um SMTP próprio (Brevo, Resend, ou o e-mail
   institucional). Sem isso, o Supabase só envia convites para os e-mails da própria equipe do projeto.
5. **Project Settings → API Keys**: anote a **Publishable key** (vai no painel) e crie/anote uma
   **Secret key** (vai só na API; nunca no painel nem no app).

## 2. Token do computador

No repositório:

```bash
cd api
npm install
npm run gerar-token
```

Ele mostra duas coisas: o **token** (vai no app) e o **ESTACAO_TOKEN_SHA256** (vai no Render).
Guarde o token; ele não é exibido de novo. Se perder, gere outro e troque nos dois lugares.

## 3. Render

1. Suba esta branch para o GitHub.
2. Render → **New → Blueprint** → escolha o repositório. Ele lê o `render.yaml` e cria:
   - `sistema-protocolo-api` (Web Service, Node)
   - `sistema-protocolo-painel` (Static Site)
3. Preencha as variáveis:

   **API**

   | Variável | Valor |
   |---|---|
   | `SUPABASE_URL` | `https://<projeto>.supabase.co` |
   | `SUPABASE_SECRET_KEY` | a Secret key do passo 1.5 |
   | `ESTACAO_ID` | já vem `ure-leste3-recepcao` (pode manter) |
   | `ESTACAO_TOKEN_SHA256` | o hash do passo 2 |
   | `PAINEL_URL` | a URL do painel (ex.: `https://sistema-protocolo-painel.onrender.com`) |

   **Painel**

   | Variável | Valor |
   |---|---|
   | `VITE_SUPABASE_URL` | `https://<projeto>.supabase.co` |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | a Publishable key |
   | `VITE_API_URL` | a URL da API (ex.: `https://sistema-protocolo-api.onrender.com`) |

4. Teste: abra `https://<api>.onrender.com/health`. Deve responder `{"ok":true}`.
5. Volte ao Supabase → **Authentication → URL Configuration**:
   - **Site URL** = URL do painel;
   - **Redirect URLs** = adicione a URL do painel.

## 4. Primeiro administrador

1. Supabase → **Authentication → Users → Invite user** com o seu e-mail.
2. **SQL Editor**:

   ```sql
   insert into public.perfis (user_id, email, nome, papel)
   select id, email, 'Seu Nome', 'admin' from auth.users where email = 'seu@email';
   ```

3. Abra o link do e-mail, crie a senha e entre no painel. Os próximos usuários você convida pelo
   próprio painel, em **Usuários**.

## 5. App

1. Instale a nova versão do app.
2. Barra lateral → **Nuvem** → informe o endereço da API e o token → **Conectar**.
3. Todo o histórico que já está no computador começa a subir. O ícone da nuvem mostra o estado:
   verde (sincronizado), âmbar (na fila / sem internet), vermelho (erro).

---

## Como funciona

- **Offline primeiro.** Tudo é gravado no SQLite local. Cada registro tem `sync_status`; cada
  arquivo de assinatura entra na tabela `assinaturas_locais`. É essa a fila.
- **Quando envia.** Ao abrir o app, 2 s depois de cada registro/assinatura/exclusão, a cada 2 min
  e ao voltar da suspensão. Se a nuvem não responde, espera 30 s → 1 → 2 → 5 min.
- **Sem duplicar.** O id de cada atendimento é criado no computador, então reenviar não cria registro
  novo. Arquivos são guardados pelo SHA-256: o mesmo arquivo nunca é gravado duas vezes.
- **Integridade.** A API recalcula o SHA-256 de cada arquivo recebido e recusa se não conferir.
- **Histórico.** `atendimentos_eventos` registra criação, assinatura, alteração e exclusão, com um
  retrato dos dados naquele momento. Triggers impedem apagar ou alterar eventos, assinaturas e o
  log de acessos, inclusive pela própria API.
- **Exclusão.** Com a nuvem ligada, excluir no app tira o registro da tela; ele e a assinatura só
  saem do disco depois de confirmados na nuvem. Com a nuvem desligada, apaga na hora (como antes).
- **Novo anexo.** Anexar outra página assinada não substitui a anterior na nuvem: as duas ficam.
- **Painel.** Login do Supabase, somente leitura (RLS). Assinaturas abrem por link temporário de
  5 minutos. Abrir atendimento, ver assinatura, exportar CSV e imprimir ficam registrados em
  **Acessos** (visível para administradores).

## Limites dos planos gratuitos

- **Render (free):** a API "dorme" após 15 min sem uso e leva ~1 min para acordar. O app espera
  sozinho. O painel (site estático) não dorme.
- **Supabase (free):** o projeto é pausado após 7 dias sem atividade. Com o app aberto em dias
  úteis isso não acontece. O plano gratuito não tem backup diário; o computador continua tendo a
  cópia local de tudo que não foi excluído.

## Desenvolvimento

```bash
npm test                       # inclui testes do banco (PGlite), da API e da sincronização
cd api && npm run build        # API
cd painel && cp .env.example .env.local && npm run dev   # painel em http://localhost:5180
```
