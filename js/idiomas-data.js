/* ==========================================================
   Idiomas: currículo do Papo e lista de línguas.

   O currículo é escrito uma vez (em inglês, que é a melhor
   "ponte" para os tradutores, e em português para o sentido).
   Para qualquer outra língua, as frases são traduzidas na hora
   pelo tradutor grátis do app e guardadas no Firestore
   (langPacks) para todo mundo. Nativos podem corrigir.
   ========================================================== */

// [código, nome em português, etiqueta de voz, nome nativo]
export const WORLD = [
  ["en", "Inglês", "en-US", "English"], ["es", "Espanhol", "es-ES", "Español"], ["fr", "Francês", "fr-FR", "Français"],
  ["de", "Alemão", "de-DE", "Deutsch"], ["it", "Italiano", "it-IT", "Italiano"], ["pt", "Português", "pt-BR", "Português"],
  ["ja", "Japonês", "ja-JP", "日本語"], ["ko", "Coreano", "ko-KR", "한국어"], ["zh", "Chinês (mandarim)", "zh-CN", "中文"],
  ["ru", "Russo", "ru-RU", "Русский"], ["ar", "Árabe", "ar-SA", "العربية"], ["hi", "Hindi", "hi-IN", "हिन्दी"],
  ["tr", "Turco", "tr-TR", "Türkçe"], ["nl", "Holandês", "nl-NL", "Nederlands"], ["pl", "Polonês", "pl-PL", "Polski"],
  ["uk", "Ucraniano", "uk-UA", "Українська"], ["sv", "Sueco", "sv-SE", "Svenska"], ["no", "Norueguês", "nb-NO", "Norsk"],
  ["da", "Dinamarquês", "da-DK", "Dansk"], ["fi", "Finlandês", "fi-FI", "Suomi"], ["el", "Grego", "el-GR", "Ελληνικά"],
  ["he", "Hebraico", "he-IL", "עברית"], ["id", "Indonésio", "id-ID", "Bahasa Indonesia"], ["ms", "Malaio", "ms-MY", "Bahasa Melayu"],
  ["vi", "Vietnamita", "vi-VN", "Tiếng Việt"], ["th", "Tailandês", "th-TH", "ไทย"], ["tl", "Tagalo (filipino)", "fil-PH", "Tagalog"],
  ["cs", "Tcheco", "cs-CZ", "Čeština"], ["sk", "Eslovaco", "sk-SK", "Slovenčina"], ["hu", "Húngaro", "hu-HU", "Magyar"],
  ["ro", "Romeno", "ro-RO", "Română"], ["bg", "Búlgaro", "bg-BG", "Български"], ["hr", "Croata", "hr-HR", "Hrvatski"],
  ["sr", "Sérvio", "sr-RS", "Српски"], ["sl", "Esloveno", "sl-SI", "Slovenščina"], ["lt", "Lituano", "lt-LT", "Lietuvių"],
  ["lv", "Letão", "lv-LV", "Latviešu"], ["et", "Estoniano", "et-EE", "Eesti"], ["ca", "Catalão", "ca-ES", "Català"],
  ["gl", "Galego", "gl-ES", "Galego"], ["eu", "Basco", "eu-ES", "Euskara"], ["ga", "Irlandês", "ga-IE", "Gaeilge"],
  ["cy", "Galês", "cy-GB", "Cymraeg"], ["is", "Islandês", "is-IS", "Íslenska"], ["sq", "Albanês", "sq-AL", "Shqip"],
  ["mk", "Macedônio", "mk-MK", "Македонски"], ["ka", "Georgiano", "ka-GE", "ქართული"], ["hy", "Armênio", "hy-AM", "Հայերեն"],
  ["az", "Azerbaijano", "az-AZ", "Azərbaycan"], ["kk", "Cazaque", "kk-KZ", "Қазақ"], ["uz", "Uzbeque", "uz-UZ", "Oʻzbek"],
  ["fa", "Persa", "fa-IR", "فارسی"], ["ur", "Urdu", "ur-PK", "اردو"], ["bn", "Bengali", "bn-IN", "বাংলা"],
  ["pa", "Punjabi", "pa-IN", "ਪੰਜਾਬੀ"], ["gu", "Guzerate", "gu-IN", "ગુજરાતી"], ["mr", "Marati", "mr-IN", "मराठी"],
  ["ta", "Tâmil", "ta-IN", "தமிழ்"], ["te", "Telugo", "te-IN", "తెలుగు"], ["kn", "Canarês", "kn-IN", "ಕನ್ನಡ"],
  ["ml", "Malaiala", "ml-IN", "മലയാളം"], ["si", "Cingalês", "si-LK", "සිංහල"], ["ne", "Nepalês", "ne-NP", "नेपाली"],
  ["km", "Khmer", "km-KH", "ខ្មែរ"], ["lo", "Laosiano", "lo-LA", "ລາວ"], ["my", "Birmanês", "my-MM", "မြန်မာ"],
  ["mn", "Mongol", "mn-MN", "Монгол"], ["sw", "Suaíli", "sw-KE", "Kiswahili"], ["am", "Amárico", "am-ET", "አማርኛ"],
  ["yo", "Iorubá", "yo-NG", "Yorùbá"], ["ig", "Igbo", "ig-NG", "Igbo"], ["ha", "Hauçá", "ha-NG", "Hausa"],
  ["zu", "Zulu", "zu-ZA", "isiZulu"], ["xh", "Xhosa", "xh-ZA", "isiXhosa"], ["af", "Africâner", "af-ZA", "Afrikaans"],
  ["so", "Somali", "so-SO", "Soomaali"], ["mg", "Malgaxe", "mg-MG", "Malagasy"], ["ht", "Crioulo haitiano", "ht-HT", "Kreyòl"],
  ["eo", "Esperanto", "eo", "Esperanto"], ["la", "Latim", "la", "Latina"], ["gn", "Guarani", "gn-PY", "Avañeʼẽ"],
  ["qu", "Quíchua", "qu-PE", "Runasimi"], ["mi", "Maori", "mi-NZ", "Māori"], ["haw", "Havaiano", "haw-US", "ʻŌlelo Hawaiʻi"],
  ["lb", "Luxemburguês", "lb-LU", "Lëtzebuergesch"], ["mt", "Maltês", "mt-MT", "Malti"], ["yi", "Iídiche", "yi", "ייִדיש"],
  ["ku", "Curdo", "ku-TR", "Kurdî"], ["ps", "Pashto", "ps-AF", "پښتو"], ["tg", "Tadjique", "tg-TJ", "Тоҷикӣ"]
];
export const world = code => WORLD.find(l => l[0] === code);
export const worldName = code => world(code)?.[1] || code;
export const worldTag = code => world(code)?.[2] || code;

// cores das línguas (só para o visual, sem bandeiras)
export function langHue(code) {
  let h = 0;
  for (const c of code) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

/* ---------- currículo ----------
   Cada unidade: id, título, ícone, nível (1 = começo) e itens.
   Cada item: id estável, en (frase ponte), pt (sentido). */
const U = (id, title, icon, level, list) => ({
  id, title, icon, level,
  items: list.map(([en, pt], i) => ({ id: `${id}_${i}`, en, pt }))
});

export const UNITS = [
  U("u01", "Primeiros passos", "👋", 1, [
    ["Hello", "Olá"], ["Good morning", "Bom dia"], ["Good night", "Boa noite"], ["Thank you", "Obrigado"],
    ["Please", "Por favor"], ["Yes", "Sim"], ["No", "Não"], ["Goodbye", "Tchau"], ["Excuse me", "Com licença"], ["Sorry", "Desculpa"]
  ]),
  U("u02", "Quem sou eu", "🙋", 1, [
    ["My name is Ana", "Meu nome é Ana"], ["What is your name?", "Qual é o seu nome?"], ["Nice to meet you", "Prazer em conhecer você"],
    ["I am from Brazil", "Eu sou do Brasil"], ["Where are you from?", "De onde você é?"], ["I live in a big city", "Eu moro em uma cidade grande"],
    ["I am a student", "Eu sou estudante"], ["How old are you?", "Quantos anos você tem?"], ["I am twenty years old", "Eu tenho vinte anos"], ["How are you?", "Como você está?"]
  ]),
  U("u03", "Números", "🔢", 1, [
    ["One", "Um"], ["Two", "Dois"], ["Three", "Três"], ["Four", "Quatro"], ["Five", "Cinco"],
    ["Six", "Seis"], ["Seven", "Sete"], ["Eight", "Oito"], ["Nine", "Nove"], ["Ten", "Dez"]
  ]),
  U("u04", "Comida e bebida", "🍜", 2, [
    ["Water", "Água"], ["Coffee", "Café"], ["Bread", "Pão"], ["Rice", "Arroz"], ["Fruit", "Fruta"],
    ["I am hungry", "Estou com fome"], ["I am thirsty", "Estou com sede"], ["The food is delicious", "A comida está deliciosa"],
    ["I would like a juice", "Eu gostaria de um suco"], ["The check, please", "A conta, por favor"]
  ]),
  U("u05", "Família", "👨‍👩‍👧", 2, [
    ["Mother", "Mãe"], ["Father", "Pai"], ["Brother", "Irmão"], ["Sister", "Irmã"], ["Son", "Filho"], ["Daughter", "Filha"],
    ["Friend", "Amigo"], ["I have two brothers", "Eu tenho dois irmãos"], ["My family is big", "Minha família é grande"], ["I love my family", "Eu amo minha família"]
  ]),
  U("u06", "Cores e coisas", "🎨", 2, [
    ["Red", "Vermelho"], ["Blue", "Azul"], ["Green", "Verde"], ["Yellow", "Amarelo"], ["Black", "Preto"], ["White", "Branco"],
    ["The house is white", "A casa é branca"], ["The car is red", "O carro é vermelho"], ["I like the color blue", "Eu gosto da cor azul"], ["The book is new", "O livro é novo"]
  ]),
  U("u07", "Pela cidade", "🏙️", 3, [
    ["Where is the bathroom?", "Onde fica o banheiro?"], ["Where is the station?", "Onde fica a estação?"], ["Turn left", "Vire à esquerda"],
    ["Turn right", "Vire à direita"], ["Go straight ahead", "Siga em frente"], ["It is near", "É perto"], ["It is far", "É longe"],
    ["I am lost", "Estou perdido"], ["How much is the ticket?", "Quanto custa a passagem?"], ["I need a taxi", "Eu preciso de um táxi"]
  ]),
  U("u08", "Tempo e dias", "📅", 3, [
    ["Today", "Hoje"], ["Tomorrow", "Amanhã"], ["Yesterday", "Ontem"], ["Monday", "Segunda-feira"], ["Friday", "Sexta-feira"],
    ["Weekend", "Fim de semana"], ["What time is it?", "Que horas são?"], ["It is three o'clock", "São três horas"],
    ["I am late", "Estou atrasado"], ["See you tomorrow", "Até amanhã"]
  ]),
  U("u09", "Rotina", "⏰", 3, [
    ["I wake up early", "Eu acordo cedo"], ["I take a shower", "Eu tomo banho"], ["I eat breakfast", "Eu tomo café da manhã"],
    ["I go to work", "Eu vou para o trabalho"], ["I study every day", "Eu estudo todos os dias"], ["I cook dinner", "Eu faço o jantar"],
    ["I read a book", "Eu leio um livro"], ["I go to sleep at eleven", "Eu vou dormir às onze"], ["I am tired", "Estou cansado"], ["I work from home", "Eu trabalho de casa"]
  ]),
  U("u10", "Sentimentos", "💛", 4, [
    ["I am happy", "Estou feliz"], ["I am sad", "Estou triste"], ["I am excited", "Estou animado"], ["I am nervous", "Estou nervoso"],
    ["I miss you", "Sinto sua falta"], ["Don't worry", "Não se preocupe"], ["That is great!", "Que ótimo!"], ["I feel better", "Eu me sinto melhor"],
    ["I am proud of you", "Estou orgulhoso de você"], ["Congratulations!", "Parabéns!"]
  ]),
  U("u11", "Conversa no chat", "💬", 4, [
    ["Do you speak English?", "Você fala inglês?"], ["I am learning this language", "Estou aprendendo este idioma"], ["Can you repeat, please?", "Pode repetir, por favor?"],
    ["Speak more slowly, please", "Fale mais devagar, por favor"], ["I don't understand", "Eu não entendo"], ["What does this mean?", "O que isso significa?"],
    ["How do you say this?", "Como se diz isso?"], ["Let's talk tomorrow", "Vamos conversar amanhã"], ["Can we do a call?", "Podemos fazer uma chamada?"], ["You speak very well", "Você fala muito bem"]
  ]),
  U("u12", "Viagem", "✈️", 4, [
    ["I have a reservation", "Eu tenho uma reserva"], ["Where is my hotel?", "Onde fica meu hotel?"], ["My passport", "Meu passaporte"],
    ["The flight is delayed", "O voo está atrasado"], ["I want to visit the museum", "Eu quero visitar o museu"], ["Is it safe here?", "É seguro aqui?"],
    ["Can you take a photo?", "Você pode tirar uma foto?"], ["I love this country", "Eu amo este país"], ["The beach is beautiful", "A praia é linda"], ["Help!", "Socorro!"]
  ]),
  U("u13", "Compras", "🛍️", 5, [
    ["How much does it cost?", "Quanto custa?"], ["It is too expensive", "Está caro demais"], ["It is cheap", "Está barato"],
    ["Do you accept cards?", "Vocês aceitam cartão?"], ["I am just looking", "Só estou olhando"], ["Do you have a smaller size?", "Tem um tamanho menor?"],
    ["I will take this one", "Vou levar este"], ["Where can I pay?", "Onde eu pago?"], ["Can I try it on?", "Posso experimentar?"], ["Is there a discount?", "Tem desconto?"]
  ]),
  U("u14", "Trabalho", "💼", 5, [
    ["I have a meeting", "Eu tenho uma reunião"], ["I work as a designer", "Eu trabalho como designer"], ["The project is ready", "O projeto está pronto"],
    ["Let's schedule a call", "Vamos marcar uma chamada"], ["I will send the file", "Vou mandar o arquivo"], ["Who is responsible?", "Quem é o responsável?"],
    ["We need more time", "Precisamos de mais tempo"], ["Good job, team!", "Bom trabalho, equipe!"], ["The deadline is Friday", "O prazo é sexta-feira"], ["I agree with you", "Eu concordo com você"]
  ]),
  U("u15", "Opiniões", "🗣️", 6, [
    ["I think that", "Eu acho que"], ["In my opinion", "Na minha opinião"], ["I disagree", "Eu discordo"], ["That makes sense", "Isso faz sentido"],
    ["It depends", "Depende"], ["I prefer the movie", "Eu prefiro o filme"], ["It was better than I expected", "Foi melhor do que eu esperava"],
    ["What do you think?", "O que você acha?"], ["I changed my mind", "Eu mudei de ideia"], ["You are right", "Você tem razão"]
  ]),
  U("u16", "Planos e sonhos", "🚀", 6, [
    ["Next year I will travel", "No ano que vem eu vou viajar"], ["I want to learn many languages", "Eu quero aprender muitas línguas"],
    ["My dream is to live abroad", "Meu sonho é morar no exterior"], ["If I had time, I would study more", "Se eu tivesse tempo, estudaria mais"],
    ["I have been learning for a month", "Estou aprendendo há um mês"], ["We should meet someday", "Deveríamos nos encontrar algum dia"],
    ["I hope to see you soon", "Espero te ver em breve"], ["Never give up", "Nunca desista"], ["Practice makes perfect", "A prática leva à perfeição"], ["The world is big", "O mundo é grande"]
  ])
];
export const ALL_ITEMS = UNITS.flatMap(u => u.items.map(i => ({ ...i, unit: u.id })));
export const itemById = id => ALL_ITEMS.find(i => i.id === id);
export const unitById = id => UNITS.find(u => u.id === id);

/* ---------- ligas: do bairro à galáxia ---------- */
export const LEAGUES = [
  { id: 0, name: "Bairro", icon: "🏘️", color: "#9aa3ad" },
  { id: 1, name: "Cidade", icon: "🏙️", color: "#1d9bf0" },
  { id: 2, name: "País", icon: "🗺️", color: "#00ba7c" },
  { id: 3, name: "Continente", icon: "🌎", color: "#ffd400" },
  { id: 4, name: "Planeta", icon: "🪐", color: "#ff7a00" },
  { id: 5, name: "Sistema Solar", icon: "☀️", color: "#f91880" },
  { id: 6, name: "Galáxia", icon: "🌌", color: "#7856ff" }
];

/* ---------- medalhas ---------- */
// check(p) recebe o perfil de aluno e devolve [atual, meta]
export const MEDALS = [
  { id: "first", icon: "🌱", name: "Primeira lição", desc: "Termine sua primeira lição.", check: p => [p.lessons || 0, 1] },
  { id: "ten", icon: "📚", name: "Estudioso", desc: "Termine 25 lições.", check: p => [p.lessons || 0, 25] },
  { id: "hundred", icon: "🏛️", name: "Biblioteca viva", desc: "Termine 100 lições.", check: p => [p.lessons || 0, 100] },
  { id: "streak3", icon: "🔥", name: "Pegando fogo", desc: "Sequência de 3 dias.", check: p => [p.best || 0, 3] },
  { id: "streak7", icon: "🌋", name: "Vulcão", desc: "Sequência de 7 dias.", check: p => [p.best || 0, 7] },
  { id: "streak30", icon: "☄️", name: "Cometa", desc: "Sequência de 30 dias.", check: p => [p.best || 0, 30] },
  { id: "xp1k", icon: "⚡", name: "Mil volts", desc: "Junte 1.000 XP.", check: p => [p.xp || 0, 1000] },
  { id: "xp10k", icon: "🌩️", name: "Tempestade", desc: "Junte 10.000 XP.", check: p => [p.xp || 0, 10000] },
  { id: "perfect", icon: "💎", name: "Sem erros", desc: "Faça 5 lições perfeitas.", check: p => [p.perfect || 0, 5] },
  { id: "voice", icon: "🎙️", name: "Voz de nativo", desc: "Acerte 30 exercícios de fala.", check: p => [p.spoken || 0, 30] },
  { id: "ears", icon: "🎧", name: "Ouvido afiado", desc: "Acerte 30 exercícios de escuta.", check: p => [p.heard || 0, 30] },
  { id: "polyglot", icon: "🌍", name: "Poliglota", desc: "Estude 3 línguas.", check: p => [(p.learning || []).length, 3] },
  { id: "social", icon: "🤝", name: "Ponte entre culturas", desc: "Adicione 3 parceiros de idioma.", check: p => [p.partners || 0, 3] },
  { id: "duel", icon: "⚔️", name: "Duelista", desc: "Vença 5 desafios contra amigos.", check: p => [p.duelsWon || 0, 5] },
  { id: "ambassador", icon: "📣", name: "Embaixador", desc: "Traga 3 amigos pelo seu convite.", check: p => [p.invited || 0, 3] },
  { id: "teacher", icon: "🧑‍🏫", name: "Professor nativo", desc: "Corrija 10 frases da sua língua.", check: p => [p.fixes || 0, 10] },
  { id: "combo", icon: "🎯", name: "Combo x15", desc: "Acerte 15 seguidas.", check: p => [p.bestCombo || 0, 15] },
  { id: "league", icon: "🌌", name: "Na galáxia", desc: "Chegue à liga Galáxia.", check: p => [p.league || 0, 6] }
];
