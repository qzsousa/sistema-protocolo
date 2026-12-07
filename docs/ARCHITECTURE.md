# Arquitetura

## Visão geral
Desktop Electron (Windows) atua como servidor local HTTP/WebSocket na porta 3000. O celular (Android) acessa uma PWA servida pelo desktop na mesma rede Wi-Fi, pareando por QR code com token de sessão.

## Fluxo
1. Funcionária preenche nome/CPF/telefone, setor a visitar e motivo da visita no desktop.
2. Desktop cria registro pendente e sessão com token (expira em 5 min).
3. Desktop exibe QR code com URL `http://<ip>:3000/?token=<token>`.
4. Celular escaneia e carrega dados do atendimento.
5. Pessoa assina no canvas (touch).
6. Celular envia PNG base64 para `/session/:token/assinatura`.
7. Desktop salva PNG em `userData/assinaturas/<id>.png` e atualiza status para `concluido`.
8. Desktop notifica via Socket.IO.

## Persistência
- SQLite em `userData/data/protocolo.db` (node:sqlite).
- Tabela `atendimentos(id, nome, cpf, telefone, setor, motivo, assinatura_path, status, created_at)` — colunas `setor`/`motivo` adicionadas automaticamente em bancos antigos (migração em `db.ts`).

## Segurança
- Token de sessão por atendimento, expiração 5 min, uso único (invalidado após a assinatura ou ao gerar novo QR).
- Servidor bind em 0.0.0.0; rede local confiável.
- Validação de CPF recomendada (frontend).

## Exportação
- CSV em `userData/export.csv`.
- PDF em `userData/export.pdf` (inclui imagens de assinatura).

## Validação
- CPF validado por algoritmo; telefone mínimo 10 dígitos.

## Testes
- Vitest em `tests/`.

## Offline
- Todo processamento local; sem dependência de internet.
