import { describe, it, expect } from "vitest";
import { validarCpf, formatarCpf, formatarTelefone } from "../web/src/comum/cpf";

describe("CPF", () => {
  it("valida CPF correto", () => {
    expect(validarCpf("529.982.247-25")).toBe(true);
  });
  it("rejeita CPF inválido", () => {
    expect(validarCpf("111.111.111-11")).toBe(false);
    expect(validarCpf("123")).toBe(false);
  });
  it("formata CPF", () => {
    expect(formatarCpf("52998224725")).toBe("529.982.247-25");
  });
  it("formata telefone", () => {
    expect(formatarTelefone("11987654321")).toBe("(11) 98765-4321");
  });
});
