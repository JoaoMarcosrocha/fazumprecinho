#!/usr/bin/env node
// Bot de ofertas para Telegram.
//
//   node bot.mjs --status            mostra a fila e o limite do dia
//   node bot.mjs --once --dry-run    monta o próximo post e só mostra na tela
//   node bot.mjs --once              publica a próxima oferta pendente
//   node bot.mjs --loop              publica ao longo do dia, com intervalo aleatório
//   --sem-ia                         não chama o Claude (usa texto-modelo)
import fs from "node:fs";
import { lerFila, salvarFila, validarOferta, proximaPendente, postadasHoje } from "./lib/fila.mjs";
import { gerarChamada, montarPost } from "./lib/texto.mjs";
import { publicar } from "./lib/telegram.mjs";

if (fs.existsSync(".env")) process.loadEnvFile(".env");

const args = new Set(process.argv.slice(2));
const cfg = {
  token: process.env.TELEGRAM_BOT_TOKEN,
  chatId: process.env.TELEGRAM_CHAT_ID,
  arquivo: process.env.ARQUIVO_FILA || "ofertas.json",
  inicio: Number(process.env.HORARIO_INICIO ?? 9),
  fim: Number(process.env.HORARIO_FIM ?? 22),
  maxDia: Number(process.env.MAX_POR_DIA ?? 8),
  intMin: Number(process.env.INTERVALO_MIN ?? 45),
  intMax: Number(process.env.INTERVALO_MAX ?? 120),
  dryRun: args.has("--dry-run"),
  usarIa: !args.has("--sem-ia"),
};

const log = (...m) => console.log(`[${new Date().toLocaleString("pt-BR")}]`, ...m);
const dormir = (min) => new Promise((r) => setTimeout(r, min * 60_000));

function status() {
  const fila = lerFila(cfg.arquivo);
  const conta = (s) => fila.filter((o) => (o.status ?? "pendente") === s).length;
  console.log(`Fila: ${cfg.arquivo}`);
  console.log(`  pendentes: ${conta("pendente")}  postadas: ${conta("postada")}  com erro: ${conta("erro")}`);
  console.log(`  sugeridas pelo garimpo (esperando aprovação): ${conta("sugerida")}`);
  console.log(`  postadas hoje: ${postadasHoje(fila)} de ${cfg.maxDia}`);
  console.log(`  janela: ${cfg.inicio}h às ${cfg.fim}h, intervalo ${cfg.intMin}-${cfg.intMax} min`);
  console.log(`  Telegram configurado: ${cfg.token && cfg.chatId ? "sim" : "não"}`);
  for (const o of fila.filter((o) => o.status === "erro")) {
    console.log(`  ⚠️ ${o.id}: ${o.erro}`);
  }
}

// Publica (ou simula) a próxima oferta válida. Retorna true se postou algo.
async function postarUma() {
  const fila = lerFila(cfg.arquivo);

  let oferta;
  while ((oferta = proximaPendente(fila))) {
    const erros = validarOferta(oferta);
    if (erros.length === 0) break;
    log(`Pulando ${oferta.id ?? "(sem id)"}: ${erros.join("; ")}`);
    if (cfg.dryRun) {
      oferta = { ...oferta, titulo: oferta.titulo ?? "(sem título)" };
      break; // no teste, mostra mesmo assim para você ver o formato
    }
    oferta.status = "erro";
    oferta.erro = erros.join("; ");
    salvarFila(cfg.arquivo, fila);
  }
  if (!oferta) {
    log("Nenhuma oferta pendente na fila.");
    return false;
  }

  const { texto, origem } = await gerarChamada(oferta, { usarIa: cfg.usarIa });
  const html = montarPost(oferta, texto);

  if (cfg.dryRun) {
    log(`SIMULAÇÃO (texto: ${origem}) — nada foi publicado:\n`);
    console.log(html);
    console.log();
    return true;
  }

  if (!cfg.token || !cfg.chatId) {
    throw new Error("Preencha TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID no arquivo .env");
  }
  await publicar({ token: cfg.token, chatId: cfg.chatId, html, link: oferta.link, imagem: oferta.imagem });
  oferta.status = "postada";
  oferta.postada_em = new Date().toISOString();
  oferta.texto_usado = texto;
  delete oferta.erro;
  salvarFila(cfg.arquivo, fila);
  log(`Publicada: ${oferta.id} (texto: ${origem})`);
  return true;
}

async function loop() {
  log(`Bot iniciado. Janela ${cfg.inicio}h-${cfg.fim}h, até ${cfg.maxDia} posts/dia. Ctrl+C para parar.`);
  for (;;) {
    const hora = new Date().getHours();
    if (hora < cfg.inicio || hora >= cfg.fim) {
      await dormir(10);
      continue;
    }
    if (postadasHoje(lerFila(cfg.arquivo)) >= cfg.maxDia) {
      await dormir(10);
      continue;
    }
    let postou = false;
    try {
      postou = await postarUma();
    } catch (e) {
      log(`Erro: ${e.message}`);
    }
    if (!postou) {
      await dormir(10);
      continue;
    }
    const espera = cfg.intMin + Math.random() * (cfg.intMax - cfg.intMin);
    log(`Próximo post em ~${Math.round(espera)} min.`);
    await dormir(espera);
  }
}

try {
  if (args.has("--status")) status();
  else if (args.has("--loop")) {
    if (cfg.dryRun) throw new Error("Use --dry-run com --once, não com --loop.");
    await loop();
  } else if (args.has("--once")) await postarUma();
  else {
    console.log("Use: node bot.mjs --status | --once [--dry-run] [--sem-ia] | --loop [--sem-ia]");
  }
} catch (e) {
  console.error(`Erro: ${e.message}`);
  process.exitCode = 1;
}
