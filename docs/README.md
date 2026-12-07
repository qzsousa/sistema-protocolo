# Sistema Protocolo

Aplicativo desktop offline-first para substituir fichas de papel no setor de protocolo.

## Funcionalidades
- Cadastro de atendimento (nome, CPF, telefone, setor a visitar, motivo da visita) com validação.
- Setores: SEGRE, SEMAT, SEFISC, SETEC, SEINTEC, SEOM, ASURE, SEAPE, SEFREP, SEVESC, SEAFIN, SECOMSE, SEFIN, SEPES, SUPERVISÃO, EEC (lista em `src/shared/setores.ts`).
- Assinatura capturada no celular via Wi-Fi local.
- Armazenamento local em SQLite (node:sqlite).
- Exportação CSV e PDF (com assinaturas).
- Geração de QR code para pareamento.
- Atualização automática do histórico via Socket.IO.
- Porta dinâmica (3000-3010) se ocupada.

## Sem internet
O sistema não usa internet. Funciona com Wi-Fi local ou hotspot do próprio PC (Hotspot móvel do Windows). Conecte o celular ao hotspot e gere o QR novamente.

## Execução
- `npm install`
- `npm run dev` (desenvolvimento)
- `npm run build` (build)
- `npm run dist` (gerar .exe)
- `npm start` (executar build)
- `npm test` (testes)

## Estrutura
- `src/main`: processo principal Electron, DB, servidor local, IPC.
- `src/renderer`: interface desktop (React).
- `src/mobile`: PWA de assinatura servida pelo desktop.
- `docs`: documentação.
- `tests`: testes unitários.
