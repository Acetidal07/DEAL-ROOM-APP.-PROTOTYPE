import {createHash, randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {OAuth2Client} from 'google-auth-library';

const lifetime = 7 * 86400;
const blank = {saved:[], lists:[], campus:'Ghana'};
const token = () => randomBytes(32).toString('base64url');
const hash = value => createHash('sha256').update(value).digest('hex');
const issue = (status, message) => Object.assign(new Error(message), {status});
function validState(s) {
  const str = (v,n) => typeof v === 'string' && v.length <= n;
  const cats = ['all','tech','fashion','beauty','room','accessories','other'];
  return s && str(s.campus,80) && Array.isArray(s.saved) && s.saved.length <= 5000 &&
    s.saved.every(id => str(id,200)) && Array.isArray(s.lists) && s.lists.length <= 100 &&
    s.lists.every(l => l && str(l.id,200) && str(l.name,80) && str(l.query,120) &&
      cats.includes(l.category) && Number.isFinite(l.budget) && l.budget >= 0);
}
async function jsonBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1024 * 1024) throw issue(413,'Request is too large.');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()); }
  catch { throw issue(400,'Invalid request.'); }
}

export function createAccounts({database, getClientId, origins, verify}) {
  const db = new DatabaseSync(database);
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, email TEXT NOT NULL, state TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0); CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, account TEXT NOT NULL, expires INTEGER NOT NULL);');
  const google = new OAuth2Client();
  const challenges = new Map();
  const verifyCredential = verify || (async (credential, clientId) =>
    (await google.verifyIdToken({idToken:credential,audience:clientId})).getPayload());
  const sessionName = 'dealroom_sid', nonceName = 'dealroom_nonce';
  return async function handle(req,res,route) {
    const cookies = Object.fromEntries((req.headers.cookie || '').split(/;\s*/).map(pair=>pair.split('=')));
    const origin = req.headers.origin;
    const site = origins.find(value=>new URL(value).host===req.headers.host);
    const account = () => db.prepare('SELECT a.* FROM sessions s JOIN accounts a ON a.id=s.account WHERE s.token=? AND s.expires>?')
      .get(hash(cookies[sessionName] || ''), Date.now());
    const cookie = (name,value,age) => name+'='+value+'; HttpOnly; SameSite=Lax; Path=/api/account; Max-Age='+age+(site?.startsWith('https:')?'; Secure':'');
    const send = (status,body,extra={}) => {
      res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra});
      res.end(JSON.stringify(body));
    };
    const profile = row => row ? {user:{id:row.id,email:row.email},state:JSON.parse(row.state),revision:row.revision} : {user:null};
    try {
      if (!site) throw issue(403,'Unknown application origin.');
      const clientId = await getClientId();
      if (req.method === 'GET' && route === '/api/account') {
        return send(200,{clientId:clientId || null,...profile(account())});
      }
      if (origin !== site || req.headers['content-type']?.split(';')[0] !== 'application/json')
        throw issue(403,'Open this action from dealroom.');
      if (req.method === 'POST' && route === '/api/account/challenge') {
        if (!clientId) throw issue(503,'Google sign-in is awaiting setup.');
        for(const [key,expires] of challenges) if(expires<=Date.now()) challenges.delete(key);
        if(challenges.size>=10000) throw issue(429,'Please try signing in again shortly.');
        const nonce = token();
        challenges.set(nonce,Date.now()+300000);
        return send(200,{nonce},{'Set-Cookie':cookie(nonceName,nonce,300)});
      }
      if (req.method === 'POST' && route === '/api/account/google') {
        if (!clientId) throw issue(503,'Google sign-in is awaiting setup.');
        const body = await jsonBody(req);
        const nonce=cookies[nonceName];
        if (!(challenges.get(nonce)>Date.now()) || typeof body?.credential !== 'string' || body.credential.length > 16000)
          throw issue(401,'Please start Google sign-in again.');
        challenges.delete(nonce);
        let payload;
        try { payload = await verifyCredential(body.credential,clientId); }
        catch { throw issue(401,'Google could not verify this sign-in.'); }
        if (payload?.nonce !== cookies[nonceName] || payload.email_verified !== true ||
            typeof payload.sub !== 'string' || !payload.sub || typeof payload.email !== 'string')
          throw issue(401,'Please use a verified Google account and try again.');
        const sid = token();
        db.exec('BEGIN');
        try {
          db.prepare('INSERT INTO accounts(id,email,state) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET email=excluded.email')
            .run(payload.sub,payload.email,JSON.stringify(blank));
          db.prepare('DELETE FROM sessions WHERE expires<=? OR token=?').run(Date.now(),hash(cookies[sessionName] || ''));
          db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(sid),payload.sub,Date.now()+lifetime*1000);
          db.exec('COMMIT');
        } catch(error) {db.exec('ROLLBACK');throw error;}
        return send(200,profile(db.prepare('SELECT * FROM accounts WHERE id=?').get(payload.sub)),
          {'Set-Cookie':[cookie(sessionName,sid,lifetime),cookie(nonceName,'',0)]});
      }
      if (req.method === 'POST' && route === '/api/account/logout') {
        db.prepare('DELETE FROM sessions WHERE token=?').run(hash(cookies[sessionName] || ''));
        return send(200,{user:null},{'Set-Cookie':[cookie(sessionName,'',0),cookie(nonceName,'',0)]});
      }
      if (req.method === 'PUT' && route === '/api/account/state') {
        const row = account();
        if (!row) throw issue(401,'Your session ended. Sign in again.');
        const body = await jsonBody(req);
        if (body?.account !== row.id) throw issue(409,'The active account has changed. Reopen your profile.');
        if (!validState(body.state) || !Number.isSafeInteger(body.revision)) throw issue(400,'Invalid shopping list data.');
        const result = db.prepare('UPDATE accounts SET state=?,revision=revision+1 WHERE id=? AND revision=?')
          .run(JSON.stringify(body.state),row.id,body.revision);
        if (!result.changes) throw issue(409,'Your lists changed in another tab. Please try your edit again.');
        return send(200,{revision:body.revision+1});
      }
      throw issue(404,'Unknown account action.');
    } catch (error) {send(error.status || 500,{error:error.status?error.message:'The account service is unavailable.'});}
  };
}
