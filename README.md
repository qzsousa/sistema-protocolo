# Sistema Protocolo · URE Leste 3

Registro de visitantes da recepção com assinatura no celular, direto no navegador. Nada para instalar,
e se a internet cair a recepção continua atendendo: os registros sobem sozinhos depois.

| Endereço | O que é |
|---|---|
| `/` | Página de apresentação |
| `/manual/` | Manual de uso e solução de problemas |
| `/app/` | O sistema (login) |
| `/assinar/?t=…` | Página que o visitante abre pelo QR code |

## Estrutura

| Pasta | O que é |
|---|---|
| `web/` | Site (React + Vite + motion), publicado na Vercel |
| `api/` | API Node/Express no Render: escrita, QR, assinaturas, usuários |
| `supabase/migrations/` | Banco: tabelas, histórico protegido, permissões (RLS) |
| `tests/` | Testes do banco (PGlite), da API, CPF e setores |
| `docs/` | Arquitetura e decisões |

Implantação passo a passo (Supabase, Render, Vercel e a saída do `.exe` antigo): [NUVEM.md](NUVEM.md).

## Desenvolvimento

```bash
npm install && npm test

# modo demonstração, sem Supabase (dois terminais):
cd api && npm install && npm run dev:memoria
cd web && npm install && npm run demo     # http://localhost:5173
```

## Versões anteriores

Até a versão 0.2 o sistema era um aplicativo para Windows (Electron). Os instaladores continuam nas
[releases do GitHub](https://github.com/qzsousa/sistema-protocolo/releases) e o código está no
histórico do git (tag `v0.2.0`).
