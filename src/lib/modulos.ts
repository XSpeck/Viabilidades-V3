// =====================
// Módulos que podem ser ligados ou desligados (no futuro, por empresa/licença).
// =====================

export const MODULOS = {
  /**
   * Agendamento da instalação (Agenda Técnica, propostas de data no Meus Resultados) e a
   * Agenda FTTA/UTP de visitas. Desligado: a viabilidade aprovada termina no resultado, e a
   * estrutura de prédio/condomínio vira demanda na Análise da Rede (a equipe de rede agenda e conclui lá).
   * O código continua no projeto para ser religado depois.
   */
  agendamento: false,
  /**
   * Financeiro (serviços prestados, auditoria e pagamento de técnicos). Desligado: a tela some do menu,
   * o técnico não tem área própria e o "papel financeiro" some do cadastro de usuários. Vai ser refeito.
   */
  financeiro: false,
} as const;

/** Telas que só existem com o módulo de agendamento ligado */
export const PAGINAS_AGENDAMENTO = ["agenda", "agenda-tecnica"];

/** Telas que só existem com o módulo financeiro ligado */
export const PAGINAS_FINANCEIRO = ["financeiro"];
