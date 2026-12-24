#!/usr/bin/env node
// Garimpo de ofertas: traz os mais vendidos do Mercado Livre pela API oficial e
// pergunta a você, um por vez, o preço e o link de afiliado.
//
// A API não libera o preço de anúncios de outros vendedores (erro 403), por isso
// é você quem confere o preço na página do produto.
//
//   node garimpo.mjs --login               mostra o link para autorizar o app (uma vez)
//   node garimpo.mjs --code "<URL>"        conclui o login com a URL de retorno
//   node garimpo.mjs                       busca os mais vendidos e grava sugestões na fila
//   node garimpo.mjs --dry-run             busca e só mostra, sem gravar
//   node garimpo.mjs --categorias A,B      usa outras categorias só desta vez
//   node garimpo.mjs --revisar             pergunta preço e link de cada sugestão
//   node garimpo.mjs --revisar --sem-abrir igual, sem abrir o navegador
//   node garimpo.mjs --sugestoes           lista as sugestões esperando revisão
//   node garimpo.mjs --descartar <id>      descarta uma sugestão
import fs from "node:fs";
import { spawn } from "node:child_process";
import readline from "node:readline";
import { lerFila, salvarFila } from "./lib/fila.mjs";
import { registrar } from "./lib/registro.mjs";
import { lerPreco, problemaNoLink } from "./lib/revisao.mjs";
import { montarPost, chamadaModelo } from "./lib/texto.mjs";
import { urlDeLogin, concluirLogin, maisVendidos, consultarProduto } from "./lib/ml.mjs";

if (fs.existsSync(".env")) process.loadEnvFile(".env");

const argv = process.argv.slice(2);
const tem = (f) => argv.includes(f);
const valor = (f) => (tem(f) ? argv[argv.indexOf(f) + 1] : undefined);

const cfg = {
  fila: process.env.ARQUIVO_FILA || "ofertas.json",
  // Padrão: Casa, Móveis e Decoração + Eletrodomésticos
  categorias: (valor("--categorias") || process.env.GARIMPO_CATEGORIAS || "MLB1574,MLB5726").split(",").map((c) => c.trim()).filter(Boolean),
  porCategoria: Number(process.env.GARIMPO_POR_CATEGORIA || 5),
  diasSemRepetir: Number(process.env.GARIMPO_DIAS_SEM_REPETIR || 30),
  dryRun: tem("--dry-run"),
};

const sugeridas = () => lerFila(cfg.fila).filter((o) => o.status === "sugerida");

async function garimpar() {
  const fila = lerFila(cfg.fila);
  const agora = new Date().toISOString();
  const limite = Date.now() - cfg.diasSemRepetir * 86_400_000;
  // Não repete o que ainda está na fila nem o que já apareceu há pouco tempo.
  const vistos = new Set(
    fila
      .filter((o) => ["sugerida", "pendente"].includes(o.status) || Date.parse(o.postada_em ?? o.sugerida_em ?? 0) > limite)
      .map((o) => o.item_ml)
      .filter(Boolean),
  );
  const novas = [];
  const falhas = [];

  for (const categoria of cfg.categorias) {
    let ranking;
    try {
      ranking = await maisVendidos(categoria);
    } catch (e) {
      console.log(`⚠️ Categoria ${categoria}: ${e.message}`);
      falhas.push({ categoria, erro: e.message });
      continue;
    }
    let quantas = 0;
    for (const { id, posicao } of ranking) {
      if (quantas >= cfg.porCategoria) break;
      if (vistos.has(id)) continue;
      vistos.add(id);
      let p;
      try {
        p = await consultarProduto(id);
      } catch (e) {
        falhas.push({ item: id, erro: e.message });
        continue;
      }
      if (!p.ativo || !p.titulo) continue;
      novas.push({
        id: `${id}-${agora.slice(0, 10)}`, item_ml: id, titulo: p.titulo, link: "", preco: 0, preco_original: 0, cupom: "",
        imagem: p.imagem, url_produto: p.url, observacao: `${posicao}º mais vendido da categoria no Mercado Livre`,
        sugerida_em: agora, origem: "garimpo", status: "sugerida",
      });
      quantas++;
      console.log(`★ ${p.titulo.slice(0, 70)} (${posicao}º mais vendido)`);
    }
  }

  registrar("garimpo", "busca_mais_vendidos", falhas.length && !novas.length ? "erro" : cfg.dryRun ? "simulado" : "ok", {
    categorias: cfg.categorias, novas: novas.map((o) => o.item_ml), falhas,
  });
  if (falhas.length) console.log(`(${falhas.length} consulta(s) falharam; detalhes: node bot.mjs --registro)`);
  if (falhas.length && !novas.length) process.exitCode = 1;
  if (cfg.dryRun) return console.log(`\nSIMULAÇÃO: ${novas.length} sugestão(ões). Nada foi gravado.`);
  if (novas.length) salvarFila(cfg.fila, [...lerFila(cfg.fila), ...novas]);
  console.log(`\n${novas.length} nova(s) sugestão(ões).`);
  if (novas.length) console.log("Agora informe preço e link: node garimpo.mjs --revisar");
}

function listarSugestoes() {
  const sug = sugeridas();
  if (!sug.length) return console.log("Nenhuma sugestão esperando revisão.");
  for (const o of sug) console.log(`\n${o.id}\n  ${o.titulo}\n  ${o.observacao}\n  ${o.url_produto}`);
  console.log("\nPara informar preço e link: node garimpo.mjs --revisar");
}

// Relê a fila antes de gravar, porque o bot pode ter publicado algo nesse meio-tempo.
function atualizarSugestao(id, mudancas) {
  const fila = lerFila(cfg.fila);
  const o = fila.find((x) => x.id === id && x.status === "sugerida");
  if (!o) throw new Error(`Não achei a sugestão "${id}". Veja os ids com --sugestoes.`);
  Object.assign(o, mudancas);
  salvarFila(cfg.fila, fila);
  const aprovada = o.status === "pendente";
  registrar("garimpo", aprovada ? "sugestao_aprovada" : "sugestao_descartada", "ok", {
    oferta: id, ...(aprovada && { link: o.link, preco: o.preco }),
  });
  return o;
}

const emTexto = (html) => html.replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

function abrirNavegador(url) {
  if (process.platform !== "win32" || !/^https:\/\/www\.mercadolivre\.com\.br\/p\/MLB\d+$/.test(url)) return;
  spawn("rundll32", ["url.dll,FileProtocolHandler", url], { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
}

async function revisar() {
  const lista = sugeridas();
  if (!lista.length) return console.log("Nenhuma sugestão para revisar. Rode antes: node garimpo.mjs");

  const rl = readline.createInterface({ input: process.stdin });
  const linhas = rl[Symbol.asyncIterator]();
  const SAIR = Symbol("sair");
  // Repete a pergunta até a resposta ser válida. "s" sai em qualquer pergunta.
  const perguntar = async (texto, ler) => {
    for (;;) {
      process.stdout.write(texto);
      const { value, done } = await linhas.next();
      if (done || value.trim().toLowerCase() === "s") throw SAIR;
      const r = ler(value.trim());
      if (!r.erro) return r.valor;
      console.log(`  ⚠️ ${r.erro}`);
    }
  };

  let aprovadas = 0;
  console.log(`${lista.length} sugestão(ões). Em qualquer pergunta: "s" sai e o resto fica para depois.`);
  try {
    for (const [i, o] of lista.entries()) {
      console.log(`\n[${i + 1}/${lista.length}] ${o.titulo}\n  ${o.observacao}\n  ${o.url_produto}`);
      if (!tem("--sem-abrir")) abrirNavegador(o.url_produto);

      const preco = await perguntar('Preço atual (Enter = pular, "d" = descartar): ', (t) =>
        t === "" ? { valor: "pular" } : t.toLowerCase() === "d" ? { valor: "descartar" } : lerPreco(t));
      if (preco === "pular") continue;
      if (preco === "descartar") {
        atualizarSugestao(o.id, { status: "descartada" });
        console.log("  Descartada.");
        continue;
      }
      const preco_original = await perguntar("Preço riscado (Enter = não tem): ", (t) => {
        if (t === "") return { valor: 0 };
        const r = lerPreco(t);
        return r.erro || r.valor > preco ? r : { erro: "O preço riscado precisa ser maior que o atual." };
      });
      const condicao = await perguntar('Condição, ex.: no Pix (Enter = nenhuma): ', (t) => ({ valor: t }));
      const cupom = await perguntar("Cupom (Enter = nenhum): ", (t) => ({ valor: t }));
      const link = await perguntar("Seu link de afiliado: ", (t) => {
        const erro = problemaNoLink(t);
        return erro ? { erro } : { valor: t };
      });

      const dados = { preco, preco_original, condicao, cupom, link };
      console.log(`\n${emTexto(montarPost({ ...o, ...dados }, chamadaModelo(o)))}\n`);
      const ok = await perguntar("Pôr na fila de publicação? (Enter = sim, n = não): ", (t) => ({ valor: t.toLowerCase() !== "n" && t.toLowerCase() !== "nao" && t.toLowerCase() !== "não" }));
      if (!ok) {
        console.log("  Continua como sugestão.");
        continue;
      }
      atualizarSugestao(o.id, { ...dados, preco_conferido_em: new Date().toISOString(), status: "pendente" });
      aprovadas++;
      console.log("  ✅ Na fila.");
    }
  } catch (e) {
    if (e !== SAIR) throw e;
  } finally {
    rl.close();
  }
  console.log(`\n${aprovadas} oferta(s) na fila de publicação. Restam ${sugeridas().length} sugestão(ões).`);
}

try {
  if (tem("--login")) {
    const url = urlDeLogin();
    registrar("garimpo", "login_iniciado", "ok");
    console.log("1. Abra este link no navegador, entre com a SUA conta e autorize o app:\n");
    console.log(url);
    console.log('\n2. Você vai cair na sua redirect_uri. Copie a URL inteira da barra de endereço e rode:\n   node garimpo.mjs --code (Get-Clipboard -Raw)');
  } else if (tem("--code")) {
    const t = await concluirLogin(valor("--code") ?? "");
    registrar("garimpo", "login_concluido", "ok", { usuario_ml: t.user_id });
    console.log(`Login concluído (usuário ${t.user_id}). O token fica em .ml-token.json, fora do git.`);
  } else if (tem("--sugestoes")) listarSugestoes();
  else if (tem("--revisar")) await revisar();
  else if (tem("--descartar")) console.log(`Descartada: ${atualizarSugestao(valor("--descartar"), { status: "descartada" }).titulo}`);
  else await garimpar();
} catch (e) {
  registrar("garimpo", "erro", "erro", { erro: e.message });
  console.error(`Erro: ${e.message}`);
  process.exitCode = 1;
}
