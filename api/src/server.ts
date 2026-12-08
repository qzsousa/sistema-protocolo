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

const tokenHash = env("ESTACAO_TOKEN_SHA256");
if (!/^[0-9a-f]{64}$/i.test(tokenHash)) {
  console.error("ESTACAO_TOKEN_SHA256 deve ter 64 caracteres hexadecimais (rode: npm run gerar-token)");
  process.exit(1);
}

const app = criarApp(store, {
  estacaoId: env("ESTACAO_ID"),
  estacaoTokenSha256: tokenHash,
  painelUrl: env("PAINEL_URL", false) || undefined
});

const porta = Number(process.env.PORT) || 10000;
app.listen(porta, () => console.log(`API do Sistema Protocolo ouvindo na porta ${porta}`));
