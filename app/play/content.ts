// Textos y contenido de KARUMA PLAY. Cada entrada es un Tri = [es, en, zh]
// (idiomas requeridos). Los extendidos están en i18n-ext.ts.
import type { Tri } from "./i18n";
export type { Lang, Tri } from "./i18n";

export const INSTAGRAM = "@karuma.valencia";

// Enlaces del final de partida. La reseña es el mismo enlace que se usa en
// Configuración → Reservas. Se pide a todos por igual, sin filtrar por opinión
// y sin premio a cambio (normas de Google).
export const ENLACES = {
  resena: "https://search.google.com/local/writereview?placeid=ChIJ2_pvW_BPYA0RlvnqvlULoVo",
  instagram: "https://www.instagram.com/karuma.valencia",
  tiktok: "https://www.tiktok.com/@karuma.valencia",
} as const;

// ── Datos legales del formulario del club ───────────────────────────────────
// PENDIENTE: completar con la razón social y el CIF reales de la empresa
// titular de Karuma, y el correo donde se atienden los derechos RGPD.
export const RESPONSABLE = {
  nombre: "Karuma Sushi & Grill",
  cif: "",
  email: "",
};

// Sin regalos concretos hasta que el propietario confirme las ventajas y exista
// el sistema de canje. Cuando estén aprobadas, se cambian aquí.
export const CLUB_VENTAJAS: Tri[] = [
  ["Novedades y platos nuevos antes que nadie", "News and new dishes before anyone else", "新菜和新闻抢先知道"],
  ["Ventajas solo para socios, que iremos anunciando", "Members-only perks, announced as they come", "会员专属福利，陆续公布"],
  ["Una felicitación especial en tu cumpleaños", "A special greeting on your birthday", "生日时收到一份特别祝福"],
];

export const UI: Record<string, Tri> = {
  // Portada por escenas
  heroT: ["¿Quién juega hoy?", "Who's playing today?", "今天谁来玩？"],
  heroP: ["Un toque y a jugar. Basta con un móvil.", "One tap and you're playing. One phone is enough.", "点一下就开始，一部手机就够。"],
  rapBlaster: ["Arrastra el dedo: tu cañón dispara solo.", "Drag your finger: your cannon fires by itself.", "拖动手指，炮台自动开火。"],
  rapDuelo: ["Toca cuando salga el sushi. ¡Ojo con la bomba!", "Tap when the sushi appears. Watch out for the bomb!", "寿司出现就拍，小心炸弹！"],
  j2: ["2 jugadores", "2 players", "双人"],
  j1: ["1 jugador", "1 player", "单人"],
  masGente: ["¿Queréis otros juegos?", "Want other games?", "想玩别的游戏？"],
  otroJuego: ["Otro juego", "Another game", "换个游戏"],
  resenaT: ["¿Qué tal en KARUMA?", "How was KARUMA?", "在 KARUMA 感觉怎么样？"],
  resenaP: ["Cuéntalo en Google. Toda opinión nos ayuda.", "Tell us on Google. Every opinion helps.", "到 Google 说说吧，任何意见对我们都有帮助。"],
  resenaB: ["Opinar en Google", "Review on Google", "去 Google 写评价"],
  siguenos: ["Síguenos", "Follow us", "关注我们"],
  escDos: ["Somos dos", "Just the two of us", "两个人"],
  escDosD: ["En pareja o con tu mejor amigo", "As a couple or with your best friend", "情侣或好朋友"],
  escAmigos: ["Con amigos", "With friends", "朋友聚会"],
  escAmigosD: ["De 3 a 10 personas", "3 to 10 people", "3到10人"],
  escFamilia: ["En familia", "With family", "家庭聚餐"],
  escFamiliaD: ["Para todas las edades", "For all ages", "适合所有年龄"],
  recomendado: ["Os recomendamos", "We recommend", "为你们推荐"],
  masJuegos: ["Más juegos", "More games", "更多游戏"],
  cambiar: ["Cambiar", "Change", "更换"],
  modo: ["Modo", "Mode", "模式"],
  // Pregunta de origen
  fbT: ["Una pregunta rápida", "One quick question", "一个小问题"],
  fbQ: ["¿Cómo nos has conocido?", "How did you hear about us?", "你是怎么知道我们的？"],
  fbPrimera: ["¿Es tu primera vez en KARUMA?", "Is this your first time at KARUMA?", "这是你第一次来 KARUMA 吗？"],
  si: ["Sí", "Yes", "是"],
  noOtra: ["No, ya había venido", "No, I've been before", "不是，以前来过"],
  fbEnviar: ["Enviar", "Send", "提交"],
  fbSaltar: ["Saltar", "Skip", "跳过"],
  fbGracias: ["¡Gracias!", "Thank you!", "谢谢！"],
  fbAnon: ["Anónimo. No se vincula con tu nombre ni con el club.", "Anonymous. Not linked to your name or the club.", "匿名，不会和你的名字或会员资料关联。"],
  pick: ["Elige un juego", "Pick a game", "选一个游戏"],
  heroSub: ["Cuatro juegos para la mesa con un solo móvil.", "Four table games, one phone.", "四个桌游，一部手机就能玩。"],
  table: ["Mesa", "Table", "桌号"],
  test: ["Versión de prueba", "Test version", "试玩版"],
  home: ["Juegos", "Games", "游戏"],
  quit: ["Salir", "Quit", "退出"],
  again: ["Otra partida", "Play again", "再来一局"],
  next: ["Siguiente", "Next", "下一题"],
  start: ["Empezar", "Start", "开始"],
  round: ["Ronda", "Round", "第"],
  endT: ["¡Fin de la partida!", "Game over!", "本局结束！"],
  endP: ["Ahora a comer. Podéis jugar otra cuando llegue el siguiente plato.", "Back to the food. Play another when the next plate arrives.", "先吃饭吧，下一盘菜上来时可以再玩一局。"],
  endTip: ["¿Habéis grabado la reacción? Etiquetad a", "Filmed the reaction? Tag", "拍到大家的反应了吗？记得标记"],
  // Juego 1
  g1: ["¿Quién es más probable?", "Who's most likely?", "谁最有可能？"],
  g1d: ["Un móvil, una pregunta y todos señalan a la vez.", "One phone, one question, everyone points at once.", "一部手机、一道题，所有人同时指。"],
  lead: ["¿Quién es más probable que…", "Who's most likely to…", "谁最有可能……"],
  leadPareja: ["¿Quién de los dos es más probable que…", "Which of you two is more likely to…", "你们俩谁更有可能……"],
  point: ["3, 2, 1… ¡Señalad!", "3, 2, 1… Point!", "3、2、1… 指！"],
  go: ["¡SEÑALAD!", "POINT!", "指！"],
  after: ["El más señalado tiene 30 segundos para defenderse.", "Whoever got the most fingers has 30 seconds to defend themselves.", "被指最多的人有30秒为自己辩护。"],
  ageQ: ["El modo picante es solo para mayores de 18 años. ¿Todos en la mesa sois adultos?", "Spicy mode is for adults only. Is everyone at the table 18 or over?", "刺激模式仅限成年人。桌上所有人都满18岁了吗？"],
  ageYes: ["Sí, todos +18", "Yes, all 18+", "是，都满18岁"],
  ageNo: ["No", "No", "不是"],
  // Juego 2
  g2: ["El Impostor", "The Impostor", "谁是卧底"],
  g2d: ["Pasad el móvil. Todos saben la palabra menos uno.", "Pass the phone. Everyone knows the word but one.", "轮流传手机，只有一个人不知道词。"],
  players: ["¿Cuántos jugáis?", "How many players?", "几个人玩？"],
  theme: ["Tema", "Theme", "主题"],
  passTo: ["Pasa el móvil al jugador", "Pass the phone to player", "把手机交给玩家"],
  reveal: ["Mantén pulsado para ver tu palabra", "Hold to see your word", "按住查看你的词"],
  yourWord: ["Tu palabra", "Your word", "你的词"],
  youImp: ["Eres el IMPOSTOR", "You're the IMPOSTOR", "你是卧底"],
  impHint: ["Disimula. El tema es:", "Blend in. The theme is:", "别露馅。主题是："],
  hidePass: ["Ya lo he visto · pasar", "Got it · pass", "看好了 · 传下去"],
  describe: ["Cada uno dice UNA palabra sobre la suya. Empieza el jugador", "Each player says ONE word about theirs. Player to start:", "每人用一个词描述自己的词。先说的是玩家"],
  describe2: ["Después, contad hasta tres y señalad al impostor.", "Then count to three and point at the impostor.", "说完后数到三，一起指出卧底。"],
  showImp: ["Desvelar al impostor", "Reveal the impostor", "揭晓卧底"],
  impWas: ["El impostor era el jugador", "The impostor was player", "卧底是玩家"],
  wordWas: ["La palabra era", "The word was", "词是"],
  // Juego 3
  g3: ["¿Verdad o mito?", "Fact or myth?", "是真是假？"],
  g3d: ["Curiosidades del sushi y de Japón. Pulgar arriba o abajo.", "Sushi and Japan trivia. Thumbs up or down.", "寿司和日本冷知识，拇指朝上还是朝下。"],
  vote: ["3, 2, 1… ¡Pulgar arriba si es verdad!", "3, 2, 1… Thumbs up if it's true!", "3、2、1… 觉得是真的就竖拇指！"],
  truth: ["VERDAD", "FACT", "真的"],
  myth: ["MITO", "MYTH", "假的"],
  // Juego 4
  g4: ["¿Quién paga la ronda?", "Who pays this round?", "谁请这一轮？"],
  g4d: ["Todos un dedo en la pantalla. Sale uno.", "Everyone puts a finger down. One gets picked.", "每人按一根手指，随机选一个。"],
  rHint: ["Todos poned un dedo en la pantalla y no lo levantéis.", "Everyone put one finger on the screen and keep it there.", "每人把一根手指放在屏幕上，不要松开。"],
  rWait: ["Mantened los dedos…", "Hold still…", "别动……"],
  rMore: ["Hace falta al menos 2 dedos", "Needs at least 2 fingers", "至少需要2根手指"],
  rWin: ["¡Te toca a ti!", "You're up!", "就是你了！"],
  rSub: ["Agua, refresco o lo que queráis: invita el elegido.", "Water, soda or anything you like: this one's on you.", "水、汽水或别的饮料都行：这一轮你请。"],
  rNoTouch: ["Este juego necesita una pantalla táctil.", "This game needs a touch screen.", "这个游戏需要触摸屏。"],
  // Club
  clubT: ["Únete al Club KARUMA", "Join Club KARUMA", "加入 KARUMA 会员"],
  clubP: ["Gratis y en 20 segundos. No hace falta para jugar.", "Free, takes 20 seconds. Not needed to play.", "免费，20秒完成。不加入也能玩游戏。"],
  clubBtn: ["Hacerme socio", "Become a member", "成为会员"],
  fName: ["Nombre", "Name", "名字"],
  fPhone: ["Móvil (WhatsApp)", "Mobile (WhatsApp)", "手机号（WhatsApp）"],
  fEmail: ["Email (opcional)", "Email (optional)", "邮箱（选填）"],
  fBday: ["Cumpleaños (opcional)", "Birthday (optional)", "生日（选填）"],
  fDay: ["Día", "Day", "日"],
  fMonth: ["Mes", "Month", "月"],
  fPriv: ["He leído la información de privacidad y acepto que Karuma guarde mis datos para gestionar mi cuenta de socio.", "I have read the privacy information and agree that Karuma stores my data to manage my membership.", "我已阅读隐私说明，同意 Karuma 保存我的资料用于管理会员账户。"],
  fAge: ["Tengo 14 años o más.", "I am 14 or older.", "我已年满14岁。"],
  fMkt: ["Quiero recibir ofertas y novedades por WhatsApp o email (puedes darte de baja cuando quieras).", "Send me offers and news by WhatsApp or email (unsubscribe any time).", "我愿意通过 WhatsApp 或邮件接收优惠和新闻（随时可以退订）。"],
  fSend: ["Unirme al club", "Join the club", "加入会员"],
  fSending: ["Enviando…", "Sending…", "提交中……"],
  fLater: ["Ahora no", "Not now", "以后再说"],
  privT: ["Información de privacidad", "Privacy information", "隐私说明"],
  privBody: [
    "Responsable: {resp}. Finalidad: gestionar tu cuenta de socio y, solo si lo marcas, enviarte comunicaciones comerciales. Base legal: tu consentimiento. No cedemos tus datos a terceros salvo obligación legal; los guardamos mientras seas socio. Puedes acceder, rectificar, suprimir u oponerte escribiendo a {email}, y reclamar ante la Agencia Española de Protección de Datos (aepd.es).",
    "Controller: {resp}. Purpose: managing your membership and, only if you tick it, sending you marketing. Legal basis: your consent. We don't share your data with third parties unless required by law; we keep it while you are a member. You can access, correct, delete or object by writing to {email}, and complain to the Spanish Data Protection Agency (aepd.es).",
    "数据控制方：{resp}。用途：管理你的会员账户；只有你勾选时，才会给你发送营销信息。法律依据：你的同意。除法律要求外，我们不会把你的资料提供给第三方；资料在你保持会员身份期间保存。你可以写信到 {email} 查阅、更正、删除或反对处理你的资料，也可以向西班牙数据保护局（aepd.es）投诉。",
  ],
  okT: ["¡Bienvenido al club!", "Welcome to the club!", "欢迎加入！"],
  okP: ["Ya eres socio de Club KARUMA. Enséñaselo al camarero si quieres.", "You're now a Club KARUMA member. Feel free to show this to your server.", "你已经是 KARUMA 会员了，可以把这个页面给服务员看。"],
  okAgain: ["Ya estabas en el club: hemos actualizado tus datos.", "You were already a member: we've updated your details.", "你之前已经是会员，资料已更新。"],
  back: ["Volver a los juegos", "Back to games", "返回游戏"],
};

export const ERRORES: Record<string, Tri> = {
  nombre: ["Escribe tu nombre.", "Please enter your name.", "请填写名字。"],
  telefono: ["Revisa el móvil: 9 cifras, o con prefijo internacional (+33…).", "Check the mobile number: 9 digits, or with country code (+44…).", "请检查手机号：西班牙号码9位，外国号码加国际区号（如 +86…）。"],
  email: ["Revisa el email.", "Please check the email.", "请检查邮箱。"],
  cumple: ["Elige día y mes, o deja los dos vacíos.", "Pick day and month, or leave both empty.", "请同时选日和月，或者都不填。"],
  privacidad: ["Tienes que aceptar la información de privacidad.", "You need to accept the privacy information.", "需要先同意隐私说明。"],
  edad: ["Para unirte tienes que tener 14 años o más.", "You must be 14 or older to join.", "需年满14岁才能加入。"],
  demasiados: ["Demasiados intentos. Prueba en unos minutos.", "Too many attempts. Try again in a few minutes.", "尝试次数太多，请几分钟后再试。"],
  red: ["No se ha podido enviar. Revisa la conexión e inténtalo otra vez.", "Couldn't send. Check your connection and try again.", "提交失败，请检查网络后重试。"],
};

export const CONOCIDO: { id: string; t: Tri }[] = [
  { id: "tiktok", t: ["TikTok", "TikTok", "TikTok"] },
  { id: "instagram", t: ["Instagram", "Instagram", "Instagram"] },
  { id: "google_maps", t: ["Google Maps", "Google Maps", "谷歌地图"] },
  { id: "google_search", t: ["Buscando en Google", "Google search", "谷歌搜索"] },
  { id: "amigos", t: ["Amigos o familia", "Friends or family", "朋友或家人推荐"] },
  { id: "pasando", t: ["Pasando por delante", "Walking past", "路过看到"] },
  { id: "otros", t: ["Otros", "Other", "其他"] },
];

export const MESES: Tri[] = [
  ["enero", "January", "1月"], ["febrero", "February", "2月"], ["marzo", "March", "3月"], ["abril", "April", "4月"],
  ["mayo", "May", "5月"], ["junio", "June", "6月"], ["julio", "July", "7月"], ["agosto", "August", "8月"],
  ["septiembre", "September", "9月"], ["octubre", "October", "10月"], ["noviembre", "November", "11月"], ["diciembre", "December", "12月"],
];

// ── ¿Quién es más probable? ─────────────────────────────────────────────────
export type ModoProbable = "valencia" | "amigos" | "familia" | "pareja" | "picante";
export const MODOS: Record<ModoProbable, { nombre: Tri; desc: Tri; color: string }> = {
  valencia: { nombre: ["Valencia Edition", "Valencia Edition", "瓦伦西亚特别版"], desc: ["Fallas, paella y Malvarrosa", "Fallas, paella and the beach", "法雅节、海鲜饭和海滩"], color: "#d98a3d" },
  amigos: { nombre: ["Amigos", "Friends", "朋友"], desc: ["Para cenas con la pandilla", "For dinners with the crew", "适合朋友聚餐"], color: "#f1b941" },
  familia: { nombre: ["Familia", "Family", "家庭"], desc: ["Apto para todos", "Fine for everyone", "适合所有人"], color: "#8fd18f" },
  pareja: { nombre: ["Pareja", "Couple", "情侣"], desc: ["Quién de los dos…", "Which of the two of you…", "你们俩谁更……"], color: "#ff9aa8" },
  picante: { nombre: ["Picante +18", "Spicy 18+", "刺激 18+"], desc: ["Para cuando hay confianza", "For close friends", "适合很熟的朋友"], color: "#e0352b" },
};

export const PREGUNTAS: Record<ModoProbable, Tri[]> = {
  valencia: [
    ["gastarse todo el sueldo en Fallas?", "spend their whole salary during Fallas?", "在法雅节把一个月工资全花光？"],
    ["decir «estoy llegando» estando todavía en la ducha?", "say \"I'm almost there\" while still in the shower?", "人还在洗澡，就说“我快到了”？"],
    ["discutir una hora sobre qué lleva una paella valenciana de verdad?", "argue for an hour about what goes in a real paella valenciana?", "为正宗瓦伦西亚海鲜饭该放什么争论一小时？"],
    ["llegar a la mascletà cuando ya ha terminado?", "arrive at the mascletà after it's over?", "赶到鞭炮表演时已经结束了？"],
    ["pedir horchata con fartons en pleno enero?", "order horchata with fartons in the middle of January?", "大冬天点油莎豆饮料配甜面包？"],
    ["perderse por el barrio del Carmen?", "get lost in the Carmen neighbourhood?", "在卡门老城区迷路？"],
    ["dormirse en la Malvarrosa y volver rojo como una gamba?", "fall asleep at Malvarrosa and come back red as a prawn?", "在马尔瓦罗萨海滩睡着，晒成一只红虾？"],
    ["echarle chorizo a la paella sin miedo?", "put chorizo in a paella without fear?", "毫不犹豫地往海鲜饭里放西班牙香肠？"],
    ["saberse todos los cánticos de Mestalla?", "know every chant at Mestalla?", "会唱梅斯塔利亚球场的所有助威歌？"],
    ["apuntarse a una falla solo por la fiesta?", "join a falla just for the parties?", "只为了派对加入法雅协会？"],
    ["decir «una más y nos vamos» a las tres de la mañana?", "say \"one more and we leave\" at three in the morning?", "凌晨三点还说“再喝一杯就走”？"],
    ["empezar un tardeo el domingo y acabar a las dos de la mañana?", "start a Sunday tardeo and finish at 2 a.m.?", "周日下午开始喝，一直喝到凌晨两点？"],
    ["comer buñuelos de calabaza hasta no poder más?", "eat pumpkin buñuelos until they can't move?", "吃南瓜油炸圈吃到撑？"],
    ["decir «che» sin ser de Valencia?", "say \"che\" without being from Valencia?", "不是瓦伦西亚人却满嘴“che”？"],
    ["decir que está lleno y todavía tener sitio para el brownie?", "say they're full and still find room for the brownie?", "说吃饱了，却还有地方装布朗尼？"],
  ],
  amigos: [
    ["decir que está lleno y pedir diez platos más?", "say they're full and then order ten more plates?", "说自己吃饱了，又再点十盘？"],
    ["arruinar al dueño de un bufé libre?", "bankrupt the owner of an all-you-can-eat?", "把自助餐老板吃到破产？"],
    ["hacerse rico de la noche a la mañana?", "get rich overnight?", "一夜暴富？"],
    ["llegar tarde a su propia boda?", "be late to their own wedding?", "在自己的婚礼上迟到？"],
    ["mandar un audio de diez minutos?", "send a ten-minute voice note?", "发一条十分钟的语音？"],
    ["hacerse viral en TikTok sin querer?", "go viral on TikTok by accident?", "不小心在 TikTok 上爆红？"],
    ["perderse en su propia ciudad?", "get lost in their own city?", "在自己住的城市迷路？"],
    ["acabar viviendo en Japón?", "end up living in Japan?", "最后搬去日本生活？"],
    ["olvidar el cumpleaños de su mejor amigo?", "forget their best friend's birthday?", "忘记最好朋友的生日？"],
    ["discutir con el árbitro en un partido de amigos?", "argue with the referee at a friendly match?", "在朋友间的友谊赛里跟裁判吵架？"],
    ["comerse el último trozo sin preguntar?", "eat the last piece without asking?", "不问一声就吃掉最后一块？"],
    ["grabar todo un concierto y no ver nada?", "film an entire concert and see nothing?", "去看演唱会全程只顾着录像？"],
    ["apuntarse al gimnasio en enero y dejarlo en febrero?", "join the gym in January and quit by February?", "一月办健身卡，二月就再也不去？"],
    ["contestar un mensaje tres días después?", "reply to a message three days later?", "三天后才回消息？"],
    ["montar un negocio absurdo y que funcione?", "start an absurd business that actually works?", "做一门很离谱的生意，结果还赚钱了？"],
    ["llorar viendo una peli de dibujos?", "cry at an animated film?", "看动画片看到哭？"],
    ["dormirse en una fiesta?", "fall asleep at a party?", "在派对上睡着？"],
    ["pedir algo picante y arrepentirse?", "order something spicy and regret it?", "点了辣的又后悔？"],
    ["conocer a alguien famoso y no reconocerlo?", "meet someone famous and not recognise them?", "见到名人却没认出来？"],
    ["ganar un concurso de comer sushi?", "win a sushi-eating contest?", "赢得吃寿司比赛？"],
    ["apuntarse a todos los planes y luego cancelar?", "say yes to every plan and then cancel?", "什么局都答应，最后又放鸽子？"],
    ["acabar cantando en un karaoke esta noche?", "end up singing karaoke tonight?", "今晚最后去唱 K？"],
  ],
  familia: [
    ["quedarse dormido viendo la tele?", "fall asleep watching TV?", "看电视看到睡着？"],
    ["perder las llaves esta semana?", "lose their keys this week?", "这周弄丢钥匙？"],
    ["comerse todos los postres?", "eat all the desserts?", "把甜品全吃光？"],
    ["cantar en la ducha a todo volumen?", "sing in the shower at full volume?", "在浴室里大声唱歌？"],
    ["ser el primero en levantarse el domingo?", "be the first one up on Sunday?", "周日第一个起床？"],
    ["adoptar un perro sin avisar?", "adopt a dog without telling anyone?", "不打招呼就领养一只狗？"],
    ["contar el mismo chiste dos veces?", "tell the same joke twice?", "把同一个笑话讲两遍？"],
    ["ganar a todos a un juego de mesa?", "beat everyone at a board game?", "在桌游上赢所有人？"],
    ["probar la comida más rara del menú?", "try the weirdest thing on the menu?", "尝试菜单上最奇怪的菜？"],
    ["perderse en un centro comercial?", "get lost in a shopping centre?", "在商场里迷路？"],
    ["ser famoso algún día?", "be famous one day?", "有一天出名？"],
    ["usar los palillos mejor que nadie en esta mesa?", "use chopsticks better than anyone at this table?", "用筷子比在座所有人都熟练？"],
  ],
  pareja: [
    ["ponerse celoso primero?", "get jealous first?", "先吃醋？"],
    ["pedir perdón primero tras una discusión?", "apologise first after an argument?", "吵架后先道歉？"],
    ["gastarse más en caprichos?", "spend more on treats?", "在小东西上花更多钱？"],
    ["olvidar un aniversario?", "forget an anniversary?", "忘记纪念日？"],
    ["robar comida del plato del otro?", "steal food from the other's plate?", "偷吃对方盘子里的东西？"],
    ["tardar más en arreglarse?", "take longer to get ready?", "出门前准备得更久？"],
    ["planear el próximo viaje?", "plan the next trip?", "计划下一次旅行？"],
    ["llorar con una película?", "cry at a film?", "看电影看哭？"],
    ["decir 'te quiero' primero?", "say 'I love you' first?", "先说'我爱你'？"],
    ["perderse aunque use el GPS?", "get lost even with GPS?", "开着导航还迷路？"],
    ["elegir dónde cenamos?", "pick where we eat?", "决定去哪吃饭？"],
    ["quedarse con la última pieza de sushi?", "take the last piece of sushi?", "吃掉最后一块寿司？"],
  ],
  picante: [
    ["escribir a su ex esta noche?", "text their ex tonight?", "今晚给前任发消息？"],
    ["volver con su ex?", "get back with their ex?", "和前任复合？"],
    ["tener un crush secreto en esta mesa?", "have a secret crush at this table?", "偷偷喜欢在座的某个人？"],
    ["llamar a su ex después de unas copas?", "call their ex after a few drinks?", "喝了几杯后给前任打电话？"],
    ["tener una cita de Tinder hoy mismo?", "have a Tinder date today?", "今天就去见 Tinder 约会对象？"],
    ["mentir sobre su edad en una app de citas?", "lie about their age on a dating app?", "在交友软件上谎报年龄？"],
    ["casarse en Las Vegas?", "get married in Las Vegas?", "在拉斯维加斯闪婚？"],
    ["tener la peor anécdota de una primera cita?", "have the worst first-date story?", "有最糟糕的第一次约会经历？"],
    ["enamorarse en un viaje?", "fall in love on a trip?", "在旅行中坠入爱河？"],
    ["stalkear a alguien en Instagram esta semana?", "stalk someone on Instagram this week?", "这周偷看了某人的 Instagram？"],
    ["tener más secretos en el móvil?", "have the most secrets on their phone?", "手机里秘密最多？"],
    ["ligar en una boda?", "pull at a wedding?", "在婚礼上跟人看对眼？"],
  ],
};

// ── El Impostor ─────────────────────────────────────────────────────────────
export const TEMAS_IMPOSTOR: Record<string, { nombre: Tri; palabras: Tri[] }> = {
  comida: {
    nombre: ["Comida", "Food", "美食"],
    palabras: [
      ["Paella", "Paella", "西班牙海鲜饭"], ["Ramen", "Ramen", "拉面"], ["Croqueta", "Croquette", "可乐饼"], ["Churros", "Churros", "吉事果"],
      ["Tortilla de patatas", "Spanish omelette", "土豆饼"], ["Pizza", "Pizza", "披萨"], ["Hamburguesa", "Burger", "汉堡"], ["Gyoza", "Gyoza", "饺子"],
      ["Helado", "Ice cream", "冰淇淋"], ["Horchata", "Horchata", "西班牙油莎豆饮料"], ["Mochi", "Mochi", "麻薯"], ["Tempura", "Tempura", "天妇罗"],
    ],
  },
  espana: {
    nombre: ["España", "Spain", "西班牙"],
    palabras: [
      ["Fallas", "Fallas", "法雅节"], ["Siesta", "Siesta", "午睡"], ["Flamenco", "Flamenco", "弗拉门戈"], ["Tomatina", "Tomatina", "番茄节"],
      ["Playa de la Malvarrosa", "Malvarrosa beach", "马尔瓦罗萨海滩"], ["Mercado Central", "Central Market", "中央市场"], ["Camino de Santiago", "Camino de Santiago", "圣地亚哥朝圣之路"], ["Sagrada Familia", "Sagrada Familia", "圣家堂"],
      ["Lotería de Navidad", "Christmas lottery", "圣诞彩票"], ["Tapas", "Tapas", "小吃"], ["Ciudad de las Artes", "City of Arts and Sciences", "艺术科学城"], ["Mascletà", "Mascletà", "鞭炮表演"],
    ],
  },
  deporte: {
    nombre: ["Deporte", "Sport", "体育"],
    palabras: [
      ["Penalti", "Penalty", "点球"], ["Mundial", "World Cup", "世界杯"], ["Pádel", "Padel", "板网球"], ["Gimnasio", "Gym", "健身房"],
      ["Maratón", "Marathon", "马拉松"], ["Surf", "Surfing", "冲浪"], ["Árbitro", "Referee", "裁判"], ["Tenis", "Tennis", "网球"],
      ["Bicicleta", "Bicycle", "自行车"], ["Natación", "Swimming", "游泳"], ["Esquí", "Skiing", "滑雪"], ["Baloncesto", "Basketball", "篮球"],
    ],
  },
  cosas: {
    nombre: ["Cosas de todos los días", "Everyday stuff", "日常用品"],
    palabras: [
      ["Paraguas", "Umbrella", "雨伞"], ["Cargador", "Charger", "充电器"], ["Despertador", "Alarm clock", "闹钟"], ["Mochila", "Backpack", "背包"],
      ["Gafas de sol", "Sunglasses", "墨镜"], ["Cepillo de dientes", "Toothbrush", "牙刷"], ["Llaves", "Keys", "钥匙"], ["Ascensor", "Lift", "电梯"],
      ["Sofá", "Sofa", "沙发"], ["Mando de la tele", "TV remote", "电视遥控器"], ["Espejo", "Mirror", "镜子"], ["Almohada", "Pillow", "枕头"],
    ],
  },
};

// ── ¿Verdad o mito? ─────────────────────────────────────────────────────────
export const TRIVIA: { frase: Tri; verdad: boolean; porque: Tri }[] = [
  {
    frase: ["«Sushi» significa «pescado crudo».", "\"Sushi\" means \"raw fish\".", "“寿司”的意思是“生鱼”。"],
    verdad: false,
    porque: ["El sushi es el arroz con vinagre. El pescado crudo en láminas es el sashimi.", "Sushi is the vinegared rice. Sliced raw fish on its own is sashimi.", "寿司指的是醋饭，单独切片的生鱼叫刺身。"],
  },
  {
    frase: ["Fuera de Japón, casi todo el wasabi es rábano picante teñido de verde.", "Outside Japan, most wasabi is horseradish dyed green.", "在日本以外，大部分芥末其实是染成绿色的辣根。"],
    verdad: true,
    porque: ["El wasabi auténtico es una raíz cara y difícil de cultivar, así que se suele imitar.", "Real wasabi is an expensive root that's hard to grow, so it's usually imitated.", "真正的山葵根价格高、难种植，所以通常用替代品。"],
  },
  {
    frase: ["El sushi nació como una forma de conservar el pescado.", "Sushi started as a way to preserve fish.", "寿司最初是一种保存鱼的方法。"],
    verdad: true,
    porque: ["El sushi más antiguo fermentaba el pescado con arroz durante meses; el arroz no se comía.", "The earliest sushi fermented fish in rice for months; the rice was thrown away.", "最早的寿司是把鱼和米一起发酵几个月，米是不吃的。"],
  },
  {
    frase: ["El California roll se inventó en Japón.", "The California roll was invented in Japan.", "加州卷是在日本发明的。"],
    verdad: false,
    porque: ["Nació en Norteamérica, pensado para quien no se atrevía con el pescado crudo.", "It was born in North America, for people wary of raw fish.", "它诞生在北美，是为不敢吃生鱼的人设计的。"],
  },
  {
    frase: ["El salmón crudo se lleva siglos comiendo en el sushi japonés.", "Raw salmon has been used in Japanese sushi for centuries.", "日本人吃生三文鱼寿司已经有几百年了。"],
    verdad: false,
    porque: ["Se popularizó en Japón hace unas décadas, en gran parte gracias a la promoción del salmón noruego.", "It only caught on in Japan a few decades ago, largely thanks to promotion of Norwegian salmon.", "生三文鱼寿司在日本流行起来只有几十年，很大程度上要归功于挪威三文鱼的推广。"],
  },
  {
    frase: ["Al mojar un nigiri en soja, lo ideal es mojar el pescado y no el arroz.", "When dipping nigiri in soy sauce, dip the fish, not the rice.", "握寿司蘸酱油时，最好蘸鱼那一面，而不是饭。"],
    verdad: true,
    porque: ["El arroz absorbe demasiada salsa y la pieza se deshace.", "The rice soaks up too much sauce and the piece falls apart.", "米饭会吸太多酱油，寿司容易散。"],
  },
  {
    frase: ["Comer nigiri con las manos es de mala educación.", "Eating nigiri with your hands is rude.", "用手吃握寿司是不礼貌的。"],
    verdad: false,
    porque: ["En Japón se puede comer con las manos o con palillos; las dos formas son correctas.", "In Japan you can eat it by hand or with chopsticks; both are fine.", "在日本用手或用筷子吃都可以。"],
  },
  {
    frase: ["Clavar los palillos de pie en el arroz se considera de mala educación en Japón.", "Sticking chopsticks upright in rice is considered rude in Japan.", "在日本，把筷子竖插在米饭里被认为不礼貌。"],
    verdad: true,
    porque: ["Recuerda a un ritual de los funerales.", "It's reminiscent of a funeral ritual.", "这会让人联想到葬礼的仪式。"],
  },
  {
    frase: ["La tempura llegó a Japón gracias a los portugueses.", "Tempura came to Japan thanks to the Portuguese.", "天妇罗是葡萄牙人带到日本的。"],
    verdad: true,
    porque: ["Misioneros y comerciantes portugueses llevaron los rebozados fritos en el siglo XVI.", "Portuguese missionaries and traders brought battered frying in the 16th century.", "16世纪葡萄牙的传教士和商人带去了挂糊油炸的做法。"],
  },
  {
    frase: ["El té matcha y el té verde normal vienen de plantas distintas.", "Matcha and regular green tea come from different plants.", "抹茶和普通绿茶来自不同的植物。"],
    verdad: false,
    porque: ["Es la misma planta del té. El matcha se cultiva a la sombra y se muele en polvo.", "Same tea plant. Matcha is shade-grown and ground into powder.", "是同一种茶树。抹茶是遮光种植后磨成粉的。"],
  },
  {
    frase: ["La palabra «umami» viene del japonés.", "The word \"umami\" comes from Japanese.", "“鲜味（umami）”这个词来自日语。"],
    verdad: true,
    porque: ["La puso un químico japonés a principios del siglo XX al estudiar el caldo de alga kombu.", "A Japanese chemist coined it in the early 1900s while studying kombu broth.", "20世纪初一位日本化学家研究昆布高汤时命名的。"],
  },
  {
    frase: ["«Wagyu» significa literalmente «vaca japonesa».", "\"Wagyu\" literally means \"Japanese cow\".", "“和牛”字面意思就是“日本牛”。"],
    verdad: true,
    porque: ["«Wa» quiere decir japonés y «gyu», ganado vacuno.", "\"Wa\" means Japanese and \"gyu\" means cattle.", "“和”指日本，“牛”就是牛。"],
  },
  {
    frase: ["En Japón es costumbre dejar propina en los restaurantes.", "Tipping in restaurants is customary in Japan.", "在日本，餐厅里给小费是惯例。"],
    verdad: false,
    porque: ["Normalmente no se deja; a veces incluso se devuelve.", "It's usually not done; sometimes the money is even handed back.", "通常不给，有时店员甚至会把钱退回来。"],
  },
  {
    frase: ["El edamame es soja verde, recogida antes de madurar.", "Edamame is green soybeans picked before they ripen.", "毛豆就是还没成熟的绿色大豆。"],
    verdad: true,
    porque: ["Son las mismas vainas de soja, cosechadas tiernas.", "They're the same soybean pods, harvested young.", "就是同一种大豆，只是嫩的时候收。"],
  },
  {
    frase: ["El jengibre encurtido se come encima de cada pieza de sushi.", "Pickled ginger is meant to be eaten on top of each sushi piece.", "腌姜应该放在每块寿司上一起吃。"],
    verdad: false,
    porque: ["Se toma entre pieza y pieza, para limpiar el paladar.", "It's eaten between pieces, to cleanse the palate.", "它是在两块寿司之间吃的，用来清口。"],
  },
  {
    frase: ["El mochi se hace con arroz glutinoso.", "Mochi is made from glutinous rice.", "麻薯是用糯米做的。"],
    verdad: true,
    porque: ["Se machaca el arroz cocido hasta que queda una masa elástica.", "Cooked rice is pounded into a stretchy dough.", "把蒸好的糯米捶打成有弹性的团。"],
  },
];
