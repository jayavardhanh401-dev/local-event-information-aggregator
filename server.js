import express from 'express';
import { DatabaseSync } from 'node:sqlite'; // needs Node 22.13 or newer
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || 'changeme';
const AUTO_APPROVE = process.env.AUTO_APPROVE === 'true'; // true = new submissions go live immediately
const CATEGORIES = ['Festival', 'Cultural', 'Religious', 'Sports', 'Market', 'Civic'];

const db = new DatabaseSync('events.db');
db.exec(`CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL, category TEXT NOT NULL, area TEXT NOT NULL,
  venue TEXT DEFAULT '', starts_at TEXT NOT NULL, description TEXT DEFAULT '',
  organizer TEXT DEFAULT '', contact TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending'
)`);

try { db.exec('ALTER TABLE events ADD COLUMN going INTEGER NOT NULL DEFAULT 0'); } catch {} // older databases already have it
for (const col of ['lat', 'lng']) { try { db.exec(`ALTER TABLE events ADD COLUMN ${col} REAL`); } catch {} }

const pad = n => String(n).padStart(2, '0');
const at = (days, hour) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(hour)}:00`;
};

if (db.prepare('SELECT COUNT(*) AS n FROM events').get().n === 0) {
  const ins = db.prepare(`INSERT INTO events
    (title, category, area, venue, starts_at, description, organizer, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'approved')`);
  ins.run('Festival of lights', 'Festival', 'Lakeview Colony', 'Community ground', at(2, 18), 'Lamps, rangoli contest and food stalls for the whole neighbourhood.', 'Lakeview Residents Association');
  ins.run('Sunday farmers market', 'Market', 'Green Park', 'Temple street', at(3, 7), 'Fresh produce and handmade goods from local growers.', 'Green Park Traders Group');
  ins.run('Evening bhajan sandhya', 'Religious', 'Temple Road', 'Ganesha temple hall', at(4, 19), 'Open devotional singing. Everyone is welcome.', 'Temple committee');
  ins.run('Colony open meeting', 'Civic', 'Lakeview Colony', 'Community hall', at(6, 17), 'Monthly open meeting on roads, water and waste collection.', 'Residents association');
  ins.run('Inter-ward cricket cup', 'Sports', 'Green Park', 'Municipal ground', at(9, 8), 'Knockout matches between ward teams. Spectators welcome.', 'Youth sports club');
}

const app = express();
app.use(express.json({ limit: '20kb' }));
app.use(express.static('public'));
app.get('/', (_req, res) => res.sendFile(join(__dirname, 'index.html')));

const admin = (req, res, next) =>
  req.get('x-admin-key') === ADMIN_KEY ? next() : res.status(401).json({ error: 'Wrong admin key.' });

app.get('/api/areas', (_req, res) => {
  res.json(db.prepare(`SELECT DISTINCT area FROM events WHERE status = 'approved' ORDER BY area`).all().map(r => r.area));
});

app.get('/api/events', (req, res) => {
  const { q = '', category = '', area = '' } = req.query;
  const from = req.query.from || at(0, 0).slice(0, 10);
  const like = `%${q}%`;
  const rows = db.prepare(`SELECT id, title, category, area, venue, starts_at, description, organizer, contact, going, lat, lng
    FROM events
    WHERE status = 'approved' AND starts_at >= ?
      AND (? = '' OR category = ?) AND area LIKE ?
      AND (title LIKE ? OR description LIKE ?)
    ORDER BY starts_at`).all(from, category, category, `%${area}%`, like, like);
  res.json(rows);
});

app.post('/api/events', (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true }); // honeypot: bots fill this hidden field
  const text = (v, n) => String(v ?? '').trim().slice(0, n);
  const e = {
    title: text(b.title, 120), category: text(b.category, 20), area: text(b.area, 60),
    venue: text(b.venue, 120), starts_at: text(b.starts_at, 16), description: text(b.description, 600),
    organizer: text(b.organizer, 80), contact: text(b.contact, 80),
  };
  if (!e.title || !e.area || !e.starts_at || !CATEGORIES.includes(e.category)) {
    return res.status(400).json({ error: 'Add a title, category, area and start time.' });
  }
  const la = parseFloat(b.lat), lo = parseFloat(b.lng);
  const pinned = Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180;
  const lat = pinned ? la : null, lng = pinned ? lo : null;
  db.prepare(`INSERT INTO events (title, category, area, venue, starts_at, description, organizer, contact, status, lat, lng)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(e.title, e.category, e.area, e.venue, e.starts_at, e.description, e.organizer, e.contact, AUTO_APPROVE ? 'approved' : 'pending', lat, lng);
  res.status(201).json({ ok: true, live: AUTO_APPROVE });
});

app.get('/api/events/:id/ics', (req, res) => {
  const e = db.prepare(`SELECT * FROM events WHERE id = ? AND status = 'approved'`).get(Number(req.params.id));
  if (!e) return res.status(404).end();
  const esc = s => String(s).replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//local-events//EN', 'BEGIN:VEVENT',
    `UID:${e.id}@local-events`, `DTSTAMP:${stamp}`,
    `DTSTART:${e.starts_at.replace(/[-:]/g, '')}00`,
    `SUMMARY:${esc(e.title)}`, `LOCATION:${esc(`${e.venue} ${e.area}`.trim())}`,
    `DESCRIPTION:${esc(e.description)}`, 'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  res.type('text/calendar').set('Content-Disposition', `attachment; filename="event-${e.id}.ics"`).send(ics);
});

app.post('/api/events/:id/going', (req, res) => {
  const id = Number(req.params.id);
  db.prepare(`UPDATE events SET going = going + 1 WHERE id = ? AND status = 'approved'`).run(id);
  const row = db.prepare('SELECT going FROM events WHERE id = ?').get(id);
  row ? res.json({ going: row.going }) : res.status(404).json({ error: 'Event not found.' });
});

app.get('/api/admin/events', admin, (req, res) => {
  const status = req.query.status === 'pending' ? 'pending' : 'approved';
  res.json(db.prepare('SELECT * FROM events WHERE status = ? ORDER BY starts_at').all(status));
});

app.put('/api/admin/events/:id', admin, (req, res) => {
  const b = req.body || {};
  const text = (v, n) => String(v ?? '').trim().slice(0, n);
  const e = {
    title: text(b.title, 120), category: text(b.category, 20), area: text(b.area, 60),
    venue: text(b.venue, 120), starts_at: text(b.starts_at, 16), description: text(b.description, 600),
    organizer: text(b.organizer, 80), contact: text(b.contact, 80),
  };
  if (!e.title || !e.area || !e.starts_at || !CATEGORIES.includes(e.category)) {
    return res.status(400).json({ error: 'Add a title, category, area and start time.' });
  }
  const la = parseFloat(b.lat), lo = parseFloat(b.lng);
  const pinned = Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180;
  db.prepare(`UPDATE events SET title = ?, category = ?, area = ?, venue = ?, starts_at = ?,
    description = ?, organizer = ?, contact = ?, lat = ?, lng = ? WHERE id = ?`)
    .run(e.title, e.category, e.area, e.venue, e.starts_at, e.description, e.organizer, e.contact,
      pinned ? la : null, pinned ? lo : null, Number(req.params.id));
  res.json({ ok: true });
});

app.get('/api/admin/pending', admin, (_req, res) => {
  res.json(db.prepare(`SELECT * FROM events WHERE status = 'pending' ORDER BY id`).all());
});
app.post('/api/admin/events/:id/approve', admin, (req, res) => {
  db.prepare(`UPDATE events SET status = 'approved' WHERE id = ?`).run(Number(req.params.id));
  res.json({ ok: true });
});
app.delete('/api/admin/events/:id', admin, (req, res) => {
  db.prepare('DELETE FROM events WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Local events running at http://localhost:${PORT}`);
  console.log(ADMIN_KEY === 'changeme'
    ? 'Admin key: changeme (the default). Set ADMIN_KEY to use your own.'
    : 'Admin key: your custom ADMIN_KEY is in use.');
});
