export type UserNivel = 1 | 2;
export type UserCargo = "adm" | "auditor" | "agendamento" | "usuario" | "tecnico";
/** Papel adicional do módulo financeiro — não substitui o cargo principal, coexiste com ele (ex: um "auditor" também pode ser "financeiro"). */
export type PapelFinanceiro = "auditor_servico" | "financeiro";
/**
 * Permissão na Rota Óptica, à parte do cargo (o ADM Master edita sem precisar dela):
 * "leitura" vê a rede e mexe só em rascunhos; "desenho" cria, edita e apaga a rede e aprova rascunhos.
 */
export type PapelRede = "leitura" | "desenho";
export const PAPEL_REDE_LABEL: Record<PapelRede, string> = { leitura: "Rede: ver", desenho: "Rede: editar" };

export type FuncaoTecnico = "rede" | "manutencao";
export const FUNCOES_TECNICO_LABEL: Record<FuncaoTecnico, string> = {
  rede: "Técnico de Redes",
  manutencao: "Técnico de Manutenção",
};

export interface AppUser {
  uid: string;
  nome: string;
  login: string;
  nivel: UserNivel;
  cargo?: UserCargo;
  /** ADM Master (cargo "adm" + este campo): o único que mexe em outros ADMs e dá a permissão de editar a rede */
  adm_master?: boolean;
  /** false = desativado (não faz login; continua no histórico) */
  ativo?: boolean;
  /** Só usado quando cargo === "tecnico"; um técnico pode acumular as duas funções. */
  funcoes_tecnico?: FuncaoTecnico[];
  papel_financeiro?: PapelFinanceiro;
  papel_rede?: PapelRede;
}

export type TipoInstalacao = "FTTH" | "Prédio" | "Condomínio";

export type StatusViabilizacao =
  | "pendente"
  | "em_auditoria"
  | "em_revisao"
  | "aprovado"
  | "rejeitado"
  | "utp"
  | "finalizado";

export interface MensagemViabilizacao {
  de: string;
  tipo: "auditoria" | "contestacao" | "resposta";
  texto: string;
  data: string;
}

export type StatusPredio =
  | "aguardando_dados"
  | "pronto_auditoria"
  | "proposta_visita"
  | "agendado"
  | "estruturado"
  | "rejeitado";

export type StatusInstalacao =
  | "aguardando_proposta"       // usuário precisa propor data/período
  | "proposta_enviada"          // usuário enviou, aguardando agendamento analisar
  | "aguardando_confirmacao"    // agendamento alterou, usuário precisa confirmar
  | "agendado"                  // ambos concordaram
  | "instalado";                // instalação concluída, pronto para arquivar

export interface Viabilizacao {
  id: string;
  usuario: string;
  /** uid de quem pediu (pedidos novos); "usuario" segue com o nome para exibição */
  usuario_id?: string;
  nome_cliente?: string;
  telefone_cliente?: string;
  /** Nome do prédio já estruturado achado no local na hora do pedido */
  predio_estruturado?: string;
  plus_code_cliente: string;
  tipo_instalacao: TipoInstalacao;
  urgente: boolean;
  status: StatusViabilizacao;
  auditor_responsavel?: string;
  auditado_por?: string;
  /** uid de quem auditou (decisões novas) */
  auditado_por_id?: string;
  status_predio?: StatusPredio;
  status_busca?: string;
  predio_ftta?: string;
  andar_predio?: string;
  bloco_predio?: string;
  obs_usuario?: string;
  // FTTH
  cto_numero?: string;
  portas_disponiveis?: number;
  menor_rx?: string;
  distancia_cliente?: string;
  localizacao_caixa?: string;
  // FTTA
  cdoi?: string;
  media_rx?: string;
  // Comum FTTH/FTTA
  olt?: string;
  // Agendamento
  nome_sindico?: string;
  contato_sindico?: string;
  nome_cliente_predio?: string;
  contato_cliente_predio?: string;
  apartamento?: string;
  obs_agendamento?: string;
  data_preferencia_visita?: string;
  periodo_preferencia_visita?: string;
  proposta_visita_data?: string;
  proposta_visita_periodo?: string;
  proposta_visita_tecnico?: string;
  data_visita?: string;
  periodo_visita?: string;
  tecnico_responsavel?: string;
  tecnologia_predio?: string;
  giga?: boolean;
  historico_reagendamento?: string;
  data_agendamento?: string;
  status_agendamento?: string;
  checklist_previsita?: {
    sindico_avisado?: boolean;
    portaria_informada?: boolean;
    acesso_confirmado?: boolean;
    data_confirmada?: boolean;
    equipamento_separado?: boolean;
  };
  // Agendamento técnico (instalação FTTH)
  status_instalacao?: StatusInstalacao;
  // Proposta do usuário
  proposta_data?: string;
  proposta_periodo?: string;
  proposta_obs?: string;
  // Resposta do setor de agendamento
  agendamento_data?: string;
  agendamento_periodo?: string;
  agendamento_tecnico?: string;
  agendamento_obs?: string;
  // Valores confirmados (definidos quando ambos concordam)
  data_instalacao?: string;
  periodo_instalacao?: string;
  tecnico_instalacao?: string;
  // Histórico de negociação
  historico_agendamento?: string;
  historico_visita?: string;
  // Motivo
  motivo_rejeicao?: string;
  motivo_desistencia?: string;
  observacoes?: string;
  // Revisão / Contestação
  mensagens?: MensagemViabilizacao[];
  revisao_tipo?: "devolvido" | "contestado" | "reaberto";
  status_anterior?: StatusViabilizacao;
  // Rota do cabo (traçada pelo auditor)
  trajeto_cabo?: { lat: number; lon: number }[];
  trajeto_expira_em?: string;
  // Timestamps
  data_solicitacao?: string;
  data_auditoria?: string;
  data_estruturacao?: string;
  data_finalizacao?: string;
  data_solicitacao_predio?: string;
  status_atualizado_em?: string;
  ag_chegou_em?: string;
  notas_visita?: NotaAtividade[];
}

export interface PredioAtendido {
  id: string;
  condominio: string;
  tecnologia: string;
  localizacao: string;
  observacao?: string;
  estruturado_por: string;
  viabilizacao_id: string;
  giga?: boolean;
  data_estruturacao?: string;
}

export interface PredioSemViabilidade {
  id: string;
  condominio: string;
  localizacao: string;
  observacao: string;
  registrado_por: string;
  data_registro?: string;
}

export interface NotaAtividade {
  texto: string;
  data: string;
  por: string;
}

export const TIPOS_SERVICO_REDE = [
  "Troca de Splitter", "Melhoria de Sinal", "Lançamento de Fibra",
  "Manutenção CTO", "Readequação", "Mutirão", "Migração", "Outro",
] as const;

export type StatusDemanda    = "aberta" | "agendada" | "em_andamento" | "concluida" | "arquivada";
export type PrioridadeDemanda = "baixa" | "media" | "alta" | "urgente";

export interface BairroRede {
  id: string;
  nome: string;
}

export interface DemandaRede {
  id: string;
  tecnicos: string[];
  tipo: string;
  bairro?: string;
  local?: string;
  prioridade: PrioridadeDemanda;
  descricao: string;
  status: StatusDemanda;
  criado_por: string;
  data_criacao: string;
  data_agendamento?: string;
  periodo_agendamento?: string;
  data_conclusao?: string;
  obs_conclusao?: string;
  notas_atividade?: NotaAtividade[];
  /** O técnico sinalizou que terminou (Campo); a central confere e conclui */
  pronto_em?: string;
  pronto_por?: string;
  pronto_obs?: string;
  foto_urls?: string[];
  /** Preenchido quando a demanda é um espelho automático de uma visita de estruturação de prédio/condomínio (ver src/lib/firestore.ts). */
  viabilizacao_id?: string;
}

// =====================
// Financeiro (pagamento de técnicos)
// =====================

export interface TipoServicoFinanceiro {
  id: string;
  nome: string;
  valor: number;
  ativo: boolean;
}

export type StatusServicoFinanceiro = "pendente_auditoria" | "aprovado" | "rejeitado" | "pago";

export interface ServicoFinanceiro {
  id: string;
  tecnico_uid: string;
  tecnico_nome: string;
  tipo_servico_id: string;
  tipo_servico_nome: string;
  valor: number;
  valor_ajustado?: number;
  cliente: string;
  endereco?: string;
  data_servico: string;
  foto_urls?: string[];
  observacoes?: string;
  status: StatusServicoFinanceiro;
  criado_em: string;
  auditado_por?: string;
  auditado_por_nome?: string;
  data_auditoria?: string;
  motivo_rejeicao?: string;
  observacao_auditoria?: string;
  numero_os?: string;
  fechamento_id?: string;
  pago_em?: string;
  /** id do servico rejeitado que este e um reenvio de (opcional). */
  reenviado_de?: string;
  /** Presente quando o Financeiro lança o item direto (bônus, ajuste, reembolso), sem passar pela auditoria. */
  origem?: "avulso";
}

export interface FechamentoPagamento {
  id: string;
  tecnico_uid: string;
  tecnico_nome: string;
  mes_referencia: string;
  total: number;
  servicos_ids: string[];
  fechado_por: string;
  data_fechamento: string;
}
