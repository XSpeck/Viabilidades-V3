import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";
import { exigirLogin, respostaDeErro } from "@/lib/servidor/exigirAdm";
import { motivoNaoPodeSinalizar } from "@/lib/demandaPronta";

export const runtime = "nodejs";

// O técnico sinaliza que terminou (ou desfaz). Ele não escreve em "demandas_rede" pelas regras do Firestore, então
// passa por aqui: só nas demandas no nome dele, e só estes três campos. O status continua com a central.
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const uid = await exigirLogin(request);
    const { id, pronto, obs } = (await request.json()) as { id?: unknown; pronto?: unknown; obs?: unknown };
    if (typeof id !== "string" || !id || id.includes("/") || typeof pronto !== "boolean") return NextResponse.json({ error: "Parâmetros inválidos." }, { status: 400 });
    const pessoa = (await adminDb.collection("users").doc(uid).get()).data();
    if (!pessoa) return NextResponse.json({ error: "Usuário sem cadastro." }, { status: 403 });
    const texto = typeof obs === "string" ? obs.trim().slice(0, 1000) : "";
    const ref = adminDb.collection("demandas_rede").doc(id);
    const pronto_em = new Date().toISOString();
    const recusa = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return { error: "Demanda não encontrada. Toque em Atualizar.", status: 404 };
      const motivo = motivoNaoPodeSinalizar(snap.data()!, pessoa);
      if (motivo) return motivo;
      tx.update(ref, pronto
        ? { pronto_em, pronto_por: pessoa.nome ?? "", pronto_obs: texto || FieldValue.delete() }
        : { pronto_em: FieldValue.delete(), pronto_por: FieldValue.delete(), pronto_obs: FieldValue.delete() });
      return null;
    });
    if (recusa) return NextResponse.json({ error: recusa.error }, { status: recusa.status });
    return NextResponse.json(pronto ? { pronto_em, pronto_por: pessoa.nome ?? "", ...(texto ? { pronto_obs: texto } : {}) } : {});
  } catch (e) {
    const { error, status } = respostaDeErro(e);
    return NextResponse.json({ error }, { status });
  }
}
