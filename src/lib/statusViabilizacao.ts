// =====================
// Situação de uma viabilização vista por quem pediu: um nome, uma cor e, quando for o caso,
// a ação que o atendente precisa fazer. Usado pelos números, filtros, cartões e histórico.
// =====================
import type { Viabilizacao } from "@/types";
import { MODULOS } from "./modulos";

export type ChaveStatus =
  | "fila" | "analise" | "correcao" | "devolvida" | "contestado"
  | "aprovado" | "sem_viab" | "utp"
  | "ag_dados" | "ag_visita" | "confirmar_visita" | "visita_agendada" | "estruturado"
  | "propor_inst" | "proposta_enviada" | "confirmar_inst" | "inst_agendada" | "instalado"
  | "finalizado";

export type GrupoStatus = "analise" | "aprovado" | "sem_viab" | "predio" | "finalizado";

export interface StatusInfo {
  chave: ChaveStatus;
  rotulo: string;
  /** Classes do selo (fundo + texto) */
  cor: string;
  grupo: GrupoStatus;
  /** Preenchido quando o atendente precisa fazer algo */
  acao?: string;
}

const AZUL = "bg-blue-100 text-blue-700";
const VERDE = "bg-green-100 text-green-700";
const LARANJA = "bg-orange-100 text-orange-700";
const AMARELO = "bg-yellow-100 text-yellow-800";
const VERMELHO = "bg-red-100 text-red-700";
const ROXO = "bg-purple-100 text-purple-700";
const CINZA = "bg-gray-100 text-gray-600";

/**
 * Como o pedido deve ser mostrado: com o módulo de agendamento desligado, a etapa antiga de
 * agendamento da instalação (propor data, proposta enviada, agendado) é ignorada — o pedido aparece
 * como aprovado. Os dados no Firebase não mudam (voltam a valer se o módulo for religado).
 */
export function vistaDoPedido<T extends Pick<Viabilizacao, "status_instalacao">>(v: T): T {
  if (MODULOS.agendamento || !v.status_instalacao || v.status_instalacao === "instalado") return v;
  return { ...v, status_instalacao: undefined };
}

/**
 * A recusa (ou o UTP) ainda vale? Pedido recusado, contestado e depois aprovado pode ter ficado com o
 * motivo antigo gravado: aprovado, o motivo não conta mais.
 */
export const recusaVale = (v: Pick<Viabilizacao, "status" | "motivo_rejeicao">) =>
  !!v.motivo_rejeicao && v.status !== "aprovado";

export const ehUtp = (v: Pick<Viabilizacao, "status" | "motivo_rejeicao">) =>
  v.status === "utp" || (recusaVale(v) && v.motivo_rejeicao === "Atendemos UTP");

export const ehCancelado = (v: Pick<Viabilizacao, "motivo_desistencia">) =>
  !!v.motivo_desistencia?.startsWith("Cancelado pelo");

/** Teve viabilidade aprovada (mesmo depois de finalizado pelo atendente) */
export const foiAprovado = (v: Pick<Viabilizacao, "status" | "cto_numero" | "cdoi" | "motivo_rejeicao">) =>
  !recusaVale(v) && (v.status === "aprovado" || !!v.cto_numero || !!v.cdoi);

/** A decisão que o auditor tomou (para o histórico dele) */
export function decisaoDoAuditor(v: Viabilizacao): { rotulo: string; cor: string } {
  if (v.status === "em_auditoria" && v.revisao_tipo === "reaberto") return { rotulo: "Reaberto", cor: AMARELO };
  if (ehUtp(v)) return { rotulo: "UTP", cor: ROXO };
  if (v.status_predio === "estruturado") return { rotulo: "Estruturado", cor: VERDE };
  if (recusaVale(v)) return { rotulo: "Sem viabilidade", cor: VERMELHO };
  if (["aguardando_dados", "pronto_auditoria", "proposta_visita", "agendado"].includes(v.status_predio ?? "")) return { rotulo: "Pediu estrutura", cor: AZUL };
  if (ehCancelado(v)) return { rotulo: "Cancelado", cor: CINZA };
  if (foiAprovado(v)) return { rotulo: "Aprovado", cor: VERDE };
  const s = statusDe(v);
  return { rotulo: s.rotulo, cor: s.cor };
}

/** Como o pedido terminou (para o histórico) */
function fim(v: Viabilizacao): StatusInfo {
  const base = { chave: "finalizado" as const, grupo: "finalizado" as const };
  if (v.status_instalacao === "instalado") return { ...base, rotulo: "Instalado", cor: VERDE };
  if (v.status_predio === "estruturado") return { ...base, rotulo: "Estruturado", cor: VERDE };
  if (ehUtp(v)) return { ...base, rotulo: "UTP", cor: ROXO };
  if (v.motivo_rejeicao) return { ...base, rotulo: "Sem viabilidade", cor: VERMELHO };
  if (ehCancelado(v)) return { ...base, rotulo: "Cancelado", cor: CINZA };
  if (v.motivo_desistencia) return { ...base, rotulo: "Desistência", cor: LARANJA };
  if (foiAprovado(v)) return { ...base, rotulo: "Aprovado", cor: VERDE };
  return { ...base, rotulo: "Finalizado", cor: CINZA };
}

export function statusDe(original: Viabilizacao): StatusInfo {
  const v = vistaDoPedido(original);
  const cond = v.tipo_instalacao === "Condomínio";
  if (v.status === "finalizado" || v.data_finalizacao) return fim(v);

  // Conversa com o auditor vem antes de tudo
  if (v.status === "em_revisao") {
    return v.revisao_tipo === "contestado"
      ? { chave: "contestado", rotulo: "Contestação enviada", cor: AZUL, grupo: "analise" }
      : { chave: "devolvida", rotulo: "Devolvida", cor: LARANJA, grupo: "analise", acao: "O auditor pediu uma correção" };
  }
  if (v.status === "em_auditoria" && v.revisao_tipo === "reaberto") {
    return { chave: "correcao", rotulo: "Em correção", cor: AMARELO, grupo: "analise" };
  }

  // Instalação (inclusive depois do prédio estruturado)
  switch (v.status_instalacao) {
    case "aguardando_proposta": return { chave: "propor_inst", rotulo: "Propor data", cor: LARANJA, grupo: "aprovado", acao: "Informe a data para a instalação" };
    case "proposta_enviada": return { chave: "proposta_enviada", rotulo: "Proposta enviada", cor: AMARELO, grupo: "aprovado" };
    case "aguardando_confirmacao": return { chave: "confirmar_inst", rotulo: "Confirmar data", cor: LARANJA, grupo: "aprovado", acao: "Confirme a nova data da instalação" };
    case "agendado": return { chave: "inst_agendada", rotulo: "Instalação agendada", cor: VERDE, grupo: "aprovado" };
    case "instalado": return { chave: "instalado", rotulo: "Instalado", cor: AZUL, grupo: "aprovado", acao: "Instalação concluída: arquive o pedido" };
  }

  // Estrutura do prédio / condomínio
  switch (v.status_predio) {
    case "aguardando_dados": return { chave: "ag_dados", rotulo: "Dados pendentes", cor: LARANJA, grupo: "predio", acao: `Preencha os dados do ${cond ? "responsável" : "síndico"}` };
    case "pronto_auditoria": return { chave: "ag_visita", rotulo: MODULOS.agendamento ? "Aguardando visita" : "Com a equipe de rede", cor: AZUL, grupo: "predio" };
    case "proposta_visita": return { chave: "confirmar_visita", rotulo: "Confirmar visita", cor: LARANJA, grupo: "predio", acao: "Confirme a data da visita técnica" };
    case "agendado": return { chave: "visita_agendada", rotulo: "Visita agendada", cor: VERDE, grupo: "predio" };
    case "estruturado": return { chave: "estruturado", rotulo: "Estruturado", cor: VERDE, grupo: "aprovado", acao: "Prédio estruturado: faça a viabilidade do cliente" };
  }

  switch (v.status) {
    case "pendente": return { chave: "fila", rotulo: "Na fila", cor: CINZA, grupo: "analise" };
    case "em_auditoria": return { chave: "analise", rotulo: "Em análise", cor: AZUL, grupo: "analise" };
    case "aprovado": return { chave: "aprovado", rotulo: "Aprovado", cor: VERDE, grupo: "aprovado" };
    case "rejeitado": return { chave: "sem_viab", rotulo: "Sem viabilidade", cor: VERMELHO, grupo: "sem_viab" };
    case "utp": return { chave: "utp", rotulo: "UTP", cor: ROXO, grupo: "aprovado" };
    default: return { chave: "analise", rotulo: v.status, cor: CINZA, grupo: "analise" };
  }
}

/** Ordem dos filtros por situação (só aparecem os que têm pedido) */
export const ORDEM_CHAVES: ChaveStatus[] = [
  "fila", "analise", "correcao", "devolvida", "contestado",
  "aprovado", "propor_inst", "proposta_enviada", "confirmar_inst", "inst_agendada", "instalado",
  "ag_dados", "ag_visita", "confirmar_visita", "visita_agendada", "estruturado",
  "sem_viab", "utp",
];

/** Quem precisa de ação primeiro; depois o mais recente */
export function ordenarResultados(lista: Viabilizacao[]): Viabilizacao[] {
  return [...lista].sort((a, b) => {
    const xa = statusDe(a).acao ? 0 : 1;
    const xb = statusDe(b).acao ? 0 : 1;
    if (xa !== xb) return xa - xb;
    return (b.data_solicitacao ?? "").localeCompare(a.data_solicitacao ?? "");
  });
}

/** O pedido ainda está na fila, sem auditor: o atendente pode corrigir ou cancelar */
export const podeMexerNaFila = (v: Viabilizacao) => v.status === "pendente" && !v.auditor_responsavel && !v.status_predio && !v.data_finalizacao;

// ── Resultados que já foram vistos ───────────────────────────

/** Depois de quantos dias um resultado final sai da lista principal do atendente (vai para o histórico) */
export const DIAS_RESULTADO_NA_LISTA = 7;

const CHAVES_FINAIS = new Set<ChaveStatus>(["aprovado", "sem_viab", "utp", "estruturado", "instalado"]);

/** O pedido já tem resposta final (aprovado, sem viabilidade, UTP, estruturado) */
export const ehResultadoFinal = (v: Viabilizacao) => CHAVES_FINAIS.has(statusDe(v).chave);

/** Quando saiu a resposta final */
export function dataDoResultado(v: Viabilizacao): string | undefined {
  if (v.status_predio === "estruturado" && v.data_estruturacao) return v.data_estruturacao;
  return v.data_auditoria ?? v.status_atualizado_em ?? v.data_solicitacao;
}

/** Resultado final com mais de 7 dias: some da lista principal (continua no histórico) */
export function resultadoVencido(v: Viabilizacao, agora = Date.now()): boolean {
  if (!ehResultadoFinal(v)) return false;
  const d = dataDoResultado(v);
  return !!d && agora - Date.parse(d) > DIAS_RESULTADO_NA_LISTA * 86400000;
}
