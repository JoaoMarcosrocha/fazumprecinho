// Leitura do que a pessoa digita na revisão das sugestões.
import { linkPermitido } from "./fila.mjs";

// Aceita "85,41", "R$ 1.299,90", "1.299" (milhar) e "85.41". Recusa o que for ambíguo ou inválido.
export function lerPreco(texto) {
  const t = String(texto).replace(/r\$/i, "").replace(/\s/g, "");
  let n = NaN;
  if (/^(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$/.test(t)) n = Number(t.replace(/\./g, "").replace(",", "."));
  else if (/^\d+\.\d{1,2}$/.test(t)) n = Number(t);
  return n > 0 ? { valor: n } : { erro: "Não entendi o preço. Exemplo: 85,41" };
}

// Devolve o problema do link, ou null se ele serve.
export function problemaNoLink(texto) {
  if (!linkPermitido(texto)) return "O link precisa ser https e do Mercado Livre, como https://meli.la/...";
  const u = new URL(texto);
  if (/MLB-?\d+/i.test(u.pathname) && ![...u.searchParams.keys()].some((k) => k.startsWith("matt_"))) {
    return "Esse é o link comum do produto e não gera comissão. Cole o link gerado no painel de afiliados.";
  }
  return null;
}
