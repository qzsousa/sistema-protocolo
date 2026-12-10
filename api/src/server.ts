import { criarApp } from "./app";
import { supabaseStore } from "./store";

function env(nome: string, obrigatoria = true): string {
  const v = process.env[nome]?.trim();
  if (!v && obrigatoria) {
    console.error(`Variável de ambiente ${nome} não definida`);
    process.exit(1);
  }
  return v ?? "";
}

const store = supabaseStore(env("SUPABASE_URL"), env("SUPABASE_SECRET_KEY"));

// Token do app .exe: opcional. Mantido durante a transição para o site; remova a variável para desligar.
const tokenHash = env("ESTACAO_TOKEN_SHA256", false);
if (tokenHash && !/^[0-9a-f]{64}$/i.test(tokenHash)) {
  console.error("ESTACAO_TOKEN_SHA256 deve ter 64 caracteres hexadecimais (rode: npm run gerar-token)");
  process.exit(1);
}

// SITE_URL aceita várias origens separadas por vírgula (ex.: produção e localhost).
// PAINEL_URL é o nome antigo, ainda aceito.
const origens = [env("SITE_URL", false), env("PAINEL_URL", false)]
  .join(",").split(",").map((s) => s.trim()).filter(Boolean);
for (const o of origens) {
  try { new URL(o); } catch { console.error(`Origem inválida em SITE_URL/PAINEL_URL: ${o}`); process.exit(1); }
}
if (!origens.length) console.warn("SITE_URL não definida: o site não conseguirá chamar a API (CORS).");

const app = criarApp(store, {
  estacaoId: env("ESTACAO_ID"),
  estacaoTokenSha256: tokenHash || undefined,
  origens,
  linkConvite: env("LINK_CONVITE", false) || (origens[0] ? `${new URL(origens[0]).origin}/app/` : undefined)
});

const porta = Number(process.env.PORT) || 10000;
app.listen(porta, () => console.log(`API do Sistema Protocolo ouvindo na porta ${porta}`));
