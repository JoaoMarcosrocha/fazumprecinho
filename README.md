# Faz Um Precinho

![Faz Um Precinho](marca/logo-horizontal.png)

Canal: [t.me/fazumprecinho](https://t.me/fazumprecinho)

Bot de ofertas para Telegram. Publica ofertas de afiliado do Mercado Livre num canal do Telegram, ao longo do dia, com intervalo aleatório e limite diário. O Claude escreve só a chamada de cada post; preço, desconto, cupom e link são montados pelo código, então nenhum número é inventado.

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

Preencha `TELEGRAM_BOT_TOKEN` e `TELEGRAM_CHAT_ID`. Para um canal público, use o @ do canal (o nosso é `@fazumprecinho`); para um privado, use o id numérico que começa com `-100`.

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

## Garimpo de ofertas (API oficial do Mercado Livre)

O `garimpo.mjs` busca os mais vendidos das categorias que você escolher, com nome, foto e página do produto, e coloca na fila com status `sugerida`. Depois ele pergunta a você, um produto por vez, o preço e o link de afiliado. O bot só publica `pendente`, então nada vai ao ar sem a sua aprovação.

**Por que o preço é informado por você:** a API nega o preço de anúncios de outros vendedores (erro 403, testado em dezembro de 2026 com o app aprovado).

**Configuração (uma vez):**

1. No [DevCenter](https://developers.mercadolivre.com.br/devcenter/), crie um app. A redirect URI precisa ser https e não pode ser `localhost`; a página deste repositório serve. Em permissões, deixe **Publicação e sincronização** e **Métricas do negócio** em *somente leitura* e o resto sem acesso.
2. No `.env`, preencha `ML_CLIENT_ID`, `ML_CLIENT_SECRET` e `ML_REDIRECT_URI` (igual à cadastrada). Se o app não tiver PKCE ativado, use `ML_PKCE=nao`.
3. Rode `node garimpo.mjs --login`, abra o link, autorize o app e copie a URL inteira para a qual o navegador foi levado. Depois rode `node garimpo.mjs --code (Get-Clipboard -Raw)`.
   O token fica em `.ml-token.json`, fora do git, e é renovado sozinho. Se ficar 4 meses sem uso, você trocar a senha ou mudar as permissões do app, faça o login de novo.

| Comando | O que faz |
|---|---|
| `node garimpo.mjs` | Busca os mais vendidos e grava as sugestões na fila |
| `node garimpo.mjs --revisar` | Abre cada produto e pergunta preço, cupom e link de afiliado |
| `node garimpo.mjs --dry-run` | Busca e mostra, sem gravar nada |
| `node garimpo.mjs --categorias MLB1648,MLB1246` | Usa outras categorias só desta vez |
| `node garimpo.mjs --sugestoes` | Lista as sugestões esperando revisão |
| `node garimpo.mjs --descartar <id>` | Descarta uma sugestão |

As categorias padrão ficam em `GARIMPO_CATEGORIAS`, no `.env`: `MLB1574` (casa), `MLB5726` (eletrodomésticos), `MLB1648` (informática), `MLB1246` (beleza), `MLB1000` (eletrônicos).

## Registro de auditoria

Cada ação do bot e do garimpo vira uma linha em `registro.log` (fica só no seu computador, fora do git): post publicado ou com erro, oferta recusada e o motivo, busca de mais vendidos, sugestão aprovada ou descartada, login do garimpo e erros.

```powershell
node bot.mjs --registro 30
```

O registro nunca guarda tokens, chaves, a Secret Key nem os códigos de login: campos com esses nomes são descartados e credenciais que apareçam dentro de mensagens de erro viram `[removido]`. Passando de 5 MB, o arquivo vira `registro.log.1` e um novo começa.

## Custos e modelo

- O modelo é o `claude-opus-5-5`, com esforço `low`, já que é um texto curto. Cada post custa uma fração de centavo de dólar.
- O fallback do servidor está ligado (`fallbacks: "default"`). Se o modelo recusar um pedido, a API tenta outro modelo automaticamente. Se mesmo assim falhar, o bot usa o texto-modelo e posta do mesmo jeito.

## Limitações conhecidas

- **Links:** nada aqui gera links de afiliado. Não existe API pública para isso, então o link sai do painel do programa ou da extensão oficial. Ferramentas que geram links usando os cookies da sua sessão podem violar os termos e cair no antifraude.
- **Garimpo:** sugere produtos populares, não descontos. A API não informa preço, então quem decide se é uma boa oferta é você, na página do produto. O preço publicado é o que você digitou, por isso revise perto da hora de publicar.
- **WhatsApp:** fica de fora de propósito. Bots não oficiais em número pessoal são a principal causa de banimento.
- **Rodapé:** todo post tem `#publi link de afiliado`, para identificar a publicidade como o CONAR orienta. Não remova.

## Marca

A pasta `marca/` tem a logo em SVG (editável) e PNG:

- `icone-640.png`: foto de perfil do canal, do bot e das redes (o Telegram recorta em círculo).
- `logo-horizontal.png`: banner e capa.

Cores: laranja `#FF5A36`, azul-escuro `#1E1B4B`, amarelo `#FFD23F`.

## Segurança

- **Credenciais só no `.env`** (token do bot, chave do Claude, App ID/Secret do Mercado Livre) e o login do garimpo em `.ml-token.json`. Os dois estão no `.gitignore` e nunca vão para o GitHub. Nunca cole esses valores em chats, prints ou issues; se vazar, gere outro (BotFather → `/mybots` → API Token → Revoke; DevCenter → renovar a Secret Key).
- **Só links do Mercado Livre:** o bot recusa qualquer link que não seja `https` de `meli.la` ou `mercadolivre.com.br`, para o canal nunca publicar um link malicioso se a fila for alterada.
- **Permissões mínimas no app do Mercado Livre:** só leitura de itens e métricas; sem acesso a mensagens, vendas ou faturamento.
- **Dependências:** instale com `npm ci` (usa as versões travadas no `package-lock.json`) e confira com `npm audit`.
