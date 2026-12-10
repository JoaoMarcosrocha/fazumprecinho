// Monta o texto do post. O Claude escreve só a chamada (1-2 linhas);
// preço, desconto, cupom e link são montados pelo código, para que nenhum
// número seja inventado.
import Anthropic from "@anthropic-ai/sdk";

const MODELO = "claude-opus-5-5";

const INSTRUCOES = `Você escreve chamadas curtas para um canal de ofertas no Telegram, em português do Brasil.

Regras:
- Escreva no máximo 2 linhas, com até 1 emoji.
- Use apenas as informações do produto que receber. Não invente características, avaliações, estoque, prazos ou números.
- Não escreva preço, desconto, cupom nem link: isso é adicionado depois.
- Sem urgência falsa ("últimas unidades", "só hoje") a menos que esteja nas informações recebidas.
- Tom direto e amigável, sem exageros. Responda só com a chamada, sem aspas.`;

export function escaparHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function reais(valor) {
  return Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function chamadaModelo(oferta) {
  return `🔥 ${oferta.titulo}`;
}

export async function gerarChamada(oferta, { usarIa = true } = {}) {
  if (!usarIa) return { texto: chamadaModelo(oferta), origem: "modelo" };

  try {
    const client = new Anthropic();
    const resposta = await client.beta.messages.create({
      model: MODELO,
      max_tokens: 1024,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: INSTRUCOES,
      messages: [
        {
          role: "user",
          content: JSON.stringify({
            produto: oferta.titulo,
            observacao: oferta.observacao || "",
          }),
        },
      ],
    });

    if (resposta.stop_reason === "refusal") {
      return { texto: chamadaModelo(oferta), origem: "modelo (IA recusou)" };
    }
    const texto = resposta.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    if (!texto) return { texto: chamadaModelo(oferta), origem: "modelo (IA vazia)" };
    return { texto, origem: "claude" };
  } catch (erro) {
    const motivo =
      erro instanceof Anthropic.AuthenticationError
        ? "sem credencial válida"
        : erro instanceof Anthropic.RateLimitError
          ? "limite de uso"
          : erro instanceof Anthropic.APIError
            ? `erro ${erro.status}`
            : erro.message;
    return { texto: chamadaModelo(oferta), origem: `modelo (IA indisponível: ${motivo})` };
  }
}

// Monta a legenda final em HTML do Telegram.
export function montarPost(oferta, chamada) {
  const linhas = [escaparHtml(chamada), ""];

  const preco = Number(oferta.preco);
  const original = Number(oferta.preco_original);
  // Ex.: "no Pix". Aparece logo depois do preço, para o preço não parecer valer em qualquer pagamento.
  const condicao = oferta.condicao ? ` ${escaparHtml(oferta.condicao)}` : "";
  if (original > preco) {
    const desconto = Math.round((1 - preco / original) * 100);
    linhas.push(`De <s>${reais(original)}</s> por <b>${reais(preco)}</b>${condicao} (-${desconto}%)`);
  } else {
    linhas.push(`Por <b>${reais(preco)}</b>${condicao}`);
  }
  if (oferta.cupom) linhas.push(`🎟️ Cupom: <code>${escaparHtml(oferta.cupom)}</code>`);

  linhas.push("");
  linhas.push(`👉 <a href="${escaparHtml(oferta.link)}">Ver oferta no Mercado Livre</a>`);
  linhas.push("");
  linhas.push("<i>Preço e estoque podem mudar a qualquer momento. #publi link de afiliado</i>");

  return linhas.join("\n");
}
