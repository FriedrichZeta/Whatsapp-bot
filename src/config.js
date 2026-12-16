// Edit these to change how the bot behaves.
export const config = {
  // Messages must start with one of these to be treated as a game command.
  // Example: "rpg hunt" or "!hunt"
  prefixes: ['rpg ', '!'],

  // Where player progress is saved.
  dataFile: process.env.RPG_DATA_FILE || 'data/players.json',

  // Link with an 8-digit pairing code instead of a QR code (best on panels / VPS).
  // Put the bot's WhatsApp number here, with country code, digits only: '6281234567890'.
  // Leave empty to use the QR code instead.
  pairingNumber: process.env.PHONE_NUMBER || '',

  // Where the WhatsApp login session is stored (scan the QR code once).
  authFolder: process.env.RPG_AUTH_FOLDER || 'auth',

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

  // Let the bot's own number play too (messages you send from the bot's phone).
  allowSelf: true,

  // Leave empty to answer everywhere. Otherwise list the chat IDs the bot
  // should answer in, e.g. ['1203630xxxxxxxx@g.us'].
  allowedChats: [],
};
