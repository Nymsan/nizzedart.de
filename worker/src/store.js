// The boards, kept in the Cloudflare D1 database (schema.sql). A board that is
// hidden (hidden = 1, set by hand in the Cloudflare dashboard) is left out of
// the gallery and its link stops working. A copy of another board (hidden = 2)
// is left out of the gallery, but its link still works.

export function d1Store(db) {
  return {
    async findByCode(code) {
      return db.prepare("SELECT id FROM boards WHERE code = ?").bind(code).first();
    },

    async get(id) {
      return db.prepare("SELECT id, code FROM boards WHERE id = ? AND hidden != 1").bind(id).first();
    },

    /** The board that says `message`, if there is one: { id, hidden }. */
    async findByMessage(message) {
      return db
        .prepare("SELECT boards.id, boards.hidden FROM messages JOIN boards ON boards.id = messages.id WHERE messages.message = ?")
        .bind(message)
        .first();
    },

    /** The boards in the gallery whose message is not noted yet, oldest first. */
    async unnoted() {
      const { results } = await db
        .prepare("SELECT id, code FROM boards WHERE hidden = 0 AND id NOT IN (SELECT id FROM messages) ORDER BY added_at, id")
        .all();
      return results;
    },

    /** Note that board `id` says `message`, unless another board already does. Returns the board that does. */
    async claim(message, id) {
      await db.prepare("INSERT OR IGNORE INTO messages (message, id) VALUES (?, ?)").bind(message, id).run();
      const row = await db.prepare("SELECT id FROM messages WHERE message = ?").bind(message).first();
      return row?.id ?? id;
    },

    async markCopy(id) {
      await db.prepare("UPDATE boards SET hidden = 2 WHERE id = ? AND hidden = 0").bind(id).run();
    },

    async list({ limit, before }) {
      const { results } = await db
        .prepare("SELECT id, code, added_at AS addedAt FROM boards WHERE hidden = 0 AND added_at < ? ORDER BY added_at DESC LIMIT ?")
        .bind(before, limit)
        .all();
      return results;
    },

    async countSince(sender, since) {
      const row = await db.prepare("SELECT COUNT(*) AS count FROM boards WHERE sender = ? AND added_at >= ?").bind(sender, since).first();
      return row?.count ?? 0;
    },

    /** Returns false if the id or the board is already there. */
    async insert({ id, code, addedAt, sender }) {
      const result = await db
        .prepare("INSERT OR IGNORE INTO boards (id, code, added_at, sender) VALUES (?, ?, ?, ?)")
        .bind(id, code, addedAt, sender)
        .run();
      return result.meta.changes === 1;
    },
  };
}
