// CSV dos clientes da rede, para levar a outro sistema (cobrança, por exemplo). Abre direto no Excel em
// português: separador ";", vírgula decimal, e CPF/CEP formatados para não perder o zero da frente.
import { formatarCep, formatarDocumento, type ClienteRede, type LigacaoCliente } from "./clientesRede";

const CABECALHO = [
  "Código", "Nome", "CPF/CNPJ", "Nascimento", "Contato", "E-mail", "Endereço", "Bairro", "CEP", "Cidade", "UF",
  "Caixa", "Porta", "ONT modelo", "ONT serial", "Drop (m)", "Sinal medido (dBm)", "Data da medida", "Latitude", "Longitude", "Observação",
];

const num = (v?: number) => (v === undefined ? "" : String(v).replace(".", ","));
const dia = (iso?: string) => iso?.match(/^(\d{4})-(\d{2})-(\d{2})/)?.slice(1).reverse().join("/") ?? "";
/** Aspas quando precisa; "=" e "@" na frente o Excel leria como fórmula */
function campo(v?: string): string {
  const t = (v ?? "").replace(/^(?=[=@])/, "'");
  return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

export function clientesParaCSV(clientes: ClienteRede[], ligacoes: Map<string, LigacaoCliente>): string {
  const linhas = clientes.map((c) => {
    const l = ligacoes.get(c.id);
    return [
      c.codigo, c.nome, formatarDocumento(c.documento), dia(c.nascimento), c.contato, c.email, c.endereco, c.bairro, formatarCep(c.cep), c.cidade, c.estado,
      l?.caixa, l?.rotulo, c.ont_modelo, c.ont_serial, num(c.drop_m), num(c.pot_medida), dia(c.pot_data), num(c.lat), num(c.lon), c.obs,
    ].map(campo).join(";");
  });
  return [CABECALHO.join(";"), ...linhas].join("\r\n");
}
