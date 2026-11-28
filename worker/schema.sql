-- The gallery. Run on every deploy (.github/workflows/worker.yml): it only
-- creates what is not there yet.

CREATE TABLE IF NOT EXISTS boards (
  id TEXT PRIMARY KEY,             -- the short id in the link: www.nizzedart.de/#<id>
  code TEXT NOT NULL UNIQUE,       -- the board, as js/codec.js writes it
  added_at INTEGER NOT NULL,       -- when it came in, in milliseconds since 1970
  sender TEXT,                     -- a hash of who sent it and the day, to limit how many one sends
  hidden INTEGER NOT NULL DEFAULT 0 -- 1: out of the gallery, and its link no longer works;
                                    -- 2: a copy of another board, out of the gallery, its link still works
);

-- What each board in the gallery says (js/codec.js: messageKey), so that no
-- two boards say the same. The worker fills it in for boards from before it.
CREATE TABLE IF NOT EXISTS messages (
  message TEXT PRIMARY KEY,
  id TEXT NOT NULL              -- the board that says it
);

CREATE INDEX IF NOT EXISTS messages_by_board ON messages (id);

CREATE INDEX IF NOT EXISTS boards_by_time ON boards (hidden, added_at DESC);
CREATE INDEX IF NOT EXISTS boards_by_sender ON boards (sender, added_at);
