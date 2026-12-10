# Arquitetura

## Visão geral

Site estático (Vercel) com três aplicações React montadas pelo Vite: a landing e o manual
(`web/src/site`), o sistema da recepção (`web/src/app`) e a página do celular (`web/src/assinar`).
A escrita passa por uma API Express no Render; a leitura vai direto ao Supabase com login e RLS.

## Fluxo de um atendimento

1. A recepção digita o CPF. A lista já carregada procura o cadastro (CPF é a chave da pessoa).
2. Confirmados os dados, o atendimento é criado no navegador (id UUID gerado ali), entra na fila e
   aparece na hora na lista. A fila sobe para `POST /v1/sync/atendimentos`.
3. "Gerar QR" garante que o registro já está na nuvem e pede `POST /v1/atendimentos/:id/sessao`:
   token de 32 bytes, só o hash no banco, válido por 5 min e uma vez.
4. O celular abre `/assinar/?t=TOKEN`, lê os dados mascarados (`GET /v1/assinar/:token`), assina num
   canvas e envia o PNG recortado (`POST /v1/assinar/:token`). O banco conclui o atendimento.
5. A recepção consulta `GET /v1/atendimentos/:id/status` a cada 2 s enquanto o QR está na tela e
   mostra o sucesso. Assinaturas que chegam depois aparecem na recarga incremental da lista.

## Dados no navegador

| Onde | Chave | Conteúdo |
|---|---|---|
| localStorage | `protocolo:fila:v1` | atendimentos ainda não confirmados pela API |
| localStorage | `protocolo:cache:v2` | cópia da lista (para abrir sem internet) + cursor `recebido_em` |
| IndexedDB | banco `protocolo`, loja `anexos` | arquivos anexados esperando envio |

Se faltar espaço, a fila tem prioridade: o cache da lista é descartado (a nuvem refaz).

## Banco (Supabase)

- `atendimentos`: um registro por visita; `deleted_at` em vez de apagar; `recebido_em` é a hora do
  servidor da última alteração (cursor da busca incremental).
- `atendimentos_eventos`, `assinaturas`, `acessos_log`: só inserção (triggers impedem alterar/apagar).
- `sessoes_assinatura`: QR codes (hash do token, validade, uso).
- `perfis`: papel de cada usuário (`leitura`, `recepcao`, `admin`).
- Funções `SECURITY DEFINER` executáveis só pelo `service_role` (a API).

## Impressão

A ficha e o relatório são renderizados num portal (`#impressao`) visível só em `@media print` e
impressos com `window.print()`. As assinaturas são recortadas num canvas antes de imprimir.

## Testes

- `tests/` (Vitest): SQL real no PGlite (com e sem auto-exposição), API com store em memória, CPF e setores.
- Ponta a ponta: roteiros com puppeteer-core contra o modo demonstração (`npm run dev:memoria` + `npm run demo`).
