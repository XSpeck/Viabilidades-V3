"use client";

import { Cable, HardHat, History, Map as MapIcon, MapPinCheck, Pencil, PencilRuler, ShieldCheck, Users, Zap, Boxes } from "lucide-react";

/**
 * O mapa do sistema: para que serve cada tela e onde se muda cada coisa.
 * Regra: uma informação, um lugar para editar. Os nomes aqui são os dos botões: mudou lá, muda aqui.
 */
const PASSOS = [
  {
    n: "1",
    titulo: "Mapa da rede · Ver e Editar",
    onde: "aba Mapa da rede, chave Ver | Editar | Análise",
    serve: "Onde as coisas estão e por onde o cabo passa. Em Ver nada se mexe sem querer; para desenhar, ligue Editar.",
    itens: [
      "colocar Estação (OLT e DIO), CEO, CT, HUB, CTO e Prédio",
      "Cabo: desenhar de caixa em caixa, passando pelas do meio",
      "caixa em cima de um cabo: ele passa por ela. Caixa já pronta: Passar cabo por aqui",
      "tudo nasce como Projeto; troque para Implantada quando estiver na rua",
      "no cabo: tipo, capacidade, traçado e Inverter sentido",
      "na OLT: Ligar PON (cordão até o adaptador do DIO)",
      "no prédio: Abrir prédio, para pôr blocos, andares e as CDOIs",
    ],
    Icone: Pencil,
    cor: "border-indigo-200 bg-indigo-50 text-indigo-900",
  },
  {
    n: "2",
    titulo: "Diagrama",
    onde: "aba Diagrama, campo Abrir caixa…",
    serve: "O que liga em quê dentro de cada caixa. O sinal vem da porta PON e acende sozinho, com a potência em cada ponta.",
    itens: [
      "Navegar e traçar: clique numa fibra e a caixa do outro lado abre ao lado, com o caminho em laranja",
      "Editar conexões: emendas, splitters, pernas e adaptadores do DIO",
      "Clientes nas portas: o cliente de cada porta, ou deixar livre",
      "numa fibra: marcar Defeito ou Reserva e deixar observação",
      "duas PONs na mesma fibra não são aceitas",
      "nada vale antes de Salvar; Desfazer e Descartar voltam atrás",
    ],
    Icone: Cable,
    cor: "border-slate-700 bg-[#16181c] text-slate-100",
  },
  {
    n: "3",
    titulo: "Mapa da rede · Análise",
    onde: "aba Mapa da rede, chave em Análise",
    serve: "A rede inteira com o caminho da luz calculado. Só para ver.",
    itens: [
      "cores por PON, potência e ocupação",
      "alertas do que precisa de conserto",
      "escolha uma PON para ver só ela",
      "fibras reservadas e onde estão",
      "cada caixa e cada cabo têm Abrir no Diagrama",
    ],
    Icone: MapIcon,
    cor: "border-slate-200 bg-slate-50 text-slate-800",
  },
] as const;

/** O que tem no botão Camadas do mapa */
const CAMADAS = [
  ["Mostrar", "nomes das caixas, códigos dos cabos (de perto) e as casas dos clientes"],
  ["Cores dos cabos", "pelo tamanho (12 FO, 24 FO…) ou pelo sinal"],
  ["Cores das caixas", "pelo sinal ou pela ocupação das portas"],
  ["Filtros", "tipos de caixa, implantada ou projeto, e uma PON só"],
  ["Animação", "luz correndo, só nas portas ou parado"],
  ["Baixar KML", "a rede para Google Earth e outros mapas"],
] as const;

const OUTROS = [
  { titulo: "Viabilidade", onde: "aba", serve: "Cole o local ou clique no mapa: mostra as caixas mais perto a pé, com porta livre e sinal previsto. O botão Cabos mostra a fibra em volta do local, até o drop máximo, implantada ou em projeto. Só consulta, não reserva porta.", Icone: MapPinCheck },
  { titulo: "Rompimento", onde: "aba", serve: "Clique onde o cabo rompeu, ou use a medida do OTDR: mostra quem fica sem sinal. Tem também a certificação da rota.", Icone: Zap },
  { titulo: "Enviar ao técnico", onde: "no Diagrama", serve: "Manda as caixas abertas para o celular dele, na tela Campo. É uma cópia: mudou a rede, use Atualizar.", Icone: HardHat },
  { titulo: "Rascunhos", onde: "no Diagrama", serve: "Caixa provisória, fora da rede, para desenhar rápido e depois aplicar numa caixa de verdade.", Icone: PencilRuler },
  { titulo: "Clientes", onde: "em Cadastros", serve: "Cadastro do cliente e a casa dele no mapa, com Exportar CSV. A porta se liga no Diagrama.", Icone: Users },
  { titulo: "Equipamentos", onde: "em Cadastros", serve: "Tipos de cabo, splitter, DIO e OLT.", Icone: Boxes },
  { titulo: "Verificar dados", onde: "em Cadastros", serve: "Aponta restos sem dono na rede. Não muda nada.", Icone: ShieldCheck },
  { titulo: "Histórico do desenho", onde: "em Cadastros", serve: "Quem gravou ou apagou cada caixa e cada cabo.", Icone: History },
] as const;

export default function ComoFunciona() {
  return (
    <div className="space-y-3 p-3 text-xs">
      <p className="text-slate-600">
        Cada coisa se muda <b>num lugar só</b>. A sequência é: desenhe elementos e cabos no mapa → ligue as fibras no Diagrama (o sinal aparece sozinho) → analise a rede.
      </p>
      <ol className="grid gap-2 sm:grid-cols-3">
        {PASSOS.map(({ n, titulo, onde, serve, itens, Icone, cor }) => (
          <li key={n} className={`rounded-xl border p-2.5 ${cor}`}>
            <p className="flex items-center gap-1.5 text-sm font-bold">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-current/10 text-[11px] ring-1 ring-current/30">{n}</span>
              <Icone className="h-4 w-4 shrink-0" /> {titulo}
            </p>
            <p className="mt-0.5 text-[10px] opacity-70">{onde}</p>
            <p className="mt-1.5 font-medium">{serve}</p>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-4 opacity-90">
              {itens.map((x) => <li key={x}>{x}</li>)}
            </ul>
          </li>
        ))}
      </ol>
      <div className="rounded-xl border border-slate-200 bg-white p-2.5">
        <p className="font-bold text-slate-800">Botão Camadas, no mapa</p>
        <ul className="mt-1 grid gap-x-4 gap-y-0.5 text-slate-600 sm:grid-cols-2">
          {CAMADAS.map(([b, faz]) => <li key={b}><b className="text-slate-800">{b}</b>: {faz}</li>)}
        </ul>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {OUTROS.map(({ titulo, onde, serve, Icone }) => (
          <div key={titulo} className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-2.5">
            <Icone className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
            <p className="text-slate-600"><b className="text-slate-800">{titulo}</b> <span className="text-[10px] text-slate-400">{onde}</span><br />{serve}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
