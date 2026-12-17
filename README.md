# WhatsApp RPG Bot

A WhatsApp bot built on [Baileys](https://github.com/WhiskeySockets/Baileys) with:

- **A Discord-style RPG game.** Players hunt monsters, gather materials, craft and enhance gear, beat dungeon
  bosses to unlock 7 areas, pick a class, raise pets, do daily quests, open chests, fight raid bosses
  together, join guilds, trade on a player market, cook, play the lottery, earn achievements, rebirth for
  permanent power, duel each other and climb the leaderboards.
- **A downloader** for YouTube (video or audio), Instagram reels, TikTok and many other sites.
- **A sticker maker**, including WhatsApp's new **stickers with sound** 🔊.
- **AI chat** with DeepSeek or Claude: ask anything (photos too, with Claude), and it remembers the conversation.
- **Werewolf** 🐺, the group party game. Secret roles are sent privately, and the village votes in the group.
- **Tic Tac Toe** ⭕ against a friend (with optional RPG coin bets) or against the bot.
- **200+ more commands** in 12 menus (`!menu`): group admin tools (welcome, antilink, warns, tagall...),
  quiz and party games (tebakkata, family100, hangman...), tools and image filters, voice effects, AI tools
  (translate, read text from photos), fun commands, internet lookups (weather, sholat times, gempa...), more
  download sites, and owner controls (premium, bans, broadcast...). Plus a life-sim side to the RPG: bank, jobs,
  crime and jail, farms, stocks, marriage and houses.
- **Daily limits and premium**, so heavy commands can't be abused.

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

The first time, the bot asks for **its own WhatsApp number** (country code, digits only, like `6281234567890`).
Then it shows an 8-digit pairing code:

```
🔑 Pairing code for +6281234567890:  ABCD-1234
```

On the bot's phone, open **WhatsApp → Linked devices → Link a device → Link with phone number instead**
and type the code. The login is saved in the `auth/` folder, so you only do this once.

To skip the question, put the number in `src/config.js` (`pairingNumber: '6281234567890'`) or start it like
`PHONE_NUMBER=6281234567890 npm start`. Prefer a QR code? Set `loginMethod: 'qr'` in `src/config.js`.

### On a hosting panel (Pterodactyl and similar)

1. Create a server with a **Node.js** egg, using a **Node 20 or newer** Docker image.
2. Get the files onto it, either:
   - in **Startup**, set the Git repo address to this repo and the branch to the one you want, then reinstall, or
   - download the repo as a ZIP from GitHub, upload it in **Files**, and unarchive it so `package.json` sits in the top folder.
3. In **Startup**, set the main file to `src/index.js`. If there's a field for the start command, use `npm start`.
4. Press **Start**. The console asks for the bot's number: type it (like `6281234567890`) and press Enter.
   Or, to skip the question, set `pairingNumber: '6281234567890'` in `src/config.js` first.
5. The console prints an 8-digit pairing code. In WhatsApp: **Linked devices → Link a device →
   Link with phone number instead**, and type the code.
6. Wait for `✅ Connected`. From then on the bot restarts and reconnects by itself.

> ⚠️ Baileys is not an official WhatsApp product. WhatsApp can ban numbers that behave like
> bots, so use a spare number. The bot only replies to commands and has a built-in spam delay.
>
> 🔒 Never share or commit the `auth/` folder: it gives full access to the WhatsApp account.

## Owner, limits and premium

Put **your own number** (not the bot's) in `src/config.js` so the bot knows you're the owner:

```js
owners: ['6281234567890'],
ownerName: 'Budi',
botName: 'My Bot',
```

(or start it with `OWNER_NUMBERS=6281234567890 npm start`). Owners can use the owner menu (`!menu owner`) and
have no limits.

Commands marked 🎟️ in the menu (downloads, stickers, media tools, AI tools, internet lookups) use **1 limit**.
Everyone gets `limits.daily` (25) a day, refilled at midnight UTC. A command that fails or was typed wrong
doesn't use any. Premium users have no limit: give it with `!addprem @user 30` (days) or
`!addprem @user permanent`. Extra limit for one person: `!addlimit @user 10`.

Other owner tools: `!ban` / `!unban`, `!self` (only you can use the bot) / `!public`, `!globaloff <command>`,
`!bc <text>` (broadcast to every group), `!join <link>`, `!leave`, `!listgc`, `!setbotname`, `!setppbot`,
`!backup` (sends the data file to you privately), `!restart`, and `!addcode` for RPG redeem codes.

Bot data (limits, premium, bans, group settings) is saved in `data/bot-db.json`.

## All commands: the menu

Type `!menu` to see the menus, `!menu <name>` for one menu, or `!menu <command>` to learn about one command:

| Menu | What's in it |
| --- | --- |
| `!menu main` | `!owner`, `!ping`, `!limit`, `!daftar name.age`, `!myinfo`, `!afk`, `!report`, `!topuser` |
| `!menu group` | `!kick`, `!add`, `!promote`, `!group open/close`, `!linkgc`, `!tagall`, `!hidetag`, `!warn`, `!welcome on`, `!setwelcome`, `!antilink on`, `!mutebot`, `!disable <command>`, `!poll`, `!topchat`, `!del` |
| `!menu game` | `!tebakkata`, `!asahotak`, `!caklontong`, `!susunkata`, `!tebakbendera`, `!tebakibukota`, `!family100`, `!trivia`, `!math hard`, `!tebakangka`, `!hangman`, `!sambungkata`, `!rps`, `!topgame` + Tic Tac Toe and Werewolf |
| `!menu fun` | `!cekganteng`, `!cekkhodam`, `!ship`, `!jodoh`, `!8ball`, `!siapa`, `!truth`, `!dare`, `!wyr`, `!pantun`, `!joke`, `!gombal`, `!zodiak`, `!pilih` |
| `!menu tools` | `!calc`, `!qr`, `!fancy`, `!password`, `!remind 10m text`, `!resize`, `!blur`, `!grayscale`, `!tovideo`, `!mutevideo` |
| `!menu audio` | reply to a voice note or song: `!bass`, `!nightcore`, `!robot`, `!tupai`, `!slow`, `!8d`, `!earrape`, `!cutaudio`, `!tomp3`, `!tovn` |
| `!menu ai` | `!ai`, `!translate`, `!ocr`, `!describe`, `!summarize`, `!grammar`, `!explain` |
| `!menu sticker` | `!sticker`, `!sa` (sound sticker), `!toimg`, `!take`, `!ttp`, `!attp`, `!brat` |
| `!menu download` | `!yt`, `!play`, `!ig`, `!tt`, `!fb`, `!twitter`, `!soundcloud`, `!pinterest`, `!reddit`, `!spotify`, `!yts` |
| `!menu internet` | `!cuaca`, `!sholat`, `!gempa`, `!wiki`, `!lirik`, `!anime`, `!whatanime`, `!quran`, `!libur`, `!crypto`, `!kurs`, `!shortlink` |
| `!menu rpg` | the RPG (`rpg help` shows its full guide) |
| `!menu owner` | owner controls (see above) |

**Group admins:** the bot must be a group admin for kick/add/promote, opening/closing the group, the invite
link and antilink deletes. `!mutebot on` makes the bot answer admins only; `!disable <command>` turns one
command off in that group.

**Quiz games:** start one, then just type the answer in the chat. `!hint` for a clue (smaller prize),
`!nyerah` to give up. Winners get RPG coins if they have a hero.

The internet commands use free public services (Open-Meteo, Wikipedia, lrclib, BMKG, Aladhan, Jikan,
trace.moe, CoinGecko...), so they need no API keys. Not included on purpose: anything NSFW, fake receipts or
chats, account generators, IP/number tracking, spam tools, link/captcha bypassers, pirated streaming, and
running shell commands from chat.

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
| `daily` / `weekly` | Free rewards. Claim daily every day for a streak bonus |
| `quests` | Today's 3 quests and your progress |
| `open <common\|rare\|epic> [n\|all]` | Open chests |
| `shop`, `buy <item> [n]`, `sell <item> [n\|all]` | Trade with the shop |
| `use <item>` | Use a potion, XP Scroll, Lucky Clover, chest or egg |
| `recipes`, `craft <item>`, `equip <item>` | Make and wear weapons, armor and accessories |
| `cook [food] [n]` | Cook food that heals and gives boosts |
| `market`, `market sell <item> <n> <price>`, `market buy <#>` | Buy from and sell to other players |
| `guild`, `guild create/join <name>`, `guild deposit <coins>` | Guilds with a shared bank and member bonuses |
| `lottery`, `lottery buy <n>` | Daily lottery |
| `enhance weapon` / `enhance armor` | Make your gear stronger, up to +10 |
| `class [name]` | See or choose a class (from level 5) |
| `pets`, `hatch`, `feed [n]`, `pet <n>` | Hatch, feed and pick pets |
| `raid` / `attack` | Call a group raid boss and fight it together (groups only) |
| `achievements`, `title <name>` | Your achievements, and show one as a title |
| `rebirth` | Start over with a permanent bonus (after Champion) |
| `areas`, `area <n>` | See and travel between unlocked areas |
| `duel @user` | Friendly fight against another player (10 min) |
| `give @user <coins>` or `give @user <n> <item>` | Send coins or items |
| `top [coins\|kills\|rebirth]` | Leaderboards |
| `coinflip <bet>`, `slots <bet>` | Casino games for coins |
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

## AI chat

| How | What happens |
|---|---|
| `ai <question>` (or `ask`) | The AI answers, and remembers the conversation |
| `ai <question>` on a photo | Send a photo with that caption, or reply to a photo or sticker, to ask about it (Claude only) |
| Reply to a 🤖 answer | Keeps the conversation going, no command needed |
| @mention the bot in a group | Asks the AI (turn off with `answerMentions`) |
| `aireset` | Forget the conversation and start over |

Each person has their own conversation in each chat. It starts fresh after 40 messages or an hour of silence.

**Setting it up.** The bot can use **DeepSeek** (the default: cheap) or **Claude** (can also look at photos).
Choose with `provider` in the `ai` section of `src/config.js`. Both are paid per use.

*DeepSeek* (`provider: 'deepseek'`):

1. Create an account at [platform.deepseek.com](https://platform.deepseek.com), top up a little balance, and
   create an **API key**.
2. Make a file named `deepseek-key.txt` in the bot's main folder (next to `package.json`) containing only the key.
   On a panel, use **Files → New File**. You can also set the `DEEPSEEK_API_KEY` environment variable instead.
3. Restart the bot. The console says `🤖 AI: DeepSeek (deepseek-chat)` when the key was found.

DeepSeek can't look at pictures, so with DeepSeek, questions about photos, `!ocr` and `!describe` reply that
they need Claude. Everything else (`!ai`, `!translate`, `!summarize`, `!grammar`, `!explain`) works.
`deepseek.model` can be `deepseek-chat` (fast) or `deepseek-reasoner` (thinks first: smarter, slower).

*Claude* (`provider: 'claude'`):

1. Create an account at [console.anthropic.com](https://console.anthropic.com), add credit, and create an **API key**.
2. Make a file named `anthropic-key.txt` in the bot's main folder containing only the key
   (or set the `ANTHROPIC_API_KEY` environment variable).
3. Restart the bot.

Keep keys private: anyone with one can spend your credit. Never paste a key into `src/config.js` if the code is
on a public GitHub. Both key files are already in `.gitignore`, so they never get uploaded.

**Settings** are in the `ai` section of `src/config.js`:

- `provider`: `'deepseek'` or `'claude'` (or the `AI_PROVIDER` environment variable).
- `model`: which Claude answers (Claude only). Default `claude-opus-5-5`. `claude-sonnet-5-5` and `claude-haiku-5-5` are cheaper.
- `effort`: how hard Claude thinks. `low` is quick and fine for chat.
- `dailyLimit`: questions per person per day (default 50). This protects your bill.
- `chatInPrivate`: set to `true` to reply to every message in private chats, no `!ai` needed.
- `answerMentions`: answer when someone @mentions the bot in a group.

If Claude declines a question for safety reasons, Anthropic automatically retries it on a suitable backup
model (the `fallbacks: "default"` setting). If that declines too, the bot says it can't help.

## Stickers

| Command | What it does |
|---|---|
| `sticker` (or `s`) | Send a photo, video or GIF with this as the caption, or reply to one with it |
| `sticker Pack \| Author` | Same, with your own pack name and author |
| `sa` | Sticker with sound 🔊 (see below) |
| `toimg` | Reply to a sticker to get it back as an image |
| `take Pack \| Author` | Reply to a sticker to change its pack name and author |

Videos become animated stickers using the first 8 seconds. The bot lowers the quality if needed
to stay under WhatsApp's size limit.

**Stickers with sound.** WhatsApp stickers can now play a sound of up to 30 seconds. There are three ways to make one:

1. **Reply to a video** with `!sa`. You get an animated sticker that plays the video's own sound.
2. **Send a photo** with the caption `!sa` **while replying to** a voice note or song.
3. **Two steps:** reply to a voice note or song with `!sa` (the bot remembers it for 5 minutes),
   then reply to any photo, video or sticker with `!sa`.

Sounds longer than 30 seconds are cut. People on old WhatsApp versions see the sticker without the sound.

Stickers need ffmpeg. `npm install` provides it on Windows, Mac and Linux, including panels.
On Termux, run `pkg install ffmpeg`. The pack name is set in the `stickers` section of `src/config.js`.

## Werewolf

A social deduction game for groups of 5 to 16 people. Some players are secretly werewolves; everyone else is the village.

| Command | Where | What it does |
|---|---|---|
| `ww new` | group | Open a game (you become the host) |
| `ww join` / `ww leave` | group | Join or leave before it starts |
| `ww start` | group | The host starts the game and everyone gets a secret role privately |
| `ww players` | group | Who is alive, and the current phase |
| `ww stop` | group | The host ends the game |
| `ww rules` | anywhere | How to play |
| `vote <number>` / `vote skip` | group | Day vote |
| `kill <number>` | private chat | 🐺 Werewolves pick a victim |
| `see <number>` | private chat | 🔮 The Seer learns if a player is a werewolf |
| `save <number>` | private chat | 💉 The Doctor protects someone (not the same person two nights running) |

**How a round goes.** 🌙 At night (60s) the werewolves, Seer and Doctor send their moves to the bot in private.
The night ends early once everyone has acted. ☀️ In the morning the bot says who died and what role they had.
The village then talks and votes (120s). Whoever has the most votes is out, and a tie means nobody is out.
The village wins when every werewolf is gone. The werewolves win when they equal or outnumber the rest.

Games with 7 or more players have 2 werewolves, and 11 or more have 3. Werewolves see each other's names and picks.
Winners get 100 RPG coins if they have an RPG hero. Change the timers, minimum players and reward in the
`werewolf` section of `src/config.js`.

**Tip:** ask everyone to send the bot one private message (like `!help`) before the game starts, so the role
messages arrive in their normal chats and not in message requests.

## Tic Tac Toe

| Command | What it does |
|---|---|
| `ttt @friend` | Challenge someone in a group |
| `ttt @friend 100` | Challenge with a bet: each player puts in 100 RPG coins, and the winner takes 200 |
| `ttt accept` / `ttt decline` | Answer a challenge |
| `ttt bot` | Play against the bot (add `easy`, `normal` or `hard`; hard never loses) |
| `ttt` | Show the board |
| `ttt quit` | Give up (the other player wins the bet) |

On your turn, just send the square number (`1` to `9`); no command needed. Who goes first is random.

If a player doesn't move for 5 minutes they lose, and a challenge nobody accepts is cancelled after 2 minutes.
A draw returns the bets. Change the timers, or turn betting off, in the `tictactoe` section of `src/config.js`.
Also called `tictactoe` or `xo`.

## Game details

**Progression:** 7 areas (Greenmeadow → Whispering Woods → Ashen Caves → Frostpeak → Shadow Citadel →
Volcanic Depths → Celestial Spire). Each boss needs a minimum level (5, 10, 15, 20, 25, 30, 35) and is very hard
without that area's crafted gear. Players who were Champion before areas 6 and 7 were added can unlock them now.
Monsters drop the materials for the next gear tier. Beat the final boss to earn the 🏆 Champion title.

**Dying** in a hunt or adventure costs your XP toward the next level and 10% of your coins.
HP slowly regenerates over time (2% per minute).

**Classes** (choose at level 5, free the first time, 2,000 coins to switch):
🛡️ Warrior +20% HP and +15% defense · 🔮 Mage +25% attack · 🗡️ Rogue 20% critical hits for double damage and +15% coins ·
✨ Cleric heals 20% of damage dealt and +10% XP · 🏹 Ranger +10% attack and +30% loot luck.

**Pets** hatch from 🥚 Pet Eggs (found in chests and adventures, or bought for 3,000). There are 10 pets in four
rarities: ⚪ common (Dog, Cat, Rabbit), 🔵 rare (Owl, Turtle, Fox), 🟣 epic (Lion, Unicorn) and 🟡 legendary
(Dragon, Phoenix). Each boosts one thing (attack, defense, HP, XP, coins or loot luck; the Dragon boosts all
three fighting stats). Feed your active pet fish to level it up to 10: each level makes the bonus bigger.
You can own 6 pets; releasing one gives coins.

**Daily quests:** 3 random tasks a day (win fights, work, drink potions, open chests, feed your pet...).
Each one pays coins and XP, and finishing all three gives a 🎁 Rare Chest. New quests every day at midnight UTC.

**Chests:** 📦 Common (shop, hunts, adventures), 🎁 Rare (adventures, quests, weekly reward, 7-day streaks, dungeon
rematches, raids) and 💠 Epic (first boss kill in each area, top raid damage). They hold coins, potions, materials,
ore, gems, buff items and sometimes pet eggs.

**Enhancing** costs coins and ore. Each + adds 10% of the item's power. Success starts at 100% and drops to
37% for +10. A failure only costs the materials, never the item.

**Raids** happen in groups. Anyone level 5+ types `raid` to call a boss (stronger if they've unlocked more areas).
Everyone attacks it with `attack` every 2 minutes, within 20 minutes. Everyone who hits it gets XP, coins and a
🎁 Rare Chest, shared by damage dealt, and the top damage dealer gets a 💠 Epic Chest. Getting knocked out just
means waiting 10 minutes. One raid per group per hour.

**Buff items:** 📜 XP Scroll (double XP for 30 min) and 🍀 Lucky Clover (double loot luck for 30 min).

**Achievements:** 20 to collect, each paying coins and unlocking a title for your profile.

**Rebirth:** after beating the final boss and reaching level 25, `rebirth confirm` resets your level, areas,
items and gear (keeping pets, class, achievements and 10% of your coins) for a permanent +10% attack, defense,
HP, XP and coins. Up to 10 times.

**Accessories** are a third gear slot, crafted from gems: 🧿 Lucky Charm (+25% luck), 💍 Ruby Ring (+8% attack),
📿 Guardian Amulet (+10% defense, +5% HP), 🎯 Hunter's Ring (+8% crit), 🪬 Sage Amulet (+15% XP), 🧛 Vampire Ring
(heal 12% of damage) and ❤️‍🔥 Dragon Heart (+10% attack, defense and HP). See them in `recipes`, wear one with `equip`.

**Cooking:** 🍢 Grilled Fish (heals 50%), 🍲 Fish Stew (+50% XP for 30 min), 🥧 Hearty Pie (full heal, +50% coins
for 30 min) and 🍱 Golden Feast (full heal, double luck and +50% XP for an hour). Eat with `use`.

**Guilds:** level 10+ players found one for 5,000 coins; anyone can join. Members deposit coins into the bank,
and the leader spends them to level the guild up (up to 10). Each level gives every member +2% XP and coins and
makes room for 2 more members. The leader can `guild kick @user` and `guild leader @user`. `guild list` ranks them.

**Player market:** `market sell gem 2 400` lists 2 gems at 400 each. Buyers use `market buy <number>`. The seller is
paid right away, even when offline (the market keeps 5%), and finds a note next time they play. Up to 5 listings
each; unsold items come back after 7 days.

**Lottery:** tickets are 100 coins (up to 100 a day). 90% of ticket money goes into the pot, and one ticket wins
at midnight UTC. The more tickets, the better the odds. With no tickets sold, the pot carries over.

**Hunt events:** about 1 hunt in 10 brings a surprise: buried coins, a lost chest, a healing spring, a trap,
or (rarely) a nest with a pet egg.

**Mailbox:** things that happen while you're away (market sales, lottery wins, guild news) are shown under your
next command.

**Casino:** `coinflip` (double or nothing) and `slots` (up to 20x). Bets are 10 to 50,000 coins. In the long run
the house keeps a little.

**Life:** a `bank` (deposit/withdraw, 1.5% daily interest, safe from robbers and dying), `jobs` (`apply`,
`kerja` every 30 minutes, weekly `gajian`), `rob @user` (fail and you go to `jail`; `bail` to get out early,
`sins` and `topdosa` track crime, the `polisi` job can `arrest` wanted players), `asuransi` against robbers,
loans (`pinjam`/`bayar`), a `kebun` farm (`tanam`, `panen`), a `ternak` ranch (`collect`), the `saham` stock
market, marriage (`nikah @user` with a ring, `terima`), houses (`rumah`) that pay rent, `airdrop` every 4 hours,
`bulanan` monthly reward, `bounty` on other players and `redeem <code>`.

Existing saves keep working: new fields are filled in automatically the next time a player uses a command.
Guilds, the market and the lottery are saved in `data/players-world.json`, next to the player saves.

## Customising

- **`src/config.js`**: command prefixes, pairing number, AI settings, download limits, sticker pack name, Werewolf and Tic Tac Toe settings, the save file location,
  which chats the bot answers in, and whether the bot's own number can play.
- **`src/game/data.js`**: all monsters, bosses, areas, items, prices, recipes, cooldowns, classes, pets, chests,
  raid bosses, enhancing costs and casino payouts.
  Change numbers or add new ones here. No other code changes needed.
- **`src/game/engine.js`**: the commands themselves. Each one is a `def([...names], (ctx) => reply)` block.
- **`src/plugins/`**: every other command. Each file is a plugin, loaded automatically. To add your own, make
  a new file there:

  ```js
  export default {
    category: 'fun', // which menu it appears in
    commands: [
      {
        name: 'hello', aliases: ['halo'], desc: 'Say hello', usage: '[name]',
        limit: 0, // 1 = uses a daily limit; also: premium, owner, group, admin, botAdmin
        async run(ctx) {
          await ctx.reply(`👋 Hello, ${ctx.text || ctx.userName}!`);
        },
      },
    ],
  };
  ```

  See the top of `src/core/plugins.js` for everything a command can use. Delete a file to remove its commands.

Player saves are in `data/players.json`, bot data in `data/bot-db.json`.

## Testing without WhatsApp

```bash
npm run play                 # use the bot in your terminal (files it sends go to downloads/)
npm run play -- --as alice   # play as a second player (mention with @alice)
npm test                     # run the tests, including a balance check that every boss is beatable
```

In the terminal you are the owner and an admin of a pretend group chat. Switch players with `/as <name>`, and start a line with `dm `
to message the bot privately. That is enough to play a whole game of Werewolf on your own:

```
!ww new
/as bob
!ww join
...
dm !kill 2
```

To attach files in the terminal, start the line with `+path`. The first file counts as sent with the
command, and a second one counts as the message being replied to:

```
+cat.jpg !sticker
+cat.jpg +song.mp3 !sa
```

## Project layout

```
src/
  index.js        WhatsApp connection (Baileys): login, reading messages, sending replies
  login.js        Pairing-code login helpers (asks for the number, checks it)
  bot.js          Sends each command to the right feature
  cli.js          Terminal version for testing
  config.js       Settings
  core/
    plugins.js    Loads src/plugins, checks limits/premium/admin/owner, runs commands
    menu.js       The !menu pages
    db.js         Bot data: users (limit, premium, ban, AFK), groups (welcome, antilink, warns), settings
    wa.js         Replies → WhatsApp messages, and group tools (kick, promote, settings...)
    fake-wa.js    Pretend WhatsApp for the terminal and tests
  plugins/        All the menu commands: group-*, games-*, tools-*, audio-*, ai-*, fun-*,
                  internet-*, download-*, main-*, owner-* (lib/ = helpers, data/ = question banks)
  features/
    ai.js         AI chat (Claude or DeepSeek)
    deepseek.js   Lets the AI features use DeepSeek
    downloader.js yt-dlp setup and downloading
    media.js      Download commands (yt, ytmp3, play, ig, tt, dl)
    stickers.js   Sticker commands (sticker, sa, toimg, take)
    werewolf.js   The Werewolf game
    tictactoe.js  Tic Tac Toe, with an unbeatable bot for hard mode
    werewolf-setup.js  Werewolf settings and RPG coin rewards
    sticker-maker.js  Image/video/audio → sticker conversions
    ffmpeg.js     Finds and runs ffmpeg
    limit.js      Keeps heavy jobs to a few at a time
  game/
    engine.js     Core commands (hunt, dungeon, shop, craft...), rewards and hunt events
    commands/     Classes & enhancing & rebirth, pets, quests & chests, raids, casino,
                  guilds, market, lottery, cooking, bank & loans, jobs, crime, farm & ranch,
                  stocks, marriage & houses
    quests.js     Daily quest logic
    achievements.js  Achievement list
    data.js       Game content
    player.js     Levels, HP, inventory, bonuses
    combat.js     Fight simulation
    format.js     Text helpers
    storage.js    Saving players to JSON
assets/fonts/     Free font for text stickers (Liberation Sans, SIL OFL)
test/             Tests (test/helpers/harness.js runs plugins without WhatsApp)
```
