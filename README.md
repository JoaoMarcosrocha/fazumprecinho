# Bot de ofertas para Telegram

Publica ofertas de afiliado do Mercado Livre num canal do Telegram, ao longo do dia, com intervalo aleatório e limite diário. O Claude escreve só a chamada de cada post; preço, desconto, cupom e link são montados pelo código, então nenhum número é inventado.

## Como funciona

1. Você cola as ofertas em `ofertas.json` (o link de afiliado você gera no painel do Mercado Livre).
2. O bot pega a próxima oferta pendente, gera a chamada e publica no canal.
3. A oferta é marcada como `postada` com data e hora, para não repetir.

## Configuração (uma vez)

**1. Instale as dependências** (precisa do Node 20.12 ou mais novo):

```powershell
npm install
```

**2. Crie o bot no Telegram**
- Abra o **@BotFather**, envie `/newbot` e guarde o token.
- Crie o canal e adicione o bot como **administrador** com permissão de publicar mensagens.

**3. Crie o arquivo `.env`**

```powershell
Copy-Item .env.example .env
```

Preencha `TELEGRAM_BOT_TOKEN` e `TELEGRAM_CHAT_ID`. Para um canal público, use `@nome_do_canal`; para um privado, use o id numérico que começa com `-100`.

**4. Conecte o Claude (opcional)**
- Recomendado: rode `ant auth login` no terminal e faça login no navegador, com uma conta do Claude Console (é separada do claude.ai).
- Alternativa: coloque uma chave em `ANTHROPIC_API_KEY` no `.env`.
- Sem nenhum dos dois, o bot funciona com um texto-modelo (`🔥 nome do produto`).
- Se você usa o Claude Code e ele avisar que o `/login` dele está expirando, rode `/login` antes. Sem isso, o Claude Code pode passar a usar essa conta do Console sem perguntar, e a cobrança vai para ela.

## Uso

| Comando | O que faz |
|---|---|
| `node bot.mjs --status` | Mostra a fila, os posts de hoje e os erros |
| `node bot.mjs --once --dry-run` | Monta o próximo post e só mostra na tela |
| `node bot.mjs --once` | Publica a próxima oferta pendente |
| `node bot.mjs --loop` | Fica rodando e publica dentro da janela de horário |
| `--sem-ia` (com qualquer um acima) | Não chama o Claude |

Sempre teste com `--dry-run` antes do primeiro post de verdade.

O `--loop` só funciona com o computador ligado e o terminal aberto. Para não depender disso, agende `node bot.mjs --once` no Agendador de Tarefas do Windows, de hora em hora por exemplo. O limite diário continua valendo.

## Formato de uma oferta

```json
{
  "id": "fone-jbl-1",
  "titulo": "Fone JBL Tune 520BT",
  "link": "https://mercadolivre.com/sec/SEU_LINK",
  "preco": 199.9,
  "preco_original": 299.9,
  "cupom": "",
  "imagem": "https://http2.mlstatic.com/....jpg",
  "observacao": "57h de bateria segundo o anúncio",
  "status": "pendente"
}
```

- `preco_original` (opcional, use `0` se não tiver): quando é maior que o preço, o post mostra "De / Por" e a porcentagem de desconto.
- `imagem` (opcional): URL da foto. Para pegar, clique com o botão direito na foto do anúncio e escolha "Copiar endereço da imagem".
- `observacao`: o que o Claude pode usar na chamada. Ele é instruído a não inventar nada além disso.
- Ofertas com problema (link de exemplo, sem preço) ficam com `status: "erro"` e o motivo aparece no `--status`. Depois de corrigir, volte o status para `pendente`.

## Custos e modelo

- O modelo é o `claude-opus-5-5`, com esforço `low`, já que é um texto curto. Cada post custa uma fração de centavo de dólar.
- O fallback do servidor está ligado (`fallbacks: "default"`). Se o modelo recusar um pedido, a API tenta outro modelo automaticamente. Se mesmo assim falhar, o bot usa o texto-modelo e posta do mesmo jeito.

## Limitações conhecidas

- **Links:** o bot não gera links de afiliado nem busca ofertas sozinho. Isso é feito no painel do programa. Uma busca automática de ofertas pode ser a próxima etapa.
- **WhatsApp:** fica de fora de propósito. Bots não oficiais em número pessoal são a principal causa de banimento.
- **Rodapé:** todo post tem `#publi link de afiliado`, para identificar a publicidade como o CONAR orienta. Não remova.
