// "Pronto" do técnico: ele sinaliza que terminou o serviço; quem conclui a demanda continua sendo a central.

interface DemandaMinima { status?: string; tecnicos?: string[]; tecnico?: string; pronto_em?: string }

const EM_ABERTO = ["aberta", "agendada", "em_andamento"];

/** Sinalizada pelo técnico e ainda esperando a central conferir */
export function aguardandoConferencia(d: DemandaMinima): boolean {
  return !!d.pronto_em && EM_ABERTO.includes(d.status ?? "");
}

/** Por que esta pessoa não pode marcar (ou desmarcar) a demanda como pronta; null = pode */
export function motivoNaoPodeSinalizar(d: DemandaMinima, pessoa: { nome?: string; cargo?: string; ativo?: boolean }): { error: string; status: number } | null {
  if (pessoa.ativo === false) return { error: "Usuário desativado.", status: 403 };
  const equipe = d.tecnicos ?? (d.tecnico ? [d.tecnico] : []);
  if (pessoa.cargo !== "adm" && (!pessoa.nome || !equipe.includes(pessoa.nome))) return { error: "Esta demanda não está no seu nome. Toque em Atualizar.", status: 403 };
  if (!EM_ABERTO.includes(d.status ?? "")) return { error: "Esta demanda já foi concluída pela central. Toque em Atualizar.", status: 409 };
  return null;
}
