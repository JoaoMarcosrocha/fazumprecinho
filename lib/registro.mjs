// Registro de auditoria: responde "o que foi feito, quando, por qual comando e com que resultado".
// Uma linha JSON por evento em registro.log (fora do git). Nunca grava tokens, chaves ou códigos de login.
import fs from "node:fs";
import path from "node:path";

const ARQUIVO = process.env.ARQUIVO_REGISTRO || "registro.log";
const LIMITE_BYTES = 5 * 1024 * 1024; // passou de 5 MB, vira registro.log.1 e começa outro

// Campos que nunca entram no registro, mesmo que alguém os passe por engano.
const CAMPO_SENSIVEL = /token|secret|senha|password|key|code_verifier|^code$|authorization/i;

// Padrões de credenciais que podem aparecer dentro de mensagens de erro.
const PADROES_SECRETOS = [
  /(?<!\d)\d{6,}:[A-Za-z0-9_-]{30,}/g, // token de bot do Telegram (também dentro de URLs, como /bot123:ABC)
  /\bAPP_USR-[A-Za-z0-9-]{10,}\b/g, // access token do Mercado Livre
  /\bTG-[A-Za-z0-9-]{10,}\b/g, // refresh token / code do Mercado Livre
  /\bsk-ant-[A-Za-z0-9_-]{10,}\b/g, // chave da API do Claude
];
const PARAMETROS_DE_LOGIN = /([?&](?:code|state|code_verifier)=)[^&\s"]+/g; // em URLs de retorno

export function limpar(valor) {
  if (typeof valor === "string") {
    const semSegredos = PADROES_SECRETOS.reduce((s, re) => s.replace(re, "[removido]"), valor);
    return semSegredos.replace(PARAMETROS_DE_LOGIN, "$1[removido]");
  }
  if (Array.isArray(valor)) return valor.map(limpar);
  if (valor && typeof valor === "object") {
    const saida = {};
    for (const [k, v] of Object.entries(valor)) {
      if (!CAMPO_SENSIVEL.test(k)) saida[k] = limpar(v);
    }
    return saida;
  }
  return valor;
}

function comandoAtual() {
  const script = path.basename(process.argv[1] ?? "");
  // Só as flags: valores (como links e URLs de login) ficam de fora.
  const flags = process.argv.slice(2).filter((a) => a.startsWith("--"));
  return [script, ...flags].join(" ");
}

// origem: "bot" ou "garimpo". evento: nome curto. resultado: "ok", "recusado", "erro" ou "simulado".
export function registrar(origem, evento, resultado, detalhes = {}) {
  const linha = {
    quando: new Date().toISOString(),
    origem,
    comando: comandoAtual(),
    evento,
    resultado,
    ...limpar(detalhes),
  };
  try {
    if (fs.existsSync(ARQUIVO) && fs.statSync(ARQUIVO).size > LIMITE_BYTES) {
      fs.renameSync(ARQUIVO, `${ARQUIVO}.1`);
    }
    fs.appendFileSync(ARQUIVO, JSON.stringify(linha) + "\n", "utf8");
  } catch (e) {
    // O registro nunca pode derrubar o bot.
    console.error(`(aviso: não consegui gravar em ${ARQUIVO}: ${e.message})`);
  }
}

// Mostra as últimas N linhas de forma legível.
export function ultimos(n = 20) {
  if (!fs.existsSync(ARQUIVO)) return [];
  const linhas = fs.readFileSync(ARQUIVO, "utf8").trim().split("\n").filter(Boolean);
  return linhas.slice(-n).map((l) => {
    try {
      return JSON.parse(l);
    } catch {
      return { quando: "?", evento: "linha ilegível", resultado: "erro" };
    }
  });
}
