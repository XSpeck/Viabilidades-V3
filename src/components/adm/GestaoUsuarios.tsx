"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { listUsers, createUser, updateUser, changeUserPassword, conferirLoginUsuario, corrigirEmailLogin, definirUsuarioAtivo, assumirMaster } from "@/lib/users";
import type { AppUser, UserCargo, PapelFinanceiro, PapelRede, FuncaoTecnico } from "@/types";
import { FUNCOES_TECNICO_LABEL, PAPEL_REDE_LABEL } from "@/types";
import { MODULOS } from "@/lib/modulos";
import { ehMaster, podeMexerNaConta } from "@/lib/access";
import { confirmar } from "@/lib/dialogo";
import { Loader2, AlertTriangle, Users, Plus, Pencil, UserX, UserCheck, Search, KeyRound, ChevronLeft, ChevronRight } from "lucide-react";

// =====================
// Card: Gestão de Usuários
// =====================
const CARGO_LABEL: Record<UserCargo, string> = {
  adm: "ADM",
  auditor: "Auditor",
  agendamento: "Agendamento",
  usuario: "Usuário",
  tecnico: "Técnico",
};
const CARGO_COLOR: Record<UserCargo, string> = {
  adm: "bg-purple-100 text-purple-700",
  auditor: "bg-blue-100 text-blue-700",
  agendamento: "bg-green-100 text-green-700",
  usuario: "bg-gray-100 text-gray-700",
  tecnico: "bg-cyan-100 text-cyan-700",
};

const PAPEL_FINANCEIRO_LABEL: Record<PapelFinanceiro, string> = {
  auditor_servico: "Auditor de Serviço",
  financeiro: "Financeiro",
};
const PAPEL_FINANCEIRO_COLOR: Record<PapelFinanceiro, string> = {
  auditor_servico: "bg-orange-100 text-orange-700",
  financeiro: "bg-emerald-100 text-emerald-700",
};

type ModalState = { mode: "create" } | { mode: "edit"; user: AppUser };

export default function GestaoUsuarios() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<ModalState | null>(null);
  const [form, setForm] = useState({ nome: "", email: "", senha: "", cargo: "usuario" as UserCargo, master: false, funcoesTecnico: [] as FuncaoTecnico[], papelFinanceiro: "" as PapelFinanceiro | "", papelRede: "" as PapelRede | "" });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AppUser | null>(null);
  const [senhaModal, setSenhaModal] = useState<AppUser | null>(null);
  const [novaSenha, setNovaSenha] = useState("");
  const [senhaError, setSenhaError] = useState<string | null>(null);
  const [salvandoSenha, setSalvandoSenha] = useState(false);
  const [busca, setBusca] = useState("");
  const [verDesativados, setVerDesativados] = useState(false);
  const [erroLista, setErroLista] = useState("");
  /** Aviso verde depois de trocar a senha: em qual conta de login ela foi gravada */
  const [avisoLista, setAvisoLista] = useState("");
  /** Conferência do login de quem está no "Alterar senha" (cadastro x conta do Firebase) */
  const [conferencia, setConferencia] = useState<Awaited<ReturnType<typeof conferirLoginUsuario>> | "carregando" | string | null>(null);
  const [pagina, setPagina] = useState(1);

  async function load() {
    setLoading(true);
    try { setUsers(await listUsers()); }
    catch (e) { setErroLista(`Erro ao carregar usuários: ${e instanceof Error ? e.message : String(e)}`); }
    finally { setLoading(false); }
  }

  useEffect(() => { load(); }, []);

  function openCreate() {
    setForm({ nome: "", email: "", senha: "", cargo: "usuario", master: false, funcoesTecnico: [], papelFinanceiro: "", papelRede: "" });
    setFormError(null);
    setModal({ mode: "create" });
  }

  function openEdit(u: AppUser) {
    setForm({
      nome: u.nome,
      email: u.login,
      senha: "",
      cargo: u.cargo ?? (u.nivel === 1 ? "auditor" : "usuario"),
      master: ehMaster(u),
      funcoesTecnico: u.funcoes_tecnico ?? [],
      papelFinanceiro: u.papel_financeiro ?? "",
      papelRede: u.papel_rede ?? "",
    });
    setFormError(null);
    setModal({ mode: "edit", user: u });
  }

  async function handleSave() {
    if (!form.nome.trim()) { setFormError("Informe o nome."); return; }
    if (modal?.mode === "create") {
      if (!form.email.trim()) { setFormError("Informe o email."); return; }
      if (form.senha.length < 6) { setFormError("Senha deve ter no mínimo 6 caracteres."); return; }
    }
    setSaving(true);
    setFormError(null);
    try {
      const funcoesTecnico = form.cargo === "tecnico" ? form.funcoesTecnico : undefined;
      const papelFinanceiro = form.cargo !== "tecnico" ? form.papelFinanceiro || undefined : undefined;
      // o ADM sempre vê a rede: sem escolha, fica só em Ver
      const master = form.cargo === "adm" && form.master;
      const papelRede = master ? undefined : form.papelRede || (form.cargo === "adm" ? "leitura" as const : undefined);
      if (modal?.mode === "create") {
        await createUser(form.email, form.senha, form.nome, form.cargo, funcoesTecnico, papelFinanceiro, papelRede, master);
      } else if (modal?.mode === "edit") {
        await updateUser(modal.user.uid, {
          nome: form.nome,
          cargo: form.cargo,
          funcoes_tecnico: form.cargo === "tecnico" ? (funcoesTecnico ?? null) : null,
          papel_financeiro: papelFinanceiro ?? null,
          papel_rede: papelRede ?? null,
          ...(souMaster ? { adm_master: master } : {}),
        });
      }
      setModal(null);
      await load();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  /** Ninguém é ADM Master ainda: quem está na tela assume, e os outros ADMs ficam em Ver na rede */
  async function virarMaster() {
    if (!currentUser) return;
    const outros = users.filter((u) => u.cargo === "adm" && u.uid !== currentUser.uid && u.ativo !== false && !u.papel_rede).map((u) => u.nome);
    if (!(await confirmar(
      `Só você vai poder mexer em contas de ADM e dar a permissão de editar a rede.${outros.length ? ` Na Rota Óptica, ${outros.join(", ")} ${outros.length > 1 ? "passam" : "passa"} para Ver.` : ""}`,
      { titulo: "Assumir como ADM Master", ok: "Assumir" },
    ))) return;
    setSaving(true);
    setErroLista("");
    try {
      await assumirMaster(currentUser.uid);
      window.location.reload();
    } catch (e) {
      setErroLista(e instanceof Error ? e.message : "Não foi possível assumir.");
      setSaving(false);
    }
  }

  /** Desativa (bloqueia o login, mantém o nome no histórico) ou reativa */
  async function handleAtivo(u: AppUser, ativo: boolean) {
    setSaving(true);
    setErroLista("");
    try {
      await definirUsuarioAtivo(u.uid, ativo);
      setConfirmDelete(null);
      await load();
    } catch (e) {
      setErroLista(e instanceof Error ? e.message : "Erro ao salvar.");
      setConfirmDelete(null);
    } finally {
      setSaving(false);
    }
  }

  /** Abre o "Alterar senha" e já confere (só leitura) se o cadastro e a conta de login são o mesmo e-mail */
  async function abrirSenha(u: AppUser) {
    setSenhaModal(u);
    setAvisoLista("");
    setConferencia("carregando");
    try {
      setConferencia(await conferirLoginUsuario(u.uid));
    } catch (e) {
      setConferencia(e instanceof Error ? e.message : "Não foi possível conferir o login.");
    }
  }

  const [corrigindoEmail, setCorrigindoEmail] = useState(false);
  /** O cadastro diz um e-mail e a conta de login tem outro: passa a conta para o e-mail do cadastro */
  async function acertarEmailLogin(u: AppUser) {
    setCorrigindoEmail(true);
    try {
      const r = await corrigirEmailLogin(u.uid);
      setAvisoLista(`Login de ${u.nome} corrigido: era ${r.antes}, agora é ${r.depois}. A senha continua a mesma.`);
      setConferencia(await conferirLoginUsuario(u.uid));
    } catch (e) {
      setConferencia(e instanceof Error ? e.message : "Não foi possível corrigir o e-mail.");
    } finally {
      setCorrigindoEmail(false);
    }
  }

  async function handleChangeSenha() {
    if (!senhaModal || !currentUser) return;
    if (novaSenha.length < 6) { setSenhaError("Mínimo 6 caracteres."); return; }
    setSalvandoSenha(true);
    setSenhaError(null);
    try {
      const r = await changeUserPassword(senhaModal.uid, novaSenha);
      setAvisoLista(`Senha nova de ${senhaModal.nome} gravada na conta de login ${r.email ?? senhaModal.login}${r.desativada ? " (a conta está desativada: reative para ela entrar)" : ""}.`);
      setSenhaModal(null);
      setNovaSenha("");
    } catch (e) {
      setSenhaError(e instanceof Error ? e.message : "Erro ao alterar senha.");
    } finally {
      setSalvandoSenha(false);
    }
  }

  const souMaster = ehMaster(currentUser);
  const semMaster = !loading && users.length > 0 && !users.some(ehMaster);
  const desativados = users.filter((u) => u.ativo === false).length;
  const usersFiltrados = users.filter((u) => {
    if (!verDesativados && u.ativo === false) return false;
    if (!busca.trim()) return true;
    const q = busca.trim().toLowerCase();
    return u.nome.toLowerCase().includes(q) || u.login.toLowerCase().includes(q);
  });

  const POR_PAGINA = 10;
  const totalPaginas = Math.max(1, Math.ceil(usersFiltrados.length / POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const usersPagina = usersFiltrados.slice((paginaAtual - 1) * POR_PAGINA, paginaAtual * POR_PAGINA);

  useEffect(() => { setPagina(1); }, [busca]);

  return (
    <>
      <div className="bg-white rounded-xl border shadow-sm overflow-hidden lg:col-span-2">
        <div className="flex items-center justify-between px-5 py-4 border-b bg-gray-50">
          <div className="flex items-center gap-3">
            <Users className="w-5 h-5 text-indigo-600" />
            <div>
              <h3 className="font-semibold text-gray-800">Gestão de Usuários</h3>
              <p className="text-xs text-gray-500">Criar, editar e desativar usuários do sistema</p>
            </div>
          </div>
          <button
            onClick={openCreate}
            className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-3 py-1.5 rounded-lg"
          >
            <Plus className="w-4 h-4" /> Novo usuário
          </button>
        </div>

        <div className="p-5 space-y-3">
          {semMaster && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <span>Ninguém é <b>ADM Master</b> ainda. O Master é o único que mexe nos outros ADMs e libera a edição da rede.</span>
              <button type="button" onClick={() => void virarMaster()} disabled={saving} className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50">Assumir como Master</button>
            </div>
          )}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome ou email"
              className="w-full h-10 pl-9 pr-3 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </div>
          {desativados > 0 && (
            <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-gray-600">
              <input type="checkbox" checked={verDesativados} onChange={(e) => setVerDesativados(e.target.checked)} className="h-3.5 w-3.5" />
              Mostrar desativados ({desativados})
            </label>
          )}
          {avisoLista && <p className="rounded-lg border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-800">{avisoLista}</p>}
          {erroLista && <p className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">{erroLista}</p>}

          {loading ? (
            <div className="flex items-center gap-2 text-gray-400 py-6 justify-center text-sm">
              <Loader2 className="w-5 h-5 animate-spin" /> Carregando...
            </div>
          ) : users.length === 0 ? (
            <div className="text-center py-8 text-gray-400 text-sm">Nenhum usuário cadastrado.</div>
          ) : usersFiltrados.length === 0 ? (
            <div className="text-center py-8 text-gray-400 text-sm">Nenhum usuário encontrado para essa busca.</div>
          ) : (
            <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-xs text-gray-500 uppercase tracking-wide">
                    <th className="text-left py-2 pr-4 font-medium">Nome</th>
                    <th className="text-left py-2 pr-4 font-medium">Email</th>
                    <th className="text-left py-2 pr-4 font-medium">Cargo</th>
                    <th className="text-left py-2 pr-4 font-medium hidden sm:table-cell">Funções</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody>
                  {usersPagina.map((u) => {
                    const cargo: UserCargo = u.cargo ?? (u.nivel === 1 ? "auditor" : "usuario");
                    return (
                      <tr key={u.uid} className="border-b last:border-0 hover:bg-gray-50">
                        <td className={`py-2.5 pr-4 font-medium ${u.ativo === false ? "text-gray-400 line-through" : "text-gray-800"}`}>{u.nome}{u.ativo === false && <span className="ml-2 rounded-full bg-gray-200 px-2 py-0.5 text-xs font-medium text-gray-600 no-underline">Desativado</span>}</td>
                        <td className="py-2.5 pr-4 text-gray-500">{u.login}</td>
                        <td className="py-2.5 pr-4">
                          <div className="flex flex-wrap gap-1">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${CARGO_COLOR[cargo]}`}>
                              {ehMaster(u) ? "ADM Master" : CARGO_LABEL[cargo]}
                            </span>
                            {u.papel_rede && (
                              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${u.papel_rede === "desenho" ? "bg-indigo-100 text-indigo-700" : "bg-sky-100 text-sky-700"}`}>
                                {PAPEL_REDE_LABEL[u.papel_rede]}
                              </span>
                            )}
                            {MODULOS.financeiro && u.papel_financeiro && (
                              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${PAPEL_FINANCEIRO_COLOR[u.papel_financeiro]}`}>
                                {PAPEL_FINANCEIRO_LABEL[u.papel_financeiro]}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 pr-4 hidden sm:table-cell">
                          {(u.funcoes_tecnico?.length ?? 0) > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {u.funcoes_tecnico!.map((f) => (
                                <span key={f} className="px-2 py-0.5 rounded-full text-xs font-medium bg-cyan-100 text-cyan-700">
                                  {FUNCOES_TECNICO_LABEL[f]}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-gray-300 text-xs">—</span>
                          )}
                        </td>
                        <td className="py-2.5">
                          <div className="flex items-center gap-1 justify-end">
                            {podeMexerNaConta(currentUser, u) && <button onClick={() => openEdit(u)} className="p-1.5 text-gray-400 hover:text-indigo-600 rounded" title="Editar">
                              <Pencil className="w-4 h-4" />
                            </button>}
                            {(podeMexerNaConta(currentUser, u) || u.uid === currentUser?.uid) && <button onClick={() => { void abrirSenha(u); setNovaSenha(""); setSenhaError(null); }} className="p-1.5 text-gray-400 hover:text-amber-600 rounded" title="Alterar senha">
                              <KeyRound className="w-4 h-4" />
                            </button>}
                            {!podeMexerNaConta(currentUser, u) ? null : u.ativo === false ? (
                              <button onClick={() => handleAtivo(u, true)} disabled={saving} className="p-1.5 text-gray-400 hover:text-green-600 rounded" title="Reativar">
                                <UserCheck className="w-4 h-4" />
                              </button>
                            ) : u.uid !== currentUser?.uid && (
                              <button onClick={() => setConfirmDelete(u)} className="p-1.5 text-gray-400 hover:text-red-600 rounded" title="Desativar">
                                <UserX className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPaginas > 1 && (
              <div className="flex items-center justify-between pt-1">
                <button
                  onClick={() => setPagina((p) => Math.max(1, p - 1))}
                  disabled={paginaAtual === 1}
                  className="flex items-center gap-1 px-3 py-1.5 text-sm border rounded-lg text-gray-600 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50"
                >
                  <ChevronLeft className="w-4 h-4" /> Anterior
                </button>
                <span className="text-xs text-gray-500">
                  Página {paginaAtual} de {totalPaginas}
                </span>
                <button
                  onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
                  disabled={paginaAtual === totalPaginas}
                  className="flex items-center gap-1 px-3 py-1.5 text-sm border rounded-lg text-gray-600 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50"
                >
                  Próxima <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
            </>
          )}
        </div>
      </div>

      {/* Modal criar / editar */}
      {modal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm p-6 space-y-4">
            <h3 className="font-semibold text-gray-800">
              {modal.mode === "create" ? "Novo Usuário" : "Editar Usuário"}
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Nome</label>
                <input
                  value={form.nome}
                  onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  placeholder="Nome completo"
                />
              </div>
              {modal.mode === "create" && (
                <>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">Email</label>
                    <input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400"
                      placeholder="email@empresa.com"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">Senha</label>
                    <input
                      type="password"
                      value={form.senha}
                      onChange={(e) => setForm((f) => ({ ...f, senha: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400"
                      placeholder="Mínimo 6 caracteres"
                    />
                  </div>
                </>
              )}
              <div>
                <label className="block text-xs text-gray-500 mb-1">Cargo</label>
                <select
                  value={form.cargo === "adm" && form.master ? "adm_master" : form.cargo}
                  disabled={modal.mode === "edit" && modal.user.uid === currentUser?.uid}
                  onChange={(e) => {
                    const v = e.target.value;
                    setForm((f) => ({ ...f, cargo: (v === "adm_master" ? "adm" : v) as UserCargo, master: v === "adm_master" }));
                  }}
                  className="w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400 disabled:bg-gray-100 disabled:text-gray-500"
                >
                  <option value="usuario">Usuário</option>
                  <option value="auditor">Auditor</option>
                  {(MODULOS.agendamento || form.cargo === "agendamento") && <option value="agendamento">Agendamento</option>}
                  <option value="tecnico">Técnico</option>
                  {souMaster && <option value="adm">ADM</option>}
                  {souMaster && <option value="adm_master">ADM Master</option>}
                </select>
                {modal.mode === "edit" && modal.user.uid === currentUser?.uid ? <p className="mt-1 text-xs text-gray-500">O seu próprio cargo não se muda aqui, para você não se trancar para fora.</p>
                  : !souMaster && <p className="mt-1 text-xs text-gray-500">Para criar um ADM, fale com o ADM Master.</p>}
              </div>
              {form.cargo === "tecnico" ? (
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Função do técnico</label>
                  <div className="flex gap-4">
                    {(["rede", "manutencao"] as FuncaoTecnico[]).map((f) => (
                      <label key={f} className="flex items-center gap-1.5 text-sm text-gray-700">
                        <input
                          type="checkbox"
                          checked={form.funcoesTecnico.includes(f)}
                          onChange={(e) => setForm((s) => ({
                            ...s,
                            funcoesTecnico: e.target.checked
                              ? [...s.funcoesTecnico, f]
                              : s.funcoesTecnico.filter((x) => x !== f),
                          }))}
                        />
                        {FUNCOES_TECNICO_LABEL[f]}
                      </label>
                    ))}
                  </div>
                </div>
              ) : MODULOS.financeiro && (
                <div>
                  <label className="block text-xs text-gray-500 mb-1">
                    Papel financeiro <span className="font-normal">(opcional, além do cargo acima)</span>
                  </label>
                  <select
                    value={form.papelFinanceiro}
                    onChange={(e) => setForm((f) => ({ ...f, papelFinanceiro: e.target.value as PapelFinanceiro | "" }))}
                    className="w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  >
                    <option value="">Nenhum</option>
                    <option value="auditor_servico">Auditor de Serviço</option>
                    <option value="financeiro">Financeiro</option>
                  </select>
                </div>
              )}
            </div>
            {(() => {
              const adm = form.cargo === "adm";
              if (adm && form.master) return <p className="rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-900">O ADM Master edita a rede e é o único que mexe em outros ADMs.</p>;
              // só o Master dá a permissão de editar a rede (a regra do banco também barra)
              const podeDar = souMaster;
              const travado = !podeDar && form.papelRede === "desenho";
              return (
              <div>
                <label className="block text-xs text-gray-500 mb-1">
                  Permissão na Rota Óptica <span className="font-normal">(além do cargo acima)</span>
                </label>
                <select
                  value={adm ? form.papelRede || "leitura" : form.papelRede}
                  disabled={travado}
                  onChange={(e) => setForm((f) => ({ ...f, papelRede: e.target.value as PapelRede | "" }))}
                  className="w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400 disabled:bg-gray-100 disabled:text-gray-500"
                >
                  {!adm && <option value="">Nenhuma (não vê a rede)</option>}
                  <option value="leitura">Ver: vê a rede e faz rascunhos</option>
                  {(podeDar || form.papelRede === "desenho") && <option value="desenho">Editar: edita a rede e aprova rascunhos</option>}
                </select>
                {!podeDar && <p className="mt-1 text-xs text-gray-500">Só o ADM Master dá a permissão Editar.</p>}
              </div>
              );
            })()}
            {formError && (
              <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                {formError}
              </div>
            )}
            <div className="flex gap-2 pt-1">
              <button
                onClick={() => setModal(null)}
                className="flex-1 border border-gray-300 text-gray-600 hover:bg-gray-50 py-2 rounded-lg text-sm"
              >
                Cancelar
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex-1 bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-300 text-white py-2 rounded-lg text-sm font-medium flex items-center justify-center gap-2"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                {modal.mode === "create" ? "Criar" : "Salvar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmação de exclusão */}
      {confirmDelete && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm p-6 space-y-4">
            <h3 className="font-semibold text-gray-800">Desativar usuário?</h3>
            <p className="text-sm text-gray-600">
              <strong>{confirmDelete.nome}</strong> ({confirmDelete.login}) não poderá mais fazer login. O nome continua nos pedidos e no histórico, e dá para reativar depois.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setConfirmDelete(null)}
                className="flex-1 border border-gray-300 text-gray-600 hover:bg-gray-50 py-2 rounded-lg text-sm"
              >
                Cancelar
              </button>
              <button
                onClick={() => handleAtivo(confirmDelete, false)}
                disabled={saving}
                className="flex-1 bg-red-600 hover:bg-red-700 disabled:bg-gray-300 text-white py-2 rounded-lg text-sm font-medium flex items-center justify-center gap-2"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Desativar
              </button>
            </div>
          </div>
        </div>
      )}

      {senhaModal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-amber-600" />
              <h3 className="font-semibold text-gray-800">Alterar senha</h3>
            </div>
            <p className="text-sm text-gray-500">
              Definir nova senha para <strong>{senhaModal.nome}</strong>
            </p>
            {/* conferência do login: a senha só adianta se a conta de login for a do e-mail que a pessoa digita */}
            {conferencia === "carregando" ? (
              <p className="flex items-center gap-1.5 text-xs text-gray-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Conferindo a conta de login…</p>
            ) : typeof conferencia === "string" ? (
              <p className="text-xs text-gray-500">Não deu para conferir a conta de login: {conferencia}</p>
            ) : conferencia && (conferencia.ok ? (
              <p className="rounded-lg bg-gray-50 px-2.5 py-1.5 text-xs text-gray-600">
                Conta de login: <strong>{conferencia.emailDaConta}</strong>
                <br />Último login: {conferencia.ultimoLogin ? new Date(conferencia.ultimoLogin).toLocaleString("pt-BR") : "nunca entrou"}
              </p>
            ) : (
              <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="space-y-1.5">
                  <p>{conferencia.problema}</p>
                  {conferencia.emailDaConta && conferencia.login && !conferencia.uidDoEmail && (
                    <button type="button" disabled={corrigindoEmail} onClick={() => void acertarEmailLogin(senhaModal)}
                      className="flex items-center gap-1.5 rounded-lg bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700 disabled:bg-gray-300">
                      {corrigindoEmail && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Passar o login para {conferencia.login}
                    </button>
                  )}
                </div>
              </div>
            ))}
            <div>
              <label className="block text-xs text-gray-500 mb-1">Nova senha</label>
              <input
                type="password"
                value={novaSenha}
                onChange={(e) => setNovaSenha(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleChangeSenha()}
                className="w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400"
                placeholder="Mínimo 6 caracteres"
                autoFocus
              />
            </div>
            {senhaError && (
              <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                {senhaError}
              </div>
            )}
            <div className="flex gap-2 pt-1">
              <button
                onClick={() => { setSenhaModal(null); setNovaSenha(""); setSenhaError(null); }}
                className="flex-1 border border-gray-300 text-gray-600 hover:bg-gray-50 py-2 rounded-lg text-sm"
              >
                Cancelar
              </button>
              <button
                onClick={handleChangeSenha}
                disabled={salvandoSenha || novaSenha.length < 6}
                className="flex-1 bg-amber-600 hover:bg-amber-700 disabled:bg-gray-300 text-white py-2 rounded-lg text-sm font-medium flex items-center justify-center gap-2"
              >
                {salvandoSenha && <Loader2 className="w-4 h-4 animate-spin" />}
                {salvandoSenha ? "Salvando..." : "✅ Alterar senha"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

