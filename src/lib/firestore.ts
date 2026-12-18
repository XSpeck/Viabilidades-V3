import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  getDoc,
  setDoc,
  query,
  where,
  orderBy,
  serverTimestamp,
  Timestamp,
  deleteField,
  arrayUnion,
  writeBatch,
  runTransaction,
  onSnapshot,
} from "firebase/firestore";
import { auth, db } from "./firebase";
import { deleteFotos } from "./cloudinary";
import { MODULOS } from "./modulos";
import { descricaoEstrutura } from "./descricaoEstrutura";
import { lerColecao, marcarMudanca } from "./colecaoVersionada";
import type {
  Viabilizacao,
  PredioAtendido,
  PredioSemViabilidade,
  StatusViabilizacao,
  TipoInstalacao,
  MensagemViabilizacao,
  DemandaRede,
  BairroRede,
  StatusDemanda,
  PrioridadeDemanda,
  NotaAtividade,
} from "@/types";

// =====================
// Session cache — evita releituras a cada navegação
// =====================
const CACHE_TTL      = 5  * 60 * 1000; // 5 min  — queries filtradas
const CACHE_TTL_LONG = 15 * 60 * 1000; // 15 min — full scans (relatorios)

function getCached<T>(key: string, ttl = CACHE_TTL): T | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const { data, ts } = JSON.parse(raw) as { data: T; ts: number };
    if (Date.now() - ts > ttl) { sessionStorage.removeItem(key); return null; }
    return data;
  } catch { return null; }
}

function setCache<T>(key: string, data: T): void {
  try { sessionStorage.setItem(key, JSON.stringify({ data, ts: Date.now() })); } catch {}
}

function bustCache(...keys: string[]): void {
  try { keys.forEach((k) => sessionStorage.removeItem(k)); } catch {}
}

// getViabilizacoesRelatorio cacheia por intervalo de datas (chave dinâmica) — não dá
// pra invalidar por nome exato, então limpamos qualquer entrada de relatório em cache.
function bustCacheRelatorios(): void {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i);
      if (key?.startsWith("viab_relatorio_")) sessionStorage.removeItem(key);
    }
  } catch {}
}

export function bustCacheAuditoria()    { bustCache("viab_audit_v1"); }
export function bustCacheResultados()   { bustCache("viab_user_v1"); }
export function bustCacheAgenda()       { bustCache("viab_agendamentos_v1", "viab_demandas_agendadas_v1"); }
export function bustCacheAgendaTecnica(){ bustCache("viab_instalacoes_pendentes_v1", "viab_instalacoes_arquivadas_v1"); }
export function bustCacheAnaliseRede()  { bustCache("viab_demandas_rede_v1", "viab_demandas_agendadas_v1"); }

// =====================
// Helpers
// =====================

// Remove campos undefined antes de enviar ao Firestore (null é válido — significa limpar o campo)
function stripUndefined(obj: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(obj).filter(([, v]) => v !== undefined)
  );
}

function fromFirestore<T>(doc: { id: string; data(): Record<string, unknown> }): T {
  const data = doc.data();
  // Converter Timestamps para ISO strings
  const converted: Record<string, unknown> = { id: doc.id };
  for (const [key, value] of Object.entries(data)) {
    if (value instanceof Timestamp) {
      converted[key] = value.toDate().toISOString();
    } else {
      converted[key] = value;
    }
  }
  return converted as T;
}

// Normaliza DemandaRede: migra dados antigos com tecnico (string) para tecnicos (array)
function fromFirestoreDemanda(doc: { id: string; data(): Record<string, unknown> }): DemandaRede {
  const raw = fromFirestore<Record<string, unknown>>(doc);
  if (!raw.tecnicos && raw.tecnico) {
    raw.tecnicos = [raw.tecnico];
  }
  return raw as unknown as DemandaRede;
}

// =====================
// Viabilizações
// =====================

export async function createViabilizacao(
  data: Omit<Viabilizacao, "id" | "data_solicitacao">
): Promise<string> {
  const clean = stripUndefined(data as Record<string, unknown>);
  const ref = await addDoc(collection(db, "viabilizacoes"), {
    ...clean,
    data_solicitacao: serverTimestamp(),
  });
  bustCache("viab_all_viabilizacoes_v1", "viab_user_v1", "viab_audit_v1", "viab_instalacoes_pendentes_v1", "viab_instalacoes_arquivadas_v1");
  return ref.id;
}

/** Pedidos ainda sem resposta no mesmo local (Plus Code completo ou curto) */
export async function pedidosAbertosNoLocal(codigos: string[]): Promise<Viabilizacao[]> {
  const unicos = [...new Set(codigos.filter(Boolean))];
  if (!unicos.length) return [];
  const snap = await getDocs(query(collection(db, "viabilizacoes"), where("plus_code_cliente", "in", unicos)));
  return snap.docs
    .map((d) => fromFirestore<Viabilizacao>(d))
    .filter((v) => !v.data_finalizacao && ["pendente", "em_auditoria", "em_revisao"].includes(v.status));
}

/** Posição do pedido na fila de auditoria (1 = próximo); null se já saiu da fila */
export async function posicaoNaFila(id: string): Promise<number | null> {
  const fila = await getViabilizacoesPendentes();
  const i = fila.findIndex((v) => v.id === id);
  return i < 0 ? null : i + 1;
}

// Filtragem feita client-side para evitar índices compostos complexos

export async function getViabilizacoesPendentes(): Promise<Viabilizacao[]> {
  const q = query(
    collection(db, "viabilizacoes"),
    where("status", "==", "pendente")
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => fromFirestore<Viabilizacao>(d))
    .filter((v) => !v.auditor_responsavel && v.status_predio !== "agendado")
    .sort((a, b) => {
      if (a.urgente !== b.urgente) return a.urgente ? -1 : 1;
      return (a.data_solicitacao ?? "") < (b.data_solicitacao ?? "") ? -1 : 1;
    });
}

export async function getViabilizacoesAuditor(auditorNome: string): Promise<Viabilizacao[]> {
  const cached = getCached<Viabilizacao[]>("viab_audit_v1");
  if (cached) return cached;
  const [snap1, snap2] = await Promise.all([
    getDocs(query(
      collection(db, "viabilizacoes"),
      where("status", "==", "em_auditoria"),
      where("auditor_responsavel", "==", auditorNome)
    )),
    getDocs(query(
      collection(db, "viabilizacoes"),
      where("status", "==", "em_revisao"),
      where("auditor_responsavel", "==", auditorNome)
    )),
  ]);
  const items = [
    ...snap1.docs.map((d) => fromFirestore<Viabilizacao>(d)),
    ...snap2.docs
      .map((d) => fromFirestore<Viabilizacao>(d))
      .filter((v) => v.revisao_tipo === "contestado"),
  ];
  const result = items
    .filter((v) => v.status_predio !== "agendado")
    .sort((a, b) => {
      if (a.urgente !== b.urgente) return a.urgente ? -1 : 1;
      return (a.data_solicitacao ?? "") < (b.data_solicitacao ?? "") ? -1 : 1;
    });
  setCache("viab_audit_v1", result);
  return result;
}

// Base compartilhada entre getViabilizacoesUsuario e getViabilizacoesHistorico
// — uma única query por sessão, cache de 5 min.
async function _fetchViabilizacoesUsuario(ids: string[]): Promise<Viabilizacao[]> {
  // O cache guarda de quem é a lista: outro login na mesma aba não enxerga a do anterior
  const dono = ids.join("|");
  const cached = getCached<{ dono: string; itens: Viabilizacao[] }>("viab_user_v1");
  if (cached && cached.dono === dono && Array.isArray(cached.itens)) return cached.itens;
  // Pedidos novos levam o id do login (usuario_id); os antigos só têm o nome em "usuario"
  const [porNome, porId] = await Promise.all([
    getDocs(query(collection(db, "viabilizacoes"), where("usuario", "in", ids))),
    getDocs(query(collection(db, "viabilizacoes"), where("usuario_id", "in", ids))),
  ]);
  const vistos = new Map<string, Viabilizacao>();
  for (const d of [...porNome.docs, ...porId.docs]) vistos.set(d.id, fromFirestore<Viabilizacao>(d));
  const data = [...vistos.values()]
    .sort((a, b) => (a.data_solicitacao ?? "") > (b.data_solicitacao ?? "") ? -1 : 1);
  setCache("viab_user_v1", { dono, itens: data });
  return data;
}

export async function getViabilizacoesUsuario(usernames: string[]): Promise<Viabilizacao[]> {
  const ids = [...new Set(usernames.filter(Boolean))];
  const all = await _fetchViabilizacoesUsuario(ids);
  return all.filter((v) => !v.data_finalizacao);
}

/** Status de quem ainda aparece no Meus Resultados (arquivado = "finalizado" fica só no histórico) */
const STATUS_EM_ABERTO: StatusViabilizacao[] = ["pendente", "em_auditoria", "em_revisao", "aprovado", "rejeitado", "utp"];

/**
 * Meus Resultados ao vivo: lê só os pedidos ainda não arquivados e depois só o que muda
 * (antes eram todos os pedidos do atendente, duas vezes, a cada 3 min).
 */
export function ouvirMeusPedidos(
  nomes: string[], uid: string,
  aoMudar: (lista: Viabilizacao[]) => void, aoErrar: (e: Error) => void,
): () => void {
  const porNome = new Map<string, Viabilizacao>();
  const porId = new Map<string, Viabilizacao>();
  let prontos = 0;
  const emitir = () => {
    if (prontos < 2) return;
    const todos = new Map([...porNome, ...porId]);
    aoMudar([...todos.values()].filter((v) => !v.data_finalizacao)
      .sort((a, b) => (a.data_solicitacao ?? "") > (b.data_solicitacao ?? "") ? -1 : 1));
  };
  const ouvir = (campo: string, valores: string[], mapa: Map<string, Viabilizacao>) => {
    let primeira = true;
    return onSnapshot(
      query(collection(db, "viabilizacoes"), where(campo, "in", valores), where("status", "in", STATUS_EM_ABERTO)),
      (snap) => {
        mapa.clear();
        for (const d of snap.docs) mapa.set(d.id, fromFirestore<Viabilizacao>(d));
        if (primeira) { primeira = false; prontos++; }
        emitir();
      },
      aoErrar,
    );
  };
  // pedidos novos têm usuario_id; os antigos só o nome em "usuario"
  const a = ouvir("usuario", [...new Set(nomes.filter(Boolean))].slice(0, 5), porNome);
  const b = uid ? ouvir("usuario_id", [uid], porId) : (prontos++, () => {});
  return () => { a(); b(); };
}

export async function getViabilizacoesHistorico(usernames: string[]): Promise<Viabilizacao[]> {
  const ids = [...new Set(usernames.filter(Boolean))];
  return _fetchViabilizacoesUsuario(ids);
}

export async function getAgendamentos(): Promise<Viabilizacao[]> {
  const cached = getCached<Viabilizacao[]>("viab_agendamentos_v1");
  if (cached) return cached;
  const q = query(
    collection(db, "viabilizacoes"),
    where("status_predio", "==", "agendado")
  );
  const snap = await getDocs(q);
  const data = snap.docs
    .map((d) => fromFirestore<Viabilizacao>(d))
    .filter((v) => v.status_agendamento === "pendente")
    .sort((a, b) => (a.data_visita ?? "") < (b.data_visita ?? "") ? -1 : 1);
  setCache("viab_agendamentos_v1", data);
  return data;
}

export async function getFtthPendenteBusca(): Promise<Viabilizacao[]> {
  const q = query(
    collection(db, "viabilizacoes"),
    where("tipo_instalacao", "==", "FTTH"),
    where("status", "==", "pendente")
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => fromFirestore<Viabilizacao>(d))
    .filter((v) => !v.status_busca)
    .sort((a, b) => {
      if (a.urgente !== b.urgente) return a.urgente ? -1 : 1;
      return (a.data_solicitacao ?? "") < (b.data_solicitacao ?? "") ? -1 : 1;
    });
}

export async function updateViabilizacao(
  id: string,
  data: Partial<Viabilizacao>
): Promise<void> {
  const ref = doc(db, "viabilizacoes", id);
  const clean = stripUndefined(data as Record<string, unknown>);
  await updateDoc(ref, { ...clean, status_atualizado_em: new Date().toISOString() });
  bustCache(
    "viab_all_viabilizacoes_v1",
    "viab_user_v1",
    "viab_instalacoes_pendentes_v1",
    "viab_instalacoes_arquivadas_v1",
    "viab_audit_v1",
    "viab_agendamentos_v1",
  );
  bustCacheRelatorios();
}

/**
 * Pega o pedido da fila numa transação: só funciona se ele ainda está livre.
 * Evita dois auditores com o mesmo pedido e pegar um pedido que o atendente acabou de cancelar.
 */
export async function pegarViabilizacao(id: string, auditor: string): Promise<void> {
  const ref = doc(db, "viabilizacoes", id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("Este pedido não existe mais.");
    const v = snap.data() as Partial<Viabilizacao>;
    if (v.data_finalizacao || v.status === "finalizado") throw new Error("O atendente cancelou este pedido.");
    if (v.auditor_responsavel && v.auditor_responsavel !== auditor) throw new Error(`${v.auditor_responsavel} já pegou este pedido.`);
    if (v.status !== "pendente" && v.auditor_responsavel !== auditor) throw new Error("Este pedido já saiu da fila.");
    tx.update(ref, { status: "em_auditoria", auditor_responsavel: auditor, status_atualizado_em: new Date().toISOString() });
  });
  bustCache("viab_all_viabilizacoes_v1", "viab_user_v1", "viab_audit_v1");
  bustCacheRelatorios();
}

/** Ordem da fila: urgentes primeiro, depois o mais antigo */
export function ordenarFila(lista: Viabilizacao[]): Viabilizacao[] {
  return [...lista].sort((a, b) => {
    if (a.urgente !== b.urgente) return a.urgente ? -1 : 1;
    return (a.data_solicitacao ?? "").localeCompare(b.data_solicitacao ?? "");
  });
}

/** Fila ao vivo: chama "aoMudar" a cada pedido que entra ou sai. Devolve a função que para de ouvir. */
export function ouvirFila(aoMudar: (fila: Viabilizacao[]) => void, aoErrar: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, "viabilizacoes"), where("status", "==", "pendente")),
    (snap) => aoMudar(ordenarFila(
      snap.docs.map((d) => fromFirestore<Viabilizacao>(d)).filter((v) => !v.auditor_responsavel && v.status_predio !== "agendado" && !v.data_finalizacao),
    )),
    aoErrar,
  );
}

/** Pedidos sendo analisados agora (quem pegou o quê), ao vivo */
export function ouvirEmAnalise(aoMudar: (lista: Viabilizacao[]) => void, aoErrar: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, "viabilizacoes"), where("status", "==", "em_auditoria")),
    (snap) => aoMudar(
      snap.docs.map((d) => fromFirestore<Viabilizacao>(d))
        .filter((v) => v.auditor_responsavel && !v.data_finalizacao)
        .sort((a, b) => (a.status_atualizado_em ?? "").localeCompare(b.status_atualizado_em ?? "")),
    ),
    aoErrar,
  );
}

export async function devolverViabilizacao(id: string): Promise<void> {
  await updateDoc(doc(db, "viabilizacoes", id), {
    status: "pendente",
    auditor_responsavel: null,
    status_atualizado_em: new Date().toISOString(),
  });
  bustCache("viab_all_viabilizacoes_v1", "viab_user_v1", "viab_audit_v1", "viab_agendamentos_v1");
}

export async function deleteViabilizacao(id: string): Promise<void> {
  await deleteDoc(doc(db, "viabilizacoes", id));
  await excluirDemandaEstrutura(id);
  bustCache("viab_all_viabilizacoes_v1", "viab_user_v1", "viab_audit_v1", "viab_instalacoes_pendentes_v1", "viab_instalacoes_arquivadas_v1");
}

/**
 * Aprovar apaga o motivo de uma recusa anterior (pedido recusado, contestado e revisto): com o motivo
 * gravado, o atendente não via os dados aprovados e o histórico contava como "Sem viabilidade".
 */
const SEM_RECUSA = { motivo_rejeicao: deleteField() } as unknown as Partial<Viabilizacao>;

export async function aprovarFTTH(
  id: string,
  dados: {
    cto_numero: string;
    portas_disponiveis: number;
    menor_rx: string;
    distancia_cliente: string;
    localizacao_caixa: string;
    observacoes?: string;
    olt?: string;
    tipo_instalacao?: TipoInstalacao;
    nome_cliente?: string;
  },
  auditadoPor: string,
  auditorId?: string
): Promise<void> {
  // aprovação e início do agendamento da instalação numa escrita só (nunca fica "pela metade")
  await updateViabilizacao(id, {
    status: "aprovado",
    ...(MODULOS.agendamento ? { status_instalacao: "aguardando_proposta" as const } : {}),
    auditado_por: auditadoPor,
    auditado_por_id: auditorId,
    data_auditoria: new Date().toISOString(),
    ...dados,
    ...SEM_RECUSA,
  });
}

export async function aprovarFTTA(
  id: string,
  dados: {
    cdoi: string;
    predio_ftta: string;
    portas_disponiveis: number;
    media_rx: string;
    observacoes?: string;
    olt?: string;
    tipo_instalacao?: TipoInstalacao;
    nome_cliente?: string;
  },
  auditadoPor: string,
  auditorId?: string
): Promise<void> {
  // aprovação e início do agendamento da instalação numa escrita só (nunca fica "pela metade")
  await updateViabilizacao(id, {
    status: "aprovado",
    ...(MODULOS.agendamento ? { status_instalacao: "aguardando_proposta" as const } : {}),
    auditado_por: auditadoPor,
    auditado_por_id: auditorId,
    data_auditoria: new Date().toISOString(),
    ...dados,
    ...SEM_RECUSA,
  });
}

export async function rejeitarViabilizacao(
  id: string,
  motivo: string,
  auditadoPor: string,
  auditorId?: string
): Promise<void> {
  await updateViabilizacao(id, {
    status: "rejeitado",
    motivo_rejeicao: motivo,
    auditado_por: auditadoPor,
    auditado_por_id: auditorId,
    data_auditoria: new Date().toISOString(),
  });
}

export async function marcarUTP(id: string, auditadoPor: string, auditorId?: string): Promise<void> {
  await updateViabilizacao(id, {
    status: "utp",
    ...(MODULOS.agendamento ? { status_instalacao: "aguardando_proposta" as const } : {}),
    motivo_rejeicao: "Atendemos UTP",
    auditado_por: auditadoPor,
    auditado_por_id: auditorId,
    data_auditoria: new Date().toISOString(),
  });
}

/** O auditor tira o pedido do caminho sem apagar: vai para o histórico como "Cancelado" */
export async function cancelarPeloAuditor(id: string, motivo: string, auditor: string, auditorId?: string): Promise<void> {
  await updateViabilizacao(id, {
    status: "finalizado" as StatusViabilizacao,
    motivo_desistencia: `Cancelado pelo auditor${motivo.trim() ? `: ${motivo.trim()}` : ""}`,
    data_finalizacao: new Date().toISOString(),
    auditado_por: auditor,
    auditado_por_id: auditorId,
    data_auditoria: new Date().toISOString(),
  });
}

/** Pedidos com este auditor (em análise ou em revisão), ao vivo */
export function ouvirAuditoria(auditorNome: string, aoMudar: (lista: Viabilizacao[]) => void, aoErrar: (e: Error) => void): () => void {
  const partes: Record<string, Viabilizacao[]> = {};
  const juntar = () => {
    const todos = [...(partes.a ?? []), ...(partes.r ?? [])];
    aoMudar(todos.sort((x, y) => {
      if (x.urgente !== y.urgente) return x.urgente ? -1 : 1;
      return (x.data_solicitacao ?? "").localeCompare(y.data_solicitacao ?? "");
    }));
  };
  const ouvir = (status: string, chave: string) => onSnapshot(
    query(collection(db, "viabilizacoes"), where("status", "==", status), where("auditor_responsavel", "==", auditorNome)),
    (snap) => { partes[chave] = snap.docs.map((d) => fromFirestore<Viabilizacao>(d)); juntar(); },
    aoErrar,
  );
  const a = ouvir("em_auditoria", "a");
  const r = ouvir("em_revisao", "r");
  return () => { a(); r(); };
}

/** Status que o pedido tinha antes de ser arquivado, pelos próprios dados (null = não dá para saber) */
export function statusAntesDeArquivar(v: Viabilizacao): StatusViabilizacao | null {
  if (v.motivo_desistencia) return null; // cancelado/desistência: não é resultado para voltar
  if (v.status === "utp" || v.motivo_rejeicao === "Atendemos UTP") return "utp";
  if (v.motivo_rejeicao) return "rejeitado";
  if (v.status_predio === "estruturado" || v.cto_numero || v.cdoi) return "aprovado";
  return null;
}

/** Pedidos de um atendente que foram arquivados num dia ("AAAA-MM-DD", hora local) */
export async function arquivadosNoDia(usuarioNome: string, usuarioId: string | undefined, dia: string): Promise<Viabilizacao[]> {
  const consultas = [getDocs(query(collection(db, "viabilizacoes"), where("usuario", "==", usuarioNome)))];
  if (usuarioId) consultas.push(getDocs(query(collection(db, "viabilizacoes"), where("usuario_id", "==", usuarioId))));
  const snaps = await Promise.all(consultas);
  const vistos = new Map<string, Viabilizacao>();
  for (const snap of snaps) for (const d of snap.docs) vistos.set(d.id, fromFirestore<Viabilizacao>(d));
  const diaLocal = (iso: string) => { const t = new Date(iso); return new Date(t.getTime() - t.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  return [...vistos.values()]
    .filter((v) => v.status === "finalizado" && v.data_finalizacao && diaLocal(v.data_finalizacao) === dia)
    .sort((a, b) => (a.data_finalizacao ?? "").localeCompare(b.data_finalizacao ?? ""));
}

/** Desfaz o arquivamento: volta o status de antes e tira a data de finalização */
export async function desarquivarResultado(v: Viabilizacao): Promise<void> {
  const status = statusAntesDeArquivar(v);
  if (!status) throw new Error(`Não dá para saber o status anterior de ${v.nome_cliente ?? v.id}.`);
  await updateDoc(doc(db, "viabilizacoes", v.id), { status, data_finalizacao: deleteField(), status_atualizado_em: new Date().toISOString() });
  bustCache("viab_all_viabilizacoes_v1", "viab_user_v1", "viab_audit_v1");
  bustCacheRelatorios();
}

/** Pedido aprovado que ainda guarda o motivo de uma recusa anterior (aprovado antes da correção): limpa ao arquivar */
async function recusaAntiga(id: string): Promise<Partial<Viabilizacao>> {
  const v = (await getDoc(doc(db, "viabilizacoes", id))).data() as Partial<Viabilizacao> | undefined;
  return v?.status === "aprovado" && v.motivo_rejeicao ? SEM_RECUSA : {};
}

export async function finalizarViabilizacao(id: string): Promise<void> {
  await updateViabilizacao(id, {
    status: "finalizado" as StatusViabilizacao,
    data_finalizacao: new Date().toISOString(),
    ...(await recusaAntiga(id)),
  });
}

export async function arquivarPorDesistencia(id: string, obs?: string): Promise<void> {
  await updateViabilizacao(id, {
    status: "finalizado" as StatusViabilizacao,
    motivo_desistencia: obs?.trim() || "Desistência do cliente",
    data_finalizacao: new Date().toISOString(),
    ...(await recusaAntiga(id)),
  });
}

/** Só mexe se o pedido ainda está na fila, sem auditor (confere dentro de uma transação) */
async function mexerNaFila(id: string, dados: Record<string, unknown>): Promise<void> {
  const ref = doc(db, "viabilizacoes", id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("Pedido não encontrado.");
    const v = snap.data() as Partial<Viabilizacao>;
    if (v.status !== "pendente" || v.auditor_responsavel || v.data_finalizacao) {
      throw new Error("O auditor já pegou este pedido. Fale com ele para mudar.");
    }
    tx.update(ref, { ...dados, status_atualizado_em: new Date().toISOString() });
  });
  bustCache("viab_all_viabilizacoes_v1", "viab_user_v1", "viab_audit_v1");
  bustCacheRelatorios();
}

/** O atendente corrige os dados do pedido enquanto ele está na fila */
export async function corrigirPedidoNaFila(id: string, dados: {
  nome_cliente: string;
  telefone_cliente?: string;
  predio_ftta?: string;
  andar_predio?: string;
  bloco_predio?: string;
  obs_usuario?: string;
  urgente: boolean;
}): Promise<void> {
  const limpo: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(dados)) limpo[k] = val === undefined || val === "" ? deleteField() : val;
  await mexerNaFila(id, limpo);
}

/** O atendente cancela o pedido enquanto ele está na fila (vai para o histórico como "Cancelado") */
export async function cancelarPedidoNaFila(id: string, motivo?: string): Promise<void> {
  await mexerNaFila(id, {
    status: "finalizado",
    motivo_desistencia: `Cancelado pelo atendente${motivo?.trim() ? `: ${motivo.trim()}` : ""}`,
    data_finalizacao: new Date().toISOString(),
  });
}

export async function salvarCTOEscolhida(
  id: string,
  ctoData: { cto_numero: string; distancia_cliente: string; localizacao_caixa: string }
): Promise<void> {
  await updateViabilizacao(id, {
    status_busca: "cto_escolhida",
    ...ctoData,
  });
}

// =====================
// Prédios / Condomínios
// =====================

export async function solicitarViabilizacaoPredio(id: string, auditor?: string, auditorId?: string): Promise<void> {
  const agora = new Date().toISOString();
  await updateViabilizacao(id, {
    status_predio: "aguardando_dados",
    data_solicitacao_predio: agora,
    // a decisão "precisa de estrutura" é do auditor: entra no histórico e nos números dele
    ...(auditor ? { auditado_por: auditor, auditado_por_id: auditorId, data_auditoria: agora } : {}),
  });
}

export async function enviarDadosPredio(
  id: string,
  dados: {
    predio_ftta?: string;
    nome_sindico: string;
    contato_sindico: string;
    nome_cliente_predio: string;
    contato_cliente_predio: string;
    apartamento: string;
    data_preferencia_visita?: string;
    periodo_preferencia_visita?: string;
    obs_agendamento?: string;
  }
): Promise<void> {
  const entrada = dados.data_preferencia_visita
    ? `Usuário preferiu ${dados.data_preferencia_visita} ${dados.periodo_preferencia_visita ?? "Manhã"}`
    : "Usuário enviou dados do prédio";
  await updateViabilizacao(id, {
    status_predio: "pronto_auditoria",
    historico_visita: entrada,
    ...dados,
  });
  if (!MODULOS.agendamento) await sincronizarDemandaEstruturaViaApi(id);
}

// ─── Espelho em Análise de Rede das visitas de estruturação ────────
// Mantém uma demanda em "demandas_rede" sincronizada com o ciclo de vida
// da visita de estruturação de prédio/condomínio, só para visibilidade
// unificada — a origem e a agenda continuam sendo a própria Viabilizacao.
//
// Usa um ID determinístico (derivado do id da viabilização) em vez de
// addDoc: evita duplicar a demanda-espelho em chamadas concorrentes, já
// que o create-or-update roda dentro de uma transação sobre essa mesma
// referência. O fallback por query cobre espelhos legados criados com
// addDoc (ID aleatório) antes dessa mudança.
function mirrorDemandaId(viabilizacaoId: string): string {
  return `estrutura_${viabilizacaoId}`;
}

async function resolveDemandaEstruturaRef(viabilizacaoId: string) {
  const detRef = doc(db, "demandas_rede", mirrorDemandaId(viabilizacaoId));
  const detSnap = await getDoc(detRef);
  if (detSnap.exists()) return detRef;
  const legacySnap = await getDocs(query(collection(db, "demandas_rede"), where("viabilizacao_id", "==", viabilizacaoId)));
  return legacySnap.empty ? detRef : legacySnap.docs[0].ref;
}

async function sincronizarDemandaEstrutura(
  viabilizacaoId: string,
  info: {
    tecnico?: string;
    dataAgendamento: string;
    periodoAgendamento: string;
    predio?: string;
    localizacao?: string;
    obs?: string;
    criadoPor?: string;
    urgente?: boolean;
  }
): Promise<void> {
  const ref = await resolveDemandaEstruturaRef(viabilizacaoId);
  const tecnicos = info.tecnico ? [info.tecnico] : [];
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists()) {
      tx.update(ref, stripUndefined({
        tecnicos,
        data_agendamento: info.dataAgendamento,
        periodo_agendamento: info.periodoAgendamento,
        status: "agendada" as StatusDemanda,
      }));
    } else {
      tx.set(ref, stripUndefined({
        tecnicos,
        tipo: "Estruturação de Rede",
        local: info.localizacao,
        prioridade: (info.urgente ? "alta" : "media") as PrioridadeDemanda,
        descricao: `Estruturação de rede — ${info.predio ?? "Prédio"}${info.obs ? `\n${info.obs}` : ""}`,
        status: "agendada" as StatusDemanda,
        criado_por: info.criadoPor ?? "Sistema",
        data_criacao: new Date().toISOString(),
        data_agendamento: info.dataAgendamento,
        periodo_agendamento: info.periodoAgendamento,
        viabilizacao_id: viabilizacaoId,
      }));
    }
  });
  bustCache("viab_demandas_rede_v1", "viab_demandas_agendadas_v1", "viab_demandas_arquivadas_v1");
}

async function concluirDemandaEstrutura(viabilizacaoId: string, obs?: string): Promise<void> {
  const ref = await resolveDemandaEstruturaRef(viabilizacaoId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  await updateDoc(ref, stripUndefined({
    status: "concluida" as StatusDemanda,
    data_conclusao: new Date().toISOString(),
    obs_conclusao: obs,
  }));
  bustCache("viab_demandas_rede_v1", "viab_demandas_agendadas_v1", "viab_demandas_arquivadas_v1");
}

// Cascade ao excluir a viabilização — evita órfão preso em Análise de Rede
// (sem "Excluir"/"Cancelar" disponíveis para demandas-espelho na UI).
async function excluirDemandaEstrutura(viabilizacaoId: string): Promise<void> {
  const ref = await resolveDemandaEstruturaRef(viabilizacaoId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  await deleteDoc(ref);
  bustCache("viab_demandas_rede_v1", "viab_demandas_agendadas_v1", "viab_demandas_arquivadas_v1");
}

export async function agendarVisita(
  id: string,
  dados: {
    data_visita: string;
    periodo_visita: string;
    tecnico_responsavel: string;
    tecnologia_predio: string;
    giga: boolean;
    obs_agendamento?: string;
  },
  historicoAnterior?: string,
  contexto?: { predio?: string; localizacao?: string; criadoPor?: string; urgente?: boolean }
): Promise<void> {
  const entrada = `Auditor agendou ${dados.data_visita} ${dados.periodo_visita} — ${dados.tecnico_responsavel}`;
  const historico_visita = historicoAnterior ? `${historicoAnterior}\n${entrada}` : entrada;
  await updateViabilizacao(id, {
    status_predio: "agendado",
    status_agendamento: "pendente",
    data_agendamento: new Date().toISOString(),
    historico_visita,
    ...dados,
  });
  await sincronizarDemandaEstrutura(id, {
    tecnico: dados.tecnico_responsavel,
    dataAgendamento: dados.data_visita,
    periodoAgendamento: dados.periodo_visita,
    predio: contexto?.predio,
    localizacao: contexto?.localizacao,
    obs: dados.obs_agendamento,
    criadoPor: contexto?.criadoPor,
    urgente: contexto?.urgente,
  });
}

// Auditor propõe nova data diferente da preferência do usuário → aguarda confirmação
export async function proporDataVisita(
  id: string,
  dados: {
    proposta_visita_data: string;
    proposta_visita_periodo: string;
    proposta_visita_tecnico?: string;
    tecnologia_predio: string;
    giga: boolean;
    obs_agendamento?: string;
  },
  historicoAnterior?: string
): Promise<void> {
  const entrada = `Auditor propôs ${dados.proposta_visita_data} ${dados.proposta_visita_periodo}`;
  const historico_visita = historicoAnterior ? `${historicoAnterior}\n${entrada}` : entrada;
  await updateViabilizacao(id, {
    status_predio: "proposta_visita",
    data_agendamento: new Date().toISOString(),
    historico_visita,
    ...dados,
  });
}

// Usuário confirma a proposta do auditor → agendado
// Nota: chamado pelo cliente (role "usuario", sem permissão de escrita direta em demandas_rede) —
// o espelho em Análise de Rede é sincronizado via rota de API com Admin SDK (bypassa a regra do Firestore).
export async function confirmarPropostaVisita(id: string, dados: {
  proposta_visita_data: string;
  proposta_visita_periodo: string;
  proposta_visita_tecnico?: string;
  tecnologia_predio?: string;
  giga?: boolean;
}, historicoAnterior?: string): Promise<void> {
  const entrada = `Usuário confirmou ${dados.proposta_visita_data} ${dados.proposta_visita_periodo}`;
  const historico_visita = historicoAnterior ? `${historicoAnterior}\n${entrada}` : entrada;
  await updateViabilizacao(id, {
    status_predio: "agendado",
    status_agendamento: "pendente",
    data_visita: dados.proposta_visita_data,
    periodo_visita: dados.proposta_visita_periodo,
    ...(dados.proposta_visita_tecnico ? { tecnico_responsavel: dados.proposta_visita_tecnico } : {}),
    data_agendamento: new Date().toISOString(),
    historico_visita,
  });
  void sincronizarDemandaEstruturaViaApi(id);
}

// O servidor lê o resto direto do documento (data/período/técnico já confirmados
// pelo updateViabilizacao acima) — o corpo da requisição não carrega esses campos
// para não depender de dados vindos do client em uma rota que roda com Admin SDK.
async function sincronizarDemandaEstruturaViaApi(viabilizacaoId: string): Promise<void> {
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) return;
    await fetch("/api/demandas-rede/sincronizar-estrutura", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken, viabilizacaoId }),
    });
  } catch {
    // Falha na sincronização não deve travar a confirmação do agendamento pelo cliente.
  }
}

// Usuário recusa e contra-propõe nova data → volta para pronto_auditoria
export async function contraproporVisita(
  id: string,
  novaData: string,
  novoPeriodo: string,
  obs?: string,
  historicoAnterior?: string
): Promise<void> {
  const entrada = `Usuário contra-propôs ${novaData} ${novoPeriodo}`;
  const historico_visita = historicoAnterior ? `${historicoAnterior}\n${entrada}` : entrada;
  const ref = doc(db, "viabilizacoes", id);
  await updateDoc(ref, {
    status_predio: "pronto_auditoria",
    data_preferencia_visita: novaData,
    periodo_preferencia_visita: novoPeriodo,
    historico_visita,
    ...(obs !== undefined ? { obs_agendamento: obs } : {}),
    proposta_visita_data: deleteField(),
    proposta_visita_periodo: deleteField(),
    proposta_visita_tecnico: deleteField(),
    status_atualizado_em: new Date().toISOString(),
  });
  bustCache("viab_all_viabilizacoes_v1", "viab_user_v1", "viab_audit_v1", "viab_instalacoes_pendentes_v1", "viab_instalacoes_arquivadas_v1");
}

export async function reagendarVisita(
  id: string,
  novaData: string,
  novoPeriodo: string,
  novoTecnico: string,
  motivo?: string,
  dadosAtuais?: { data_visita?: string; periodo_visita?: string; tecnico_responsavel?: string }
): Promise<void> {
  let historico = "";
  if (dadosAtuais) {
    historico = `Reagendado de ${dadosAtuais.data_visita ?? "N/A"} ${dadosAtuais.periodo_visita ?? ""} (${dadosAtuais.tecnico_responsavel ?? "N/A"})`;
    if (motivo) historico += ` - Motivo: ${motivo}`;
  }
  await updateViabilizacao(id, {
    data_visita: novaData,
    periodo_visita: novoPeriodo,
    tecnico_responsavel: novoTecnico,
    data_agendamento: new Date().toISOString(),
    historico_reagendamento: historico,
  });
  await sincronizarDemandaEstrutura(id, {
    tecnico: novoTecnico,
    dataAgendamento: novaData,
    periodoAgendamento: novoPeriodo,
  });
}

export async function finalizarEstruturado(
  id: string,
  dados: {
    condominio: string;
    tecnologia: string;
    localizacao: string;
    observacao: string;
    tecnico: string;
    giga: boolean;
  }
): Promise<void> {
  await addDoc(collection(db, "predios_atendidos"), {
    condominio: dados.condominio,
    tecnologia: dados.tecnologia,
    localizacao: dados.localizacao,
    observacao: dados.observacao,
    estruturado_por: dados.tecnico,
    viabilizacao_id: id,
    giga: dados.giga,
    data_estruturacao: serverTimestamp(),
  });
  await marcarMudanca("predios_atendidos");
  await updateViabilizacao(id, {
    status: "aprovado" as StatusViabilizacao,
    status_predio: "estruturado",
    status_agendamento: "concluido",
    data_estruturacao: new Date().toISOString(),
  });
  await concluirDemandaEstrutura(id, dados.observacao);
}

// =====================
// Estrutura de prédio/condomínio feita pela equipe de rede (Análise da Rede), sem o módulo de agendamento
// =====================

export async function getViabilizacaoPorId(id: string): Promise<Viabilizacao | null> {
  const snap = await getDoc(doc(db, "viabilizacoes", id));
  return snap.exists() ? fromFirestore<Viabilizacao>(snap) : null;
}

/** Id da demanda-espelho da estrutura deste pedido (ou null se ainda não existe) */
export async function demandaDaEstrutura(viabilizacaoId: string): Promise<string | null> {
  const ref = await resolveDemandaEstruturaRef(viabilizacaoId);
  const snap = await getDoc(ref);
  return snap.exists() ? ref.id : null;
}

/** Manda um pedido com os dados do síndico para a Análise da Rede (demanda aberta, sem data) */
export async function enviarEstruturaParaRede(viabilizacaoId: string, criadoPor: string): Promise<void> {
  const v = await getViabilizacaoPorId(viabilizacaoId);
  if (!v) throw new Error("Pedido não encontrado.");
  const ref = await resolveDemandaEstruturaRef(viabilizacaoId);
  const snap = await getDoc(ref);
  if (snap.exists()) return;
  await setDoc(ref, stripUndefined({
    tecnicos: [],
    tipo: "Estruturação de Rede",
    local: v.plus_code_cliente,
    prioridade: (v.urgente ? "alta" : "media") as PrioridadeDemanda,
    descricao: descricaoEstrutura(v),
    status: "aberta" as StatusDemanda,
    criado_por: criadoPor,
    data_criacao: new Date().toISOString(),
    viabilizacao_id: viabilizacaoId,
  }));
  bustCache("viab_demandas_rede_v1", "viab_demandas_agendadas_v1", "viab_demandas_arquivadas_v1");
}

/** A equipe de rede agenda a visita de estrutura: atualiza a demanda e o pedido (o atendente vê a data) */
export async function agendarEstruturaRede(
  viabilizacaoId: string,
  demandaId: string,
  dados: { data: string; periodo: string; tecnicos: string[] }
): Promise<void> {
  await updateDemanda(demandaId, {
    status: "agendada",
    data_agendamento: dados.data,
    periodo_agendamento: dados.periodo,
    tecnicos: dados.tecnicos,
  });
  await updateViabilizacao(viabilizacaoId, {
    status_predio: "agendado",
    data_visita: dados.data,
    periodo_visita: dados.periodo,
    tecnico_responsavel: dados.tecnicos.join(", ") || undefined,
    data_agendamento: new Date().toISOString(),
  });
  bustCache("viab_demandas_rede_v1", "viab_demandas_agendadas_v1");
}

/** Estrutura pronta: o prédio entra em Prédios Atendidos e o pedido fica "Estruturado" */
export async function concluirEstruturaRede(
  viabilizacaoId: string,
  dados: { tecnologia: string; giga: boolean; obs: string; tecnico: string }
): Promise<void> {
  const v = await getViabilizacaoPorId(viabilizacaoId);
  if (!v) throw new Error("Pedido não encontrado.");
  await updateViabilizacao(viabilizacaoId, { tecnologia_predio: dados.tecnologia, giga: dados.giga, tecnico_responsavel: dados.tecnico || v.tecnico_responsavel });
  await finalizarEstruturado(viabilizacaoId, {
    condominio: v.predio_ftta ?? (v.tipo_instalacao === "Condomínio" ? "Condomínio" : "Prédio"),
    tecnologia: dados.tecnologia,
    localizacao: v.plus_code_cliente,
    observacao: dados.obs,
    tecnico: dados.tecnico,
    giga: dados.giga,
  });
}

/** A equipe de rede conclui que o prédio não tem como ser estruturado */
export async function semViabEstruturaRede(viabilizacaoId: string, motivo: string, por: string): Promise<void> {
  const v = await getViabilizacaoPorId(viabilizacaoId);
  if (!v) throw new Error("Pedido não encontrado.");
  await rejeitarPredio(viabilizacaoId, v.predio_ftta ?? "Prédio", v.plus_code_cliente, motivo, por);
}

export async function rejeitarPredio(
  id: string,
  condominio: string,
  localizacao: string,
  observacao: string,
  registradoPor: string,
  auditorId?: string
): Promise<void> {
  // 1. Registrar sem viabilidade
  await addDoc(collection(db, "predios_sem_viabilidade"), {
    condominio,
    localizacao,
    observacao,
    registrado_por: registradoPor,
    data_registro: serverTimestamp(),
  });
  await marcarMudanca("predios_sem_viabilidade");
  // 2. Atualizar viabilização
  await updateViabilizacao(id, {
    status: "rejeitado",
    status_predio: "rejeitado",
    motivo_rejeicao: `Edifício sem viabilidade: ${observacao}`,
    data_auditoria: new Date().toISOString(),
    auditado_por: registradoPor,
    auditado_por_id: auditorId,
  });
  await concluirDemandaEstrutura(id, `Sem viabilidade: ${observacao}`);
}

// =====================
// Agendamento Técnico (Instalação FTTH)
// =====================

// Retorna instalações ativas — FTTH + FTTA aprovação direta (sem visita estrutural) + UTP
export async function getInstalacoesPendentes(): Promise<Viabilizacao[]> {
  const cached = getCached<Viabilizacao[]>("viab_instalacoes_pendentes_v1");
  if (cached) return cached;
  const [snap1, snap2, snap3, snap4] = await Promise.all([
    getDocs(query(collection(db, "viabilizacoes"), where("tipo_instalacao", "==", "FTTH"), where("status", "==", "aprovado"))),
    getDocs(query(collection(db, "viabilizacoes"), where("tipo_instalacao", "==", "Prédio"), where("status", "==", "aprovado"))),
    getDocs(query(collection(db, "viabilizacoes"), where("tipo_instalacao", "==", "FTTH"), where("status", "==", "utp"))),
    getDocs(query(collection(db, "viabilizacoes"), where("tipo_instalacao", "==", "Prédio"), where("status", "==", "utp"))),
  ]);
  const items = [
    ...snap1.docs.map((d) => fromFirestore<Viabilizacao>(d)),
    // FTTA direto = sem visita estrutural (sem status_predio)
    ...snap2.docs.map((d) => fromFirestore<Viabilizacao>(d)).filter((v) => !v.status_predio),
    ...snap3.docs.map((d) => fromFirestore<Viabilizacao>(d)),
    ...snap4.docs.map((d) => fromFirestore<Viabilizacao>(d)).filter((v) => !v.status_predio),
  ];
  const result = items
    .filter((v) => ["proposta_enviada", "aguardando_confirmacao", "agendado", "instalado"].includes(v.status_instalacao ?? ""))
    .filter((v) => !v.data_finalizacao)
    .sort((a, b) => (a.data_solicitacao ?? "") < (b.data_solicitacao ?? "") ? -1 : 1);
  setCache("viab_instalacoes_pendentes_v1", result);
  return result;
}

// Dispara quando FTTH é aprovado — habilita o usuário a propor data
export async function iniciarAgendamentoInstalacao(id: string): Promise<void> {
  await updateViabilizacao(id, { status_instalacao: "aguardando_proposta" });
}

// Usuário propõe data/período/obs ao setor de agendamento
export async function enviarPropostaInstalacao(
  id: string,
  dados: { proposta_data: string; proposta_periodo: string; proposta_obs?: string },
  historicoAnterior?: string,
  agChegouEmExistente?: string
): Promise<void> {
  const historico = historicoAnterior
    ? `${historicoAnterior}\nUsuário propôs ${dados.proposta_data} ${dados.proposta_periodo}`
    : `Usuário propôs ${dados.proposta_data} ${dados.proposta_periodo}`;
  await updateViabilizacao(id, {
    status_instalacao: "proposta_enviada",
    proposta_data: dados.proposta_data,
    proposta_periodo: dados.proposta_periodo,
    ...(dados.proposta_obs !== undefined ? { proposta_obs: dados.proposta_obs } : {}),
    historico_agendamento: historico,
    ...(!agChegouEmExistente ? { ag_chegou_em: new Date().toISOString() } : {}),
  });
}

// Usuário já combinou tudo direto com o cliente via WhatsApp — pula a negociação e vai direto pra agendado
export async function agendarViaWhatsapp(id: string, historicoAnterior?: string): Promise<void> {
  const entrada = "Agendado diretamente via WhatsApp com o cliente (data controlada fora do sistema).";
  const historico = historicoAnterior ? `${historicoAnterior}\n${entrada}` : entrada;
  await updateViabilizacao(id, {
    status_instalacao: "agendado",
    historico_agendamento: historico,
  });
}

// Setor de agendamento confirma (com ou sem alteração)
// Se confirmou sem alteração → agendado direto
// Se alterou data/período → aguarda confirmação do usuário
export async function confirmarAgendamentoTecnico(
  id: string,
  dados: { agendamento_data: string; agendamento_periodo: string; agendamento_obs?: string },
  proposta: { proposta_data?: string; proposta_periodo?: string },
  historicoAnterior?: string
): Promise<void> {
  const alterou = dados.agendamento_data !== proposta.proposta_data
    || dados.agendamento_periodo !== proposta.proposta_periodo;

  const historico = historicoAnterior
    ? `${historicoAnterior}\nAgendamento confirmou ${dados.agendamento_data} ${dados.agendamento_periodo}${alterou ? " (alterado)" : ""}`
    : `Agendamento confirmou ${dados.agendamento_data} ${dados.agendamento_periodo}${alterou ? " (alterado)" : ""}`;

  if (!alterou) {
    await updateViabilizacao(id, {
      status_instalacao: "agendado",
      agendamento_data: dados.agendamento_data,
      agendamento_periodo: dados.agendamento_periodo,
      data_instalacao: dados.agendamento_data,
      periodo_instalacao: dados.agendamento_periodo,
      historico_agendamento: historico,
    });
  } else {
    await updateViabilizacao(id, {
      status_instalacao: "aguardando_confirmacao",
      agendamento_data: dados.agendamento_data,
      agendamento_periodo: dados.agendamento_periodo,
      ...(dados.agendamento_obs !== undefined ? { agendamento_obs: dados.agendamento_obs } : {}),
      historico_agendamento: historico,
    });
  }
}

// Usuário confirma a proposta do agendamento (com alterações)
export async function confirmarPropostaUsuario(
  id: string,
  dados: { agendamento_data: string; agendamento_periodo: string },
  historicoAnterior?: string
): Promise<void> {
  const historico = `${historicoAnterior ?? ""}\nUsuário confirmou ${dados.agendamento_data} ${dados.agendamento_periodo}`;
  await updateViabilizacao(id, {
    status_instalacao: "agendado",
    data_instalacao: dados.agendamento_data,
    periodo_instalacao: dados.agendamento_periodo,
    historico_agendamento: historico,
  });
}

export async function atribuirTecnicoInstalacao(id: string, tecnico: string): Promise<void> {
  await updateViabilizacao(id, { tecnico_instalacao: tecnico });
}

// Setor reagenda instalação confirmada (sem necessidade de reconfirmação do usuário)
export async function reagendarInstalacao(
  id: string,
  dados: { data_instalacao: string; periodo_instalacao: string; tecnico_instalacao: string; motivo?: string },
  historicoAnterior?: string
): Promise<void> {
  const entrada = `Reagendado para ${dados.data_instalacao} ${dados.periodo_instalacao} — ${dados.tecnico_instalacao}${dados.motivo ? ` (${dados.motivo})` : ""}`;
  const historico = historicoAnterior ? `${historicoAnterior}\n${entrada}` : entrada;
  await updateViabilizacao(id, {
    data_instalacao: dados.data_instalacao,
    periodo_instalacao: dados.periodo_instalacao,
    tecnico_instalacao: dados.tecnico_instalacao,
    historico_agendamento: historico,
  });
}

// Setor marca como instalado após a visita técnica
export async function marcarInstalado(id: string): Promise<void> {
  await updateViabilizacao(id, { status_instalacao: "instalado" });
}

// Desfaz o "marcar como instalado" feito por engano, voltando para agendado
export async function desfazerInstalado(id: string): Promise<void> {
  await updateViabilizacao(id, { status_instalacao: "agendado" });
}

// Arquivadas da Agenda Técnica: FTTH + FTTA direto
export async function getInstalacoesArquivadas(): Promise<Viabilizacao[]> {
  const cached = getCached<Viabilizacao[]>("viab_instalacoes_arquivadas_v1");
  if (cached) return cached;
  const [snap1, snap2] = await Promise.all([
    getDocs(query(collection(db, "viabilizacoes"), where("tipo_instalacao", "==", "FTTH"), where("status", "==", "finalizado"))),
    getDocs(query(collection(db, "viabilizacoes"), where("tipo_instalacao", "==", "Prédio"), where("status", "==", "finalizado"))),
  ]);
  const items = [
    ...snap1.docs.map((d) => fromFirestore<Viabilizacao>(d)).filter((v) => !!v.status_instalacao),
    ...snap2.docs.map((d) => fromFirestore<Viabilizacao>(d)).filter((v) => !!v.status_instalacao && !v.status_predio),
  ];
  const result = items.sort((a, b) => ((b.data_finalizacao ?? b.data_solicitacao ?? "") > (a.data_finalizacao ?? a.data_solicitacao ?? "") ? 1 : -1));
  setCache("viab_instalacoes_arquivadas_v1", result);
  return result;
}

// Arquivar (ambos os lados usam finalizarViabilizacao existente)

// =====================
// Revisão / Contestação
// =====================

export async function devolverComMensagem(
  id: string,
  mensagem: string,
  auditorNome: string,
  mensagensAnteriores?: MensagemViabilizacao[]
): Promise<void> {
  const nova: MensagemViabilizacao = { de: auditorNome, tipo: "auditoria", texto: mensagem, data: new Date().toISOString() };
  await updateViabilizacao(id, {
    status: "em_revisao" as StatusViabilizacao,
    revisao_tipo: "devolvido",
    mensagens: [...(mensagensAnteriores ?? []), nova],
  });
}

export async function contestarViabilizacao(
  id: string,
  mensagem: string,
  usuarioNome: string,
  statusAtual: StatusViabilizacao,
  mensagensAnteriores?: MensagemViabilizacao[]
): Promise<void> {
  const nova: MensagemViabilizacao = { de: usuarioNome, tipo: "contestacao", texto: mensagem, data: new Date().toISOString() };
  await updateViabilizacao(id, {
    status: "em_revisao" as StatusViabilizacao,
    revisao_tipo: "contestado",
    status_anterior: statusAtual,
    mensagens: [...(mensagensAnteriores ?? []), nova],
  });
}

export async function reenviarParaAuditoria(
  id: string,
  resposta: string,
  usuarioNome: string,
  mensagensAnteriores?: MensagemViabilizacao[]
): Promise<void> {
  const nova: MensagemViabilizacao = { de: usuarioNome, tipo: "resposta", texto: resposta, data: new Date().toISOString() };
  await updateViabilizacao(id, {
    status: "em_auditoria" as StatusViabilizacao,
    mensagens: [...(mensagensAnteriores ?? []), nova],
  });
}

export async function manterDecisaoContestacao(
  id: string,
  resposta: string,
  auditorNome: string,
  statusOriginal: StatusViabilizacao,
  mensagensAnteriores?: MensagemViabilizacao[]
): Promise<void> {
  const nova: MensagemViabilizacao = { de: auditorNome, tipo: "resposta", texto: resposta, data: new Date().toISOString() };
  await updateViabilizacao(id, {
    status: statusOriginal,
    mensagens: [...(mensagensAnteriores ?? []), nova],
  });
}

export async function revisarContestacao(id: string): Promise<void> {
  await updateViabilizacao(id, { status: "em_auditoria" as StatusViabilizacao });
}

// Auditor reabre uma viabilidade já aprovada por engano, para corrigir os dados.
// Desfaz também o agendamento de instalação que já tenha sido iniciado a partir dela.
export async function reabrirAprovacao(
  id: string,
  motivo: string,
  auditorNome: string,
  mensagensAnteriores?: MensagemViabilizacao[]
): Promise<void> {
  const nova: MensagemViabilizacao = { de: auditorNome, tipo: "auditoria", texto: motivo, data: new Date().toISOString() };
  await updateDoc(doc(db, "viabilizacoes", id), {
    status: "em_auditoria",
    revisao_tipo: "reaberto",
    status_anterior: "aprovado",
    mensagens: [...(mensagensAnteriores ?? []), nova],
    status_instalacao: deleteField(),
    proposta_data: deleteField(),
    proposta_periodo: deleteField(),
    proposta_obs: deleteField(),
    agendamento_data: deleteField(),
    agendamento_periodo: deleteField(),
    agendamento_tecnico: deleteField(),
    agendamento_obs: deleteField(),
    data_instalacao: deleteField(),
    periodo_instalacao: deleteField(),
    tecnico_instalacao: deleteField(),
    historico_agendamento: deleteField(),
    status_atualizado_em: new Date().toISOString(),
  });
  bustCache(
    "viab_all_viabilizacoes_v1", "viab_user_v1", "viab_instalacoes_pendentes_v1",
    "viab_instalacoes_arquivadas_v1", "viab_audit_v1", "viab_agendamentos_v1",
  );
  bustCacheRelatorios();
}

export async function corrigirDadosViabilizacao(
  id: string,
  dados: { nome_cliente?: string; tipo_instalacao?: TipoInstalacao; plus_code_cliente?: string }
): Promise<void> {
  await updateViabilizacao(id, dados as Partial<Viabilizacao>);
}

// =====================
// Consultas (Home)
// =====================

/** Mais recente primeiro pelo campo de data (texto ISO) */
const maisRecente = <T>(campo: keyof T) => (a: T, b: T) => String(b[campo] ?? "").localeCompare(String(a[campo] ?? ""));

export async function getPrediosAtendidos(): Promise<PredioAtendido[]> {
  // cópia local com versão (colecaoVersionada.ts): 1 leitura em vez da coleção inteira
  return [...await lerColecao<PredioAtendido>("predios_atendidos")].sort(maisRecente<PredioAtendido>("data_estruturacao"));
}

export async function createPredioAtendido(
  data: Omit<PredioAtendido, "id" | "data_estruturacao">
): Promise<void> {
  await addDoc(collection(db, "predios_atendidos"), {
    ...stripUndefined(data as Record<string, unknown>),
    data_estruturacao: serverTimestamp(),
  });
  await marcarMudanca("predios_atendidos");
}

export async function updatePredioAtendido(
  id: string,
  data: Partial<Omit<PredioAtendido, "id">>
): Promise<void> {
  await updateDoc(doc(db, "predios_atendidos", id), stripUndefined(data as Record<string, unknown>));
  await marcarMudanca("predios_atendidos");
}

export async function deletePredioAtendido(id: string): Promise<void> {
  await deleteDoc(doc(db, "predios_atendidos", id));
  await marcarMudanca("predios_atendidos");
}

export async function deleteAllPrediosAtendidos(): Promise<void> {
  const snap = await getDocs(collection(db, "predios_atendidos"));
  const CHUNK = 400;
  for (let i = 0; i < snap.docs.length; i += CHUNK) {
    const batch = writeBatch(db);
    snap.docs.slice(i, i + CHUNK).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  await marcarMudanca("predios_atendidos");
}

export async function batchCreatePrediosAtendidos(
  items: Omit<PredioAtendido, "id" | "data_estruturacao">[],
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  const CHUNK = 400;
  for (let i = 0; i < items.length; i += CHUNK) {
    const batch = writeBatch(db);
    items.slice(i, i + CHUNK).forEach((item) => {
      const ref = doc(collection(db, "predios_atendidos"));
      batch.set(ref, { ...stripUndefined(item as Record<string, unknown>), data_estruturacao: serverTimestamp() });
    });
    await batch.commit();
    onProgress?.(Math.min(i + CHUNK, items.length), items.length);
  }
  await marcarMudanca("predios_atendidos");
}

export async function getPrediosSemViabilidade(): Promise<PredioSemViabilidade[]> {
  return [...await lerColecao<PredioSemViabilidade>("predios_sem_viabilidade")].sort(maisRecente<PredioSemViabilidade>("data_registro"));
}

export async function createPredioSemViabilidade(
  data: Omit<PredioSemViabilidade, "id" | "data_registro">
): Promise<void> {
  await addDoc(collection(db, "predios_sem_viabilidade"), {
    ...stripUndefined(data as Record<string, unknown>),
    data_registro: serverTimestamp(),
  });
  await marcarMudanca("predios_sem_viabilidade");
}

export async function updatePredioSemViabilidade(
  id: string,
  data: Partial<Omit<PredioSemViabilidade, "id">>
): Promise<void> {
  await updateDoc(doc(db, "predios_sem_viabilidade", id), stripUndefined(data as Record<string, unknown>));
  await marcarMudanca("predios_sem_viabilidade");
}

export async function deletePredioSemViabilidade(id: string): Promise<void> {
  await deleteDoc(doc(db, "predios_sem_viabilidade", id));
  await marcarMudanca("predios_sem_viabilidade");
}

// =====================
// Relatórios
// =====================

export async function getAllViabilizacoes(): Promise<Viabilizacao[]> {
  const cached = getCached<Viabilizacao[]>("viab_all_viabilizacoes_v1", CACHE_TTL_LONG);
  if (cached) return cached;
  const snap = await getDocs(collection(db, "viabilizacoes"));
  const data = snap.docs.map((d) => fromFirestore<Viabilizacao>(d));
  setCache("viab_all_viabilizacoes_v1", data);
  return data;
}

export async function getViabilizacoesRelatorio(
  dataInicio: string,
  dataFim: string
): Promise<Viabilizacao[]> {
  const cacheKey = `viab_relatorio_${dataInicio}_${dataFim}_v1`;
  const cached = getCached<Viabilizacao[]>(cacheKey);
  if (cached) return cached;

  const fim = dataFim + "T23:59:59";

  // Query 1: auditadas no período (aprovadas, rejeitadas, utp)
  const qAuditoria = query(
    collection(db, "viabilizacoes"),
    where("data_auditoria", ">=", dataInicio),
    where("data_auditoria", "<=", fim)
  );
  // Query 2: finalizadas/instaladas no período cujo audit foi antes do período
  const qFinalizacao = query(
    collection(db, "viabilizacoes"),
    where("data_finalizacao", ">=", dataInicio),
    where("data_finalizacao", "<=", fim)
  );

  const [snap1, snap2] = await Promise.all([getDocs(qAuditoria), getDocs(qFinalizacao)]);
  const seen = new Set<string>();
  const data: Viabilizacao[] = [];
  for (const d of [...snap1.docs, ...snap2.docs]) {
    if (!seen.has(d.id)) { seen.add(d.id); data.push(fromFirestore<Viabilizacao>(d)); }
  }
  setCache(cacheKey, data);
  return data;
}

/** Datas do relatório em ISO, do início do 1º dia ao fim do último */
function intervaloIso(dataInicio: string, dataFim: string) {
  return { de: new Date(dataInicio + "T00:00:00").toISOString(), ate: new Date(dataFim + "T23:59:59").toISOString() };
}

// Relatórios de prédios filtram a cópia local (a coleção é pequena e quase não muda)
export async function getPrediosAtendidosRelatorio(dataInicio: string, dataFim: string): Promise<PredioAtendido[]> {
  const { de, ate } = intervaloIso(dataInicio, dataFim);
  return (await getPrediosAtendidos()).filter((p) => !!p.data_estruturacao && p.data_estruturacao >= de && p.data_estruturacao <= ate);
}

export async function getPrediosSemViabilidadeRelatorio(dataInicio: string, dataFim: string): Promise<PredioSemViabilidade[]> {
  const { de, ate } = intervaloIso(dataInicio, dataFim);
  return (await getPrediosSemViabilidade()).filter((p) => !!p.data_registro && p.data_registro >= de && p.data_registro <= ate);
}

export async function arquivarViabilizacao(id: string): Promise<void> {
  await updateViabilizacao(id, {
    status: "finalizado",
    data_finalizacao: new Date().toISOString(),
  });
  bustCache("viab_all_viabilizacoes_v1", "viab_user_v1", "viab_audit_v1", "viab_instalacoes_pendentes_v1", "viab_instalacoes_arquivadas_v1");
}

export { deleteViabilizacao as excluirViabilizacao };

export async function atualizarObsAgendamento(id: string, obs: string): Promise<void> {
  await updateDoc(doc(db, "viabilizacoes", id), { obs_agendamento: obs });
  bustCache("viab_all_viabilizacoes_v1", "viab_user_v1", "viab_audit_v1", "viab_instalacoes_pendentes_v1", "viab_instalacoes_arquivadas_v1", "viab_agendamentos_v1");
}

// =====================
// Demandas de Rede
// =====================

export async function getDemandas(): Promise<DemandaRede[]> {
  const cached = getCached<DemandaRede[]>("viab_demandas_rede_v1");
  if (cached) return cached;
  const q = query(collection(db, "demandas_rede"), orderBy("data_criacao", "desc"));
  const snap = await getDocs(q);
  const data = snap.docs.map((d) => fromFirestoreDemanda(d));
  setCache("viab_demandas_rede_v1", data);
  return data;
}

/** Demandas da rede ao vivo (aparecem e mudam na hora para todos) */
export function ouvirDemandas(aoMudar: (lista: DemandaRede[]) => void, aoErrar: (e: Error) => void): () => void {
  return onSnapshot(
    // sem as arquivadas (vão crescendo para sempre e só aparecem no Arquivo, lido quando abre)
    query(collection(db, "demandas_rede"), where("status", "in", ["aberta", "agendada", "em_andamento", "concluida"])),
    (snap) => aoMudar(snap.docs.map((d) => fromFirestoreDemanda(d)).sort((a, b) => (b.data_criacao ?? "").localeCompare(a.data_criacao ?? ""))),
    aoErrar,
  );
}

/** Quantas estruturas de prédio chegaram e ainda não foram agendadas (número no menu) */
export function ouvirEstruturasNovas(aoMudar: (n: number) => void): () => void {
  return onSnapshot(
    query(collection(db, "demandas_rede"), where("tipo", "==", "Estruturação de Rede"), where("status", "==", "aberta")),
    (snap) => aoMudar(snap.size),
    () => aoMudar(0),
  );
}

export async function createDemanda(data: Omit<DemandaRede, "id">): Promise<void> {
  await addDoc(collection(db, "demandas_rede"), stripUndefined(data as Record<string, unknown>));
  bustCache("viab_demandas_rede_v1", "viab_demandas_agendadas_v1", "viab_demandas_arquivadas_v1");
}

const semPronto = () => ({ pronto_em: deleteField(), pronto_por: deleteField(), pronto_obs: deleteField() });

/** A central conferiu e ainda falta algo: tira o "pronto" e a demanda volta para o técnico, com o motivo nas notas */
export async function devolverDemanda(id: string, motivo: string, por: string): Promise<void> {
  const nota: NotaAtividade = { texto: `Devolvida ao técnico: ${motivo}`, por, data: new Date().toISOString() };
  await updateDoc(doc(db, "demandas_rede", id), { ...semPronto(), notas_atividade: arrayUnion(nota) });
  bustCache("viab_demandas_rede_v1", "viab_demandas_agendadas_v1");
}

export async function updateDemanda(id: string, data: Partial<DemandaRede>): Promise<void> {
  const payload = stripUndefined(data as Record<string, unknown>);
  if (Array.isArray(data.foto_urls) && data.foto_urls.length === 0) payload.foto_urls = deleteField();
  // reagendou ou voltou a andar: o "pronto" anterior do técnico não vale mais
  if (data.status === "aberta" || data.status === "agendada" || data.status === "em_andamento") Object.assign(payload, semPronto());
  await updateDoc(doc(db, "demandas_rede", id), payload);
  bustCache("viab_demandas_rede_v1", "viab_demandas_agendadas_v1", "viab_demandas_arquivadas_v1");
}

export async function agendarDemanda(id: string, data: string, periodo: string): Promise<void> {
  await updateDemanda(id, { status: "agendada", data_agendamento: data, periodo_agendamento: periodo });
}

export async function continuarDemanda(
  id: string, dataAnterior: string, novaData: string, periodo: string, por: string,
): Promise<void> {
  const nota: NotaAtividade = {
    texto: `Serviço iniciado em ${formatDateBR(dataAnterior)} — continua em ${formatDateBR(novaData)}.`,
    por,
    data: new Date().toISOString(),
  };
  await updateDoc(doc(db, "demandas_rede", id), {
    status: "em_andamento",
    data_agendamento: novaData,
    periodo_agendamento: periodo,
    ...semPronto(),
    notas_atividade: arrayUnion(nota),
  });
  bustCache("viab_demandas_rede_v1", "viab_demandas_agendadas_v1");
}

function formatDateBR(iso: string): string {
  return new Date(iso + "T12:00:00").toLocaleDateString("pt-BR");
}

export async function concluirDemanda(id: string, obs?: string): Promise<void> {
  await updateDemanda(id, {
    status: "concluida",
    data_conclusao: new Date().toISOString(),
    obs_conclusao: obs ?? undefined,
  });
}

export async function getDemandasAgendadas(): Promise<DemandaRede[]> {
  const cached = getCached<DemandaRede[]>("viab_demandas_agendadas_v1");
  if (cached) return cached;
  const q = query(collection(db, "demandas_rede"), where("status", "in", ["agendada", "em_andamento"]));
  const snap = await getDocs(q);
  const data = snap.docs
    .map((d) => fromFirestoreDemanda(d))
    // Espelhos de visita de estruturação já aparecem na Agenda como item de Viabilização — evita duplicidade
    .filter((d) => !d.viabilizacao_id)
    .sort((a, b) => {
      if ((a.data_agendamento ?? "") !== (b.data_agendamento ?? ""))
        return (a.data_agendamento ?? "") < (b.data_agendamento ?? "") ? -1 : 1;
      const periodoOrder = (p?: string) => p === "Manhã" ? 0 : p === "Tarde" ? 1 : p === "Noturno" ? 2 : 3;
      return periodoOrder(a.periodo_agendamento) - periodoOrder(b.periodo_agendamento);
    });
  setCache("viab_demandas_agendadas_v1", data);
  return data;
}

export async function avancarStatusDemanda(demanda: DemandaRede, obs?: string): Promise<void> {
  if (demanda.status !== "agendada" && demanda.status !== "em_andamento") return;
  await concluirDemanda(demanda.id, obs);
}

export async function deleteDemanda(id: string, fotoUrls?: string[]): Promise<void> {
  if (fotoUrls && fotoUrls.length > 0) await deleteFotos(fotoUrls);
  await deleteDoc(doc(db, "demandas_rede", id));
  bustCache("viab_demandas_rede_v1", "viab_demandas_agendadas_v1", "viab_demandas_arquivadas_v1");
}

export async function getDemandasArquivadas(): Promise<DemandaRede[]> {
  const cached = getCached<DemandaRede[]>("viab_demandas_arquivadas_v1");
  if (cached) return cached;
  const q = query(collection(db, "demandas_rede"), where("status", "==", "arquivada"));
  const snap = await getDocs(q);
  const data = snap.docs
    .map((d) => fromFirestoreDemanda(d))
    .sort((a, b) =>
      (b.data_conclusao ?? b.data_criacao) > (a.data_conclusao ?? a.data_criacao) ? 1 : -1
    );
  setCache("viab_demandas_arquivadas_v1", data);
  return data;
}

export async function arquivarDemanda(id: string): Promise<void> {
  await updateDemanda(id, { status: "arquivada" });
}

export async function desarquivarDemanda(id: string): Promise<void> {
  await updateDemanda(id, { status: "concluida" });
}

export async function reabrirDemanda(id: string): Promise<void> {
  await updateDoc(doc(db, "demandas_rede", id), {
    status: "aberta",
    data_agendamento: deleteField(),
    periodo_agendamento: deleteField(),
    data_conclusao: deleteField(),
    obs_conclusao: deleteField(),
    ...semPronto(),
  });
  bustCache("viab_demandas_rede_v1", "viab_demandas_agendadas_v1", "viab_demandas_arquivadas_v1");
}

export async function editarInfoDemanda(
  id: string,
  data: Pick<DemandaRede, "tipo" | "prioridade" | "descricao" | "local" | "tecnicos">,
): Promise<void> {
  await updateDoc(doc(db, "demandas_rede", id), stripUndefined(data as Record<string, unknown>));
  bustCache("viab_demandas_rede_v1", "viab_demandas_agendadas_v1");
}

export async function addNotaDemanda(id: string, texto: string, por: string): Promise<void> {
  const nota: NotaAtividade = { texto, por, data: new Date().toISOString() };
  await updateDoc(doc(db, "demandas_rede", id), { notas_atividade: arrayUnion(nota) });
  bustCache("viab_demandas_rede_v1", "viab_demandas_agendadas_v1");
}

export async function addNotaVisita(id: string, texto: string, por: string): Promise<void> {
  const nota: NotaAtividade = { texto, por, data: new Date().toISOString() };
  await updateDoc(doc(db, "viabilizacoes", id), { notas_visita: arrayUnion(nota) });
  bustCache("viab_all_viabilizacoes_v1", "viab_user_v1", "viab_audit_v1", "viab_instalacoes_pendentes_v1", "viab_instalacoes_arquivadas_v1", "viab_agendamentos_v1");
}

export async function deletarTrajeto(id: string): Promise<void> {
  await updateDoc(doc(db, "viabilizacoes", id), {
    trajeto_cabo: deleteField(),
    trajeto_expira_em: deleteField(),
  });
  bustCache("viab_all_viabilizacoes_v1", "viab_user_v1", "viab_audit_v1", "viab_instalacoes_pendentes_v1", "viab_instalacoes_arquivadas_v1");
}

export async function salvarTrajeto(id: string, pontos: [number, number][]): Promise<void> {
  const expira = new Date();
  expira.setDate(expira.getDate() + 7);
  await updateDoc(doc(db, "viabilizacoes", id), {
    trajeto_cabo: pontos.map(([lat, lon]) => ({ lat, lon })),
    trajeto_expira_em: expira.toISOString(),
  });
  bustCache("viab_all_viabilizacoes_v1", "viab_user_v1", "viab_audit_v1", "viab_instalacoes_pendentes_v1", "viab_instalacoes_arquivadas_v1");
}

// =====================
// Bairros de Rede
// =====================

export async function getBairros(): Promise<BairroRede[]> {
  const cached = getCached<BairroRede[]>("viab_bairros_rede_v1");
  if (cached) return cached;
  const q = query(collection(db, "bairros_rede"), orderBy("nome", "asc"));
  const snap = await getDocs(q);
  const data = snap.docs.map((d) => ({ id: d.id, nome: d.data().nome as string }));
  setCache("viab_bairros_rede_v1", data);
  return data;
}

export async function createBairro(nome: string): Promise<void> {
  await addDoc(collection(db, "bairros_rede"), { nome: nome.trim() });
  bustCache("viab_bairros_rede_v1");
}

export async function renameBairro(id: string, nome: string): Promise<void> {
  await updateDoc(doc(db, "bairros_rede", id), { nome: nome.trim() });
  bustCache("viab_bairros_rede_v1");
}

export async function deleteBairro(id: string): Promise<void> {
  await deleteDoc(doc(db, "bairros_rede", id));
  bustCache("viab_bairros_rede_v1");
}
