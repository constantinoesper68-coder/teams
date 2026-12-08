# Papo: versão com recursos estilo Teams + app Desktop

## O que há de novo

| Recurso | Onde fica | O que faz |
|---|---|---|
| **Atividade** 🔔 | Barra da esquerda (sino) | Feed com @menções, convites de reunião e tarefas atribuídas a você. Contador de não lidas, "marcar tudo como lido" e clique leva direto ao lugar certo. |
| **Calendário e Reuniões** 📅 | Barra da esquerda (calendário) | Calendário mensal, agenda do dia, "Nova reunião" com convidados, pauta e duração. Botão **Entrar** abre a sala de vídeo da reunião (10 min antes). Lembrete 5 min antes, confirmação de presença (Vou / Talvez / Não vou), convite em **.ics** para Outlook/Google Agenda. |
| **Abas nos canais** | Topo de cada canal de texto | **Mensagens**, **Tarefas** (quadro estilo Planner: A fazer / Fazendo / Feito, responsável, prazo, prioridade, arrastar e soltar, "Só as minhas") e **Notas** (página do canal com títulos, listas, caixas de seleção, negrito e links). |
| **@menções** | Canais de servidor | Digite `@` para ver sugestões; `@todos` avisa o servidor inteiro. A mensagem fica destacada para quem foi marcado e vai para a Atividade. |
| **Descobrir** 🧭 | Barra da esquerda (bússola) | **Para você**: resumo dos seus interesses. **Cripto**: sua lista de tokens, em alta e maior volume na **Binance**, em alta na **Bybit**, tendências da **CoinGecko**, **Hyperliquid** agora, novas listagens da Binance/Bybit e notícias (CoinDesk, Cointelegraph, Portal do Bitcoin, Livecoins). **DEX**: ranking das DEX (DefiLlama) e destaques da **Hyperliquid, Jupiter, Raydium, Uniswap, PancakeSwap, Aerodrome e Orca**, pools em alta (GeckoTerminal) e tokens impulsionados (DexScreener). **Análises** (conteúdo de plataformas pagas que é liberado de graça): índice de Medo e Ganância (Alternative.me), mercado global (CoinGecko), Bitcoin on-chain (mempool.space: taxas, hashrate, ajuste de dificuldade), derivativos (funding, open interest e long/short da Binance Futures), DeFi (TVL por rede, stablecoins e protocolos que mais faturam, via DefiLlama), calculadora de **preço médio e lucro** no estilo CryptoTrader.Tax (fica só no aparelho, exporta CSV) e uma vitrine com o que CryptoQuant, CryptoRank, CoinLedger, Tokenomist, CoinGlass, Glassnode, Messari, Dune, Arkham, Token Terminal, L2BEAT e DefiLlama oferecem de graça. **Tecnologia** e **Desenvolvimento**: Tecnoblog, Canaltech, The Verge, TechCrunch, Hacker News, DEV, GitHub Blog. Qualquer notícia pode ser **compartilhada** com um amigo ou canal. |
| **Legendas ao vivo e transcrição** 💬 | Botão **CC** nas chamadas (1:1, grupo, canal de voz e reunião) | Cada pessoa transcreve a própria voz e todos veem as legendas, já traduzidas para o idioma de cada um, se quiserem. No fim dá para baixar a transcrição em .txt. Áudios gravados no chat vêm com o texto falado embaixo. A transcrição usa o reconhecimento de voz do Chrome/Edge; no app Desktop você vê as legendas dos outros. |
| **Tradutor** 🌐 | Botão "Traduzir" nas mensagens e Configurações › Idioma e tradução | Traduz qualquer mensagem (conversas, grupos, canais) e as legendas para o idioma escolhido. Usa o tradutor embutido do Chrome quando existe (no aparelho) ou o serviço gratuito MyMemory, que tem limite diário. |
| **Busca rápida** | `Ctrl+K` (ou `Cmd+K` no Mac) | Pula para qualquer amigo, grupo, servidor, canal, reunião ou tela. |
| **App Desktop** 🖥️ | Pasta `desktop/` | Windows, macOS e Linux, com ícone na bandeja, notificações nativas, contador no ícone, compartilhamento de tela com seletor, iniciar com o computador e as fontes de notícias funcionando sem bloqueio. |
| **Backup na nuvem (Premium)** ☁️ | Configurações › Backup na nuvem | Página do futuro plano pago com o comparativo Grátis × Premium e o botão "Quero ser avisado(a)", que salva o interesse no perfil (`premiumWaitlist`). Ainda não cobra nada. |
| **Instalável (PWA)** | Navegador | `manifest.webmanifest`: no Chrome/Edge aparece "Instalar Papo". |

Correção de quebra: apertar Esc com uma janela de servidor aberta gerava um erro no console (`closeModal`). Agora não gera mais.

## 1. Configurar o Firebase novo (projeto `batepapo-98aae`)

O app já está apontando para o projeto **batepapo-98aae** (`js/config.js`). No [Firebase Console](https://console.firebase.google.com/project/batepapo-98aae):

1. **Authentication › Começar › Método de login**: ative **E-mail/senha**.
2. **Authentication › Configurações › Domínios autorizados**: adicione o domínio onde o site vai ficar (ex.: `seu-usuario.github.io`). `localhost` já vem liberado.
3. **Firestore Database › Criar banco de dados**: escolha **modo de produção** e a região `southamerica-east1 (São Paulo)`. A região não pode ser trocada depois.
4. **Firestore Database › Regras**: apague tudo, cole o arquivo [`firestore.rules`](firestore.rules) inteiro e clique em **Publicar**. Ele cobre todo o app: perfis, amigos, conversas, chamadas, grupos, servidores, jogos, Atividade, Calendário, Tarefas, Notas e a lista do Premium.

As consultas do app não precisam de índices compostos. O banco novo começa vazio: cada pessoa precisa criar a conta de novo.

## 2. Rodar a versão web

Igual a antes: é um site estático. Para testar no computador:

```bash
# na pasta do projeto
npx serve .          # ou: python -m http.server 8080
```

Abra `http://localhost:3000` (ou a porta indicada). Para publicar, suba a pasta (sem `desktop/`) no Firebase Hosting, GitHub Pages, Netlify etc.

## 3. Rodar e gerar o app Desktop

Precisa do [Node.js](https://nodejs.org) 20 ou mais novo.

```bash
cd desktop
npm install
npm start            # abre o app em modo de desenvolvimento
```

Gerar o instalador:

```bash
npm run dist:win     # Windows: instalador .exe e versão portátil (em desktop/dist)
npm run dist:mac     # macOS: .dmg (precisa rodar em um Mac)
npm run dist:linux   # Linux: AppImage e .deb
```

O app copia o site para `desktop/web` sozinho a cada `npm start` / `npm run dist`, então é só editar os arquivos da pasta principal.

**Usar o site publicado em vez dos arquivos empacotados:** coloque o endereço em `desktop/config.json`, por exemplo `{ "url": "https://seu-papo.web.app" }`. Assim o app sempre carrega a versão mais nova do site.

> Se a sua chave de API do Firebase tiver restrição de "referenciadores HTTP" no Google Cloud, o app empacotado (que abre em `papo://app`) pode não conseguir entrar. Nesse caso, use a opção `url` acima ou libere o referenciador.

### O que o app Desktop faz a mais
- Fechar a janela deixa o Papo na **bandeja** (perto do relógio) recebendo mensagens e chamadas. Para sair de verdade: bandeja › **Sair do Papo**.
- **Notificações nativas** do sistema e janela piscando na barra de tarefas.
- **Contador** de novidades no ícone (bolinha no Windows, número no Mac/Linux).
- **Compartilhar tela** com seletor de telas e janelas (no Windows também compartilha o som do computador).
- Menu da bandeja: Busca rápida, Atividade, Calendário, Descobrir, **Iniciar com o computador**.
- Atalhos: `Ctrl+K` busca, `Ctrl+Shift+C` calendário, `Ctrl+Shift+D` descobrir, `Ctrl+Shift+A` atividade.
- Corretor ortográfico em português e menu de copiar/colar no botão direito.
- Links abrem no seu navegador padrão.

## Observações sobre as fontes de dados

- Todas as cotações e notícias vêm de APIs públicas e gratuitas, sem chave. Nada é gravado no Firebase.
- No **navegador**, alguns sites bloqueiam pedidos de outros domínios (CORS): Bybit, anúncios da Binance e alguns feeds RSS. Os feeds RSS passam pelo conversor público rss2json.com. Quando uma fonte não carrega, o card avisa e sugere o app Desktop. No **Desktop** todas funcionam.
- Por segurança, o app Desktop só busca dados nos sites da lista `ALLOWED_HOSTS` em `desktop/src/main.js`. Para adicionar uma fonte nova, inclua o domínio lá também.
- As cotações da aba Cripto se atualizam sozinhas a cada 90 segundos enquanto a tela está aberta.
- Cotações e listas são informativas, não são recomendação de investimento.

## Arquivos novos e alterados

**Novos:** `js/ui.js`, `js/inbox.js` (Atividade), `js/calendar.js`, `js/workspace.js` (Tarefas e Notas), `js/discover.js`, `js/insights.js`, `js/palette.js` (Ctrl+K), `js/desktop-bridge.js`, `css/workspace.css`, `js/premium.js`, `manifest.webmanifest`, `assets/icon-192.png`, `assets/icon-512.png`, `firestore.rules`, pasta `desktop/`.

**Alterados (pequenas ligações):** `index.html` (botões na barra, telas novas), `js/main.js`, `js/nav.js`, `js/servers.js` (menções, abas, abrir canal pela Atividade), `js/groupcall.js` (sala de reunião), `js/chat.js` (enviar texto ao compartilhar), `js/groups.js` (lista para a busca), `js/notify.js` (notificação e contador no Desktop), `js/utils.js` (correção do Esc), `js/config.js` (Firebase novo).

## Tradução nas chamadas e gravação

- **CC → Reconhecer: Automático** (padrão): o seu aparelho escuta o áudio que chega de cada pessoa, descobre o idioma sozinho (Whisper rodando no navegador, grátis, sem servidor) e traduz para o idioma escolhido em "Traduzir para". Na primeira vez baixa o modelo (75 a 480 MB, conforme a "Precisão") e depois fica no cache. Funciona melhor em computador ou celular recente; com WebGPU é bem mais rápido.
- **🔊 Ouvir traduzido**: lê em voz alta a tradução (voz sintética do aparelho) e deixa a voz original baixinha. Há alguns segundos de atraso.
- **Mudo**: no modo automático a sua voz nunca é transcrita no seu aparelho; quem está no mudo não envia áudio, então nada é transcrito do outro lado.
- **REC**: pede permissão a todos na chamada; só grava se todos aceitarem. Mostra "● Gravando" para todos e salva o áudio (.webm/.m4a) e/ou a transcrição (.txt) só no aparelho de quem gravou.
- **iPhone**: se a chamada ficar sem som, toque no botão "🔊 Toque aqui para ativar o som". Entre redes móveis diferentes, configure um servidor TURN em `js/config.js` (Metered tem plano grátis).

## Idiomas: aprenda qualquer língua (botão 文A na barra da esquerda)

- **Mais de 90 línguas.** O currículo (16 unidades, do "Olá" a planos e opiniões) é do próprio Papo. Para cada língua, as frases são traduzidas uma vez pelo tradutor grátis (tradutor do Chrome ou MyMemory) e guardadas no Firestore (`langPacks`) para todo mundo. Quem marca a língua como nativa pode corrigir as frases (✏️ em "Ver as frases").
- **Lições de 3 minutos:** palavra nova com áudio, escolher o sentido, escolher a frase, montar com blocos, ouvir e montar, escrever, falar no microfone (pontuação de pronúncia) e ligar pares. Errou? A frase volta no fim da lição.
- **Teste de nível** ao começar uma língua e **"Testar e pular"** em qualquer unidade.
- **Revisão espaçada** (caixas de Leitner): cada frase volta pouco antes de você esquecer.
- **Gamificação:** XP com combo, meta diária, sequência 🔥 com escudo, faíscas ⚡, loja (escudo e XP em dobro), 3 missões por dia com baú, 18 medalhas e ligas semanais do Bairro à Galáxia.
- **Social (faz o app crescer e usar o chat):** parceiros nativos (troca perfeita quando a pessoa aprende a sua língua), botões de conversar e ligar, desafios entre amigos enviados pelo chat e pela Atividade, frase do dia para mandar a um amigo, cartão de progresso para compartilhar, convite com ⚡20 para os dois e grupos de estudo que viram servidores do Papo.
- Voz: a pronúncia usa as vozes do aparelho; o microfone usa o reconhecimento de voz do navegador (Chrome, Edge e Safari, fora de chamadas).
- Arquivos: `js/idiomas.js` (telas), `js/idiomas-core.js` (motor), `js/idiomas-lesson.js` (lição), `js/idiomas-social.js` (parte social), `js/idiomas-data.js` (currículo e línguas), `css/idiomas.css`.
- Firestore novo: `learners`, `learners/{uid}/srs`, `langPacks`, `langChallenges`, `referrals`, `studyGroups` (regras em `firestore.rules`).
