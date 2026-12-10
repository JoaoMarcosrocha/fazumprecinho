// Acesso à API oficial do Mercado Livre (api.mercadolibre.com).
// Autenticação: OAuth com o seu próprio usuário (authorization_code + refresh_token),
// como descrito em developers.mercadolivre.com.br/pt_br/autenticacao-e-autorizacao.
import fs from "node:fs";
import crypto from "node:crypto";

const API = "https://api.mercadolibre.com";
const AUTH = "https://auth.mercadolivre.com.br/authorization";
const ARQ_TOKEN = ".ml-token.json"; // fica fora do git (.gitignore)

function lerToken() {
  return fs.existsSync(ARQ_TOKEN) ? JSON.parse(fs.readFileSync(ARQ_TOKEN, "utf8")) : {};
}

function salvarToken(dados) {
  const tmp = `${ARQ_TOKEN}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(dados, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tmp, ARQ_TOKEN);
}

function credenciais() {
  const id = process.env.ML_CLIENT_ID;
  const secret = process.env.ML_CLIENT_SECRET;
  const redirect = process.env.ML_REDIRECT_URI;
  if (!id || !secret || !redirect) {
    throw new Error("Preencha ML_CLIENT_ID, ML_CLIENT_SECRET e ML_REDIRECT_URI no arquivo .env");
  }
  return { id, secret, redirect };
}

const usarPkce = () => (process.env.ML_PKCE ?? "sim").toLowerCase() !== "nao";

// Passo 1 do login: monta a URL de autorização e guarda o verificador PKCE e o state.
export function urlDeLogin() {
  const { id, redirect } = credenciais();
  const state = crypto.randomBytes(16).toString("hex");
  const params = new URLSearchParams({ response_type: "code", client_id: id, redirect_uri: redirect, state });
  const pendente = { state };
  if (usarPkce()) {
    const verifier = crypto.randomBytes(48).toString("base64url");
    const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
    params.set("code_challenge", challenge);
    params.set("code_challenge_method", "S256");
    pendente.code_verifier = verifier;
  }
  salvarToken({ ...lerToken(), login_pendente: pendente });
  return `${AUTH}?${params}`;
}

async function pedirToken(corpo) {
  const resp = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(corpo),
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(`Mercado Livre recusou o token: ${json.error ?? resp.status} ${json.error_description ?? ""}`.trim());
  }
  return {
    access_token: json.access_token,
    refresh_token: json.refresh_token,
    expira_em: Date.now() + (json.expires_in ?? 21600) * 1000,
    user_id: json.user_id,
  };
}

// Passo 2 do login: troca o "code" da URL de retorno por tokens.
// Aceita o code puro ou a URL inteira para a qual o navegador foi redirecionado.
export async function concluirLogin(codeOuUrl) {
  const { id, secret, redirect } = credenciais();
  const atual = lerToken();
  const pendente = atual.login_pendente;
  if (!pendente) throw new Error("Rode primeiro: node garimpo.mjs --login");

  let code = codeOuUrl.trim();
  if (code.startsWith("http")) {
    const u = new URL(code);
    if (u.searchParams.get("state") !== pendente.state) {
      throw new Error("O state da URL não confere com o login iniciado. Rode --login de novo.");
    }
    code = u.searchParams.get("code") ?? "";
  }
  if (!code) throw new Error("Não encontrei o code. Cole a URL inteira de retorno.");

  const corpo = { grant_type: "authorization_code", client_id: id, client_secret: secret, code, redirect_uri: redirect };
  if (pendente.code_verifier) corpo.code_verifier = pendente.code_verifier;
  const token = await pedirToken(corpo);
  salvarToken(token);
  return token;
}

// Devolve um access token válido, renovando com o refresh_token quando precisar.
// O refresh_token é de uso único: o novo é salvo imediatamente.
async function accessToken() {
  const t = lerToken();
  if (!t.refresh_token) throw new Error("Sem login no Mercado Livre. Rode: node garimpo.mjs --login");
  if (t.access_token && t.expira_em > Date.now() + 60_000) return t.access_token;
  const { id, secret } = credenciais();
  const novo = await pedirToken({ grant_type: "refresh_token", client_id: id, client_secret: secret, refresh_token: t.refresh_token });
  salvarToken(novo);
  return novo.access_token;
}

async function get(caminho, tentativa = 1) {
  const resp = await fetch(`${API}${caminho}`, {
    headers: { Authorization: `Bearer ${await accessToken()}`, accept: "application/json" },
  });
  if (resp.status === 429 && tentativa <= 3) {
    await new Promise((r) => setTimeout(r, 5000 * tentativa)); // limite de requisições: espera e tenta de novo
    return get(caminho, tentativa + 1);
  }
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(`API ${resp.status} em ${caminho.split("?")[0]}: ${json.message ?? json.error ?? "sem detalhe"}`);
  }
  return json;
}

// Consulta vários anúncios de uma vez pelo /items/bulk.
// Devolve um mapa id -> dados normalizados (ou { erro }).
export async function consultarItens(ids, { porLote = 20 } = {}) {
  const campos = ["id", "title", "price", "original_price", "permalink", "thumbnail", "pictures", "status"]
    .map((c) => `body.${c}`)
    .join(",");
  const saida = new Map();
  for (let i = 0; i < ids.length; i += porLote) {
    const lote = ids.slice(i, i + porLote);
    const resposta = await get(`/items/bulk?ids=${lote.join(",")}&attributes=${campos}`);
    for (const el of Array.isArray(resposta) ? resposta : []) {
      const status = el.status_code ?? el.code;
      const id = el.id ?? el.body?.id;
      if (status !== 200 || !el.body) {
        saida.set(id, { erro: `status ${status}` });
        continue;
      }
      saida.set(id, normalizar(el.body));
    }
  }
  return saida;
}

export function normalizar(b) {
  const foto = b.pictures?.[0]?.secure_url ?? b.pictures?.[0]?.url ?? b.thumbnail ?? "";
  return {
    id: b.id,
    titulo: b.title,
    preco: Number(b.price),
    preco_original: Number(b.original_price) || 0,
    url: b.permalink,
    imagem: foto.replace(/^http:/, "https:"),
    ativo: (b.status ?? "active") === "active",
  };
}

// Aceita "MLB123456", "MLB-123456" ou uma URL de anúncio e devolve "MLB123456".
export function extrairId(texto) {
  const m = String(texto).toUpperCase().match(/MLB-?(\d{6,})/);
  return m ? `MLB${m[1]}` : null;
}
