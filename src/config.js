// Edit these to change how the bot behaves.
export const config = {
  // Messages must start with one of these to be treated as a game command.
  // Example: "rpg hunt" or "!hunt"
  prefixes: ['rpg ', '!'],

  // Where player progress is saved.
  dataFile: process.env.RPG_DATA_FILE || 'data/players.json',

  // How to link the bot's WhatsApp: 'code' (8-digit pairing code, the default) or 'qr' (scan a QR code).
  loginMethod: process.env.LOGIN_METHOD || 'code',
  // The bot's WhatsApp number, with country code: '6281234567890'.
  // Leave empty and the bot asks for it in the console the first time.
  pairingNumber: process.env.PHONE_NUMBER || '',

  // Where the WhatsApp login session is stored (you only link once).
  authFolder: process.env.RPG_AUTH_FOLDER || 'auth',

  // ---------- Bot name, owner, limits ----------
  botName: process.env.BOT_NAME || 'WhatsApp Bot',
  // The owner's WhatsApp number(s), with country code: ['6281234567890'].
  // Owners can use the owner commands (!addprem, !ban, !broadcast...) and have no daily limit.
  owners: (process.env.OWNER_NUMBERS || '').split(',').map((n) => n.trim()).filter(Boolean),
  ownerName: process.env.OWNER_NAME || 'Owner',
  // Limits, premium, bans, group settings (welcome, antilink...) are saved here.
  botDataFile: process.env.BOT_DATA_FILE || 'data/bot-db.json',
  limits: {
    // Free uses per person per day for commands marked 🎟️ (downloads, stickers, image tools...).
    // Premium users and owners have no limit.
    daily: 25,
  },
  // Commands in src/plugins/ (group tools, games, tools, fun...). false = turn them all off.
  plugins: { enabled: true },

  // ---------- Downloads (YouTube, Instagram, TikTok...) ----------
  downloads: {
    enabled: true,
    // Biggest file the bot will download, in MB.
    maxMB: 100,
    // Videos bigger than this are sent as a document instead of a playable video.
    maxVideoMB: 64,
    // Longest song !play will fetch, in minutes.
    maxSongMinutes: 20,
    // How many downloads may run at the same time.
    maxConcurrent: 2,
    // Optional cookies file (Netscape cookies.txt format). Needed when YouTube says
    // "Sign in to confirm you're not a bot" or Instagram asks for a login. See README.
    cookiesFile: 'cookies.txt',
    // Leave empty to find/download these automatically.
    ytDlpPath: '',
    ffmpegPath: '',
  },

  // ---------- Stickers ----------
  stickers: {
    enabled: true,
    // Pack name shown on stickers the bot makes. The author is the person who asked,
    // unless they type their own: !sticker Pack | Author
    packName: 'WhatsApp Bot',
    // Animated stickers use at most this many seconds of the video.
    maxSeconds: 8,
  },

  // ---------- Werewolf group game ----------
  werewolf: {
    enabled: true,
    nightSeconds: 60,
    daySeconds: 120,
    minPlayers: 5,
    // RPG coins each winner gets (only players who have an RPG hero). 0 = none.
    rewardCoins: 100,
  },

  // ---------- Tic Tac Toe ----------
  tictactoe: {
    enabled: true,
    // Players can bet RPG coins on games against each other.
    allowBets: true,
    // A player who doesn't move for this long loses. A challenge nobody accepts is cancelled after challengeSeconds.
    turnSeconds: 300,
    challengeSeconds: 120,
  },

  // ---------- AI chat (Claude by Anthropic, or DeepSeek) ----------
  ai: {
    enabled: true,
    // Which AI answers: 'deepseek' or 'claude'.
    // DeepSeek is cheap but can't look at pictures (!ocr, !describe and questions about photos need Claude).
    provider: process.env.AI_PROVIDER || 'deepseek',
    deepseek: {
      // Your DeepSeek API key. Get one at https://platform.deepseek.com → API keys.
      // Easiest: put the key alone in a file called deepseek-key.txt in the bot's main folder
      // (it is git-ignored). Or set the DEEPSEEK_API_KEY environment variable.
      apiKey: process.env.DEEPSEEK_API_KEY || '',
      keyFile: 'deepseek-key.txt',
      // 'deepseek-chat' answers fast. 'deepseek-reasoner' thinks first: smarter, slower, costs more.
      model: 'deepseek-chat',
    },
    // ---- Claude settings (used when provider is 'claude') ----
    // Your Anthropic API key. Get one at https://console.anthropic.com → API keys.
    // Easiest: put the key alone in a file called anthropic-key.txt in the bot's main folder
    // (it is git-ignored). Or set the ANTHROPIC_API_KEY environment variable.
    // Avoid pasting the key here if you share or upload this file anywhere.
    apiKey: process.env.ANTHROPIC_API_KEY || '',
    keyFile: 'anthropic-key.txt',
    // Which Claude model answers. Other options include 'claude-sonnet-5-5' and 'claude-haiku-5-5'.
    model: 'claude-opus-5-5',
    // How hard it thinks before answering: 'low' is quick and fine for chat; 'medium' or 'high' for harder questions.
    effort: 'low',
    // Questions each person may ask per day (protects your API bill). 0 = unlimited.
    dailyLimit: 50,
    // Start a fresh conversation after this many messages, or after this many idle minutes.
    maxMessages: 40,
    idleMinutes: 60,
    // Reply with AI to every normal message in private chats (no ! needed). Each reply costs API credit.
    chatInPrivate: false,
    // In groups, answer when someone @mentions the bot.
    answerMentions: true,
  },

  // Let the bot's own number play too (messages you send from the bot's phone).
  allowSelf: true,

  // Leave empty to answer everywhere. Otherwise list the chat IDs the bot
  // should answer in, e.g. ['1203630xxxxxxxx@g.us'].
  allowedChats: [],
};
