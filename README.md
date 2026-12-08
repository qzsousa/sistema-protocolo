# Sistema Protocolo · URE Leste 3

Registro de visitantes com assinatura no celular, offline-first (Electron).

## Download

**[⬇ Baixar para Windows (versão mais recente)](https://github.com/qzsousa/sistema-protocolo/releases/latest/download/Sistema-Protocolo-Setup.exe)**

Página do projeto: https://qzsousa.github.io/sistema-protocolo/

## Nuvem

Sincronização com Supabase (via API no Render) e painel web: veja [NUVEM.md](NUVEM.md).

## Desenvolvimento

```bash
npm install
npm run dev      # app em modo desenvolvimento
npm test         # testes
npm run dist     # gera release/Sistema-Protocolo-Setup.exe
```

## Publicar uma nova versão

1. Aumente `version` no `package.json` e rode `npm run dist`.
2. Crie a release no GitHub com o instalador (o nome do arquivo deve continuar `Sistema-Protocolo-Setup.exe`):

```bash
gh release create v0.2.0 release/Sistema-Protocolo-Setup.exe --title "v0.2.0" --notes "O que mudou..."
```

O botão de download do site e o link acima passam a entregar a nova versão automaticamente.
