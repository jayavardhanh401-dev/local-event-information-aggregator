const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

let nextEv = null;
function tick() {
  const el = $('#next');
  el.style.display = nextEv ? 'flex' : 'none';
  if (!nextEv) return;
  const s = Math.floor((new Date(nextEv.starts_at) - Date.now()) / 1000);
  if (s <= 0) { $('#nt').textContent = 'Happening now: ' + nextEv.title; return; }
  const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  $('#nt').textContent = `Next up: ${nextEv.title} in ${d ? d + 'd ' : ''}${h}h ${m}m ${s % 60}s`;
}

function card(e, i) {
  const d = new Date(e.starts_at);
  const time = d.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'});
  const where = e.venue || e.area;
  const map = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`${e.venue} ${e.area}`);
  return `<article class="ev" style="--i:${i}">
    <div class="stub"><span>${d.toLocaleString([], {month: 'short'})}</span><b>${d.getDate()}</b><span>${d.toLocaleString([], {weekday: 'short'})}</span></div>
    <div class="body">
      <h2>${esc(e.title)}</h2>
      <p class="meta">${time} at ${esc(where)}, ${esc(e.area)} (${esc(e.category)})</p>
      ${e.description ? `<p>${esc(e.description)}</p>` : ''}
      ${e.organizer ? `<p class="meta">Organised by ${esc(e.organizer)}${e.contact ? ', ' + esc(e.contact) : ''}</p>` : ''}
      <p class="links"><a href="${map}" target="_blank" rel="noopener">Open in maps</a><a href="/api/events/${e.id}/ics">Add to calendar</a></p>
    </div></article>`;
}

async function load() {
  const p = new URLSearchParams({q: $('#q').value, category: $('#cat').value, area: $('#area').value});
  const events = await (await fetch('/api/events?' + p)).json();
  nextEv = events[0] || null; tick();
  $('#list').innerHTML = events.length ? events.map(card).join('') : '<p class="empty">No upcoming events match. Try clearing a filter, or add one yourself.</p>';
  document.documentElement.style.setProperty('--base', '0ms');
}

async function loadAreas() {
  const keep = $('#area').value;
  const areas = await (await fetch('/api/areas')).json();
  $('#area').innerHTML = '<option value="">All areas</option>' + areas.map(a => `<option>${esc(a)}</option>`).join('');
  $('#area').value = keep;
}

['q', 'cat', 'area'].forEach(id => $('#' + id).addEventListener('input', load));
$('#open').onclick = () => { $('#msg').textContent = ''; $('#dlg').showModal(); };
$('#close').onclick = () => $('#dlg').close();
$('#f').onsubmit = async ev => {
  ev.preventDefault();
  const res = await fetch('/api/events', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(Object.fromEntries(new FormData(ev.target)))
  });
  const data = await res.json();
  $('#msg').textContent = res.ok ? 'Thanks. Your event will appear once it is approved.' : data.error;
  if (res.ok) ev.target.reset();
};

$('#bunting').innerHTML = Array.from({length: 16}, (_, i) => `<i style="--i:${i}"></i>`).join('');
setInterval(tick, 1000);
loadAreas();
load();

// Festival sky: fireworks, drifting lanterns, tap anywhere for a burst
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = document.getElementById('fx'), ctx = cv.getContext('2d');
  const COLORS = ['#f4a300', '#e63e6d', '#1fa38a', '#4a63e0', '#ffb703'];
  const rnd = (a, b) => a + Math.random() * (b - a);
  let W, H, t = 0, parts = [], rockets = [], lanterns = [];
  const pick = () => COLORS[(Math.random() * COLORS.length) | 0];
  const side = () => {
    const m = (W - 760) / 2;
    if (m > 120 && Math.random() < 0.85) return Math.random() < 0.5 ? rnd(30, m - 30) : rnd(W - m + 30, W - 30);
    return rnd(30, W - 30);
  };
  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function burst(x, y, c) {
    if (parts.length > 700) return;
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2, v = rnd(1.2, 4.2);
      parts.push({x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, c});
    }
  }
  function frame() {
    t += 0.016;
    ctx.clearRect(0, 0, W, H);
    for (const l of lanterns) {
      l.y -= l.sp;
      if (l.y < -70) { l.y = H + 70; l.x = side(); }
      const x = l.x + Math.sin(t * 0.8 + l.ph) * 14, w = 22 * l.s, h = 30 * l.s;
      const g = ctx.createRadialGradient(x, l.y, 2, x, l.y, w * 2.6);
      g.addColorStop(0, 'rgba(255,170,40,.45)'); g.addColorStop(1, 'rgba(255,170,40,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, l.y, w * 2.6, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#f4a300'; ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x - w / 2, l.y - h / 2, w, h, 6 * l.s) : ctx.rect(x - w / 2, l.y - h / 2, w, h);
      ctx.fill();
    }
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.y -= 6;
      ctx.fillStyle = r.c; ctx.fillRect(r.x - 1.5, r.y, 3, 12);
      if (r.y <= r.ty) { burst(r.x, r.y, r.c); rockets.splice(i, 1); }
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.vx *= 0.985; p.vy = p.vy * 0.985 + 0.035; p.x += p.vx; p.y += p.vy; p.life -= 0.014;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      ctx.globalAlpha = p.life; ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.2, 0, 6.283); ctx.fill();
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(frame);
  }
  resize();
  addEventListener('resize', resize);
  lanterns = Array.from({length: 7}, () => ({x: side(), y: rnd(0, H), s: rnd(0.7, 1.2), sp: rnd(0.25, 0.55), ph: rnd(0, 6.28)}));
  setInterval(() => { if (!document.hidden && rockets.length < 3) rockets.push({x: side(), y: H, ty: rnd(H * 0.12, H * 0.5), c: pick()}); }, 1600);
  addEventListener('pointerdown', e => {
    if (e.target.closest('button,a,input,select,textarea,dialog,label')) return;
    burst(e.clientX, e.clientY, pick());
  });
  frame();
})();
