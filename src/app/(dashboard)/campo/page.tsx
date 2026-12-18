"use client";

// Campo: a tela do técnico no celular: as demandas direcionadas a ele e as rotas que o ADM enviou (mapa, caixas e o
// unifilar delas). Só para olhar, menos o "Pronto" da demanda, que avisa a central de que o serviço terminou.

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowLeft, CalendarDays, CheckCircle2, ClipboardList, HardHat, Loader2, MapPin, RefreshCw, Route } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { canAccess, getCargo } from "@/lib/access";
import { listarCatalogo, type ItemCatalogo } from "@/lib/catalogoRede";
import { interpretarLocalizacao } from "@/lib/localizacao";
import { demandasDoTecnico, fibrasMarcadas, listarRotasTecnico, ordemDoTecnico, ordemPelosCabos, rotasDoTecnico, sinalizarPronto, type RotaTecnico } from "@/lib/rotasTecnico";
import { corFibra, registrarCapacidadesCabos, TIPO_ELEMENTO_LABEL } from "@/lib/rotaOptica";
import { capacidadesDosCabos, codigoDoCabo, rotuloCabo } from "@/lib/cabosRede";
import { PRIORIDADE_COLOR, PRIORIDADE_LABEL } from "@/components/analise-rede/constantes";
import { FotoLightbox } from "@/components/analise-rede/Fotos";
import PosicaoDoTecnico from "@/components/campo/PosicaoDoTecnico";
import { IconeElemento } from "@/components/rota-optica/IconesRede";
import { linkMaps } from "@/components/rota-optica/EnviarTecnico";
import type { DemandaRede, StatusDemanda } from "@/types";

const Carregando = ({ h }: { h: string }) => <div className={`flex ${h} items-center justify-center rounded-xl bg-gray-100 text-sm text-gray-400`}><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Carregando…</div>;
const MapaRotaTecnico = dynamic(() => import("@/components/campo/MapaRotaTecnico"), { ssr: false, loading: () => <Carregando h="h-72" /> });
const UnifilarRede = dynamic(() => import("@/components/rota-optica/UnifilarRede"), { ssr: false, loading: () => <Carregando h="h-96" /> });

const STATUS: Record<StatusDemanda, { rotulo: string; cor: string }> = {
  aberta: { rotulo: "Aberta", cor: "bg-slate-100 text-slate-700" },
  agendada: { rotulo: "Agendada", cor: "bg-indigo-100 text-indigo-700" },
  em_andamento: { rotulo: "Em andamento", cor: "bg-amber-100 text-amber-800" },
  concluida: { rotulo: "Concluída", cor: "bg-green-100 text-green-700" },
  arquivada: { rotulo: "Arquivada", cor: "bg-gray-100 text-gray-500" },
};
const dia = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });
const quando = (iso?: string) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const SEM_CATALOGO: ItemCatalogo[] = [];
const nada = () => {};

/** O técnico avisa a central de que terminou (com um recado, se quiser) ou desfaz */
function BotaoPronto({ d, onMudou }: { d: DemandaRede; onMudou: (d: DemandaRede) => void }) {
  const [aberto, setAberto] = useState(false);
  const [obs, setObs] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  async function enviar(pronto: boolean) {
    setEnviando(true); setErro("");
    try {
      const r = await sinalizarPronto(d.id, pronto, obs);
      setAberto(false); setObs("");
      onMudou({ ...d, pronto_em: undefined, pronto_por: undefined, pronto_obs: undefined, ...r });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu para enviar. Tente de novo.");
    } finally { setEnviando(false); }
  }
  const msgErro = erro && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-sm text-red-700">{erro}</p>;
  if (d.pronto_em) return (
    <div className="space-y-1.5 rounded-lg border border-green-300 bg-green-50 p-2.5">
      <p className="flex items-center gap-1.5 text-sm font-bold text-green-800"><CheckCircle2 className="h-4 w-4 shrink-0" /> Pronto: a central vai conferir</p>
      <p className="text-xs text-green-800">{d.pronto_por} · {quando(d.pronto_em)}</p>
      {d.pronto_obs && <p className="whitespace-pre-wrap text-sm text-gray-700">{d.pronto_obs}</p>}
      {msgErro}
      <button type="button" disabled={enviando} onClick={() => void enviar(false)} className="py-1.5 text-sm font-semibold text-gray-600 underline disabled:opacity-50">{enviando ? "Enviando…" : "Ainda não terminei"}</button>
    </div>
  );
  if (!aberto) return (
    <button type="button" onClick={() => setAberto(true)} className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-green-600 px-3 py-2.5 text-sm font-bold text-white active:bg-green-700">
      <CheckCircle2 className="h-4 w-4" /> Pronto
    </button>
  );
  return (
    <div className="space-y-2 rounded-lg border border-green-300 bg-green-50 p-2.5">
      <label className="block space-y-1 text-sm font-semibold text-gray-800">
        <span>O que foi feito? (opcional)</span>
        {/* 16px: abaixo disso o iPhone dá zoom sozinho ao tocar */}
        <textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={3} maxLength={1000} className="w-full resize-none rounded-lg border border-gray-300 bg-white px-3 py-2 text-base font-normal" />
      </label>
      {msgErro}
      <div className="flex gap-2">
        <button type="button" disabled={enviando} onClick={() => void enviar(true)} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-green-600 px-3 py-2.5 text-sm font-bold text-white active:bg-green-700 disabled:opacity-50">
          {enviando && <Loader2 className="h-4 w-4 animate-spin" />} Avisar que terminei
        </button>
        <button type="button" disabled={enviando} onClick={() => { setAberto(false); setErro(""); }} className="rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm font-semibold text-gray-600">Cancelar</button>
      </div>
    </div>
  );
}

function CartaoDemanda({ d, onMudou }: { d: DemandaRede; onMudou: (d: DemandaRede) => void }) {
  const geo = d.local ? interpretarLocalizacao(d.local) : null;
  const st = STATUS[d.status];
  const fotos = d.foto_urls ?? [];
  const [ampliada, setAmpliada] = useState<string | null>(null);
  return (
    <div className="space-y-2 rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-sm font-bold text-gray-900">{d.tipo}</span>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${PRIORIDADE_COLOR[d.prioridade]}`}>{PRIORIDADE_LABEL[d.prioridade]}</span>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.cor}`}>{st.rotulo}</span>
      </div>
      {d.data_agendamento && (
        <p className="flex items-center gap-1.5 text-sm font-semibold text-indigo-700"><CalendarDays className="h-4 w-4" /> {dia(d.data_agendamento)}{d.periodo_agendamento ? ` · ${d.periodo_agendamento}` : ""}</p>
      )}
      {d.descricao && <p className="whitespace-pre-wrap text-sm text-gray-700">{d.descricao}</p>}
      {(d.bairro || d.local) && <p className="break-words text-xs text-gray-500">{[d.bairro, d.local].filter(Boolean).join(" · ")}</p>}
      {fotos.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {fotos.map((url, i) => (
            <button key={url} type="button" onClick={() => setAmpliada(url)} aria-label={`Ampliar foto ${i + 1}`} className="aspect-square overflow-hidden rounded-lg border border-gray-200 bg-gray-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={`Foto ${i + 1} da demanda`} loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
      {ampliada && <FotoLightbox url={ampliada} onClose={() => setAmpliada(null)} />}
      {d.tecnicos.length > 1 && <p className="text-xs text-gray-500">Equipe: {d.tecnicos.join(", ")}</p>}
      {(d.notas_atividade?.length ?? 0) > 0 && (
        <div className="space-y-1 rounded-lg bg-gray-50 p-2">
          {d.notas_atividade!.map((n, i) => <p key={i} className="text-xs text-gray-600"><b>{n.por}</b> · {quando(n.data)}: {n.texto}</p>)}
        </div>
      )}
      {geo && (
        <a href={linkMaps(geo.lat, geo.lon)} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2.5 text-sm font-bold text-white active:bg-sky-700">
          <MapPin className="h-4 w-4" /> Abrir no Google Maps
        </a>
      )}
      <BotaoPronto d={d} onMudou={onMudou} />
    </div>
  );
}

function RotaAberta({ rota, catalogo, usuario, onVoltar, onAtualizar, carregando }: { rota: RotaTecnico; catalogo: ItemCatalogo[]; usuario: string; onVoltar: () => void; onAtualizar: () => void; carregando: boolean }) {
  // tudo na ordem em que o cabo passa pelas caixas: o número do mapa, a lista e o unifilar
  const ordem = ordemPelosCabos(rota.caixas, rota.cabos);
  const emOrdem = [...rota.caixas].sort((a, b) => ordem.indexOf(a.chave) - ordem.indexOf(b.chave));
  // o tamanho e o tipo de cada cabo definem tubos e cores das fibras (sem isto o unifilar chutava pelo número da fibra:
  // F01–F12 num tubo só e a F13 já no tubo 3). O mesmo que a tela da Rota Óptica faz com a rede inteira.
  const tubos = new Map<string, number>(), construcoes = new Map<string, string>();
  rota.cabos.forEach((c) => {
    const t = catalogo.find((i) => i.id === c.tipo_id);
    if (t?.fibras_por_tubo) tubos.set(c.chave, t.fibras_por_tubo);
    if (t?.construcao) construcoes.set(c.chave, t.construcao);
  });
  registrarCapacidadesCabos(capacidadesDosCabos(rota.cabos, new Map()), tubos, construcoes);
  const marcadas = fibrasMarcadas(rota.cabos);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={onVoltar} className="flex items-center gap-1.5 py-1.5 text-sm font-semibold text-indigo-700"><ArrowLeft className="h-4 w-4" /> Rotas</button>
        <button type="button" onClick={onAtualizar} disabled={carregando} title="Busca de novo esta rota, caso a central tenha atualizado o desenho" className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${carregando ? "animate-spin" : ""}`} /> Atualizar
        </button>
      </div>
      <div>
        <h2 className="text-lg font-bold text-gray-900">{rota.titulo}</h2>
        <p className="text-xs text-gray-500">Enviada por {rota.criado_por || "ADM"} · atualizada em {quando(rota.atualizado_em)}</p>
        {rota.obs && <p className="mt-2 whitespace-pre-wrap rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-sm text-amber-900">{rota.obs}</p>}
      </div>

      <MapaRotaTecnico key={`${rota.id}|${rota.atualizado_em ?? ""}`} rota={rota} ordem={ordem} />

      <div className="space-y-1.5">
        <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Caixas ({rota.caixas.length})</p>
        {emOrdem.map((c, i) => (
          <div key={c.chave} className="flex items-center gap-2.5 rounded-xl border border-gray-200 bg-white p-2.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gray-900 text-xs font-bold text-white">{i + 1}</span>
            <IconeElemento tipo={c.tipo ?? "ceo"} tamanho={26} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-gray-900">{c.nome}</p>
              <p className="text-xs text-gray-500">{c.tipo ? TIPO_ELEMENTO_LABEL[c.tipo] : "Caixa"}{c.chave.startsWith("PT:") ? ` · ${c.chave.slice(3)}` : ""}</p>
            </div>
            {typeof c.lat === "number" && typeof c.lon === "number" && (
              <a href={linkMaps(c.lat, c.lon)} target="_blank" rel="noreferrer" className="flex shrink-0 items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-2 text-xs font-bold text-white active:bg-sky-700">
                <MapPin className="h-3.5 w-3.5" /> Ir
              </a>
            )}
          </div>
        ))}
      </div>

      {marcadas.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Observações das fibras ({marcadas.length})</p>
          <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
            {marcadas.map((m) => {
              const cor = corFibra(m.fibra, m.cabo);
              return (
                <li key={`${m.cabo}|${m.fibra}`} className="flex items-start gap-2.5 p-2.5">
                  <span className="mt-1 h-4 w-4 shrink-0 rounded-full border border-gray-400" style={{ background: cor.hex }} />
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-bold text-gray-900">F{String(m.fibra).padStart(2, "0")} {cor.nome.toLowerCase()} · {codigoDoCabo(m.cabo) ?? rotuloCabo(m.cabo, 40)}
                      {m.status === "rompida" && <span className="ml-1.5 rounded bg-red-100 px-1.5 py-0.5 text-xs font-bold text-red-700">Defeito</span>}
                      {m.status === "reservada" && <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-800">Reserva</span>}
                    </p>
                    {m.obs && <p className="whitespace-pre-wrap break-words text-sm text-gray-700">{m.obs}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="space-y-1.5">
        <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Diagrama</p>
        <p className="text-xs text-gray-500">Arraste para andar pelo desenho. Toque na bolinha da fibra para acender o caminho dela, ou no número (F01) para ver a porta e a observação. Aqui nada é alterado.</p>
        <div className="overflow-hidden rounded-xl">
          <UnifilarRede key={`${rota.id}|${rota.atualizado_em ?? ""}`} somenteVer portasFibras={rota.portas} caixas={rota.caixas} cabos={rota.cabos} catalogo={catalogo} usuario={usuario} onCaixaSalva={nada} inicial={ordem} />
        </div>
      </div>
    </div>
  );
}

export default function CampoPage() {
  const { user } = useAuth();
  const pode = canAccess(user ?? null, "campo");
  const ehAdm = !!user && getCargo(user) === "adm";
  const [aba, setAba] = useState<"demandas" | "rotas">("demandas");
  const [demandas, setDemandas] = useState<DemandaRede[] | null>(null);
  const [rotas, setRotas] = useState<RotaTecnico[] | null>(null);
  const [catalogo, setCatalogo] = useState<ItemCatalogo[]>(SEM_CATALOGO);
  const [erro, setErro] = useState<string | null>(null);
  const [abertaId, setAbertaId] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  const carregar = useCallback(async () => {
    if (!user || !pode) return;
    setCarregando(true); setErro(null);
    const falhou = (e: unknown) => setErro(e instanceof Error ? e.message : "Não deu para carregar.");
    await Promise.all([
      demandasDoTecnico(user.nome).then(setDemandas).catch((e) => { setDemandas([]); falhou(e); }),
      // o ADM vê todas as rotas enviadas (para conferir como o técnico enxerga)
      (ehAdm ? listarRotasTecnico() : rotasDoTecnico(user.uid)).then(setRotas).catch((e) => { setRotas([]); falhou(e); }),
      listarCatalogo().then(setCatalogo).catch(() => {}),
    ]);
    setCarregando(false);
  }, [user, pode, ehAdm]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void carregar(); }, [carregar]);

  if (!pode) return <div className="py-20 text-center text-red-500">🚫 Acesso restrito.</div>;

  const aberta = rotas?.find((r) => r.id === abertaId);
  // só o técnico compartilha a posição (o ADM olhando esta tela, não)
  const posicao = user && getCargo(user) === "tecnico" ? <PosicaoDoTecnico uid={user.uid} nome={user.nome} /> : null;
  if (aberta) return <div className="space-y-3">{posicao}<RotaAberta rota={aberta} catalogo={catalogo} usuario={user!.nome} onVoltar={() => setAbertaId(null)} onAtualizar={() => void carregar()} carregando={carregando} /></div>;

  const abas = [
    { k: "demandas" as const, rotulo: "Demandas", n: demandas?.filter((d) => !d.pronto_em).length, icone: ClipboardList },
    { k: "rotas" as const, rotulo: "Rotas", n: rotas?.length, icone: Route },
  ];
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center gap-3">
        <HardHat className="h-7 w-7 text-teal-600" />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-gray-900">Campo</h1>
          <p className="text-sm text-gray-500">{ehAdm ? "Como o técnico vê: demandas no seu nome e todas as rotas enviadas" : "Suas demandas e as rotas enviadas para você"}</p>
        </div>
        <button type="button" onClick={() => void carregar()} disabled={carregando} aria-label="Atualizar" className="rounded-lg border border-gray-200 bg-white p-2.5 text-gray-600 disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${carregando ? "animate-spin" : ""}`} />
        </button>
      </div>

      {posicao}

      <div className="grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1">
        {abas.map(({ k, rotulo, n, icone: Icone }) => (
          <button key={k} type="button" onClick={() => setAba(k)} className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-sm font-bold ${aba === k ? "bg-white text-indigo-700 shadow-sm" : "text-gray-500"}`}>
            <Icone className="h-4 w-4" /> {rotulo}{n !== undefined ? ` (${n})` : ""}
          </button>
        ))}
      </div>

      {erro && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{/permission|insufficient/i.test(erro) ? "Sem permissão para ler as rotas: a regra da coleção rotas_tecnico ainda não foi publicada no Firebase." : erro}</p>}

      {aba === "demandas" && (
        <div className="space-y-2.5">
          {demandas === null && <Carregando h="h-32" />}
          {demandas?.length === 0 && <p className="rounded-xl border border-dashed border-gray-300 px-3 py-10 text-center text-sm text-gray-500">Nenhuma demanda em aberto no seu nome.</p>}
          {demandas?.map((d) => <CartaoDemanda key={d.id} d={d} onMudou={(n) => setDemandas((l) => l && l.map((x) => (x.id === n.id ? n : x)).sort(ordemDoTecnico))} />)}
        </div>
      )}

      {aba === "rotas" && (
        <div className="space-y-2.5">
          {rotas === null && <Carregando h="h-32" />}
          {rotas?.length === 0 && <p className="rounded-xl border border-dashed border-gray-300 px-3 py-10 text-center text-sm text-gray-500">Nenhuma rota enviada para você.</p>}
          {rotas?.map((r) => (
            <button key={r.id} type="button" onClick={() => setAbertaId(r.id)} className="block w-full space-y-1 rounded-xl border border-gray-200 bg-white p-3 text-left shadow-sm active:bg-gray-50">
              <p className="text-sm font-bold text-gray-900">{r.titulo}</p>
              <p className="text-xs text-gray-500">{r.caixas.length} caixa{r.caixas.length === 1 ? "" : "s"} · {r.cabos.length} cabo{r.cabos.length === 1 ? "" : "s"} · {quando(r.atualizado_em)}{ehAdm ? ` · para ${r.tecnicos_nomes.join(", ")}` : ""}</p>
              {r.obs && <p className="line-clamp-2 text-xs text-gray-600">{r.obs}</p>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
