# WhatsApp RPG Bot

A WhatsApp bot built on [Baileys](https://github.com/WhiskeySockets/Baileys) with:

- **A Discord-style RPG game.** Players hunt monsters, gather materials, craft gear, beat dungeon
  bosses to unlock new areas, duel each other and climb the leaderboard.
- **A downloader** for YouTube (video or audio), Instagram reels, TikTok and many other sites.

```
rpg hunt

🐀 A *Field Rat* appeared!
⚔️ *Budi* won in 4 rounds, losing 14 HP.
❤️ ▰▰▰▰▰▰▰▰▰▱ 86/100
✨ +9 XP · 💰 +7 coins
🎁 Loot: 🟩 1x Slime Gel
```

## Setup

You need **Node.js 20 or newer**. It works on a PC, a VPS, or an Android phone with Termux.

```bash
npm install
npm start
```

A QR code appears in the terminal. On the phone that will run the bot, open
**WhatsApp → Linked devices → Link a device** and scan it. The login is saved in the `auth/`
folder, so you only scan once.

**Can't scan the QR code?** For example, if you're running it on the same phone. Set `pairingNumber` in `src/config.js`, or start it like this:

```bash
PHONE_NUMBER=6281234567890 npm start
```

(Use the bot's own number, with country code and digits only.) Then in WhatsApp choose
**Link a device → Link with phone number instead** and type the code shown.

### On a hosting panel (Pterodactyl and similar)

1. Create a server with a **Node.js** egg, using a **Node 20 or newer** Docker image.
2. Get the files onto it, either:
   - in **Startup**, set the Git repo address to this repo and the branch to the one you want, then reinstall, or
   - download the repo as a ZIP from GitHub, upload it in **Files**, and unarchive it so `package.json` sits in the top folder.
3. In **Startup**, set the main file to `src/index.js`. If there's a field for the start command, use `npm start`.
4. In **Files**, edit `src/config.js` and set `pairingNumber: '6281234567890'` (the bot's own number,
   country code, digits only). Panel consoles often show QR codes garbled, and the pairing code avoids that.
5. Press **Start**. The egg installs packages, and the console prints an 8-digit pairing code.
   In WhatsApp: **Linked devices → Link a device → Link with phone number instead**, and type the code.
6. Wait for `✅ Connected`. From then on the bot restarts and reconnects by itself.

> ⚠️ Baileys is not an official WhatsApp product. WhatsApp can ban numbers that behave like
> bots, so use a spare number. The bot only replies to commands and has a built-in spam delay.
>
> 🔒 Never share or commit the `auth/` folder: it gives full access to the WhatsApp account.

## How to play

Start any message with `rpg ` or `!`, for example `rpg hunt` or `!hunt`. Any command creates your hero.

| Command | What it does |
|---|---|
| `profile [@user]` | Level, HP, XP, gear and stats |
| `inventory` | Your items |
| `cooldowns` | What is ready to use |
| `hunt` | Fight a monster in your area (1 min cooldown) |
| `adventure` | Fight an elite monster for 4× rewards. Risky! (1 hour) |
| `heal` | Drink a potion to restore all HP |
| `dungeon` | Fight the area boss. Win to unlock the next area |
| `chop` / `fish` / `mine` | Gather wood, fish or ore (5 min, shared). Rare finds possible |
| `daily` / `weekly` | Free rewards |
| `shop`, `buy <item> [n]`, `sell <item> [n\|all]` | Trade with the shop |
| `recipes`, `craft <item>`, `equip <item>` | Make and wear better weapons and armor |
| `areas`, `area <n>` | See and travel between unlocked areas |
| `duel @user` | Friendly fight against another player (10 min) |
| `give @user <coins>` | Send coins |
| `top` | Leaderboard |
| `name <new name>` | Rename your hero |
| `help` | List of commands |

## Downloads

| Command | What it does |
|---|---|
| `yt <link>` | YouTube video (up to 720p) |
| `ytmp3 <link>` | YouTube audio as MP3 |
| `play <song name>` | Searches YouTube and sends the top result as audio |
| `ig <link>` | Instagram reel or video post |
| `tt <link>` | TikTok video |
| `dl <link>` | Any other site [yt-dlp supports](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md) |

Downloads use [yt-dlp](https://github.com/yt-dlp/yt-dlp). The bot downloads it into `bin/` on first start
and keeps it updated, so there is nothing to install by hand. `npm install` also fetches ffmpeg,
which gives better video quality and MP3 audio. Without ffmpeg, videos are lower quality and audio is sent as M4A.

Limits are in the `downloads` section of `src/config.js`: biggest file (100 MB), when to send a
video as a document instead (over 64 MB), longest song for `play` (20 min), and how many downloads
run at once (2). Each person can run one download at a time.

**"YouTube is blocking this server" / "The site wants a login".** YouTube often blocks VPS and
hosting servers, and Instagram rate-limits logged-out downloads. The fix is a cookies file:

1. Install a browser extension that exports cookies in **Netscape / cookies.txt** format
   (for example "Get cookies.txt LOCALLY").
2. Log in to YouTube and/or Instagram in that browser. A spare account is best.
3. Export the cookies and save the file as `cookies.txt` in the bot's main folder (next to `package.json`).
4. Restart the bot.

Keep `cookies.txt` private: it logs in as that account. It is already in `.gitignore`.

Only download content you have the right to use. To turn downloads off, set `downloads.enabled: false`.

## Game details

**Progression:** 5 areas (Greenmeadow → Whispering Woods → Ashen Caves → Frostpeak → Shadow Citadel).
Each boss needs a minimum level (5, 10, 15, 20, 25) and is very hard without that area's crafted gear.
Monsters drop the materials for the next gear tier. Beat the final boss to earn the 🏆 Champion title.

**Dying** in a hunt or adventure costs your XP toward the next level and 10% of your coins.
HP slowly regenerates over time (2% per minute).

## Customising

- **`src/config.js`**: command prefixes, pairing number, download limits, the save file location,
  which chats the bot answers in, and whether the bot's own number can play.
- **`src/game/data.js`**: all monsters, bosses, areas, items, prices, recipes and cooldowns.
  Change numbers or add new ones here. No other code changes needed.
- **`src/game/engine.js`**: the commands themselves. Each one is a `def([...names], (ctx) => reply)` block.

Player saves are in `data/players.json`.

## Testing without WhatsApp

```bash
npm run play                 # use the bot in your terminal (downloads go to downloads/)
npm run play -- --as alice   # play as a second player (mention with @alice)
npm test                     # run the tests, including a balance check that every boss is beatable
```

## Project layout

```
src/
  index.js        WhatsApp connection (Baileys): login, reading messages, sending replies
  bot.js          Sends each command to the game or the downloader
  cli.js          Terminal version for testing
  config.js       Settings
  features/
    downloader.js yt-dlp setup and downloading
    media.js      Download commands (yt, ytmp3, play, ig, tt, dl)
  game/
    engine.js     All commands
    data.js       Game content
    player.js     Levels, HP, inventory
    combat.js     Fight simulation
    format.js     Text helpers
    storage.js    Saving players to JSON
test/             Tests
```
