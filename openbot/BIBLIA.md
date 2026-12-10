# Bíblia do estúdio — Faz Um Precinho

Referência única do projeto. Todos os agentes do OpenBot leem este arquivo antes de cada tarefa e seguem o que está aqui. Se algo não está na Bíblia, o agente pergunta ao Showrunner, que pergunta ao humano.

Campos entre colchetes `[...]` precisam ser preenchidos por você antes de ligar o squad.

---

## 1. Objetivo

Os vídeos não existem para ganhar seguidores. Eles existem para levar pessoas ao **canal de ofertas no Telegram** `@fazumprecinho`, onde o bot publica as ofertas de afiliado.

**Marca:** Faz Um Precinho. O mesmo @ em todas as redes: `@fazumprecinho` no Telegram (t.me/fazumprecinho), TikTok, Instagram e YouTube. Escreva sempre "Faz Um Precinho", com as iniciais maiúsculas. O tom é o de quem pede desconto na feira: próximo, bem-humorado e sem exagero.

Todo vídeo termina com o mesmo chamado: entrar no canal pelo link da bio.

## 2. Fontes de evidência

Use somente estas fontes, nesta ordem de confiança:

1. **`ofertas.json`**: a fila do bot do Telegram. Use só ofertas com status `pendente` ou `postada`: essas o humano aprovou e colou o link de afiliado. Status `sugerida` é sugestão do garimpo ainda não aprovada; ignore. Nunca escreva nesse arquivo.
2. **A página do anúncio no Mercado Livre**: ficha técnica, preço e fotos do vendedor, conferidos no dia da gravação.
3. **Avaliações de compradores no próprio anúncio**: resuma o que se repete, sem copiar frases inteiras.
4. **Reviews de terceiros (YouTube, blogs)**: só como pesquisa para entender o produto. Nunca reproduza trechos, imagens ou cortes de outros criadores.

Se uma informação não aparece em nenhuma dessas fontes, ela não entra no vídeo.

## 3. Formatos

| Formato | Duração | Estrutura |
|---|---|---|
| **Vale ou não vale?** | 20–35s | Gancho com a dúvida → 2 pontos a favor e 1 contra, tirados das fontes → veredito → chamado |
| **3 achados até R$ [valor]** | 30–45s | Gancho com o tema (ex.: "cozinha", "home office") → 3 ofertas da fila, uma por cena → chamado |
| **Série em episódios** | 30–45s cada | Uma história contínua em 3–4 episódios (ex.: "montando o primeiro apê com R$ 1.000"). Cada episódio termina com gancho para o próximo |

O padrão é o formato 2D, que gasta menos tokens e renderiza mais rápido. Formatos novos só entram depois de um vídeo piloto aprovado pelo humano. Quando aprovado, o formato é adicionado a esta tabela.

## 4. Personagens e identidade visual

- **Personagens:** `[nome e descrição dos personagens do canal: aparência, jeito de falar, papel no vídeo]`
- **Voz de cada personagem (ElevenLabs):** `[id ou nome da voz]`
- **Estilo:** 2D, vertical 1080×1920, `[paleta de cores]`, `[fonte das legendas]`
- **Legendas:** grandes, no terço central, no máximo 2 linhas por vez
- **Cenários salvos:** reutilize os cenários da biblioteca antes de criar um novo

## 5. Limites editoriais

- **Preço:** sempre "preço no momento da gravação". Nunca prometa que o preço vai continuar.
- **Números:** preço, desconto e especificações vêm só das fontes da seção 2. Nada inventado ou arredondado para parecer melhor.
- **Publicidade:** a legenda de todo post diz que há link de afiliado (`#publi`).
- **Conteúdo de IA:** marque o vídeo como gerado por IA quando a plataforma oferecer ou exigir essa marcação.
- **Urgência:** sem "últimas unidades" ou "só hoje" a menos que o anúncio diga isso.
- **Marcas:** não use logos de outras empresas como se fossem parceiras do canal.
- **Temas proibidos:** promessas de saúde, dinheiro fácil, produtos para menores de idade, armas, apostas.
- **Histórias:** as séries podem ser ficção, mas nunca apresentadas como depoimento real de comprador.

## 6. Padrão de qualidade

- Gancho nos 2 primeiros segundos, falado e escrito na tela
- O produto aparece até o segundo 5
- Áudio sem cortes, com lip sync conferido
- Legendas sem erros de português
- Chamado final: "Segue o Faz Um Precinho no Telegram: link na bio, ofertas todo dia"

## 7. Volume e ritmo

- **Fase de pilotos:** 3 roteiros piloto, um por formato, antes de qualquer produção em série
- **Depois dos pilotos:** `[N]` vídeos por dia, começando com 2–4 e subindo só se a revisão acompanhar
- **Por plataforma:** não publique o mesmo vídeo em duas plataformas no mesmo dia

## 8. Métricas que importam

Por ordem de importância:

1. Novos membros no canal do Telegram
2. Cliques no link da bio
3. Visualizações e retenção

Um vídeo com muitas visualizações e nenhum membro novo não é sucesso.
