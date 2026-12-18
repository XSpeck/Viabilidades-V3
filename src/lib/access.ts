import type { AppUser, UserCargo } from "@/types";
import { MODULOS, PAGINAS_AGENDAMENTO, PAGINAS_FINANCEIRO } from "./modulos";

export const PAGE_CARGOS: Record<string, UserCargo[]> = {
  home:             ["adm", "agendamento", "auditor", "usuario"],
  resultados:       ["adm", "usuario"],
  viabilidades:     ["adm", "auditor"],
  auditoria:        ["adm", "auditor"],
  agenda:           ["adm", "auditor"],
  "agenda-tecnica": ["adm", "agendamento"],
  relatorios:       ["adm", "auditor"],
  "analise-rede":   ["adm", "auditor"],
  // "rota-optica" não é por cargo: ADM sempre vê, os demais pela permissão de rede (podeVerRede)
  campo:            ["adm", "tecnico"],
  adm:              ["adm"],
};

export const CARGO_DEFAULT_ROUTE: Record<UserCargo, string> = {
  adm:         "/viabilidades",
  auditor:     "/viabilidades",
  agendamento: "/home",
  usuario:     "/home",
  tecnico:     "/campo",
};

export const CARGO_LABEL: Record<UserCargo, string> = {
  adm:         "ADM",
  auditor:     "Auditor",
  agendamento: "Agendamento",
  usuario:     "Usuário",
  tecnico:     "Técnico",
};

export function getCargo(user: AppUser): UserCargo {
  return user.cargo ?? (user.nivel === 1 ? "auditor" : "usuario");
}

/** "financeiro" não depende só do cargo: adm e técnico entram sempre; os demais precisam do papel_financeiro (auditor_servico ou financeiro), que coexiste com o cargo principal do usuário. */
function canAccessFinanceiro(user: AppUser): boolean {
  const cargo = getCargo(user);
  return cargo === "adm" || cargo === "tecnico" || !!user.papel_financeiro;
}

/** Vê a Rota Óptica (mapa e diagrama) e mexe em rascunhos */
export function podeVerRede(user: AppUser | null | undefined): boolean {
  return !!user && (getCargo(user) === "adm" || !!user.papel_rede);
}

type Permissoes = Pick<AppUser, "cargo" | "adm_master" | "papel_rede">;

/** ADM Master: mexe em outros ADMs, dá a permissão de editar a rede e sempre edita a rede */
export function ehMaster(user: Permissoes | null | undefined): boolean {
  return user?.cargo === "adm" && user.adm_master === true;
}

/** Cadastro, senha e bloqueio: conta de ADM só o Master mexe; as outras, qualquer ADM */
export function podeMexerNaConta(quem: Permissoes | null | undefined, alvo: Permissoes | null | undefined): boolean {
  return ehMaster(quem) || (quem?.cargo === "adm" && alvo?.cargo !== "adm" && alvo?.adm_master !== true);
}

/** Cria, edita e apaga a rede em produção, e aprova rascunhos */
export function podeDesenhar(user: Permissoes | null | undefined): boolean {
  if (!user) return false;
  if (ehMaster(user)) return true;
  // ADM sem nada marcado só existe antes de alguém assumir como Master (assumirMaster marca os outros como Ver)
  return user.papel_rede === "desenho" || (user.cargo === "adm" && user.papel_rede !== "leitura");
}

export function canAccess(user: AppUser | null, page: string): boolean {
  if (!user) return false;
  if (page === "rota-optica") return podeVerRede(user);
  if (!MODULOS.agendamento && PAGINAS_AGENDAMENTO.includes(page)) return false;
  if (!MODULOS.financeiro && PAGINAS_FINANCEIRO.includes(page)) return false;
  if (page === "financeiro") return canAccessFinanceiro(user);
  return PAGE_CARGOS[page]?.includes(getCargo(user)) ?? true;
}
