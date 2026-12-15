#!/usr/bin/env node
// Garimpo de ofertas: confere os preços da lista de observação pela API oficial
// do Mercado Livre e sugere na fila os produtos que ficaram em oferta.
//
//   node garimpo.mjs --login               mostra o link para autorizar o app (uma vez)
//   node garimpo.mjs --code "<URL>"        conclui o login com a URL de retorno
//   node garimpo.mjs --dry-run             confere os preços e só mostra o que sugeriria
//   node garimpo.mjs                       confere e grava as sugestões na fila
//   node garimpo.mjs --fixture arq.json    usa dados de um arquivo em vez da API (teste)
//   node garimpo.mjs --sugestoes           lista as sugestões esperando aprovação
//   node garimpo.mjs --aprovar <id> <link> aprova uma sugestão com o seu link de afiliado
//   node garimpo.mjs --descartar <id>      descarta uma sugestão
import fs from "node:fs";
import { lerFila, salvarFila, linkPermitido } from "./lib/fila.mjs";
import { registrar } from "./lib/registro.mjs";
import { urlDeLogin, concluirLogin, consultarItens, extrairId, normalizar } from "./lib/ml.mjs";

if (fs.existsSync(".env")) process.loadEnvFile(".env");

const argv = process.argv.slice(2);
const tem = (f) => argv.includes(f);
const valor = (f) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : undefined);

const cfg = {
  fila: process.env.ARQUIVO_FILA || "ofertas.json",
  watchlist: process.env.ARQUIVO_WATCHLIST || "watchlist.json",
  historico: process.env.ARQUIVO_HISTORICO || "garimpo-historico.json",
  descontoMin: Number(process.env.GARIMPO_DESCONTO_MIN ?? 15), // % abaixo do preço original do anúncio
  quedaMin: Number(process.env.GARIMPO_QUEDA_MIN ?? 10), // % abaixo do último preço visto
  dryRun: tem("--dry-run"),
};

const lerJson = (arq, padrao) => (fs.existsSync(arq) ? JSON.parse(fs.readFileSync(arq, "utf8")) : padrao);
function gravarJson(arq, dados) {
  fs.writeFileSync(`${arq}.tmp`, JSON.stringify(dados, null, 2) + "\n", "utf8");
  fs.renameSync(`${arq}.tmp`, arq);
}
const reais = (v) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (a, b) => Math.round((1 - a / b) * 100);

// Decide se o preço atual merece virar sugestão e explica o motivo.
export function avaliar(item, regra, anterior, cfgRegras = cfg) {
  const motivos = [];
  if (regra.alvo && item.preco <= Number(regra.alvo)) {
    motivos.push(`chegou ao preço-alvo de ${reais(regra.alvo)}`);
  }
  if (item.preco_original > item.preco) {
    const d = pct(item.preco, item.preco_original);
    if (d >= cfgRegras.descontoMin) motivos.push(`${d}% abaixo do preço original do anúncio`);
  }
  if (anterior?.ultimo_preco && item.preco < anterior.ultimo_preco) {
    const q = pct(item.preco, anterior.ultimo_preco);
    if (q >= cfgRegras.quedaMin) motivos.push(`caiu ${q}% desde ${anterior.visto_em.slice(0, 10)}`);
  }
  if (anterior?.menor_preco && item.preco < anterior.menor_preco) {
    // Só reforça outros motivos: sozinho, qualquer centavo de queda viraria sugestão.
    if (motivos.length) motivos.push("menor preço já visto pelo garimpo");
  }
  return motivos;
}

async function garimpar() {
  const lista = lerJson(cfg.watchlist, null);
  if (!Array.isArray(lista) || lista.length === 0) {
    throw new Error(`Crie ${cfg.watchlist} com os produtos a observar (veja watchlist.exemplo.json).`);
  }
  const regras = new Map();
  for (const r of lista) {
    const id = extrairId(r.id ?? r.url ?? "");
    if (!id) console.log(`⚠️ Ignorado na lista: "${r.id ?? r.url}" não parece um anúncio MLB.`);
    else regras.set(id, r);
  }

  let itens;
  const fixture = valor("--fixture");
  if (fixture) {
    itens = new Map(lerJson(fixture, []).map((b) => [b.id, normalizar(b)]));
    console.log(`(teste) usando dados de ${fixture}, sem chamar a API`);
  } else {
    itens = await consultarItens([...regras.keys()]);
  }

  const historico = lerJson(cfg.historico, {});
  const fila = lerFila(cfg.fila);
  const agora = new Date().toISOString();
  let novas = 0, atualizadas = 0;
  const falhas = [], sugeridas = [];

  for (const [id, regra] of regras) {
    const item = itens.get(id);
    if (!item || item.erro) {
      const dica = item?.erro?.includes("404") ? " (link de página de catálogo /p/? use o link do anúncio)" : "";
      console.log(`⚠️ ${id}: não consegui consultar${item?.erro ? ` — ${item.erro}` : ""}${dica}`);
      falhas.push({ item: id, erro: item?.erro ?? "sem resposta" });
      continue;
    }
    if (!item.ativo) {
      console.log(`· ${id}: anúncio inativo, pulando`);
      continue;
    }

    const anterior = historico[id];
    const motivos = avaliar(item, regra, anterior);
    historico[id] = {
      titulo: item.titulo,
      ultimo_preco: item.preco,
      menor_preco: Math.min(item.preco, anterior?.menor_preco ?? Infinity),
      visto_em: agora,
    };

    if (motivos.length === 0) {
      console.log(`· ${item.titulo.slice(0, 60)} — ${reais(item.preco)} (sem oferta)`);
      continue;
    }

    // Já existe na fila esperando? Atualiza o preço em vez de duplicar.
    const existente = fila.find((o) => o.item_ml === id && (o.status === "sugerida" || o.status === "pendente"));
    const dados = {
      titulo: item.titulo,
      preco: item.preco,
      preco_original: item.preco_original,
      imagem: item.imagem,
      url_produto: item.url,
      observacao: [regra.nota, motivos.join("; ")].filter(Boolean).join(" — "),
      preco_conferido_em: agora,
    };
    if (existente) {
      Object.assign(existente, dados);
      atualizadas++;
      console.log(`↻ ${item.titulo.slice(0, 60)} — ${reais(item.preco)} (já estava na fila, preço atualizado)`);
    } else {
      fila.push({ id: `${id}-${agora.slice(0, 10)}`, item_ml: id, link: "", cupom: "", ...dados, origem: "garimpo", status: "sugerida" });
      novas++;
      sugeridas.push({ item: id, preco: item.preco, motivos });
      console.log(`★ ${item.titulo.slice(0, 60)} — ${reais(item.preco)}: ${motivos.join("; ")}`);
    }
  }

  registrar("garimpo", "conferencia_de_precos", cfg.dryRun ? "simulado" : "ok", {
    fonte: fixture ? "arquivo de teste" : "API oficial", observados: regras.size, novas, atualizadas, sugeridas, falhas,
  });
  if (cfg.dryRun) {
    console.log(`\nSIMULAÇÃO: ${novas} nova(s) sugestão(ões), ${atualizadas} atualizada(s). Nada foi gravado.`);
    return;
  }
  gravarJson(cfg.historico, historico);
  salvarFila(cfg.fila, fila);
  console.log(`\n${novas} nova(s) sugestão(ões), ${atualizadas} atualizada(s).`);
  if (novas) console.log("Veja com: node garimpo.mjs --sugestoes");
}

function listarSugestoes() {
  const sug = lerFila(cfg.fila).filter((o) => o.status === "sugerida");
  if (!sug.length) return console.log("Nenhuma sugestão esperando aprovação.");
  for (const o of sug) {
    console.log(`\n${o.id}\n  ${o.titulo}\n  ${reais(o.preco)}${o.preco_original > o.preco ? ` (era ${reais(o.preco_original)})` : ""}`);
    console.log(`  ${o.observacao}\n  Gere o link de afiliado a partir de: ${o.url_produto}`);
  }
  console.log(`\nPara aprovar: node garimpo.mjs --aprovar <id> <seu-link-de-afiliado>`);
}

function mudarStatus(id, novo, link) {
  const fila = lerFila(cfg.fila);
  const o = fila.find((x) => x.id === id && x.status === "sugerida");
  if (!o) throw new Error(`Não achei a sugestão "${id}". Veja os ids com --sugestoes.`);
  if (novo === "pendente") {
    if (!link || !linkPermitido(link)) throw new Error("Informe o seu link de afiliado: https e do Mercado Livre (meli.la ou mercadolivre.com.br).");
    o.link = link;
  }
  o.status = novo;
  salvarFila(cfg.fila, fila);
  registrar("garimpo", novo === "pendente" ? "sugestao_aprovada" : "sugestao_descartada", "ok", { oferta: id, link: novo === "pendente" ? link : undefined });
  console.log(novo === "pendente" ? `Aprovada: ${o.titulo} entra na próxima publicação.` : `Descartada: ${o.titulo}`);
}

try {
  if (tem("--login")) {
    const url = urlDeLogin();
    registrar("garimpo", "login_iniciado", "ok");
    console.log("1. Abra este link no navegador, entre com a SUA conta e autorize o app:\n");
    console.log(url);
    console.log('\n2. Você vai cair na sua redirect_uri. Copie a URL inteira da barra de endereço e rode:\n   node garimpo.mjs --code "URL-COPIADA"');
  } else if (tem("--code")) {
    const t = await concluirLogin(valor("--code") ?? "");
    registrar("garimpo", "login_concluido", "ok", { usuario_ml: t.user_id });
    console.log(`Login concluído (usuário ${t.user_id}). O token fica em .ml-token.json, fora do git.`);
  } else if (tem("--sugestoes")) listarSugestoes();
  else if (tem("--aprovar")) mudarStatus(argv[argv.indexOf("--aprovar") + 1], "pendente", argv[argv.indexOf("--aprovar") + 2]);
  else if (tem("--descartar")) mudarStatus(valor("--descartar"), "descartada");
  else await garimpar();
} catch (e) {
  registrar("garimpo", "erro", "erro", { erro: e.message });
  console.error(`Erro: ${e.message}`);
  process.exitCode = 1;
}
