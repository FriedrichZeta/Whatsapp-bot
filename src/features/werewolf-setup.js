// Builds the Werewolf options from config, with RPG coin rewards for the winners.
export function werewolfOptions(cfg, { send, store }) {
  if (!cfg.enabled) return null;
  return {
    send,
    nightSeconds: cfg.nightSeconds,
    daySeconds: cfg.daySeconds,
    minPlayers: cfg.minPlayers,
    rewardText: cfg.rewardCoins ? `+${cfg.rewardCoins} RPG coins` : '',
    onWin: (ids) => {
      if (!cfg.rewardCoins) return;
      for (const id of ids) {
        const p = store.get(id);
        if (p) p.coins += cfg.rewardCoins;
      }
      store.save();
    },
  };
}
