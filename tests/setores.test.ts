import { describe, it, expect } from "vitest";
import { SETORES, normalizarSetor } from "../web/src/comum/setores";
import { mascaraCpf, mascaraTelefone } from "../web/src/comum/cpf";

describe("Setores", () => {
  it("tem os 16 setores", () => {
    expect(SETORES).toHaveLength(16);
  });
  it("normaliza maiúsculas, espaços e acentos", () => {
    expect(normalizarSetor(" sefin ")).toBe("SEFIN");
    expect(normalizarSetor("supervisao")).toBe("SUPERVISÃO");
    expect(normalizarSetor("Supervisão")).toBe("SUPERVISÃO");
  });
  it("rejeita setor inexistente ou vazio", () => {
    expect(normalizarSetor("XYZ")).toBeNull();
    expect(normalizarSetor("")).toBeNull();
    expect(normalizarSetor("SEF")).toBeNull();
  });
});

describe("Máscaras", () => {
  it("CPF parcial e completo", () => {
    expect(mascaraCpf("529")).toBe("529");
    expect(mascaraCpf("5299")).toBe("529.9");
    expect(mascaraCpf("5299822")).toBe("529.982.2");
    expect(mascaraCpf("52998224725")).toBe("529.982.247-25");
    expect(mascaraCpf("529.982.247-2599")).toBe("529.982.247-25");
  });
  it("telefone parcial, fixo e celular", () => {
    expect(mascaraTelefone("1")).toBe("(1");
    expect(mascaraTelefone("119")).toBe("(11) 9");
    expect(mascaraTelefone("1134567890")).toBe("(11) 3456-7890");
    expect(mascaraTelefone("11987654321")).toBe("(11) 98765-4321");
  });
});
