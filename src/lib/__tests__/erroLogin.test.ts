import { describe, expect, it } from "vitest";
import { mensagemErroLogin } from "../erroLogin";

describe("mensagemErroLogin", () => {
  it("conta travada por tentativas não vira 'senha incorreta'", () => {
    expect(mensagemErroLogin({ code: "auth/too-many-requests" })).toMatch(/travado/);
  });
  it("desativado e credencial errada", () => {
    expect(mensagemErroLogin({ code: "auth/user-disabled" })).toMatch(/desativado/);
    expect(mensagemErroLogin({ code: "auth/invalid-credential" })).toMatch(/E-mail ou senha incorretos/);
  });
  it("erro do próprio sistema mostra o texto dele", () => {
    expect(mensagemErroLogin(new Error("Usuário não encontrado no sistema."))).toBe("Usuário não encontrado no sistema.");
  });
  it("código desconhecido aparece para o administrador", () => {
    expect(mensagemErroLogin({ code: "auth/xyz" })).toContain("auth/xyz");
  });
});
