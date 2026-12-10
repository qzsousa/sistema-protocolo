# Decisões

## Versão 0.3: do `.exe` para o site (dez/2026)

- **Site em vez de aplicativo.** A política de segurança (Azure) do computador da recepção bloqueia
  programas instalados. Um site não depende de instalação nem de liberação no firewall.
- **API no Render mantida.** A escrita continua passando por uma API que valida tudo e guarda a chave
  secreta do Supabase fora do navegador. A leitura vai direto ao Supabase (RLS), sem passar pela API.
- **Fila no navegador.** A recepção não pode parar quando a internet oscila: atendimentos em
  localStorage, arquivos em IndexedDB, envio idempotente (id gerado no cliente, arquivos por SHA-256).
- **Celular pela internet.** O QR aponta para o site público; não depende mais do Wi-Fi do computador.
  Em troca, o celular do visitante precisa de internet (4G ou Wi-Fi) e o QR, da internet da recepção.
  Sem internet, vale a ficha em papel anexada depois.
- **CPF e telefone mascarados no celular.** O link pode ser repassado; o visitante confere os dados
  pelo nome, setor e motivo.
- **Polling em vez de WebSocket.** `GET /status` a cada 2 s durante o QR e recarga incremental da lista
  a cada 20 s. Mais simples no plano gratuito do Render (que dorme) e sem conexão persistente.
- **Busca incremental por `recebido_em`.** Recarregar a lista inteira a cada 20 s estouraria a franquia
  de tráfego do Supabase em poucos meses. O cursor usa a hora do servidor, não a do computador.
- **Vercel.** Escolha do responsável pelo projeto. Atenção: o plano gratuito (Hobby) é só para uso
  pessoal; para produção na URE, confirmar o enquadramento ou usar o Pro. Alternativa sem essa
  restrição: Cloudflare Pages (o site é estático e roda igual lá).
- **Impressão pelo navegador.** `window.print()` com um layout próprio para papel substitui a impressão
  silenciosa e o pdfkit do Electron.
- **Legado removido.** O app Electron, o painel web separado e o site de download saíram do repositório
  (continuam no histórico do git). A API ainda aceita o token do `.exe` durante a transição.

## Versões 0.1 e 0.2 (aplicativo Windows)

- Electron + React, SQLite local (`node:sqlite`, sem build nativo), assinatura por uma página servida
  pelo próprio computador na rede local, sincronização opcional com a nuvem na 0.2.
