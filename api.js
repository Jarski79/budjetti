/* Kirjautuminen, yhteys rajapintaan, offline-jono ja demotila. */
(function () {
  var CFG = window.BUDJETTI_CONFIG || {};
  var DEMO = !CFG.apiUrl || /[?&]demo\b/.test(location.search);

  var Store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = new Uint8Array(16); crypto.getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    var h = Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }

  function err(kind, data) { var e = new Error(kind); e.kind = kind; e.data = data; return e; }

  // ------------------------------------------------------------------ Google sign-in (ID token, 1 h)
  var Auth = {
    token: null, exp: 0, ready: false, waiters: [], onToken: null,
    load: function () {
      var t = Store.get('bq:token', null);
      if (t && t.exp - 60 > Date.now() / 1000) { this.token = t.t; this.exp = t.exp; }
    },
    valid: function () { return DEMO || (!!this.token && this.exp - 60 > Date.now() / 1000); },
    accept: function (credential) {
      try {
        var p = JSON.parse(atob(credential.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        this.token = credential; this.exp = p.exp;
        Store.set('bq:token', { t: credential, exp: p.exp });
      } catch (e) { return; }
      var w = this.waiters; this.waiters = [];
      w.forEach(function (f) { f.ok(); });
      if (this.onToken) this.onToken();
    },
    clear: function () { this.token = null; this.exp = 0; Store.del('bq:token'); },
    start: function (onToken) {
      this.onToken = onToken;
      this.load();
      if (DEMO) return Promise.resolve();
      var self = this;
      return new Promise(function (resolve) {
        var s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client';
        s.async = true;
        s.onload = function () {
          google.accounts.id.initialize({
            client_id: CFG.clientId,
            callback: function (r) { self.accept(r.credential); },
            auto_select: true, cancel_on_tap_outside: false, itp_support: true, use_fedcm_for_prompt: true
          });
          self.ready = true;
          resolve();
        };
        s.onerror = function () { resolve(); };
        document.head.appendChild(s);
      });
    },
    renderButton: function (el) {
      if (DEMO || !this.ready) return;
      el.innerHTML = '';
      google.accounts.id.renderButton(el, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', locale: 'fi', width: 280 });
    },
    /** Silent renewal: resolves when Google hands a new token, rejects if the user has to tap the button. */
    refresh: function () {
      if (DEMO) return Promise.resolve();
      var self = this;
      if (!self.ready) return Promise.reject(err('auth'));
      return new Promise(function (ok, fail) {
        self.waiters.push({ ok: ok, fail: fail });
        google.accounts.id.prompt(function (n) {
          if (n.isNotDisplayed && n.isNotDisplayed() || n.isSkippedMoment && n.isSkippedMoment()) {
            var w = self.waiters; self.waiters = [];
            w.forEach(function (f) { f.fail(err('auth')); });
          }
        });
        setTimeout(function () {
          var i = self.waiters.findIndex(function (f) { return f.ok === ok; });
          if (i >= 0) { self.waiters.splice(i, 1); fail(err('auth')); }
        }, 15000);
      });
    },
    signOut: function () {
      this.clear();
      if (!DEMO && this.ready) google.accounts.id.disableAutoSelect();
    }
  };

  // ------------------------------------------------------------------ transport
  function post(action, payload) {
    if (DEMO) return Demo.handle(action, payload);
    if (navigator.onLine === false) return Promise.reject(err('offline'));
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 20000);
    var body = JSON.stringify(Object.assign({ action: action, token: Auth.token }, payload || {}));
    // text/plain keeps this a "simple" request: Apps Script cannot answer a CORS preflight.
    return fetch(CFG.apiUrl, {
      method: 'POST', body: body, headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow', credentials: 'omit', cache: 'no-store', signal: ctrl.signal
    }).then(function (res) {
      clearTimeout(timer);
      if (!res.ok) throw err('offline');
      return res.json();
    }, function () { clearTimeout(timer); throw err('offline'); }).then(function (data) {
      if (!data || typeof data !== 'object') throw err('offline');
      if (!data.ok && (data.code === 'auth' || data.code === 'expired')) throw err('auth', data);
      if (!data.ok && data.code === 'forbidden') throw err('forbidden', data);
      if (!data.ok && (data.code === 'server' || data.code === 'rate')) throw err('offline', data);
      return data;
    });
  }

  function request(action, payload) {
    var go = function () { return post(action, payload); };
    var first = Auth.valid() ? go() : Auth.refresh().then(go);
    return first.catch(function (e) {
      if (e.kind !== 'auth' || DEMO) throw e;
      Auth.clear();
      return Auth.refresh().then(go);
    });
  }

  // ------------------------------------------------------------------ offline queue (every write goes through it)
  var Queue = {
    items: Store.get('bq:queue', []),
    busy: false,
    listeners: [],
    save: function () { Store.set('bq:queue', this.items); this.emit(); },
    emit: function () { var s = this; this.listeners.forEach(function (f) { f(s.items); }); },
    on: function (f) { this.listeners.push(f); },
    push: function (item) { item.qid = uuid(); item.at = Date.now(); this.items.push(item); this.save(); return item; },
    drop: function (qid) { this.items = this.items.filter(function (i) { return i.qid !== qid; }); this.save(); },
    patch: function (qid, fields) { this.items.forEach(function (i) { if (i.qid === qid) Object.assign(i, fields); }); this.save(); },
    waiting: function () { return this.items.filter(function (i) { return !i.error; }); },
    failed: function () { return this.items.filter(function (i) { return i.error; }); },
    /** Sends queued writes in order. Stops at the first network or sign-in problem; the rest wait. */
    flush: function (onData) {
      var self = this;
      if (self.busy) return Promise.resolve('busy');
      self.busy = true; self.emit();
      var list = self.waiting().slice();
      var stop = null;
      var chain = Promise.resolve();
      list.forEach(function (item) {
        chain = chain.then(function () {
          if (stop) return;
          var payload = item.action === 'delete' ? { id: item.id } : item.action === 'adjust' ? { account: item.account, balance: item.balance, id: item.id } : { entry: item.entry };
          return request(item.action, payload).then(function (data) {
            if (data.ok || data.code === 'notfound' && item.action === 'delete') { self.drop(item.qid); if (data.ok) onData(data); }
            else self.patch(item.qid, { error: data.message + (data.details && data.details.length ? ' ' + data.details.join(' ') : '') });
          }, function (e) { stop = e.kind || 'offline'; });
        });
      });
      return chain.then(function () { self.busy = false; self.emit(); return stop || 'ok'; });
    }
  };

  // ------------------------------------------------------------------ demo backend (no network, local sample data)
  var Demo = {
    offline: false,
    lists: {
      categories: [
        ['Ruokaostokset', 'Ruoka', 'cart'], ['Asuminen', 'Asuminen', 'home'], ['Auto', 'Auto', 'bolt'], ['Ravintolat', 'Ravintolat', 'cutlery'],
        ['Viihde', 'Viihde', 'play'], ['Terveys', 'Terveys', 'heart'], ['Muut menot', 'Muut', 'dots'], ['Vakuutukset', 'Vakuutukset', 'shield'],
        ['Autolaina', 'Autolaina', 'loan'], ['Ruoka kotiin', 'Ruoka tilattuna', 'truck'], ['Matkat', 'Matkat', 'plane'], ['Lahjat', 'Lahjat', 'gift'],
        ['Velat', 'Velat', 'card'], ['Harrastukset', 'Harrastukset', 'star'], ['Lemmikki', 'Lemmikki', 'paw'], ['Puhelin ja netti', 'Puhelin & netti', 'phone'],
        ['Herkut', 'Herkut', 'glass']
      ].map(function (c, i) { return { name: c[0], type: 'Expenses', label: c[1], icon: c[2], order: i + 1 }; }).concat([
        { name: 'Minun palkka', type: 'Income', label: 'Minun palkka', icon: 'dots', order: 30 },
        { name: 'Puolison palkka', type: 'Income', label: 'Puolison palkka', icon: 'dots', order: 31 },
        { name: 'Tuet', type: 'Income', label: 'Tuet', icon: 'dots', order: 32 },
        { name: 'Muut tulot', type: 'Income', label: 'Muut tulot', icon: 'dots', order: 33 },
        { name: 'S-Bonus', type: 'Income', label: 'S-Bonus', icon: 'dots', order: 34 },
        { name: 'Tuottotili', type: 'Savings', label: 'Tuottotili', icon: 'dots', order: 40 },
        { name: 'Rahastot', type: 'Savings', label: 'Rahastot', icon: 'dots', order: 41 },
        { name: 'Muut säästöt', type: 'Savings', label: 'Muut säästöt', icon: 'dots', order: 42 }
      ]),
      accounts: ['Ruokatili', 'Laskutili', 'VS-Tili', 'Oma tili', 'Puolison tili', 'Luottokortti Finnair', 'Luottokortti OP'],
      shops: ['K-Market', 'S-Market', 'Lidl', 'Prisma'],
      carTypes: ['Lataus', 'Huolto', 'Renkaat', 'Pysäköinti', 'Muu'],
      carCategory: 'Auto',
      budgetStart: '2026-12-01',
      bonusCategory: 'S-Bonus'
    },
    budget: { 'Ruokaostokset': 600, 'Asuminen': 1200, 'Auto': 120, 'Ravintolat': 150, 'Viihde': 60, 'Terveys': 50, 'Muut menot': 150, 'Vakuutukset': 300, 'Autolaina': 550, 'Ruoka kotiin': 350, 'Matkat': 300, 'Lahjat': 40, 'Velat': 900, 'Harrastukset': 80, 'Lemmikki': 120, 'Puhelin ja netti': 60, 'Herkut': 80 },
    data: function () {
      var d = Store.get('bq:demo', null);
      if (d) return d;
      var t = new Date();
      var stamp = function (n) { return new Date(Date.now() - n * 86400000).toISOString(); };
      var day = function (n) { var x = new Date(t.getFullYear(), t.getMonth(), Math.max(1, t.getDate() - n), 12); return x.toISOString().slice(0, 10); };
      d = { starts: { 'Ruokatili': [420, stamp(1)], 'Laskutili': [1200, stamp(1)], 'Oma tili': [310, stamp(1)], 'Luottokortti OP': [-120, stamp(1)] }, entries: [
        { id: uuid(), date: day(6), type: 'Income', category: 'Minun palkka', amount: 2100, shop: '', note: '', account: 'Oma tili', carType: '', author: 'Minä', created: stamp(6) },
        { id: uuid(), date: day(0), type: 'Expenses', category: 'Ruokaostokset', amount: 86.4, shop: 'Prisma', note: '', account: 'Ruokatili', carType: '', author: 'Puoliso', created: stamp(0) },
        { id: uuid(), date: day(1), type: 'Expenses', category: 'Auto', amount: 45, shop: '', note: 'Kotilataus', account: 'Laskutili', carType: 'Lataus', author: 'Minä', created: stamp(1) },
        { id: uuid(), date: day(2), type: 'Expenses', category: 'Ravintolat', amount: 38.5, shop: 'Muu', note: 'Lounas', account: 'Luottokortti OP', carType: '', author: 'Minä', created: stamp(2) },
        { id: uuid(), date: day(3), type: 'Expenses', category: 'Ruokaostokset', amount: 312.1, shop: 'K-Market', note: '', account: 'Ruokatili', carType: '', author: 'Puoliso', created: stamp(3) }
      ] };
      Store.set('bq:demo', d);
      return d;
    },
    state: function (extra) {
      var d = this.data();
      var month = new Date().toISOString().slice(0, 7);
      var budget = this.budget;
      var cats = this.lists.categories.filter(function (c) { return c.type === 'Expenses'; }).map(function (c) {
        var spent = d.entries.filter(function (e) { return !e.deleted && (e.type || 'Expenses') === 'Expenses' && e.category === c.name && e.date.slice(0, 7) === month; })
          .reduce(function (a, e) { return a + e.amount; }, 0);
        return { name: c.name, budget: budget[c.name] || 0, spent: Math.round(spent * 100) / 100 };
      });
      var kinds = { 'Ruokatili': 'Käyttötili', 'Laskutili': 'Laskutili', 'VS-Tili': 'Velkatili', 'Oma tili': 'Palkkatili', 'Puolison tili': 'Palkkatili', 'Luottokortti Finnair': 'Luottokortti', 'Luottokortti OP': 'Luottokortti' };
      var starts = d.starts || {};
      var balances = this.lists.accounts.map(function (name) {
        var s = starts[name];
        if (!s) return { name: name, kind: kinds[name] || 'Tili', balance: null, since: '' };
        var bal = s[0];
        d.entries.forEach(function (e) {
          if (e.deleted || String(e.created) <= s[1]) return;
          var a = Number(e.amount) || 0, ty = e.type || 'Expenses';
          if (ty === 'Expenses' && e.account === name) bal -= a;
          if (ty === 'Income' && e.account === name && e.category !== 'S-Bonus') bal += a;
          if (ty === 'Savings' && e.account === name) bal -= a;
          if (ty === 'Transfer') { if (e.account === name) bal -= a; if (e.toAccount === name) bal += a; }
          if (ty === 'Adjustment' && e.account === name) bal += a;
        });
        return { name: name, kind: kinds[name] || 'Tili', balance: Math.round(bal * 100) / 100, since: s[1] };
      });
      var out = {
        ok: true, me: { name: 'Minä' }, balances: balances, mainAccount: 'Ruokatili',
        month: (function () {
          var spent = Math.round(cats.reduce(function (a, c) { return a + c.spent; }, 0) * 100) / 100;
          var mine = d.entries.filter(function (e) { return !e.deleted && e.date.slice(0, 7) === month; });
          var sum = function (f) { return Math.round(mine.filter(f).reduce(function (a, e) { return a + e.amount; }, 0) * 100) / 100; };
          var income = sum(function (e) { return e.type === 'Income'; });
          var savings = sum(function (e) { return e.type === 'Savings' || (e.type === 'Income' && e.category === 'S-Bonus'); });
          return { month: month, budget: cats.reduce(function (a, c) { return a + c.budget; }, 0), spent: spent, income: income, savings: savings,
            available: Math.round((income - spent - savings) * 100) / 100, incomeBudget: 5400, incomeLeft: Math.max(0, 5400 - income), savingsBudget: 200, categories: cats };
        })(),
        recent: d.entries.filter(function (e) { return !e.deleted; }).sort(function (a, b) { return String(b.created).localeCompare(String(a.created)); }).slice(0, 5)
          .map(function (e) { return Object.assign({}, e, { own: e.author === 'Minä', canEdit: e.author === 'Minä' }); })
      };
      return Object.assign(out, extra || {});
    },
    handle: function (action, payload) {
      var self = this;
      return new Promise(function (ok, fail) {
        setTimeout(function () {
          if (self.offline) return fail(err('offline'));
          var d = self.data();
          var e = payload && payload.entry;
          if (action === 'init') return ok(self.state({ lists: self.lists, usage: { 'Ruokaostokset': 9, 'Auto': 3, 'Ravintolat': 4, 'Viihde': 1 } }));
          if (action === 'add' || action === 'update') {
            var amount = Number(String(e.amount).replace(',', '.'));
            if (!(amount >= 0.01 && amount <= 20000)) return ok({ ok: false, code: 'invalid', message: 'Tarkista kirjaus.', details: ['Summan pitää olla 0,01–20000 €.'] });
            if (e.type === 'Transfer' && (!e.toAccount || e.toAccount === e.account)) return ok({ ok: false, code: 'invalid', message: 'Tarkista kirjaus.', details: ['Valitse tili, jolle raha siirtyy.'] });
            var row = Object.assign({}, e, { amount: Math.round(amount * 100) / 100, type: e.type || 'Expenses', category: e.type === 'Transfer' ? 'Siirto' : e.category });
            var old = d.entries.find(function (x) { return x.id === e.id; });
            if (action === 'add') {
              if (old) return ok(self.state({ duplicate: true }));
              d.entries.push(Object.assign(row, { author: 'Minä', created: new Date().toISOString() }));
            } else {
              if (!old || old.deleted) return ok({ ok: false, code: 'notfound', message: 'Kirjausta ei löytynyt.' });
              Object.assign(old, row);
            }
          }
          if (action === 'adjust') {
            var target = Number(String(payload.balance).replace(',', '.'));
            var kindsA = { 'Luottokortti Finnair': 1, 'Luottokortti OP': 1 };
            if (kindsA[payload.account]) target = -Math.abs(target);
            d.starts = d.starts || {};
            var cur = (self.state().balances.find(function (b) { return b.name === payload.account; }) || {}).balance;
            if (cur === null || cur === undefined) d.starts[payload.account] = [target, new Date().toISOString()];
            else if (Math.abs(target - cur) > 0.005) d.entries.push({ id: payload.id, date: new Date().toISOString().slice(0, 10), type: 'Adjustment', category: 'Saldokorjaus', amount: Math.round((target - cur) * 100) / 100, account: payload.account, toAccount: '', author: 'Minä', created: new Date().toISOString() });
          }
          if (action === 'delete') {
            var t = d.entries.find(function (x) { return x.id === payload.id; });
            if (!t || t.deleted) return ok({ ok: false, code: 'notfound', message: 'Kirjausta ei löytynyt.' });
            t.deleted = true;
          }
          Store.set('bq:demo', d);
          ok(self.state({ saved: true }));
        }, 380);
      });
    },
    reset: function () { Store.del('bq:demo'); }
  };

  window.Budjetti = { DEMO: DEMO, CFG: CFG, Store: Store, Auth: Auth, Queue: Queue, Demo: Demo, request: request, uuid: uuid };
})();
