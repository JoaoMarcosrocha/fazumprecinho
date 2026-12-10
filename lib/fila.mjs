// Fila de ofertas guardada num arquivo JSON.
import fs from "node:fs";

export function lerFila(arquivo) {
  if (!fs.existsSync(arquivo)) {
    throw new Error(`Arquivo da fila não encontrado: ${arquivo}`);
  }
  const dados = JSON.parse(fs.readFileSync(arquivo, "utf8"));
  if (!Array.isArray(dados)) {
    throw new Error(`${arquivo} precisa conter uma lista [ ... ] de ofertas.`);
  }
  return dados;
}

// Grava num arquivo temporário e renomeia, para não corromper a fila se o
// processo cair no meio da escrita.
export function salvarFila(arquivo, fila) {
  const tmp = `${arquivo}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(fila, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, arquivo);
}

// Só publica links https do Mercado Livre. Se alguém mexer na fila (ou houver um erro de digitação),
// o canal não vira vitrine de um link malicioso.
const DOMINIOS_PERMITIDOS = ["meli.la", "mercadolivre.com.br", "mercadolivre.com", "mercadolibre.com"];

export function linkPermitido(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && DOMINIOS_PERMITIDOS.some((d) => u.hostname === d || u.hostname.endsWith("." + d));
  } catch {
    return false;
  }
}

export function validarOferta(o) {
  const erros = [];
  if (!o.id) erros.push("falta 'id'");
  if (!o.titulo) erros.push("falta 'titulo'");
  if (!o.link || !linkPermitido(o.link)) erros.push("'link' precisa ser https e do Mercado Livre (meli.la ou mercadolivre.com.br)");
  if (o.imagem && !/^https:\/\//.test(o.imagem)) erros.push("'imagem' precisa começar com https://");
  if (o.link && o.link.includes("SEU-LINK-DE-AFILIADO")) {
    erros.push("'link' ainda é o exemplo: cole seu link de afiliado");
  }
  if (!(Number(o.preco) > 0)) erros.push("'preco' precisa ser maior que zero");
  return erros;
}

export function proximaPendente(fila) {
  return fila.find((o) => (o.status ?? "pendente") === "pendente");
}

function hojeLocal(data = new Date()) {
  return data.toLocaleDateString("sv-SE"); // AAAA-MM-DD no fuso local
}

export function postadasHoje(fila) {
  const hoje = hojeLocal();
  return fila.filter(
    (o) => o.status === "postada" && o.postada_em && hojeLocal(new Date(o.postada_em)) === hoje,
  ).length;
}
