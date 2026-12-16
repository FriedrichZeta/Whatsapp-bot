// A pretend WhatsApp for `npm run play` and the tests: groups live in memory and every action is logged.
export function createFakeWa({ botId = 'bot@s.whatsapp.net' } = {}) {
  const groups = new Map();
  const calls = [];
  const log = (name, ...args) => calls.push({ name, args });

  function group(chatId) {
    if (!groups.has(chatId)) {
      groups.set(chatId, {
        id: chatId,
        subject: 'Test group',
        desc: '',
        owner: null,
        announce: false,
        restrict: false,
        invite: 'INVITE123',
        members: new Map([[botId, 'admin']]), // id -> 'admin' | 'superadmin' | null
      });
    }
    return groups.get(chatId);
  }

  return {
    calls,
    /** Test helpers: put someone in a group (optionally as admin) or look at a group. */
    addMember(chatId, id, admin = null) {
      group(chatId).members.set(id, admin);
    },
    group,
    botIds: () => [botId],
    async groupMetadata(chatId) {
      const g = group(chatId);
      return {
        id: g.id,
        subject: g.subject,
        desc: g.desc,
        owner: g.owner,
        creation: 0,
        announce: g.announce,
        restrict: g.restrict,
        size: g.members.size,
        participants: [...g.members].map(([id, admin]) => ({ id, ids: [id], admin })),
      };
    },
    async participants(chatId, ids, action) {
      log('participants', chatId, ids, action);
      const g = group(chatId);
      return ids.map((id) => {
        if (action === 'add') g.members.set(id, null);
        else if (!g.members.has(id)) return { id, ok: false, status: '404' };
        else if (action === 'remove') g.members.delete(id);
        else if (action === 'promote') g.members.set(id, 'admin');
        else if (action === 'demote') g.members.set(id, null);
        return { id, ok: true, status: '200' };
      });
    },
    async setting(chatId, s) {
      log('setting', chatId, s);
      const g = group(chatId);
      if (s === 'announcement') g.announce = true;
      if (s === 'not_announcement') g.announce = false;
      if (s === 'locked') g.restrict = true;
      if (s === 'unlocked') g.restrict = false;
    },
    async setSubject(chatId, text) {
      log('setSubject', chatId, text);
      group(chatId).subject = text;
    },
    async setDescription(chatId, text) {
      log('setDescription', chatId, text);
      group(chatId).desc = text;
    },
    async setPicture(jid, buffer) {
      log('setPicture', jid, buffer?.length);
    },
    async inviteCode(chatId) {
      return group(chatId).invite;
    },
    async revokeInvite(chatId) {
      log('revokeInvite', chatId);
      group(chatId).invite = `NEW${Date.now() % 100000}`;
      return group(chatId).invite;
    },
    async acceptInvite(code) {
      log('acceptInvite', code);
      return `${code}@g.us`;
    },
    async leave(chatId) {
      log('leave', chatId);
      groups.delete(chatId);
    },
    async profilePicture() {
      return null;
    },
    async block(jid) {
      log('block', jid);
    },
    async unblock(jid) {
      log('unblock', jid);
    },
    async deleteMessage(chatId, key) {
      log('deleteMessage', chatId, key);
    },
    async react(chatId, key, emoji) {
      log('react', chatId, emoji);
    },
    async groups() {
      return [...groups.values()].map((g) => ({ id: g.id, subject: g.subject, size: g.members.size }));
    },
    async setName(name) {
      log('setName', name);
    },
    async onWhatsApp(number) {
      return `${String(number).replace(/\D/g, '')}@s.whatsapp.net`;
    },
  };
}

/** Timers you move forward by hand, for tests. */
export function createFakeTimers() {
  let now = 0;
  let next = 1;
  const pending = new Map();
  return {
    now: () => now,
    set(fn, ms) {
      const id = next++;
      pending.set(id, { at: now + ms, fn });
      return id;
    },
    clear(id) {
      pending.delete(id);
    },
    /** Moves time forward, running timers that come due (in order). */
    async advance(ms) {
      const end = now + ms;
      for (;;) {
        const due = [...pending].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        pending.delete(due[0]);
        now = due[1].at;
        await due[1].fn();
      }
      now = end;
    },
    pending: () => pending.size,
  };
}
