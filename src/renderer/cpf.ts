export function validarCpf(cpf: string): boolean {
  const c = cpf.replace(/\D/g, "");
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  let soma = 0;
  for (let i = 0; i < 9; i++) soma += Number(c[i]) * (10 - i);
  let d1 = (soma * 10) % 11;
  if (d1 === 10) d1 = 0;
  if (d1 !== Number(c[9])) return false;
  soma = 0;
  for (let i = 0; i < 10; i++) soma += Number(c[i]) * (11 - i);
  let d2 = (soma * 10) % 11;
  if (d2 === 10) d2 = 0;
  return d2 === Number(c[10]);
}

export function formatarCpf(cpf: string): string {
  const c = cpf.replace(/\D/g, "").slice(0, 11);
  return c.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
}

export function formatarTelefone(t: string): string {
  const c = t.replace(/\D/g, "").slice(0, 11);
  if (c.length <= 10) return c.replace(/(\d{2})(\d{4})(\d{4})/, "($1) $2-$3");
  return c.replace(/(\d{2})(\d{5})(\d{4})/, "($1) $2-$3");
}

/** Máscara aplicada enquanto o usuário digita (aceita valores parciais). */
export function mascaraCpf(v: string): string {
  const c = v.replace(/\D/g, "").slice(0, 11);
  return c
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
}

export function mascaraTelefone(v: string): string {
  const c = v.replace(/\D/g, "").slice(0, 11);
  if (c.length <= 2) return c.length ? `(${c}` : "";
  const ddd = c.slice(0, 2);
  const resto = c.slice(2);
  const corte = c.length === 11 ? 5 : 4;
  if (resto.length <= corte) return `(${ddd}) ${resto}`;
  return `(${ddd}) ${resto.slice(0, corte)}-${resto.slice(corte)}`;
}
