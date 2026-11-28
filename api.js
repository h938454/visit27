// Látogatási portál – adatelérési réteg.
// Egy interfész, két megvalósítás: 'supabase' (éles) és 'demo' (böngészőn belüli, localStorage).
// A felület (app.js) CSAK ezen keresztül ér el adatot.
//
// Interfész (minden metódus Promise-t ad vissza):
//   API.mode                              'supabase' | 'demo'
//   API.ready()                           betöltés (vendor/supabase.js vagy demo-data.js)
//   API.auth.state()                      {stage: 'out'|'enroll'|'verify'|'in', email, factorId?, recovery?}
//   API.auth.signIn(email, jelszo, extra) belépés jelszóval (extra: demóban a szerep)
//   API.auth.signUp(email, jelszo)        regisztráció (csak meghívott, aktív tag e-mail-címével)
//   API.auth.resetPassword(email)         jelszó-visszaállító levél
//   API.auth.updatePassword(jelszo)       új jelszó (aal2 után)
//   API.auth.enroll()                     {factorId, qr, secret, uri} – TOTP-felvétel
//   API.auth.verifyEnroll(factorId, kod)  a felvett TOTP megerősítése (aal2-re lép)
//   API.auth.verify(factorId, kod)        belépéskori TOTP-ellenőrzés (aal2-re lép)
//   API.auth.signOut()
//   API.login()                           belépés rögzítése, visszaadja {email, nev, szerep}
//   API.list(tabla, opciok)               sorok
//   API.insert(tabla, sor)                új sor (visszaadja az elmentett sort)
//   API.update(tabla, id, valtozas, updated_at)   optimista ütközéskezeléssel; ütközéskor ConflictError
//   API.remove(tabla, id, updated_at)     törlés; ütközéskor ConflictError
//   API.exportAll()                       teljes mentés (minden olvasható tábla)
(function () {
  'use strict';
  const CFG = window.PORTAL_CONFIG || {};
  const TABLES = ['settings', 'countries', 'scoring', 'visits', 'commitments', 'contacts', 'members', 'audit_log'];
  const DATA_TABLES = ['countries', 'scoring', 'visits', 'commitments', 'contacts'];

  class ConflictError extends Error {
    constructor(msg, gone) { super(msg || 'Ütközés: valaki más közben módosította ezt a rekordot.'); this.name = 'ConflictError'; this.gone = !!gone; }
  }
  class PermError extends Error { constructor(msg) { super(msg || 'Ehhez nincs jogosultságod.'); this.name = 'PermError'; } }

  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = src; s.async = false;
      s.onload = () => res(true); s.onerror = () => rej(new Error('Nem tölthető be: ' + src));
      document.head.appendChild(s);
    });
  }
  const huErr = e => {
    const m = (e && (e.message || e.msg || e.error_description)) || String(e);
    if (/Invalid login credentials/i.test(m)) return 'Hibás e-mail-cím vagy jelszó.';
    if (/Email not confirmed/i.test(m)) return 'Az e-mail-cím még nincs megerősítve: kattints a regisztrációs levélben kapott linkre.';
    if (/Invalid TOTP|invalid.*code|expired/i.test(m)) return 'Hibás vagy lejárt kód. Írd be az alkalmazásban éppen látható 6 jegyű kódot.';
    if (/row-level security|permission denied|42501/i.test(m)) return 'Ehhez nincs jogosultságod.';
    if (/violates check constraint/i.test(m)) return 'Érvénytelen adat (túl hosszú szöveg vagy nem megengedett érték).';
    if (/Password should be at least/i.test(m)) return 'A jelszó túl rövid (legalább 12 karakter).';
    if (/rate limit/i.test(m)) return 'Túl sok próbálkozás. Várj néhány percet.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'Hálózati hiba: nem érem el a szervert.';
    return m;
  };

  // =====================================================================================
  // Supabase-megvalósítás
  // =====================================================================================
  function makeSupabase() {
    let sb = null, recovery = false;
    const redirect = () => CFG.redirectUrl || (location.origin + location.pathname);
    const api = {
      mode: 'supabase', ConflictError, PermError, huErr,
      async ready() {
        if (!window.supabase) await loadScript('vendor/supabase.js');
        const storage = CFG.kilepesBongeszoBezarasakor === false ? window.localStorage : window.sessionStorage;
        sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
          auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
        });
        sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') recovery = true; });
        return true;
      },
      auth: {
        async state() {
          const { data: { session } } = await sb.auth.getSession();
          if (!session) return { stage: 'out' };
          const email = session.user && session.user.email;
          const { data: aal, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
          if (error) throw new Error(huErr(error));
          if (aal.currentLevel === 'aal2') return { stage: 'in', email, recovery };
          const { data: f, error: e2 } = await sb.auth.mfa.listFactors();
          if (e2) throw new Error(huErr(e2));
          const all = (f.all || f.totp || []).filter(x => x.factor_type === 'totp');
          const ver = all.filter(x => x.status === 'verified');
          if (ver.length) return { stage: 'verify', email, factorId: ver[0].id, recovery };
          return { stage: 'enroll', email, recovery };
        },
        async signIn(email, password) {
          const { error } = await sb.auth.signInWithPassword({ email: String(email).trim().toLowerCase(), password });
          if (error) throw new Error(huErr(error));
          return api.auth.state();
        },
        async signUp(email, password) {
          const { error } = await sb.auth.signUp({ email: String(email).trim().toLowerCase(), password, options: { emailRedirectTo: redirect() } });
          if (error) throw new Error(huErr(error));
          return 'Ha az e-mail-cím szerepel a meghívottak között, megerősítő levelet küldtünk. A linkre kattintva fejezd be a regisztrációt.';
        },
        async resetPassword(email) {
          const { error } = await sb.auth.resetPasswordForEmail(String(email).trim().toLowerCase(), { redirectTo: redirect() });
          if (error) throw new Error(huErr(error));
          return 'Ha a cím regisztrált, elküldtük a jelszó-visszaállító levelet.';
        },
        async updatePassword(password) {
          const { error } = await sb.auth.updateUser({ password });
          if (error) throw new Error(huErr(error));
          recovery = false; return true;
        },
        async enroll() {
          // a korábbi, félbehagyott (nem megerősített) felvételek takarítása
          try {
            const { data: f } = await sb.auth.mfa.listFactors();
            for (const x of (f && f.all) || []) if (x.factor_type === 'totp' && x.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: x.id });
          } catch (e) { /* nem kritikus */ }
          const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Látogatási portál ' + new Date().toISOString().slice(0, 16) });
          if (error) throw new Error(huErr(error));
          return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret, uri: data.totp.uri };
        },
        async verifyEnroll(factorId, code) { return api.auth.verify(factorId, code); },
        async verify(factorId, code) {
          const ch = await sb.auth.mfa.challenge({ factorId });
          if (ch.error) throw new Error(huErr(ch.error));
          const v = await sb.auth.mfa.verify({ factorId, challengeId: ch.data.id, code: String(code).trim() });
          if (v.error) throw new Error(huErr(v.error));
          return api.auth.state();
        },
        async signOut() { try { await sb.auth.signOut(); } catch (e) { /* helyi kijelentkezés */ } try { sessionStorage.clear(); } catch (e) {} }
      },
      async login() {
        const { data, error } = await sb.rpc('portal_belepes');
        if (error) throw new Error(huErr(error));
        return data;
      },
      async list(table, o = {}) {
        if (!TABLES.includes(table)) throw new Error('Ismeretlen tábla');
        if (table === 'audit_log') {
          let q = sb.from('audit_log').select('*').order('ido', { ascending: false }).limit(Math.min(o.limit || 300, 1000));
          if (o.tabla) q = q.eq('tabla', o.tabla);
          if (o.muvelet) q = q.eq('muvelet', o.muvelet);
          if (o.email) q = q.ilike('email', '%' + o.email + '%');
          if (o.tol) q = q.gte('ido', o.tol);
          if (o.ig) q = q.lte('ido', o.ig + 'T23:59:59');
          const { data, error } = await q; if (error) throw new Error(huErr(error)); return data;
        }
        const out = []; const page = 1000;
        for (let from = 0; ; from += page) {
          const { data, error } = await sb.from(table).select('*').order('id').range(from, from + page - 1);
          if (error) throw new Error(huErr(error));
          out.push(...data); if (data.length < page) break;
        }
        return out;
      },
      async insert(table, row) {
        const r = Object.assign({}, row); delete r.updated_at; delete r.created_at; delete r.updated_by;
        const { data, error } = await sb.from(table).insert(r).select();
        if (error) throw new Error(huErr(error));
        if (!data || !data.length) throw new PermError();
        return data[0];
      },
      async update(table, id, patch, updatedAt) {
        const p = Object.assign({}, patch); delete p.id; delete p.updated_at; delete p.created_at; delete p.updated_by;
        const { data, error } = await sb.from(table).update(p).eq('id', id).eq('updated_at', updatedAt).select();
        if (error) throw new Error(huErr(error));
        if (!data || !data.length) {
          const { data: cur } = await sb.from(table).select('id,updated_at').eq('id', id);
          if (!cur || !cur.length) throw new ConflictError('Ütközés: ezt a rekordot közben törölték (vagy nincs jogosultságod).', true);
          throw new ConflictError();
        }
        return data[0];
      },
      async remove(table, id, updatedAt) {
        const { data, error } = await sb.from(table).delete().eq('id', id).eq('updated_at', updatedAt).select('id');
        if (error) throw new Error(huErr(error));
        if (!data || !data.length) throw new ConflictError('Ütközés: a rekordot közben módosították vagy törölték. Töltsd újra.');
        return true;
      },
      async exportAll() {
        const out = { app: 'latogatasi-portal', exportalva: new Date().toISOString(), mod: 'supabase', tablak: {} };
        for (const t of TABLES) {
          try { out.tablak[t] = t === 'audit_log' ? await exportAudit() : await api.list(t); } catch (e) { out.tablak[t] = { hiba: huErr(e) }; }
        }
        return out;
      }
    };
    async function exportAudit() {
      const out = []; const page = 1000;
      for (let from = 0; ; from += page) {
        const { data, error } = await sb.from('audit_log').select('*').order('id').range(from, from + page - 1);
        if (error) throw error; out.push(...data); if (data.length < page) break;
      }
      return out;
    }
    return api;
  }

  // =====================================================================================
  // DEMO-megvalósítás (localStorage) – szerver nélküli kipróbáláshoz
  // =====================================================================================
  function makeDemo() {
    const KEY = 'latogatasi-portal-demo-v1', AKEY = 'latogatasi-portal-demo-auth', EKEY = 'latogatasi-portal-demo-mfa';
    let db = null, lastTs = 0;
    const ts = () => { let t = Date.now(); if (t <= lastTs) t = lastTs + 1; lastTs = t; return new Date(t).toISOString(); };
    const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16)));
    const clone = o => JSON.parse(JSON.stringify(o));
    const ss = { get(k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
    const ls = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
    const delay = (ms = 60) => new Promise(r => setTimeout(r, ms));
    function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* csak memóriában */ } }
    function fresh() {
      const src = window.DEMO_DATA || {};
      const t = ts();
      const d = { hasData: !!window.DEMO_DATA };
      for (const tb of TABLES) d[tb] = [];
      for (const tb of ['settings', 'countries', 'scoring', 'visits', 'commitments', 'contacts'])
        d[tb] = (src[tb] || []).map(r => Object.assign({ created_at: t, updated_at: t, updated_by: null }, clone(r)));
      d.visits.forEach(v => { if (!v.id) v.id = uuid(); });
      d.audit_seq = 0;
      return d;
    }
    function me() { const a = ss.get(AKEY); return a && a.stage === 'in' ? a : null; }
    function role() { const a = me(); if (!a) return null; const m = db.members.find(x => x.email === a.email && x.aktiv); return m ? m.szerep : null; }
    const canRead = () => !!role();
    const canWrite = () => ['admin', 'szerkeszto'].includes(role());
    const isAdmin = () => role() === 'admin';
    function audit(tabla, sor_id, muvelet, regi, uj, who) {
      const a = me();
      db.audit_log.push({ id: ++db.audit_seq, ido: ts(), user_id: null, email: who || (a && a.email) || null, tabla, sor_id: sor_id == null ? null : String(sor_id), muvelet, regi: regi ? clone(regi) : null, uj: uj ? clone(uj) : null });
    }
    function checkWrite(table, row) {
      if (!canRead()) throw new PermError('Nincs aktív tagságod.');
      if (table === 'audit_log') throw new PermError('Az audit-napló nem módosítható.');
      if (table === 'members') { if (!isAdmin()) throw new PermError('Tagokat csak admin kezelhet.'); return; }
      if (table === 'settings' && row && row.csak_admin && !isAdmin()) throw new PermError('Ezt a beállítást csak admin módosíthatja.');
      if (!canWrite()) throw new PermError('Olvasó szereppel nem módosíthatsz.');
    }
    function lenCheck(table, row) {
      for (const [k, v] of Object.entries(row)) {
        if (typeof v === 'string' && v.length > 8000) throw new Error('Érvénytelen adat: a(z) „' + k + '” mező túl hosszú.');
      }
      if ('cim' in row && !String(row.cim || '').trim()) throw new Error('A cím (helyszín) kötelező.');
      if ('szoveg' in row && !String(row.szoveg || '').trim()) throw new Error('A vállalás szövege kötelező.');
      if (table === 'contacts' && 'nev' in row && !String(row.nev || '').trim()) throw new Error('A kapcsolattartó neve kötelező.');
      if (table === 'members' && 'email' in row && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row.email || '')) throw new Error('Érvénytelen e-mail-cím.');
    }
    function lastAdminGuard(old, neu) {
      if (old.szerep === 'admin' && old.aktiv && (!neu || neu.szerep !== 'admin' || !neu.aktiv)) {
        if (!db.members.some(m => m.id !== old.id && m.szerep === 'admin' && m.aktiv)) throw new Error('Legalább egy aktív adminnak maradnia kell.');
      }
    }
    function cascade(visitId) {
      for (const t of ['commitments', 'contacts']) {
        db[t].filter(r => r.visit_id === visitId).forEach(r => audit(t, r.id, 'DELETE', r, null));
        db[t] = db[t].filter(r => r.visit_id !== visitId);
      }
    }
    const api = {
      mode: 'demo', ConflictError, PermError, huErr,
      async ready() {
        // DEMO csak helyi gépen (file://, localhost) és csak helyi demo-data.js-sel indul. Élesen, üres config.js mellett
        // a felület beállítási üzenetet mutat (a repóban nincs és nem is lehet tervadat).
        const local = location.protocol === 'file:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
        if (local) { try { await loadScript('demo-data.js'); } catch (e) { /* nincs helyi demóadat */ } }
        if (!window.DEMO_DATA) { const e = new Error('NINCS_KONFIG'); e.code = 'NINCS_KONFIG'; throw e; }
        let saved = null; try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
        db = saved && saved.visits ? saved : fresh();
        if (!db.audit_log) db.audit_log = [];
        save(); return true;
      },
      hasDemoData() { return !!(db && db.hasData); },
      demoReset() { db = fresh(); save(); },
      // ütközés szimulálása: „egy másik felhasználó” módosítja a rekordot
      async demoSimulate(table, id) {
        const r = db[table].find(x => x.id === id); if (!r) return false;
        const old = clone(r);
        if ('megjegyzes' in r) r.megjegyzes = (r.megjegyzes ? r.megjegyzes + ' ' : '') + '[kolléga módosította]';
        else if ('szoveg' in r) r.szoveg += ' [kolléga]';
        r.updated_at = ts(); audit(table, id, 'UPDATE', old, r, 'kollega@demo.local'); save(); return true;
      },
      auth: {
        async state() {
          const a = ss.get(AKEY); await delay(20);
          if (!a) return { stage: 'out' };
          return a;
        },
        async signIn(email, password, extra) {
          await delay();
          email = String(email || '').trim().toLowerCase();
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Adj meg egy e-mail-címet (DEMO: bármilyen cím jó).');
          if (!password) throw new Error('Adj meg egy jelszót (DEMO: bármilyen jelszó jó).');
          const szerep = (extra && extra.szerep) || 'admin';
          let m = db.members.find(x => x.email === email);
          const t = ts();
          if (!m) { m = { id: uuid(), email, nev: email.split('@')[0], szerep, aktiv: true, user_id: null, utolso_belepes: null, created_at: t, updated_at: t, updated_by: null }; db.members.push(m); audit('members', m.id, 'INSERT', null, m, 'demo-rendszer'); }
          else if (m.szerep !== szerep || !m.aktiv) { const old = clone(m); m.szerep = szerep; m.aktiv = true; m.updated_at = t; audit('members', m.id, 'UPDATE', old, m, 'demo-rendszer'); }
          if (!db.members.some(x => x.szerep === 'admin' && x.aktiv)) {
            db.members.push({ id: uuid(), email: 'admin@demo.local', nev: 'Demo admin', szerep: 'admin', aktiv: true, user_id: null, utolso_belepes: null, created_at: t, updated_at: t, updated_by: null });
          }
          save();
          const enrolled = (ls.get(EKEY) || []).includes(email);
          const st = { stage: enrolled ? 'verify' : 'enroll', email, factorId: 'demo-totp' };
          ss.set(AKEY, st); return st;
        },
        async signUp() { await delay(); return 'DEMO: regisztráció nem kell, a belépési űrlapon bármilyen e-mail-címmel beléphetsz.'; },
        async resetPassword() { await delay(); return 'DEMO: a jelszó-visszaállítás csak éles módban küld levelet.'; },
        async updatePassword() { await delay(); return true; },
        async enroll() {
          await delay();
          const cells = []; let seed = 7;
          for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) { seed = (seed * 9301 + 49297) % 233280; const fin = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13); const on = fin ? (x % 6 === 0 || y % 6 === 0 || (x % 14 >= 2 && x % 14 <= 4 && y % 14 >= 2 && y % 14 <= 4)) : seed / 233280 > .55; if (on) cells.push(`<rect x="${x}" y="${y}" width="1" height="1"/>`); }
          const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 23 23"><rect x="-1" y="-1" width="23" height="23" fill="#fff"/><g fill="#111">${cells.join('')}</g><text x="10.5" y="11.6" font-size="3" text-anchor="middle" fill="#a35a00" font-family="Arial" font-weight="700">DEMO</text></svg>`;
          return { factorId: 'demo-totp', qr: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), secret: 'DEMO DEMO DEMO DEMO', uri: 'otpauth://totp/DEMO' };
        },
        async verifyEnroll(factorId, code) {
          await delay();
          if (String(code).trim() !== '000000') throw new Error('Hibás kód. DEMO módban a kód: 000000.');
          const a = ss.get(AKEY); const l = ls.get(EKEY) || []; if (!l.includes(a.email)) l.push(a.email); ls.set(EKEY, l);
          a.stage = 'in'; ss.set(AKEY, a); return a;
        },
        async verify(factorId, code) { return api.auth.verifyEnroll(factorId, code); },
        async signOut() { try { sessionStorage.removeItem(AKEY); } catch (e) {} }
      },
      async login() {
        await delay();
        const a = me(); if (!a) throw new Error('Nincs bejelentkezve.');
        const m = db.members.find(x => x.email === a.email && x.aktiv);
        if (!m) throw new PermError('Nincs aktív tagság ehhez az e-mail-címhez.');
        m.utolso_belepes = ts(); audit('members', m.id, 'LOGIN', null, { szerep: m.szerep }); save();
        return { email: m.email, nev: m.nev, szerep: m.szerep };
      },
      async list(table, o = {}) {
        await delay(30);
        if (!TABLES.includes(table)) throw new Error('Ismeretlen tábla');
        if (!canRead()) return [];
        if (table === 'audit_log') {
          if (!isAdmin()) return [];
          let r = db.audit_log.slice().reverse();
          if (o.tabla) r = r.filter(x => x.tabla === o.tabla);
          if (o.muvelet) r = r.filter(x => x.muvelet === o.muvelet);
          if (o.email) r = r.filter(x => (x.email || '').includes(o.email));
          if (o.tol) r = r.filter(x => x.ido >= o.tol);
          if (o.ig) r = r.filter(x => x.ido <= o.ig + 'T23:59:59');
          return clone(r.slice(0, o.limit || 300));
        }
        if (table === 'members' && !isAdmin()) { const a = me(); return clone(db.members.filter(m => m.email === a.email)); }
        return clone(db[table]);
      },
      async insert(table, row) {
        await delay();
        checkWrite(table, row); lenCheck(table, row);
        const t = ts();
        const r = Object.assign({}, clone(row), { created_at: t, updated_at: t, updated_by: null });
        if (!r.id) r.id = uuid();
        if (table === 'members') { r.email = String(r.email || '').trim().toLowerCase(); if (db.members.some(m => m.email === r.email)) throw new Error('Ez az e-mail-cím már tag.'); r.aktiv = r.aktiv !== false; }
        if (db[table].some(x => x.id === r.id)) throw new Error('Ilyen azonosító már létezik.');
        db[table].push(r); audit(table, r.id, 'INSERT', null, r); save(); return clone(r);
      },
      async update(table, id, patch, updatedAt) {
        await delay();
        const r = db[table].find(x => x.id === id);
        if (!r) throw new ConflictError('Ütközés: ezt a rekordot közben törölték.', true);
        checkWrite(table, r); lenCheck(table, patch);
        if (r.updated_at !== updatedAt) throw new ConflictError();
        const old = clone(r); const p = clone(patch); delete p.id; delete p.updated_at; delete p.created_at;
        const neu = Object.assign({}, r, p);
        if (table === 'members') { neu.email = String(neu.email).toLowerCase(); lastAdminGuard(old, neu); }
        Object.assign(r, neu, { updated_at: ts() });
        audit(table, id, 'UPDATE', old, r); save(); return clone(r);
      },
      async remove(table, id, updatedAt) {
        await delay();
        const r = db[table].find(x => x.id === id);
        if (!r) throw new ConflictError('Ütközés: a rekordot közben már törölték.', true);
        checkWrite(table, r);
        if (r.updated_at !== updatedAt) throw new ConflictError('Ütközés: a rekordot közben módosították. Töltsd újra.');
        if (table === 'members') lastAdminGuard(r, null);
        if (table === 'visits') cascade(id);
        db[table] = db[table].filter(x => x.id !== id); audit(table, id, 'DELETE', r, null); save(); return true;
      },
      async exportAll() {
        const out = { app: 'latogatasi-portal', exportalva: new Date().toISOString(), mod: 'demo', tablak: {} };
        for (const t of TABLES) out.tablak[t] = t === 'audit_log' ? (isAdmin() ? clone(db.audit_log) : []) : await api.list(t);
        return out;
      }
    };
    return api;
  }

  window.API = (CFG.supabaseUrl && CFG.supabaseAnonKey) ? makeSupabase() : makeDemo();
  window.API.DATA_TABLES = DATA_TABLES;
})();
