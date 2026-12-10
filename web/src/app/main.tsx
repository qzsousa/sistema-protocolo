import React from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "motion/react";
import Recepcao from "./Recepcao";
import { useLogin, Entrar, DefinirSenha, SemAcesso, TelaCarregando } from "./Auth";
import "./styles.css";
import "./web.css";

function Raiz() {
  const [estado, sair, senhaDefinida] = useLogin();
  switch (estado.tipo) {
    case "carregando": return <TelaCarregando />;
    case "fora": return <Entrar />;
    case "definir-senha": return <DefinirSenha onPronto={senhaDefinida} />;
    case "sem-acesso": return <SemAcesso email={estado.email} sair={sair} />;
    case "dentro": return <Recepcao key={estado.perfil.user_id} perfil={estado.perfil} sair={sair} />;
  }
}

createRoot(document.getElementById("root")!).render(
  <MotionConfig reducedMotion="user"><Raiz /></MotionConfig>
);
