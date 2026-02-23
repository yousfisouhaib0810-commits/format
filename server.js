require('dotenv').config();
const express       = require('express');
const { v4: uuidv4 }= require('uuid');
const cors          = require('cors');
const path          = require('path');
const mongoose      = require('mongoose');
const session       = require('express-session');
const { google }    = require('googleapis');

const app  = express();
const PORT = process.env.PORT || 3000;

// ── OAuth2 Client ─────────────────────────────────────────────────────────────
const oauth2Client = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  process.env.GOOGLE_REDIRECT_URI   // e.g. https://yoursite.com/auth/google/callback
);

const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];

// ── MongoDB Models ────────────────────────────────────────────────────────────
const formSchema = new mongoose.Schema({
  _id:          { type: String },
  title:        { type: String, default: 'Untitled Form' },
  desc:         { type: String, default: '' },
  language:     { type: String, default: 'ar' },
  fields:       { type: Array,  default: [] },
  sheetId:      { type: String, default: '' },   // extracted Sheet ID
  sheetUrl:     { type: String, default: '' },   // original URL shown in UI
  refreshToken: { type: String, default: '' },   // creator's OAuth refresh token
  expiresAt:    { type: Date,   required: true },
  createdAt:    { type: Date,   default: Date.now },
}, { _id: false });

const Form = mongoose.model('Form', formSchema);

// Temporary auth state: stores tokens keyed by stateId until form is published
const pendingSchema = new mongoose.Schema({
  _id:          { type: String },
  refreshToken: { type: String },
  accessToken:  { type: String },
  createdAt:    { type: Date, default: Date.now, expires: 3600 }, // auto-delete after 1h
}, { _id: false });
const PendingAuth = mongoose.model('PendingAuth', pendingSchema);

// ── Connect MongoDB ───────────────────────────────────────────────────────────
function connectMongo() {
  if (!process.env.MONGODB_URI) {
    console.error('❌ MONGODB_URI is not set! Check your environment variables.');
    return;
  }
  mongoose.connect(process.env.MONGODB_URI)
    .then(() => console.log('✅ MongoDB connected'))
    .catch(err => {
      console.error('❌ MongoDB connection failed:', err.message);
      console.log('🔄 Retrying in 10 seconds...');
      setTimeout(connectMongo, 10000);
    });
}
connectMongo();
mongoose.connection.on('disconnected', () => {
  console.warn('⚠️  MongoDB disconnected — retrying...');
  setTimeout(connectMongo, 5000);
});

// ── Helper: extract Sheet ID ──────────────────────────────────────────────────
function extractSheetId(url) {
  const m = String(url || '').match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return m ? m[1] : null;
}

// ── Helper: write row to Google Sheet using stored refresh token ──────────────
async function writeToSheet(refreshToken, sheetId, formTitle, responses) {
  const client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );
  client.setCredentials({ refresh_token: refreshToken });
  const sheets = google.sheets({ version: 'v4', auth: client });

  const keys   = Object.keys(responses);
  const values = Object.values(responses);

  // Read first cell to detect if headers exist
  const check = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId, range: 'A1',
  });
  const hasHeaders = check.data.values && check.data.values.length > 0;

  if (!hasHeaders) {
    await sheets.spreadsheets.values.append({
      spreadsheetId: sheetId, range: 'A1',
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [['وقت الإرسال', 'عنوان النموذج', ...keys]] },
    });
  }

  const now = new Date().toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh' });
  await sheets.spreadsheets.values.append({
    spreadsheetId: sheetId, range: 'A1',
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [[now, formTitle, ...values]] },
  });
}

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '5mb' }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'formcraft_secret_change_me',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    maxAge: 2 * 60 * 60 * 1000
  },
}));
app.use(express.static(path.join(__dirname, 'public')));

// ── Periodic cleanup ──────────────────────────────────────────────────────────
setInterval(async () => {
  try {
    const r = await Form.deleteMany({ expiresAt: { $lt: new Date() } });
    if (r.deletedCount) console.log(`🗑  Purged ${r.deletedCount} expired form(s)`);
  } catch(e) {}
}, 30 * 60 * 1000);

// ══════════════════════════════════════════════════════════════════════════════
// OAuth2 Routes
// ══════════════════════════════════════════════════════════════════════════════

// Step 1 — redirect user to Google consent screen
// The frontend opens this in a popup: /auth/google?stateId=RANDOM_UUID
app.get('/auth/google', (req, res) => {
  const stateId = req.query.stateId || uuidv4();
  const url = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: SCOPES,
    state: stateId,
  });
  res.redirect(url);
});

// Step 2 — Google redirects here with code
app.get('/auth/google/callback', async (req, res) => {
  const { code, state: stateId, error } = req.query;

  if (error) {
    return res.send(`<script>window.opener&&window.opener.postMessage({type:'oauth_error',error:'${error}'},'*');window.close();</script>`);
  }

  try {
    const { tokens } = await oauth2Client.getToken(code);
    // Store tokens under stateId until the form is published
    await PendingAuth.findByIdAndUpdate(
      stateId,
      { _id: stateId, refreshToken: tokens.refresh_token, accessToken: tokens.access_token },
      { upsert: true, new: true }
    );
    // Tell the popup that auth succeeded, pass stateId back to frontend
    res.send(`<script>
      window.opener && window.opener.postMessage({type:'oauth_success',stateId:'${stateId}'},'*');
      window.close();
    </script>`);
  } catch (e) {
    res.send(`<script>window.opener&&window.opener.postMessage({type:'oauth_error',error:'${e.message}'},'*');window.close();</script>`);
  }
});

// Step 3 — check auth status (called by frontend after popup closes)
app.get('/api/auth/status/:stateId', async (req, res) => {
  const pending = await PendingAuth.findById(req.params.stateId);
  if (!pending || !pending.refreshToken)
    return res.json({ connected: false });
  res.json({ connected: true });
});

// ══════════════════════════════════════════════════════════════════════════════
// Form API
// ══════════════════════════════════════════════════════════════════════════════

// Publish a new form
// POST /api/forms { title, desc, language, fields, sheetUrl, stateId, duration }
app.post('/api/forms', async (req, res) => {
  const { title, desc, language, fields, sheetUrl, stateId, duration } = req.body;

  if (!fields || !Array.isArray(fields) || !fields.length)
    return res.status(400).json({ error: 'أضف حقلاً واحداً على الأقل' });
  if (!duration || isNaN(duration) || +duration <= 0)
    return res.status(400).json({ error: 'مدة النشر مطلوبة' });

  let refreshToken = '';
  const sheetId = extractSheetId(sheetUrl || '');

  if (sheetId) {
    if (!stateId) return res.status(400).json({ error: 'يجب ربط حساب Google أولاً لاستخدام Google Sheets' });
    const pending = await PendingAuth.findById(stateId);
    if (!pending || !pending.refreshToken)
      return res.status(400).json({ error: 'انتهت صلاحية جلسة Google — أعد الربط' });
    refreshToken = pending.refreshToken;
    // Clean up pending auth (token is now stored in the form)
    await PendingAuth.findByIdAndDelete(stateId);
  }

  const id        = uuidv4();
  const expiresAt = new Date(Date.now() + Number(duration) * 24 * 60 * 60 * 1000);

  try {
    await Form.create({ _id: id, title, desc, language, fields, sheetId: sheetId||'', sheetUrl: sheetUrl||'', refreshToken, expiresAt });
    const proto = req.headers['x-forwarded-proto'] || req.protocol;
    const host  = req.get('host');
    res.json({ id, url: `${proto}://${host}/f/${id}`, expiresAt });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Get form data (for viewer)
app.get('/api/forms/:id', async (req, res) => {
  try {
    const form = await Form.findById(req.params.id, '-refreshToken'); // never expose tokens
    if (!form || form.expiresAt < new Date())
      return res.status(404).json({ error: 'Form not found or expired' });
    res.json(form);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Submit form response
app.post('/api/submit/:id', async (req, res) => {
  try {
    const form = await Form.findById(req.params.id);
    if (!form || form.expiresAt < new Date())
      return res.status(404).json({ error: 'النموذج غير موجود أو انتهت صلاحيته' });

    const { responses } = req.body;
    if (!responses || typeof responses !== 'object')
      return res.status(400).json({ error: 'responses required' });

    // If no sheet connected, still accept submission silently
    if (form.sheetId && form.refreshToken) {
      await writeToSheet(form.refreshToken, form.sheetId, form.title, responses);
    }

    res.json({ success: true });
  } catch (e) {
    console.error('Submit error:', e.message);
    if (String(e.message).includes('invalid_grant'))
      return res.status(403).json({ error: 'انتهت صلاحية ربط Google — يجب إعادة نشر النموذج' });
    res.status(500).json({ error: e.message });
  }
});

// Preview of the Google Sheet URL (for builder to confirm it's valid)
app.post('/api/check-sheet', async (req, res) => {
  const { sheetUrl, stateId } = req.body;
  const sheetId = extractSheetId(sheetUrl || '');
  if (!sheetId) return res.json({ valid: false, error: 'رابط الشيت غير صحيح' });
  const pending = await PendingAuth.findById(stateId);
  if (!pending) return res.json({ valid: false, error: 'غير مرتبط بـ Google' });
  try {
    const client = new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET, process.env.GOOGLE_REDIRECT_URI);
    client.setCredentials({ refresh_token: pending.refreshToken });
    const sheets = google.sheets({ version: 'v4', auth: client });
    const info = await sheets.spreadsheets.get({ spreadsheetId: sheetId, fields: 'properties.title' });
    res.json({ valid: true, sheetTitle: info.data.properties.title });
  } catch(e) {
    res.json({ valid: false, error: String(e.message).includes('403') ? 'لا تملك صلاحية الوصول لهذا الشيت' : e.message });
  }
});

// ── Viewer route ──────────────────────────────────────────────────────────────
app.get('/f/:id', async (req, res) => {
  try {
    const form = await Form.findById(req.params.id);
    if (!form || form.expiresAt < new Date())
      return res.sendFile(path.join(__dirname, 'public', 'expired.html'));
    res.sendFile(path.join(__dirname, 'public', 'viewer.html'));
  } catch (e) { res.sendFile(path.join(__dirname, 'public', 'expired.html')); }
});

// ── Health check (Render uses this) ──────────────────────────────────────────
app.get('/health', (req, res) => {
  const dbState = mongoose.connection.readyState;
  // 0=disconnected, 1=connected, 2=connecting, 3=disconnecting
  res.json({ status: 'ok', db: ['disconnected','connected','connecting','disconnecting'][dbState] || 'unknown' });
});

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => console.log(`🚀 Form Builder on http://localhost:${PORT}`));
