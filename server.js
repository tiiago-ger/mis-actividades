// Mis Actividades — versión compartida. Node >=18, sin dependencias.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DB_FILE = process.env.DB_FILE || path.join(__dirname, 'data.json');
const PUBLIC = path.join(__dirname, 'public');
const DEV = process.env.NODE_ENV !== 'production';

let db = { users: [], lists: [], tasks: [], notifications: [], sessions: {}, codes: {} };
if (fs.existsSync(DB_FILE)) { try { db = Object.assign(db, JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))); } catch (e) { console.error('data.json ilegible, empiezo vacío', e.message); } }
let saveTimer = null;
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(() => fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)), 50); }
const id = () => crypto.randomBytes(9).toString('hex');
const now = () => new Date().toISOString();
const hash = s => crypto.createHash('sha256').update(String(s)).digest('hex');

// Envío de correo con Resend (https://resend.com) usando fetch, sin dependencias.
// Requiere variables de entorno RESEND_API_KEY y MAIL_FROM (ej. "Mis Actividades <avisos@tudominio.com>").
// Sin esas variables, solo registra en consola (modo local/prueba).
async function sendEmail(to, subject, text) {
  const brevoKey = process.env.BREVO_API_KEY;
  const fromEmail = process.env.MAIL_FROM_EMAIL;
  if (brevoKey && fromEmail) {
    try {
      const r = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': brevoKey, 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ sender: { name: 'Mis Actividades', email: fromEmail }, to: [{ email: to }], subject, textContent: text })
      });
      if (!r.ok) { console.error('[Brevo] error', r.status, await r.text()); return false; }
      return true;
    } catch (e) { console.error('[Brevo] fallo de red', e.message); return false; }
  }
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (!key || !from) { console.log(`[correo no enviado, falta BREVO_API_KEY/MAIL_FROM_EMAIL] Para ${to}: ${subject} — ${text}`); return false; }
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, text })
    });
    if (!r.ok) { console.error('[Resend] error', r.status, await r.text()); return false; }
    return true;
  } catch (e) { console.error('[Resend] fallo de red', e.message); return false; }
}
const SUBJECTS = { invite: 'Te agregaron a Mis Actividades', assigned: 'Nueva actividad asignada', reminder: 'Recordatorio de actividad', done: 'Actividad completada' };
function notify(userId, type, message) {
  if (!userId) return;
  const n = { id: id(), userId, type, message, channel: 'pending', read: false, createdAt: now() };
  db.notifications.push(n);
  const user = db.users.find(u => u.id === userId);
  if (user && user.email) {
    sendEmail(user.email, SUBJECTS[type] || 'Aviso de Mis Actividades', message)
      .then(ok => { if (ok) { n.channel = 'email'; save(); } });
  }
}
function publicUser(u) { return { id: u.id, email: u.email, name: u.name || u.email, role: u.role }; }
function auth(req) {
  const t = (req.headers.authorization || '').replace('Bearer ', '');
  const uid = db.sessions[t];
  return db.users.find(u => u.id === uid) || null;
}
function send(res, code, obj) { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(b); }
function body(req) { return new Promise(r => { let d = ''; req.on('data', c => d += c); req.on('end', () => { try { r(JSON.parse(d || '{}')); } catch { r({}); } }); }); }

function advanceRepeat(task) {
  const d = new Date(task.due || Date.now());
  if (task.repeat === 'daily') d.setDate(d.getDate() + 1);
  else if (task.repeat === 'weekly') d.setDate(d.getDate() + 7);
  else if (task.repeat === 'monthly') d.setMonth(d.getMonth() + 1);
  else if (task.repeat === 'yearly') d.setFullYear(d.getFullYear() + 1);
  else return false;
  task.due = d.toISOString(); task.done = false; task.reminderSent = false;
  if (task.reminder) { const r = new Date(task.reminder); const diff = d - new Date(task.due); task.reminder = new Date(r.getTime() + (task.repeat === 'daily' ? 864e5 : task.repeat === 'weekly' ? 6048e5 : 2592e6)).toISOString(); }
  return true;
}

// Recordatorios: cada minuto genera avisos en la cola para los asignados.
setInterval(() => {
  const t = Date.now(); let changed = false;
  for (const task of db.tasks) {
    if (!task.done && task.reminder && !task.reminderSent && new Date(task.reminder).getTime() <= t) {
      task.reminderSent = true; changed = true;
      (task.assigneeIds.length ? task.assigneeIds : [task.createdBy]).forEach(uid => notify(uid, 'reminder', 'Recordatorio: ' + task.title));
    }
  }
  if (changed) save();
}, 60000);

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (p.startsWith('/api/')) {
      const b = req.method === 'GET' ? {} : await body(req);
      // --- Acceso por código al correo ---
      if (p === '/api/auth/request' && req.method === 'POST') {
        const email = String(b.email || '').trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(res, 400, { error: 'Correo no válido' });
        let user = db.users.find(u => u.email === email);
        if (!user) { user = { id: id(), email, name: b.name || '', role: db.users.length === 0 ? 'admin' : 'member', createdAt: now() }; db.users.push(user); }
        if (b.name && !user.name) user.name = b.name;
        const code = String(crypto.randomInt(100000, 1000000));
        db.codes[email] = { hash: hash(code), expires: Date.now() + 10 * 60000 };
        save();
        console.log(`[código de acceso] ${email}: ${code}`);
        await sendEmail(email, 'Tu código de acceso a Mis Actividades', 'Tu código de acceso es: ' + code + '\nVence en 10 minutos. Si no lo pediste, ignora este correo.');
        return send(res, 200, { ok: true, devCode: DEV ? code : undefined });
      }
      if (p === '/api/auth/verify' && req.method === 'POST') {
        const email = String(b.email || '').trim().toLowerCase();
        const rec = db.codes[email];
        if (!rec || rec.expires < Date.now() || rec.hash !== hash(b.code || '')) return send(res, 401, { error: 'Código incorrecto o vencido' });
        delete db.codes[email];
        const user = db.users.find(u => u.email === email);
        const token = crypto.randomBytes(24).toString('hex');
        db.sessions[token] = user.id; save();
        return send(res, 200, { token, user: publicUser(user) });
      }
      const me = auth(req);
      if (!me) return send(res, 401, { error: 'Sin sesión' });
      if (p === '/api/state') return send(res, 200, {
        me: publicUser(me), users: db.users.map(publicUser), lists: db.lists, tasks: db.tasks,
        notifications: db.notifications.filter(n => n.userId === me.id).slice(-100).reverse()
      });
      if (p === '/api/invite' && req.method === 'POST') {
        const email = String(b.email || '').trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(res, 400, { error: 'Correo no válido' });
        let user = db.users.find(u => u.email === email);
        if (!user) { user = { id: id(), email, name: b.name || '', role: 'member', createdAt: now() }; db.users.push(user); }
        notify(user.id, 'invite', (me.name || me.email) + ' te agregó a Mis Actividades. Entra con tu correo para ver tus pendientes.');
        save(); return send(res, 200, { user: publicUser(user) });
      }
      if (p === '/api/lists' && req.method === 'POST') {
        const list = { id: id(), name: String(b.name || 'Sin nombre'), color: b.color || '#4da3ff', memberIds: b.memberIds || [], createdBy: me.id, createdAt: now() };
        db.lists.push(list); save(); return send(res, 201, { list });
      }
      let m = p.match(/^\/api\/lists\/([\w-]+)$/);
      if (m && req.method === 'PUT') { const l = db.lists.find(x => x.id === m[1]); if (!l) return send(res, 404, {}); Object.assign(l, { name: b.name ?? l.name, color: b.color ?? l.color, memberIds: b.memberIds ?? l.memberIds }); save(); return send(res, 200, { list: l }); }
      if (m && req.method === 'DELETE') { db.lists = db.lists.filter(x => x.id !== m[1]); db.tasks.forEach(t => { if (t.listId === m[1]) t.listId = null; }); save(); return send(res, 200, { ok: true }); }
      if (p === '/api/tasks' && req.method === 'POST') {
        if (!String(b.title || '').trim()) return send(res, 400, { error: 'Falta el título' });
        const task = { id: id(), title: b.title.trim(), listId: b.listId || null, assigneeIds: b.assigneeIds || [], priority: b.priority || 0, due: b.due || null, reminder: b.reminder || null, repeat: b.repeat || null, notes: b.notes || '', subtasks: b.subtasks || [], tags: b.tags || [], done: false, reminderSent: false, createdBy: me.id, createdAt: now() };
        db.tasks.push(task);
        task.assigneeIds.filter(uid => uid !== me.id).forEach(uid => notify(uid, 'assigned', (me.name || me.email) + ' te asignó: ' + task.title));
        save(); return send(res, 201, { task });
      }
      m = p.match(/^\/api\/tasks\/([\w-]+)(\/complete)?$/);
      if (m) {
        const task = db.tasks.find(x => x.id === m[1]); if (!task) return send(res, 404, {});
        if (req.method === 'DELETE') { db.tasks = db.tasks.filter(x => x.id !== m[1]); save(); return send(res, 200, { ok: true }); }
        if (m[2] && req.method === 'POST') {
          if (b.done && task.repeat && advanceRepeat(task)) { /* avanza sola */ }
          else { task.done = !!b.done; task.completedAt = task.done ? now() : null; if (task.done) task.assigneeIds.concat(task.createdBy).filter((v, i, a) => a.indexOf(v) === i && v !== me.id).forEach(uid => notify(uid, 'done', 'Completada: ' + task.title)); }
          save(); return send(res, 200, { task });
        }
        if (req.method === 'PUT') {
          const before = new Set(task.assigneeIds);
          ['title','listId','assigneeIds','priority','due','reminder','repeat','notes','subtasks','tags'].forEach(k => { if (k in b) task[k] = b[k]; });
          task.reminderSent = false;
          (task.assigneeIds || []).filter(uid => !before.has(uid) && uid !== me.id).forEach(uid => notify(uid, 'assigned', (me.name || me.email) + ' te asignó: ' + task.title));
          save(); return send(res, 200, { task });
        }
      }
      if (p === '/api/notifications/read' && req.method === 'POST') { db.notifications.forEach(n => { if (n.userId === me.id) n.read = true; }); save(); return send(res, 200, { ok: true }); }
      return send(res, 404, { error: 'Ruta no encontrada' });
    }
    // --- Archivos estáticos / PWA ---
    let file = path.join(PUBLIC, p === '/' ? 'index.html' : p);
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUBLIC, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  } catch (e) { console.error(e); send(res, 500, { error: 'Error interno' }); }
});
server.listen(PORT, () => console.log('Mis Actividades en http://localhost:' + PORT + (DEV ? ' (modo local: el código de acceso se imprime aquí)' : '')));
