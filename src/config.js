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

  // Let the bot's own number play too (messages you send from the bot's phone).
  allowSelf: true,

  // Leave empty to answer everywhere. Otherwise list the chat IDs the bot
  // should answer in, e.g. ['1203630xxxxxxxx@g.us'].
  allowedChats: [],
};
