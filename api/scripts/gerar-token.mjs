// Gera o token do computador.
//  - O TOKEN vai no app (tela "Nuvem").
//  - O SHA-256 vai na variável ESTACAO_TOKEN_SHA256 do Render.
import { randomBytes, createHash } from "node:crypto";

const token = randomBytes(32).toString("base64url");
const hash = createHash("sha256").update(token).digest("hex");

console.log("\nToken do computador (cole no app, em Nuvem → Token):\n  " + token);
console.log("\nESTACAO_TOKEN_SHA256 (cole no Render):\n  " + hash + "\n");
console.log("Guarde o token em local seguro; ele não é exibido de novo.\n");
