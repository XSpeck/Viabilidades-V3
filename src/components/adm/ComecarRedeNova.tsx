"use client";

import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { avisar, confirmar } from "@/lib/dialogo";
import { apagarRedeDesenhada, contarRedeDesenhada } from "@/lib/redeLivre";

/** Apaga o que está desenhado na Rota Óptica (elementos, cabos, prédios); só o ADM Master vê */
export default function ComecarRedeNova() {
  const [ocupado, setOcupado] = useState(false);

  async function comecar() {
    setOcupado(true);
    try {
      const n = await contarRedeDesenhada();
      const ok1 = await confirmar(
        `Isto apaga tudo o que está desenhado: ${n.caixas_rede} caixa(s), ${n.cabos_rede} cabo(s) e ${n.predios_rede} prédio(s), com splitters, emendas e clientes nas portas. As rotas antigas ficam guardadas, mas o sistema não as usa mais. Não tem volta.`,
        { titulo: "Começar rede nova", ok: "Continuar", perigo: true },
      );
      if (!ok1) return;
      const ok2 = await confirmar("Última confirmação: apagar a rede desenhada agora?", { titulo: "Começar rede nova", ok: "Apagar tudo", perigo: true });
      if (!ok2) return;
      const total = await apagarRedeDesenhada();
      await avisar(`Pronto: ${total} registro(s) apagado(s).`, { titulo: "Rede nova" });
    } catch (e) {
      await avisar(e instanceof Error ? e.message : "Não foi possível apagar.", { titulo: "Começar rede nova" });
    } finally { setOcupado(false); }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-white p-5 shadow-sm">
      <div className="min-w-0 flex-1 basis-64">
        <h3 className="font-semibold text-gray-800">Começar rede nova</h3>
        <p className="text-xs text-gray-500">Apaga toda a rede desenhada na Rota Óptica. Pede confirmação duas vezes e não tem volta.</p>
      </div>
      <button type="button" disabled={ocupado} onClick={() => void comecar()}
        className="flex items-center gap-1.5 rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50">
        {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Começar rede nova
      </button>
    </div>
  );
}
