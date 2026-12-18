"use client";

// =====================
// Prédio na rede livre: o prédio é um elemento do mapa (o cabo da rua chega nele e as fusões ficam no
// Diagrama dele). Aqui ficam os blocos e andares e as CDOIs de cada andar: cada CDOI é um elemento com um
// cabo interno saindo do prédio até ela. O sinal de cada CDOI vem sozinho, pelas ligações.
// =====================
import { useEffect, useMemo, useState } from "react";
import { Loader2, Network, Plus, Trash2 } from "lucide-react";
import { chaveCabo, comCodigo, excluirCabo, proximoCodigoCabo, salvarCabo, type CaboRede, type TrechoCaboRede } from "@/lib/cabosRede";
import { excluirCaixa, idCaixa, portasFinais, portasPara, salvarCaixa, type CaixaRede } from "@/lib/caixasRede";
import type { ItemCatalogo } from "@/lib/catalogoRede";
import { confirmar } from "@/lib/dialogo";
import { andaresDoBloco, listarPredios, novoId, rotuloAndar, rotuloAndarCurto, salvarPredio, type BlocoPredio, type PontoPredio, type PredioRede } from "@/lib/prediosRede";
import DesenhoPredio, { type InfoCdoi } from "./DesenhoPredio";
import { SeletorAnimacao, useModoAnimacao } from "./ModoAnimacao";
import { dbmCurto } from "@/lib/textoCompleto";
import { proximoCodigoElemento } from "@/lib/redeLivre";
import { RELACOES_SPLITTER } from "@/lib/catalogoRede";
import { COR_NIVEL, nivelPotencia } from "@/lib/analiseRede";
import type { SinalRede } from "@/lib/sinalRede";
import { corFibra } from "@/lib/rotaOptica";

interface Props {
  predio: CaixaRede;
  caixas: CaixaRede[];
  cabos: CaboRede[];
  catalogo: ItemCatalogo[];
  sinal: SinalRede;
  usuario: string;
  onCaixa: (c: CaixaRede) => void;
  onCaixaFora: (chave: string) => void;
  onCabo: (c: CaboRede) => void;
  onCaboFora: (chave: string) => void;
  onAbrirNoUnifilar?: (chave: string) => void;
  /** Mapa no modo Ver: mostra tudo, sem mudar nem gravar nada */
  somenteVer?: boolean;
}

const vazio = (p: CaixaRede): PredioRede => ({
  id: idCaixa(p.chave), nome: p.nome, blocos: [{ id: novoId(), nome: "Bloco A", andares: 10, subsolos: 0, aptos: 4 }], pontos: [], chaves: [],
});

export default function PredioLivre({ predio, caixas, cabos, catalogo, sinal, usuario, onCaixa, onCaixaFora, onCabo, onCaboFora, onAbrirNoUnifilar, somenteVer = false }: Props) {
  const [dados, setDados] = useState<PredioRede | null>(null);
  const [modoAnim] = useModoAnimacao();
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);
  const [nova, setNova] = useState({ bloco: "", andar: 0, nome: "", relacao: "1:8", tipoCabo: "", seguir: "", fibra: 0 });
  /** CDOI escolhida no desenho (clicar num andar ajusta até onde ela atende) */
  const [selCdoi, setSelCdoi] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    listarPredios(true)
      .then((l) => { if (vivo) setDados(l.find((x) => x.id === idCaixa(predio.chave)) ?? vazio(predio)); })
      .catch(() => vivo && setDados(vazio(predio)));
    return () => { vivo = false; };
  }, [predio]);

  const cdois = useMemo(() => caixas.filter((c) => c.predio_id === predio.chave), [caixas, predio.chave]);
  // o cordão óptico é só da estação (OLT ↔ DIO): não serve de cabo interno do prédio
  const tiposCabo = catalogo.filter((i) => i.categoria === "cabo" && (i.capacidade ?? 0) >= 1 && i.construcao !== "Cordão óptico");
  /** Cabos internos do prédio (saem do prédio e passam pelas CDOIs): uma prumada pode atender várias CDOIs */
  const internos = cabos.filter((c) => c.caminho?.[0] === predio.chave && c.caminho.slice(1).every((k) => cdois.some((x) => x.chave === k)));
  /** Fibras já usadas por splitters das CDOIs num cabo interno */
  const usadasNo = (c: CaboRede) => new Set(cdois.flatMap((x) => (x.splitters ?? []).map((sp) => sp.entrada.fibra).filter((f) => f && chaveCabo(f.cabo) === chaveCabo(c.nome)).map((f) => f!.fibra)));
  const livreNo = (c: CaboRede) => { const u = usadasNo(c); for (let f = 1; f <= (c.capacidade ?? 1); f++) if (!u.has(f)) return f; return 0; };
  if (!dados) return <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>;
  const blocoNovo = nova.bloco || dados.blocos[0]?.id || "";

  async function gravar(p: PredioRede) {
    setGravando(true);
    try {
      setDados(await salvarPredio({ ...p, id: idCaixa(predio.chave), chaves: p.pontos.map((o) => o.chave) }, usuario));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível gravar o prédio.");
    } finally {
      setGravando(false);
    }
  }

  function mudarBloco(id: string, m: Partial<BlocoPredio>) {
    setDados((d) => d && { ...d, blocos: d.blocos.map((b) => (b.id === id ? { ...b, ...m } : b)) });
  }

  /** CDOI nova no andar: o elemento, o cabo interno do prédio até ela e o splitter já recebendo a fibra 1 */
  async function adicionarCdoi() {
    if (!dados) return;
    setErro(null);
    const seguir = internos.find((c) => c.chave === nova.seguir);
    if (seguir) { await seguirCabo(seguir); return; }
    const tipo = tiposCabo.find((t) => t.id === nova.tipoCabo) ?? tiposCabo.find((t) => t.capacidade === 1) ?? tiposCabo[0];
    if (!tipo?.capacidade) { setErro("Cadastre um tipo de cabo (Mais ▾ → Cadastros) para o cabo interno."); return; }
    if (!blocoNovo) { setErro("Crie um bloco antes."); return; }
    setGravando(true);
    try {
      const codigo = proximoCodigoElemento(caixas.map((c) => c.codigo));
      const nome = nova.nome.trim() || `CDOI ${rotuloAndarCurto(nova.andar)} ${dados.blocos.find((b) => b.id === blocoNovo)?.nome ?? ""}`.trim();
      const chave = `PT:${codigo}`;
      const cod = proximoCodigoCabo(cabos.map((c) => c.nome));
      const nomeCabo = comCodigo(`${String(tipo.capacidade).padStart(2, "0")} FO · ${predio.nome} → ${nome}`, cod);
      const metros = 10 + Math.abs(nova.andar) * 3;
      const cabo = await salvarCabo({ chave: cod, nome: nomeCabo, capacidade: tipo.capacidade, tipo_id: tipo.id, fibras: [], caminho: [predio.chave, chave], trechos: [{ pontos: [], metros, mesmo_poste: true }], atualizado_por: usuario });
      onCabo(cabo);
      const cx = await salvarCaixa({
        chave, nome, tipo: "cdoi", codigo, lat: predio.lat, lon: predio.lon, predio_id: predio.chave, portas: [],
        splitters: [{ id: "s1", relacao: nova.relacao, entrada: { fibra: { cabo: nomeCabo, fibra: 1 } }, portas: portasPara(nova.relacao, []) }],
        atualizado_por: usuario,
      });
      onCaixa(cx);
      const b = dados.blocos.find((x) => x.id === blocoNovo)!;
      await gravar({ ...dados, pontos: [...dados.pontos, { id: novoId(), chave, nome, bloco: b.id, andar: nova.andar, atende_de: nova.andar, atende_ate: nova.andar }] });
      setNova({ ...nova, nome: "" });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível criar a CDOI.");
    } finally {
      setGravando(false);
    }
  }

  /** CDOI nova no mesmo cabo interno (prumada): o cabo segue da última CDOI até ela; a de antes vira sangria */
  async function seguirCabo(c: CaboRede) {
    if (!dados || !blocoNovo) return;
    const fibra = nova.fibra || livreNo(c);
    if (!fibra || fibra > (c.capacidade ?? 1)) { setErro(`O ${c.nome} não tem fibra livre.`); return; }
    if (usadasNo(c).has(fibra)) { setErro(`A fibra ${fibra} desse cabo já alimenta outra CDOI.`); return; }
    setGravando(true);
    try {
      const codigo = proximoCodigoElemento(caixas.map((x) => x.codigo));
      const nome = nova.nome.trim() || `CDOI ${rotuloAndarCurto(nova.andar)} ${dados.blocos.find((b) => b.id === blocoNovo)?.nome ?? ""}`.trim();
      const chave = `PT:${codigo}`;
      const ultima = c.caminho!.at(-1)!;
      const andarUltima = dados.pontos.find((o) => o.chave === ultima)?.andar ?? 0;
      const metros = 3 + Math.abs(nova.andar - andarUltima) * 3;
      const cabo = await salvarCabo({ ...c, caminho: [...c.caminho!, chave], trechos: [...(c.trechos ?? []), { pontos: [], metros, mesmo_poste: true }], atualizado_por: usuario });
      onCabo(cabo);
      // a CDOI que era a ponta agora fica no meio do cabo: o splitter dela sangra a fibra do lado de onde o cabo chega
      const ant = cdois.find((x) => x.chave === ultima);
      if (ant?.splitters?.some((sp) => sp.entrada.fibra && chaveCabo(sp.entrada.fibra.cabo) === chaveCabo(c.nome) && !sp.entrada.fibra.lado_cabo)) {
        onCaixa(await salvarCaixa({
          ...ant,
          splitters: ant.splitters.map((sp) => (sp.entrada.fibra && chaveCabo(sp.entrada.fibra.cabo) === chaveCabo(c.nome) && !sp.entrada.fibra.lado_cabo ? { ...sp, entrada: { fibra: { ...sp.entrada.fibra, lado_cabo: "ant" as const } } } : sp)),
          atualizado_por: usuario,
        }));
      }
      const cx = await salvarCaixa({
        chave, nome, tipo: "cdoi", codigo, lat: predio.lat, lon: predio.lon, predio_id: predio.chave, portas: [],
        splitters: [{ id: "s1", relacao: nova.relacao, entrada: { fibra: { cabo: c.nome, fibra } }, portas: portasPara(nova.relacao, []) }],
        atualizado_por: usuario,
      });
      onCaixa(cx);
      const b = dados.blocos.find((x) => x.id === blocoNovo)!;
      await gravar({ ...dados, pontos: [...dados.pontos, { id: novoId(), chave, nome, bloco: b.id, andar: nova.andar, atende_de: nova.andar, atende_ate: nova.andar }] });
      setNova({ ...nova, nome: "", fibra: 0 });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível criar a CDOI.");
    } finally {
      setGravando(false);
    }
  }

  async function tirarCdoi(chave: string) {
    if (!dados) return;
    const c = caixas.find((x) => x.chave === chave);
    if (!(await confirmar(`Tirar a ${c?.nome ?? "CDOI"} do prédio? Ela e os clientes nas portas somem; o cabo interno some só se for só dela.`, { ok: "Tirar", perigo: true }))) return;
    setGravando(true);
    try {
      for (const cb of cabos.filter((x) => x.caminho?.includes(chave))) {
        const cam = cb.caminho!;
        const i = cam.indexOf(chave);
        const outras = cam.filter((k, j) => j > 0 && k !== chave);
        if (cam[0] !== predio.chave || !outras.length) { await excluirCabo(cb.id); onCaboFora(cb.chave); continue; }
        // cabo da prumada: a CDOI sai do caminho e os metros dos dois lados se somam
        const tr: TrechoCaboRede[] = [...(cb.trechos ?? cam.slice(1).map(() => ({ pontos: [] })))];
        if (i === cam.length - 1) tr.pop();
        else tr.splice(i - 1, 2, { pontos: [], metros: (tr[i - 1]?.metros ?? 0) + (tr[i]?.metros ?? 0), mesmo_poste: true });
        const novoCam = cam.filter((k) => k !== chave);
        onCabo(await salvarCabo({ ...cb, caminho: novoCam, trechos: tr, atualizado_por: usuario }));
        // a nova ponta não é mais do meio: a sangria dela vira entrada normal
        const ponta = cdois.find((x) => x.chave === novoCam.at(-1));
        if (i === cam.length - 1 && ponta?.splitters?.some((sp) => sp.entrada.fibra?.lado_cabo && chaveCabo(sp.entrada.fibra.cabo) === chaveCabo(cb.nome))) {
          onCaixa(await salvarCaixa({
            ...ponta,
            splitters: ponta.splitters.map((sp) => (sp.entrada.fibra?.lado_cabo && chaveCabo(sp.entrada.fibra.cabo) === chaveCabo(cb.nome) ? { ...sp, entrada: { fibra: { cabo: sp.entrada.fibra.cabo, fibra: sp.entrada.fibra.fibra } } } : sp)),
            atualizado_por: usuario,
          }));
        }
      }
      await excluirCaixa(idCaixa(chave));
      onCaixaFora(chave);
      await gravar({ ...dados, pontos: dados.pontos.filter((o) => o.chave !== chave) });
    } finally {
      setGravando(false);
    }
  }

  /** Nome que vale: o da caixa, o mesmo do Diagrama e das buscas (o do prédio é só cópia) */
  const nomeDa = (o: PontoPredio) => cdois.find((c) => c.chave === o.chave)?.nome ?? o.nome;

  /** Só o nome muda: código, splitters, clientes, cabos e fusões continuam. O resto da janela segue esperando o Gravar */
  async function renomearCdoi(o: PontoPredio, texto: string) {
    const cx = cdois.find((c) => c.chave === o.chave);
    const nome = texto.trim();
    if (!cx || !nome || nome === cx.nome) return;
    setErro(null);
    setGravando(true);
    try {
      onCaixa(await salvarCaixa({ ...cx, nome, atualizado_por: usuario }));
      setDados((d) => d && { ...d, pontos: d.pontos.map((x) => (x.id === o.id ? { ...x, nome } : x)) });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível trocar o nome da CDOI.");
    } finally {
      setGravando(false);
    }
  }

  /** Cor, sinal e potência de cada CDOI para o desenho */
  const infoDe = (o: PontoPredio): InfoCdoi => {
    const existe = cdois.some((c) => c.chave === o.chave);
    const sd = sinalDa(o.chave);
    const ent = cdois.find((c) => c.chave === o.chave)?.splitters?.[0]?.entrada.fibra;
    const cf = ent ? corFibra(ent.fibra, ent.cabo) : undefined;
    return {
      nome: nomeDa(o), existe, aceso: !!sd.pon, pot: sd.pot, cor: !existe ? "#dc2626" : sd.pon ? COR_NIVEL[nivelPotencia(sd.pot)] : "#94a3b8",
      ...(cf && ent ? { corFibra: cf.hex, rotuloFibra: `F${String(ent.fibra).padStart(2, "0")} ${cf.nome}` } : {}),
    };
  };
  /** Clicou num andar com a CDOI escolhida: ela passa a atender até ali */
  function ajustarAtende(bloco: string, andar: number) {
    if (!dados || !selCdoi) return;
    setDados({
      ...dados,
      pontos: dados.pontos.map((o) => {
        if (o.id !== selCdoi || o.bloco !== bloco) return o;
        return andar >= o.andar ? { ...o, atende_ate: andar, atende_de: Math.min(o.atende_de, o.andar) } : { ...o, atende_de: andar, atende_ate: Math.max(o.atende_ate, o.andar) };
      }),
    });
  }

  /** Fibras do cabo da rua que chegam no prédio: as que têm sinal (ou, sem nenhuma acesa, as que alimentam as CDOIs) */
  const fibrasRua = (() => {
    const fios: { hex: string; rotulo: string; aceso: boolean }[] = [];
    for (const c of cabos) {
      const i = c.caminho?.indexOf(predio.chave) ?? -1;
      if (i <= 0) continue;
      for (let f = 1; f <= (c.capacidade ?? 0); f++) {
        if (!sinal.trechos.has(`${chaveCabo(c.nome)}|${f}|${i - 1}`)) continue;
        const cf = corFibra(f, c.nome);
        fios.push({ hex: cf.hex, rotulo: `F${String(f).padStart(2, "0")}`, aceso: true });
      }
    }
    return fios;
  })();

  /** Sinal da CDOI: quem acende e a potência que chega nela */
  const sinalDa = (chave: string) => {
    const cx = cdois.find((x) => x.chave === chave);
    const ent = cx?.splitters?.[0]?.entrada.fibra;
    const cb = ent ? cabos.find((x) => chaveCabo(x.nome) === chaveCabo(ent.cabo)) : cabos.find((x) => x.caminho?.[1] === chave && x.caminho[0] === predio.chave);
    const i = cb?.caminho?.indexOf(chave) ?? -1;
    const pon = [...(sinal.caixas.get(chave) ?? [])][0];
    const pot = cb && i > 0 ? sinal.trechos.get(`${chaveCabo(cb.nome)}|${ent?.fibra ?? 1}|${i - 1}`)?.pot : undefined;
    return { pon, pot };
  };

  return (
    <div className="space-y-3 p-3 text-xs text-slate-700">
      {erro && <p className="rounded-lg bg-red-50 px-2 py-1 text-red-700">{erro}</p>}
      {somenteVer && <p className="rounded-lg bg-slate-100 px-2 py-1 text-slate-600">Modo Ver: nada muda aqui. Para alterar o prédio, escolha Editar no mapa.</p>}
      <fieldset disabled={somenteVer} className="flex flex-wrap items-center gap-2">
        <input value={dados.nome} onChange={(e) => setDados({ ...dados, nome: e.target.value })} className="min-w-0 flex-1 rounded border px-2 py-1 font-semibold" placeholder="Nome do prédio" />
        <input value={dados.endereco ?? ""} onChange={(e) => setDados({ ...dados, endereco: e.target.value })} className="min-w-0 flex-1 rounded border px-2 py-1" placeholder="Endereço" />
        {!somenteVer && <button type="button" disabled={gravando} onClick={() => void gravar(dados)} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white disabled:opacity-60">Gravar</button>}
      </fieldset>

      {/* blocos */}
      <fieldset disabled={somenteVer} className="space-y-1">
        {dados.blocos.map((b) => (
          <div key={b.id} className="flex flex-wrap items-center gap-1.5">
            <input value={b.nome} onChange={(e) => mudarBloco(b.id, { nome: e.target.value })} className="w-24 rounded border px-1.5 py-1" />
            <label>andares <input type="number" min={0} value={b.andares} onChange={(e) => mudarBloco(b.id, { andares: Math.max(0, +e.target.value) })} className="w-14 rounded border px-1 py-1" /></label>
            <label>subsolos <input type="number" min={0} value={b.subsolos} onChange={(e) => mudarBloco(b.id, { subsolos: Math.max(0, +e.target.value) })} className="w-12 rounded border px-1 py-1" /></label>
            <label>aptos/andar <input type="number" min={0} value={b.aptos} onChange={(e) => mudarBloco(b.id, { aptos: Math.max(0, +e.target.value) })} className="w-12 rounded border px-1 py-1" /></label>
            {!somenteVer && dados.blocos.length > 1 && !dados.pontos.some((o) => o.bloco === b.id) && (
              <button type="button" onClick={() => setDados({ ...dados, blocos: dados.blocos.filter((x) => x.id !== b.id) })} className="text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
            )}
          </div>
        ))}
        {!somenteVer && <button type="button" onClick={() => setDados({ ...dados, blocos: [...dados.blocos, { id: novoId(), nome: `Bloco ${String.fromCharCode(65 + dados.blocos.length)}`, andares: 10, subsolos: 0, aptos: 4 }] })} className="flex items-center gap-1 text-indigo-700"><Plus className="h-3.5 w-3.5" /> bloco</button>}
      </fieldset>

      {/* desenho do prédio: cabo da rua, DG, prumadas e os andares que cada CDOI atende */}
      <div className="overflow-x-auto rounded-2xl shadow-inner ring-1 ring-slate-200">
        <DesenhoPredio
          predio={dados}
          info={infoDe}
          selecionada={selCdoi}
          onSelecionar={(id) => setSelCdoi((x) => (x === id ? null : id))}
          onAndar={selCdoi && !somenteVer ? ajustarAtende : undefined}
          dbm={dbmCurto}
          anim={modoAnim}
          fibrasRua={fibrasRua}
        />
      </div>
      <div className="flex justify-end"><SeletorAnimacao /></div>
      {selCdoi && !somenteVer && <p className="rounded-lg bg-sky-50 px-2 py-1 text-sky-800">Clique num andar do mesmo bloco para a {dados.pontos.filter((o) => o.id === selCdoi).map(nomeDa)} atender até ali (acima ou abaixo dela). Depois, Gravar.</p>}

      {/* CDOIs: onde ficam, até onde atendem, sinal e cobertura */}
      {dados.pontos.length > 0 && (
        <div className="space-y-1.5">
          {dados.pontos.map((o) => {
            const io = infoDe(o);
            const b = dados.blocos.find((x) => x.id === o.bloco);
            const cx = cdois.find((c) => c.chave === o.chave);
            const portas = cx?.splitters?.length ? portasFinais(cx.splitters).length : 0;
            const de = Math.min(o.atende_de, o.atende_ate), ate = Math.max(o.atende_de, o.atende_ate);
            const aptos = (b ? Math.max(0, Math.min(ate, b.andares) - Math.max(de, 1) + 1) : 0) * (b?.aptos ?? 0);
            const pct = aptos ? Math.round((portas / aptos) * 100) : null;
            const sel = selCdoi === o.id;
            return (
              <div key={o.id} onClick={() => setSelCdoi(sel ? null : o.id)}
                className={`flex cursor-pointer flex-wrap items-center gap-2 rounded-xl border p-2 transition-all ${sel ? "border-sky-400 bg-sky-50 shadow" : "border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm"}`}>
                <span className="h-8 w-1.5 shrink-0 rounded-full" style={{ background: io.cor }} />
                <div className="min-w-0 flex-1">
                  {io.existe && !somenteVer ? (
                    <input
                      key={io.nome}
                      defaultValue={io.nome}
                      disabled={gravando}
                      aria-label={`Nome da ${io.nome}`}
                      title="Clique para trocar o nome"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.currentTarget.blur();
                        if (e.key === "Escape") { e.stopPropagation(); e.currentTarget.value = io.nome; e.currentTarget.blur(); }
                      }}
                      onBlur={(e) => { if (!e.target.value.trim()) e.target.value = io.nome; void renomearCdoi(o, e.target.value); }}
                      className="-ml-1 w-full min-w-28 rounded border border-slate-200 bg-white px-1 py-0.5 font-bold text-slate-800 hover:border-slate-400 focus:border-sky-500 focus:outline-none"
                    />
                  ) : <p className="truncate font-bold text-slate-800">{io.nome}</p>}
                  <p className="text-[11px] text-slate-500">{b?.nome} · {rotuloAndar(o.andar)}</p>
                </div>
                {somenteVer ? <span>atende {rotuloAndarCurto(de)} ao {rotuloAndarCurto(ate)}</span> : <label className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>atende
                  <select value={de} onChange={(e) => setDados({ ...dados, pontos: dados.pontos.map((x) => (x.id === o.id ? { ...x, atende_de: +e.target.value, atende_ate: Math.max(+e.target.value, ate) } : x)) })} className="rounded border px-1 py-0.5">
                    {b && andaresDoBloco(b).map((a) => <option key={a} value={a}>{rotuloAndarCurto(a)}</option>)}
                  </select>
                  ao
                  <select value={ate} onChange={(e) => setDados({ ...dados, pontos: dados.pontos.map((x) => (x.id === o.id ? { ...x, atende_ate: +e.target.value, atende_de: Math.min(+e.target.value, de) } : x)) })} className="rounded border px-1 py-0.5">
                    {b && andaresDoBloco(b).map((a) => <option key={a} value={a}>{rotuloAndarCurto(a)}</option>)}
                  </select>
                </label>}
                {pct !== null && <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold text-white ${pct >= 50 ? "bg-emerald-600" : pct >= 30 ? "bg-amber-500" : "bg-red-600"}`} title={`${portas} portas para ${aptos} apartamentos (meta 50%)`}>{pct}% aptos</span>}
                <span className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style={{ background: io.cor }}>{!io.existe ? "sem caixa" : io.aceso ? `${dbmCurto(io.pot)} dBm` : "sem sinal"}</span>
                {onAbrirNoUnifilar && io.existe && <button type="button" onClick={(e) => { e.stopPropagation(); onAbrirNoUnifilar(o.chave); }} title="Abrir no Diagrama" className="rounded-lg p-1 text-slate-600 hover:bg-slate-100"><Network className="h-4 w-4" /></button>}
                {!somenteVer && <button type="button" onClick={(e) => { e.stopPropagation(); void tirarCdoi(o.chave); }} title="Tirar do prédio" className="rounded-lg p-1 text-red-600 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>}
              </div>
            );
          })}
        </div>
      )}

      {/* CDOI nova */}
      {!somenteVer && <div className="space-y-1.5 rounded-xl border border-slate-200 p-2">
        <p className="font-semibold">Colocar CDOI</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <select value={blocoNovo} onChange={(e) => setNova({ ...nova, bloco: e.target.value })} className="rounded border px-1.5 py-1">
            {dados.blocos.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
          </select>
          <select value={nova.andar} onChange={(e) => setNova({ ...nova, andar: +e.target.value })} className="rounded border px-1.5 py-1">
            {andaresDoBloco(dados.blocos.find((b) => b.id === blocoNovo) ?? dados.blocos[0]).map((a) => <option key={a} value={a}>{rotuloAndar(a)}</option>)}
          </select>
          <input value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} placeholder="Nome (automático)" className="w-36 rounded border px-1.5 py-1" />
          <select value={nova.relacao} onChange={(e) => setNova({ ...nova, relacao: e.target.value })} className="rounded border px-1.5 py-1" title="Splitter da CDOI">
            {RELACOES_SPLITTER.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <select value={nova.seguir} onChange={(e) => setNova({ ...nova, seguir: e.target.value, fibra: 0 })} className="rounded border px-1.5 py-1" title="Cabo novo só desta CDOI, ou o mesmo cabo que já passa por outra CDOI (prumada)">
            <option value="">Cabo interno novo</option>
            {internos.map((c) => <option key={c.chave} value={c.chave}>Seguir o {c.capacidade} FO depois da {cdois.find((x) => x.chave === c.caminho!.at(-1))?.nome ?? "última CDOI"}</option>)}
          </select>
          {!nova.seguir ? (
            <select value={nova.tipoCabo} onChange={(e) => setNova({ ...nova, tipoCabo: e.target.value })} className="rounded border px-1.5 py-1" title="Cabo interno do prédio até a CDOI">
              <option value="">Tipo de cabo…</option>
              {tiposCabo.map((t) => <option key={t.id} value={t.id}>{t.nome} · {t.capacidade}F</option>)}
            </select>
          ) : (() => {
            const c = internos.find((x) => x.chave === nova.seguir);
            if (!c) return null;
            const u = usadasNo(c);
            return (
              <select value={nova.fibra || livreNo(c)} onChange={(e) => setNova({ ...nova, fibra: +e.target.value })} className="rounded border px-1.5 py-1" title="Fibra do cabo que alimenta o splitter desta CDOI">
                {Array.from({ length: c.capacidade ?? 1 }, (_, k) => k + 1).map((f) => <option key={f} value={f} disabled={u.has(f)}>F{String(f).padStart(2, "0")}{u.has(f) ? " (em uso)" : ""}</option>)}
              </select>
            );
          })()}
          <button type="button" disabled={gravando} onClick={() => void adicionarCdoi()} className="rounded-lg bg-sky-700 px-3 py-1.5 font-semibold text-white disabled:opacity-60">{gravando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Colocar"}</button>
        </div>
        <p className="text-slate-500">Cabo novo: a CDOI ganha um cabo interno saindo do prédio, e o splitter dela recebe a fibra 1. Seguir um cabo: o mesmo cabo continua da última CDOI até esta (ex.: 6 FO, F1 sangrada no T e F2 no 4º andar); as outras fibras passam direto. Falta só fundir, no Diagrama do prédio, as fibras da rua nesse cabo.</p>
      </div>}
      {onAbrirNoUnifilar && <button type="button" onClick={() => onAbrirNoUnifilar(predio.chave)} className="flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1.5 font-semibold text-white"><Network className="h-3.5 w-3.5" /> Abrir o prédio no Diagrama</button>}
    </div>
  );
}
