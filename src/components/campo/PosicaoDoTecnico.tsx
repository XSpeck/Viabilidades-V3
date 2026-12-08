"use client";

// Compartilha a última posição do técnico com a central enquanto a tela Campo está aberta, e avisa disso na tela.
// Grava pouco: só quando ele andou (ver deveGravar) e nunca com a tela escondida.

import { useEffect, useState } from "react";
import { MapPin, MapPinOff } from "lucide-react";
import { deveGravar, gravarPosicao } from "@/lib/posicoesTecnico";

type Estado = "pedindo" | "ativa" | "negada" | "sem";

// Fora do componente: a tela troca entre a lista e a rota aberta, e a conta do "já gravei há pouco" não pode zerar
let ultima: { lat: number; lon: number; em: number } | null = null;

export default function PosicaoDoTecnico({ uid, nome }: { uid: string; nome: string }) {
  const [estado, setEstado] = useState<Estado>(() => (typeof navigator !== "undefined" && "geolocation" in navigator ? "pedindo" : "sem"));

  useEffect(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) return;
    let atual: { lat: number; lon: number; precisao?: number } | null = null;
    const talvezGravar = () => {
      if (!atual || document.visibilityState !== "visible") return;
      const agora = Date.now();
      if (!deveGravar(ultima, atual, agora)) return;
      const antes = ultima;
      ultima = { lat: atual.lat, lon: atual.lon, em: agora };
      gravarPosicao({ uid, nome, ...atual, quando: new Date(agora).toISOString() }).catch((e) => { ultima = antes; console.warn("Não deu para gravar a posição:", e); });
    };
    const id = navigator.geolocation.watchPosition(
      (p) => { atual = { lat: p.coords.latitude, lon: p.coords.longitude, precisao: p.coords.accuracy }; setEstado("ativa"); talvezGravar(); },
      (e) => setEstado(e.code === e.PERMISSION_DENIED ? "negada" : "sem"),
      { enableHighAccuracy: false, maximumAge: 60_000, timeout: 30_000 },
    );
    // parado, o aparelho não avisa de novo: confere de minuto em minuto se já é hora de renovar
    const relogio = window.setInterval(talvezGravar, 60_000);
    return () => { navigator.geolocation.clearWatch(id); window.clearInterval(relogio); };
  }, [uid, nome]);

  if (estado === "ativa" || estado === "pedindo") {
    return (
      <p className="flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-800">
        <MapPin className="h-3.5 w-3.5 shrink-0" />
        {estado === "ativa" ? "Sua localização aparece para a central enquanto esta tela está aberta." : "Permita a localização para a central saber onde você está."}
      </p>
    );
  }
  return (
    <p className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
      <MapPinOff className="h-3.5 w-3.5 shrink-0" />
      {estado === "negada" ? "Localização bloqueada neste navegador: a central não vê onde você está. Libere nas permissões do site." : "Não deu para pegar a localização deste aparelho."}
    </p>
  );
}
