(function () {
  const storageKey = 'local-events-static-data';
  const pad = n => String(n).padStart(2, '0');
  const at = (days, hour) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(hour)}:00`;
  };
  const read = () => {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey));
      if (Array.isArray(stored)) return stored;
    } catch {}
    return [
      { id: 1, title: 'Festival of lights', category: 'Festival', area: 'Lakeview Colony', venue: 'Community ground', starts_at: at(2, 18), description: 'Lamps, rangoli contest and food stalls for the whole neighbourhood.', organizer: 'Lakeview Residents Association', contact: '', status: 'approved', going: 0, lat: null, lng: null },
      { id: 2, title: 'Sunday farmers market', category: 'Market', area: 'Green Park', venue: 'Temple street', starts_at: at(3, 7), description: 'Fresh produce and handmade goods from local growers.', organizer: 'Green Park Traders Group', contact: '', status: 'approved', going: 0, lat: null, lng: null },
      { id: 3, title: 'Evening bhajan sandhya', category: 'Religious', area: 'Temple Road', venue: 'Ganesha temple hall', starts_at: at(4, 19), description: 'Open devotional singing. Everyone is welcome.', organizer: 'Temple committee', contact: '', status: 'approved', going: 0, lat: null, lng: null },
      { id: 4, title: 'Colony open meeting', category: 'Civic', area: 'Lakeview Colony', venue: 'Community hall', starts_at: at(6, 17), description: 'Monthly open meeting on roads, water and waste collection.', organizer: 'Residents association', contact: '', status: 'approved', going: 0, lat: null, lng: null },
      { id: 5, title: 'Inter-ward cricket cup', category: 'Sports', area: 'Green Park', venue: 'Municipal ground', starts_at: at(9, 8), description: 'Knockout matches between ward teams. Spectators welcome.', organizer: 'Youth sports club', contact: '', status: 'approved', going: 0, lat: null, lng: null }
    ];
  };
  let events = read();
  const write = () => localStorage.setItem(storageKey, JSON.stringify(events));
  write();
  const json = (body, status = 200) => new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    const method = (init.method || 'GET').toUpperCase();
    let pathname;
    try { pathname = new URL(url, location.href).pathname; } catch { pathname = url; }

    if (!pathname.includes('/api/') && !pathname.endsWith('/api/events')) return originalFetch(input, init);

    if (pathname.endsWith('/api/areas') && method === 'GET') {
      return json([...new Set(events.filter(e => e.status === 'approved').map(e => e.area))].sort());
    }
    if (pathname.endsWith('/api/events') && method === 'GET') {
      const params = new URL(url, location.href).searchParams;
      const q = (params.get('q') || '').toLowerCase();
      const category = params.get('category') || '';
      const area = params.get('area') || '';
      const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      const rows = events.filter(e =>
        e.status === 'approved' &&
        e.starts_at.slice(0, 10) >= today &&
        (!category || e.category === category) &&
        (!area || e.area.toLowerCase().includes(area.toLowerCase())) &&
        (!q || `${e.title} ${e.description}`.toLowerCase().includes(q))
      ).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
      return json(rows);
    }
    if (/\/api\/events$/.test(pathname) && method === 'POST') {
      const body = JSON.parse(init.body || '{}');
      const text = (value, limit) => String(value || '').trim().slice(0, limit);
      const categories = ['Festival', 'Cultural', 'Religious', 'Sports', 'Market', 'Civic'];
      const event = {
        id: 'e' + Date.now(),
        title: text(body.title, 120),
        category: text(body.category, 20),
        area: text(body.area, 60),
        venue: text(body.venue, 120),
        starts_at: text(body.starts_at, 16),
        description: text(body.description, 600),
        organizer: text(body.organizer, 80),
        contact: text(body.contact, 80),
        status: 'approved',
        going: 0,
        lat: body.lat === '' || body.lat == null ? null : Number(body.lat),
        lng: body.lng === '' || body.lng == null ? null : Number(body.lng)
      };
      if (!event.title || !event.area || !event.starts_at || !categories.includes(event.category)) {
        return json({ error: 'Add a title, category, area and start time.' }, 400);
      }
      events.push(event);
      write();
      return json({ ok: true, live: true }, 201);
    }
    const goingMatch = pathname.match(/\/api\/events\/([^/]+)\/going$/);
    if (goingMatch && method === 'POST') {
      const event = events.find(e => String(e.id) === goingMatch[1]);
      if (!event) return json({ error: 'Event not found.' }, 404);
      event.going = (event.going || 0) + 1;
      write();
      return json({ going: event.going });
    }
    if (pathname.includes('/api/admin/events')) {
      const key = (init.headers && init.headers['x-admin-key']) || '';
      if (key !== 'changeme') return json({ error: 'Wrong admin key.' }, 401);
      const adminMatch = pathname.match(/\/api\/admin\/events\/([^/]+)(?:\/(approve))?$/);
      if (adminMatch) {
        const id = adminMatch[1];
        if (adminMatch[2] === 'approve' && method === 'POST') {
          const event = events.find(e => String(e.id) === id);
          if (event) event.status = 'approved';
          write();
          return json({ ok: true });
        }
        if (method === 'PUT') {
          const body = JSON.parse(init.body || '{}');
          const event = events.find(e => String(e.id) === id);
          if (event) Object.assign(event, body, {
            lat: body.lat === '' || body.lat == null ? null : Number(body.lat),
            lng: body.lng === '' || body.lng == null ? null : Number(body.lng)
          });
          write();
          return json({ ok: true });
        }
        if (method === 'DELETE') {
          events = events.filter(e => String(e.id) !== id);
          write();
          return json({ ok: true });
        }
      }
      if (method === 'GET') {
        const params = new URL(url, location.href).searchParams;
        const status = params.get('status') === 'pending' ? 'pending' : 'approved';
        return json(events.filter(e => e.status === status).sort((a, b) => a.starts_at.localeCompare(b.starts_at)));
      }
    }
    return json({ error: 'Not found.' }, 404);
  };
})();
