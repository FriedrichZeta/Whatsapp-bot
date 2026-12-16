// The WhatsApp side that plugins use: turning replies into Baileys messages, and group tools
// (kick, promote, settings...) wrapped so they work with both phone-number ids and LIDs.
import { jidNormalizedUser } from 'baileys';

const src = (x) => (Buffer.isBuffer(x) ? x : { url: x });
const MIME_VIDEO = 'video/mp4';

/**
 * Turns a reply object into a Baileys message.
 * Replies: {text, mentions} · {image, caption} · {video, caption, asDocument, gif} · {audio, mimetype, ptt}
 * · {document, fileName, mimetype, caption} · {sticker, sound} · {poll: {name, values, selectableCount}}
 * · {contact: {name, number}}. Media can be a Buffer, a file path or a URL.
 */
export function toWhatsApp(reply) {
  const mentions = reply.mentions?.length ? { mentions: reply.mentions } : {};
  if (reply.text !== undefined && !reply.image && !reply.video && !reply.document) return { text: reply.text, ...mentions };
  if (reply.sticker) return reply.sound ? { sticker: src(reply.sticker), sound: reply.sound } : { sticker: src(reply.sticker) };
  if (reply.image) return { image: src(reply.image), caption: reply.caption ?? reply.text, ...mentions };
  if (reply.audio) {
    return { audio: src(reply.audio), mimetype: reply.mimetype || (reply.ptt ? 'audio/ogg; codecs=opus' : 'audio/mpeg'), ptt: Boolean(reply.ptt) };
  }
  if (reply.video && reply.asDocument) {
    return { document: src(reply.video), mimetype: MIME_VIDEO, fileName: reply.fileName || 'video.mp4', caption: reply.caption };
  }
  if (reply.video) return { video: src(reply.video), mimetype: MIME_VIDEO, caption: reply.caption, gifPlayback: Boolean(reply.gif), ...mentions };
  if (reply.document) {
    return { document: src(reply.document), mimetype: reply.mimetype || 'application/octet-stream', fileName: reply.fileName || 'file', caption: reply.caption };
  }
  if (reply.poll) return { poll: { name: reply.poll.name, values: reply.poll.values, selectableCount: reply.poll.selectableCount ?? 1 } };
  if (reply.contact) {
    const { name, number } = reply.contact;
    const vcard = `BEGIN:VCARD\nVERSION:3.0\nFN:${name}\nTEL;type=CELL;type=VOICE;waid=${number}:+${number}\nEND:VCARD`;
    return { contacts: { displayName: name, contacts: [{ vcard }] } };
  }
  throw new Error(`unknown reply ${JSON.stringify(Object.keys(reply))}`);
}

/**
 * Group and account tools for plugins.
 * @param {() => any} getSock the live Baileys socket (it changes after a reconnect)
 * @param {(jid: string) => Promise<string>} toPhoneId turns a LID into a phone-number id when known
 */
export function createWa(getSock, toPhoneId = async (j) => j) {
  const sock = () => {
    const s = getSock();
    if (!s) throw new Error('not connected to WhatsApp');
    return s;
  };
  const norm = (j) => (j ? jidNormalizedUser(j) : null);

  async function participant(p) {
    const ids = [...new Set([p.id, p.phoneNumber, p.lid].filter(Boolean).map(norm))];
    const phone = ids.find((j) => j.endsWith('@s.whatsapp.net')) || (await toPhoneId(p.id)) || norm(p.id);
    if (!ids.includes(phone)) ids.push(phone);
    return { id: phone, ids, admin: p.admin || null };
  }

  /** The real id to use for a person in a group (LID groups need the LID). */
  async function idIn(chatId, id) {
    const meta = await groupMetadata(chatId);
    const p = meta.participants.find((x) => x.ids.includes(id));
    return p ? p.ids.find((j) => j.endsWith('@lid')) || p.raw : id;
  }

  async function groupMetadata(chatId) {
    const m = await sock().groupMetadata(chatId);
    const participants = await Promise.all(
      m.participants.map(async (p) => ({ ...(await participant(p)), raw: norm(p.id) })),
    );
    return {
      id: m.id,
      subject: m.subject,
      desc: m.desc || '',
      owner: m.ownerPn ? norm(m.ownerPn) : m.owner ? await toPhoneId(m.owner) : null,
      creation: m.creation || 0,
      announce: Boolean(m.announce),
      restrict: Boolean(m.restrict),
      size: m.size || m.participants.length,
      participants,
    };
  }

  return {
    toWhatsApp,
    groupMetadata,
    /** The bot's own ids (phone number and LID). */
    botIds: () => {
      const u = getSock()?.user;
      return [u?.id, u?.lid, u?.phoneNumber].filter(Boolean).map(norm);
    },
    /** action: 'add' | 'remove' | 'promote' | 'demote'. Returns [{id, ok, status}] */
    async participants(chatId, ids, action) {
      const real = await Promise.all(ids.map((id) => (action === 'add' ? id : idIn(chatId, id))));
      const res = await sock().groupParticipantsUpdate(chatId, real, action);
      return (res || []).map((r, i) => ({ id: ids[i], ok: String(r.status) === '200', status: String(r.status) }));
    },
    /** 'announcement' (only admins talk) | 'not_announcement' | 'locked' (only admins edit info) | 'unlocked' */
    setting: (chatId, s) => sock().groupSettingUpdate(chatId, s),
    setSubject: (chatId, text) => sock().groupUpdateSubject(chatId, text),
    setDescription: (chatId, text) => sock().groupUpdateDescription(chatId, text),
    setPicture: (jid, buffer) => sock().updateProfilePicture(jid, buffer),
    inviteCode: (chatId) => sock().groupInviteCode(chatId),
    revokeInvite: (chatId) => sock().groupRevokeInvite(chatId),
    acceptInvite: (code) => sock().groupAcceptInvite(code),
    leave: (chatId) => sock().groupLeave(chatId),
    profilePicture: async (jid) => {
      try {
        return (await sock().profilePictureUrl(jid, 'image')) || null;
      } catch {
        return null; // no picture, or hidden by privacy settings
      }
    },
    block: (jid) => sock().updateBlockStatus(jid, 'block'),
    unblock: (jid) => sock().updateBlockStatus(jid, 'unblock'),
    /** Deletes a message for everyone (the bot must be admin for other people's messages). */
    deleteMessage: (chatId, key) => sock().sendMessage(chatId, { delete: key }),
    react: (chatId, key, emoji) => sock().sendMessage(chatId, { react: { text: emoji, key } }),
    /** Every group the bot is in: [{id, subject, size}] */
    async groups() {
      const all = await sock().groupFetchAllParticipating();
      return Object.values(all).map((g) => ({ id: g.id, subject: g.subject, size: g.size || g.participants?.length || 0 }));
    },
    setName: (name) => sock().updateProfileName(name),
    /** Is this number on WhatsApp? Returns its id or null. */
    async onWhatsApp(number) {
      const [r] = (await sock().onWhatsApp(number)) || [];
      return r?.exists ? norm(r.jid) : null;
    },
  };
}
