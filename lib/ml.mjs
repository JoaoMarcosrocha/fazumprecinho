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

// Ranking dos mais vendidos de uma categoria. Só produtos de catálogo: a API nega os dados de
// anúncios (ITEM) de outros vendedores.
export async function maisVendidos(categoria) {
  if (!/^MLB\d+$/.test(categoria)) throw new Error(`categoria inválida: "${categoria}"`);
  const r = await get(`/highlights/MLB/category/${categoria}`);
  return (r.content ?? []).filter((x) => x.type === "PRODUCT" && /^MLB\d+$/.test(x.id)).map((x) => ({ id: x.id, posicao: x.position }));
}

// Nome, foto e página de um produto de catálogo. A API não informa o preço.
export async function consultarProduto(id) {
  const p = await get(`/products/${id}`);
  return {
    titulo: p.name,
    imagem: (p.pictures?.[0]?.url ?? "").replace(/^http:/, "https:"),
    url: `https://www.mercadolivre.com.br/p/${id}`,
    ativo: p.status === "active",
  };
}
