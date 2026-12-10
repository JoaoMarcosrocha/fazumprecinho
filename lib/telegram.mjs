// Publicação pela API oficial de bots do Telegram.
const LIMITE_LEGENDA = 1024;

async function chamar(token, metodo, corpo) {
  const resp = await fetch(`https://api.telegram.org/bot${token}/${metodo}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(corpo),
  });
  const json = await resp.json().catch(() => ({}));
  if (!json.ok) {
    throw new Error(`Telegram ${metodo} falhou: ${json.description ?? resp.status}`);
  }
  return json.result;
}

export async function publicar({ token, chatId, html, link, imagem }) {
  const botao = { inline_keyboard: [[{ text: "🛒 Ver oferta", url: link }]] };

  if (imagem && html.length <= LIMITE_LEGENDA) {
    return chamar(token, "sendPhoto", {
      chat_id: chatId,
      photo: imagem,
      caption: html,
      parse_mode: "HTML",
      reply_markup: botao,
    });
  }
  return chamar(token, "sendMessage", {
    chat_id: chatId,
    text: html,
    parse_mode: "HTML",
    reply_markup: botao,
  });
}
