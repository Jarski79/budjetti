/* Budjetti – kirjausnäkymä. */
(function () {
  var B = window.Budjetti, Store = B.Store, Queue = B.Queue, Auth = B.Auth;
  var $ = function (id) { return document.getElementById(id); };
  var WEEKDAYS = ['Su', 'Ma', 'Ti', 'Ke', 'To', 'Pe', 'La'];
  var MONTHS = ['Tammikuu', 'Helmikuu', 'Maaliskuu', 'Huhtikuu', 'Toukokuu', 'Kesäkuu', 'Heinäkuu', 'Elokuu', 'Syyskuu', 'Lokakuu', 'Marraskuu', 'Joulukuu'];
  var ACCENTS = ['#C6F16B', '#B9A7FF', '#7FE0D0', '#FFB86B'];
  var TILES = 7;
  var TYPES = {
    Expenses: { title: 'Uusi ostos', save: 'Tallenna ostos', account: 'Maksettu tililtä', pick: 'Valitse maksutili' },
    Income: { title: 'Uusi tulo', save: 'Tallenna tulo', account: 'Tuli tilille', pick: 'Valitse tili' },
    Savings: { title: 'Uusi säästö', save: 'Tallenna säästö', account: 'Siirretty tililtä', pick: 'Valitse tili' },
    Transfer: { title: 'Uusi siirto', save: 'Tallenna siirto', account: 'Miltä tililtä', pick: 'Valitse tili' }
  };

  var S = {
    me: null, lists: null, month: null, recent: [], usage: {}, loadedAt: 0, balances: null, mainAccount: 'Ruokatili', view: 'app',
    form: { type: 'Expenses', toAccount: '', amount: '', category: '', carType: '', shop: '', custom: false, account: '', note: '', date: today() }
  };

  // ------------------------------------------------------------------ helpers
  function today() { return iso(new Date()); }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function parseIso(s) { var p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function addDays(s, n) { var d = parseIso(s); d.setDate(d.getDate() + n); return iso(d); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var nf0 = new Intl.NumberFormat('fi-FI', { maximumFractionDigits: 0 });
  var nf2 = new Intl.NumberFormat('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function eur(n, dec) { return (dec ? nf2 : nf0).format(Math.round(Number(n) * 100) / 100) + ' €'; }
  function dayLabel(s) {
    if (s === today()) return 'Tänään';
    if (s === addDays(today(), -1)) return 'Eilen';
    var d = parseIso(s);
    return WEEKDAYS[d.getDay()] + ' ' + d.getDate() + '.' + (d.getMonth() + 1) + '.';
  }
  function amountValue(text) {
    var s = String(text || '').replace(/\s/g, '').replace(',', '.');
    if (!/^\d{1,5}(\.\d{1,2})?$/.test(s)) return NaN;
    return Number(s);
  }
  function category(name, type) {
    var list = S.lists && S.lists.categories || [];
    return list.find(function (c) { return c.name === name && (!type || !c.type || c.type === type); }) || list.find(function (c) { return c.name === name; });
  }
  function catIcon(c, type) {
    if (c && c.icon && c.icon !== 'dots') return c.icon;
    var t = (c && c.type) || type;
    if (S.lists && c && c.name === S.lists.bonusCategory) return 'coins';
    return t === 'Income' ? 'wallet' : t === 'Savings' ? 'piggy' : (c ? c.icon : 'dots');
  }
  function accountKey(type) { return 'bq:account:' + (S.me ? S.me.name : '') + (type && type !== 'Expenses' ? ':' + type : ''); }
  function accountLabel(a) { return a.replace(/^Luottokortti\s+/i, ''); }
  function accountIcon(a) { return /^Luottokortti/i.test(a) ? 'card' : /^Käteinen/i.test(a) ? 'cash' : 'wallet'; }
  function vibrate(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* not supported */ } }

  var toastTimer = null;
  function toast(text, bad) {
    var t = $('toast');
    t.textContent = text; t.className = 'toast' + (bad ? ' bad' : ''); t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, bad ? 5000 : 2600);
  }

  // ------------------------------------------------------------------ data from the server
  function apply(data) {
    if (!data || !data.ok) return;
    if (data.me) S.me = data.me;
    if (data.lists) S.lists = data.lists;
    if (data.usage) S.usage = data.usage;
    if (data.month) S.month = data.month;
    if (data.recent) S.recent = data.recent;
    if (data.balances) S.balances = data.balances;
    if (data.mainAccount) S.mainAccount = data.mainAccount;
    S.loadedAt = Date.now();
    Store.set('bq:cache', { me: S.me, lists: S.lists, usage: S.usage, month: S.month, recent: S.recent, balances: S.balances, mainAccount: S.mainAccount, at: S.loadedAt });
    if (!S.form.account && S.me) S.form.account = Store.get(accountKey(S.form.type), '');
    renderAll();
  }

  function load() {
    return B.request('init').then(function (data) {
      if (data.ok) apply(data);
      return flush();
    }, handleTransportError);
  }

  function flush() {
    return Queue.flush(apply).then(function (r) {
      if (r === 'auth') needSignIn('Kirjaudu uudelleen, niin odottavat kirjaukset lähtevät.');
      if (r === 'forbidden') forbidden();
      renderBanner(); renderMonth(); renderRecent(); renderAccountsView();
    });
  }

  function handleTransportError(e) {
    if (e && e.kind === 'forbidden') return forbidden();
    if (e && e.kind === 'auth') return needSignIn();
    renderBanner();
  }

  // ------------------------------------------------------------------ screens
  function showApp() { $('signin').hidden = true; $('tabbar').hidden = false; setView(S.view); }
  function setView(v) {
    S.view = v === 'accountsView' ? 'accountsView' : 'app';
    $('app').hidden = S.view !== 'app';
    $('accountsView').hidden = S.view !== 'accountsView';
    document.querySelectorAll('#tabbar [data-view]').forEach(function (b) {
      if (b.dataset.view === S.view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    if (S.view === 'accountsView') renderAccountsView();
    window.scrollTo(0, 0);
  }
  function showSignIn(msg) {
    $('app').hidden = true; $('accountsView').hidden = true; $('tabbar').hidden = true; $('signin').hidden = false;
    $('signinMsg').textContent = msg || '';
    if (B.DEMO) { $('demoBtn').hidden = false; $('gsiButton').hidden = true; }
    else Auth.renderButton($('gsiButton'));
  }
  function needSignIn(msg) {
    if (!S.lists) return showSignIn(msg);
    S.needAuth = true;
    renderBanner();
  }
  function forbidden() {
    Auth.signOut();
    Store.del('bq:cache');
    S.lists = null;
    showSignIn('Tällä Google-tilillä ei ole oikeutta. Kirjaudu omalla tililläsi.');
  }

  // ------------------------------------------------------------------ rendering
  function renderAll() {
    renderType(); renderHeader(); renderMonth(); renderCats(); renderCarTypes(); renderShops(); renderAccounts(); renderDate(); renderRecent(); renderBanner(); renderSave(); renderAccountsView();
  }

  function renderType() {
    var ty = S.form.type;
    document.querySelectorAll('#types [data-type]').forEach(function (b) { b.setAttribute('aria-checked', String(b.dataset.type === ty)); });
    $('title').textContent = TYPES[ty].title;
    $('accountLabel').textContent = TYPES[ty].account;
    $('shopBlock').hidden = ty !== 'Expenses';
    $('catBlock').hidden = ty === 'Transfer';
    $('toBlock').hidden = ty !== 'Transfer';
  }

  function renderHeader() {
    var d = new Date();
    $('today').textContent = WEEKDAYS[d.getDay()] + ' ' + d.getDate() + '.' + (d.getMonth() + 1) + '.';
    var name = S.me ? S.me.name : '';
    $('userName').textContent = name;
    $('userInitial').textContent = name ? name.charAt(0).toUpperCase() : '·';
    $('foot').textContent = B.DEMO ? 'Demotila · esimerkkidata, ei yhteyttä budjettiin' : (S.loadedAt ? 'Päivitetty ' + new Date(S.loadedAt).toLocaleTimeString('fi-FI', { hour: '2-digit', minute: '2-digit' }) : '');
  }

  /** How an entry changes an account (same rule as the server). Cards hold a negative balance = debt. */
  function effect(r, acc) {
    var a = amountValue(r.amount); if (!(a > 0)) return 0;
    var bonus = S.lists ? S.lists.bonusCategory : '';
    var ty = r.type || 'Expenses', d = 0;
    if (ty === 'Expenses' && r.account === acc) d -= a;
    if (ty === 'Income' && r.account === acc && !(bonus && r.category === bonus)) d += a;
    if (ty === 'Savings' && r.account === acc) d -= a;
    if (ty === 'Transfer') { if (r.account === acc) d -= a; if (r.toAccount === acc) d += a; }
    return d;
  }

  /** Server balances + entries still waiting in the queue. */
  function liveBalances() {
    return (S.balances || []).map(function (b) {
      var bal = b.balance;
      if (bal !== null) Queue.items.forEach(function (q) { if (q.action === 'add' && !q.error && q.entry) bal += effect(q.entry, b.name); });
      return Object.assign({}, b, { balance: bal === null ? null : Math.round(bal * 100) / 100 });
    });
  }
  function mainBalance() { return liveBalances().find(function (b) { return b.name === S.mainAccount; }); }

  /** Expenses waiting in the queue count towards this month right away. */
  function pendingSpend() {
    var month = today().slice(0, 7), total = 0, byCat = {}, income = 0, savings = 0;
    var bonus = S.lists ? S.lists.bonusCategory : '';
    Queue.items.forEach(function (q) {
      if (q.action !== 'add' || q.error || !q.entry || q.entry.date.slice(0, 7) !== month || q.entry.type === 'Transfer') return;
      var a = amountValue(q.entry.amount); if (!(a > 0)) return;
      var ty = q.entry.type || 'Expenses';
      if (ty === 'Income') { income += a; if (bonus && q.entry.category === bonus) savings += a; }
      else if (ty === 'Savings') savings += a;
      else { total += a; byCat[q.entry.category] = (byCat[q.entry.category] || 0) + a; }
    });
    return { total: total, byCat: byCat, income: income, savings: savings };
  }

  function renderMonth() {
    var el = $('monthCard');
    if (!S.month) { el.innerHTML = '<div class="skeleton"></div>'; return; }
    var p = pendingSpend();
    var spent = S.month.spent + p.total, budget = S.month.budget, left = budget - spent;
    var pct = budget > 0 ? Math.min(100, spent / budget * 100) : 0;
    var m = parseIso(S.month.month + '-01').getMonth();
    var html;
    var mb = S.balances ? mainBalance() : null;
    if (mb) {
      var mbv = mb.balance;
      html = '<div class="month-head"><span class="muted small">' + MONTHS[m] + '</span>' +
        '<span class="muted small">' + (left >= 0 ? 'budjettia jäljellä <strong>' + eur(left) + '</strong>' : 'budjetti ylittyi <strong class="over">' + eur(-left) + '</strong>') + '</span></div>' +
        '<div class="avail"><span class="avail-label">Rahaa käytettävissä · ' + esc(mb.name) + '</span>' +
        (mbv === null ? '<button type="button" class="btn-ghost" data-goto="accountsView" style="height:44px;margin-top:6px">Aseta ' + esc(mb.name) + 'n saldo</button>'
          : '<span class="avail-value' + (mbv < 0 ? ' over' : '') + '">' + eur(mbv) + '</span>') + '</div>' +
        '<div class="bar-label"><span>Menot ' + eur(spent) + ' / ' + eur(budget) + '</span><span>' + Math.round(pct) + ' %</span></div>' +
        '<div class="bar' + (left < 0 ? ' over' : '') + '"><i style="width:' + pct.toFixed(1) + '%"></i></div>';
    } else if (typeof S.month.available === 'number') {
      // real money in hand this month: income received − expenses − savings (queued purchases included)
      var avail = S.month.available - p.total + p.income - p.savings;
      html = '<div class="month-head"><span class="muted small">' + MONTHS[m] + '</span>' +
        '<span class="muted small">' + (left >= 0 ? 'budjettia jäljellä <strong>' + eur(left) + '</strong>' : 'budjetti ylittyi <strong class="over">' + eur(-left) + '</strong>') + '</span></div>' +
        '<div class="avail"><span class="avail-label">Rahaa käytettävissä</span><span class="avail-value' + (avail < 0 ? ' over' : '') + '">' + eur(avail) + '</span></div>' +
        '<div class="flow"><span>Tulot <b>' + eur(S.month.income + p.income) + '</b></span><span>Menot <b>' + eur(spent) + '</b></span><span>Säästöt <b>' + eur(S.month.savings + p.savings) + '</b></span></div>' +
        (S.month.incomeLeft - p.income > 0 ? '<div class="coming">' + Icon('clock') + '<span>Tuloja vielä tulossa <b>' + eur(S.month.incomeLeft - p.income) + '</b></span></div>' : '') +
        '<div class="bar-label"><span>Menot ' + eur(spent) + ' / ' + eur(budget) + '</span><span>' + Math.round(pct) + ' %</span></div>' +
        '<div class="bar' + (left < 0 ? ' over' : '') + '"><i style="width:' + pct.toFixed(1) + '%"></i></div>';
    } else {
      html = '<div class="month-head"><span class="muted small">' + MONTHS[m] + '</span>' +
        '<span class="muted small">' + (left >= 0 ? 'jäljellä <strong>' + eur(left) + '</strong>' : 'yli <strong class="over">' + eur(-left) + '</strong>') + '</span></div>' +
        '<div class="month-total">' + eur(spent) + ' <span>/ ' + eur(budget) + '</span></div>' +
        '<div class="bar' + (left < 0 ? ' over' : '') + '"><i style="width:' + pct.toFixed(1) + '%"></i></div>';
    }
    var c = S.form.type === 'Expenses' && S.form.category && S.month.categories.find(function (x) { return x.name === S.form.category; });
    if (S.form.type === 'Transfer') {
      html += '<div class="cat-line"><span>Siirto omien tilien välillä</span><span>ei vaikuta budjettiin</span></div><div class="bar thin"><i style="width:0"></i></div>';
    } else if (S.form.type !== 'Expenses' && typeof S.month.income === 'number') {
      var isInc = S.form.type === 'Income';
      var got = isInc ? S.month.income + p.income : S.month.savings + p.savings;
      var plan = isInc ? S.month.incomeBudget : S.month.savingsBudget;
      var gp = plan > 0 ? Math.min(100, got / plan * 100) : 0;
      var isBonus = isInc && S.lists && S.form.category === S.lists.bonusCategory;
      html += '<div class="cat-line"><span><b>' + (isInc ? 'Tulot' : 'Säästöt') + '</b> ' + eur(got) + (plan ? ' / ' + eur(plan) : '') + '</span>' +
        '<span>' + (isBonus ? 'lasketaan myös säästöksi' : (plan ? (got >= plan ? 'tavoite täynnä' : 'puuttuu ' + eur(plan - got)) : '')) + '</span></div>' +
        '<div class="bar thin"><i style="width:' + gp.toFixed(1) + '%"></i></div>';
    } else if (c) {
      var cs = c.spent + (p.byCat[c.name] || 0), cl = c.budget - cs, cp = c.budget > 0 ? Math.min(100, cs / c.budget * 100) : (cs > 0 ? 100 : 0);
      var label = (category(c.name, 'Expenses') || {}).label || c.name;
      html += '<div class="cat-line"><span><b>' + esc(label) + '</b> ' + eur(cs) + ' / ' + eur(c.budget) + '</span>' +
        '<span class="' + (cl < 0 ? 'over' : '') + '">' + (cl >= 0 ? 'jäljellä ' + eur(cl) : 'yli ' + eur(-cl)) + '</span></div>' +
        '<div class="bar thin' + (cl < 0 ? ' over' : '') + '"><i style="width:' + cp.toFixed(1) + '%"></i></div>';
    } else {
      // same height as the category line, so the tiles below never jump under a finger
      html += '<div class="cat-line"><span>Valitse kategoria, niin näet sen tilanteen</span><span></span></div><div class="bar thin"><i style="width:0"></i></div>';
    }
    el.innerHTML = html;
    // let the bars animate from their previous width
    requestAnimationFrame(function () { el.querySelectorAll('.bar > i').forEach(function (i) { i.style.width = i.style.width; }); });
  }

  function orderedCategories() {
    var ty = S.form.type;
    var list = (S.lists ? S.lists.categories : []).filter(function (c) { return (c.type || 'Expenses') === ty; });
    var use = function (c) { return S.usage[ty + '|' + c.name] || (ty === 'Expenses' ? S.usage[c.name] : 0) || 0; };
    list.sort(function (a, b) { return use(b) - use(a) || a.order - b.order; });
    return list;
  }

  function renderCats() {
    var el = $('cats');
    if (!S.lists) { el.innerHTML = new Array(8).join('<div class="tile skeleton"></div>') + '<div class="tile skeleton"></div>'; return; }
    var all = orderedCategories();
    var shown = all.length <= TILES + 1 ? all.slice() : all.slice(0, TILES);
    if (S.form.category && !shown.some(function (c) { return c.name === S.form.category; })) {
      shown[shown.length - 1] = category(S.form.category, S.form.type);
    }
    var rest = all.length - shown.length;
    el.innerHTML = shown.map(function (c) {
      return '<button type="button" class="tile" role="radio" aria-checked="' + (c.name === S.form.category) + '" data-cat="' + esc(c.name) + '">' +
        Icon(catIcon(c, S.form.type)) + '<span>' + esc(c.label) + '</span></button>';
    }).join('') + (rest > 0 ? '<button type="button" class="tile more" data-more="1">' + Icon('plus') + '<span>' + rest + ' muuta</span></button>' : '');
    $('catHint').textContent = S.form.category ? '' : 'valitse yksi';
  }

  function renderCarTypes() {
    var el = $('carTypes');
    var show = S.lists && S.form.type === 'Expenses' && S.form.category && S.form.category === S.lists.carCategory;
    if (!show) { el.hidden = true; S.form.carType = ''; return; }
    var was = el.hidden;
    el.hidden = false;
    if (was) { el.classList.remove('reveal'); void el.offsetWidth; el.classList.add('reveal'); }
    el.innerHTML = S.lists.carTypes.map(function (t) {
      return '<button type="button" class="chip" role="radio" aria-checked="' + (S.form.carType === t) + '" data-car="' + esc(t) + '">' + esc(t) + '</button>';
    }).join('');
  }

  function renderShops() {
    var el = $('shops');
    var shops = S.lists ? S.lists.shops : [];
    el.innerHTML = shops.map(function (s) {
      return '<button type="button" class="chip" role="radio" aria-checked="' + (!S.form.custom && S.form.shop === s) + '" data-shop="' + esc(s) + '">' + esc(s) + '</button>';
    }).join('') + '<button type="button" class="chip" role="radio" aria-checked="' + S.form.custom + '" data-shop-custom="1">+ Muu</button>';
    $('customShop').hidden = !S.form.custom;
  }

  function renderAccounts() {
    var el = $('accounts');
    var accounts = S.lists ? S.lists.accounts.slice() : [];
    var last = S.me ? Store.get(accountKey(S.form.type), '') : '';
    if (last && accounts.indexOf(last) > 0) { accounts.splice(accounts.indexOf(last), 1); accounts.unshift(last); }
    el.innerHTML = accounts.map(function (a) {
      return '<button type="button" class="chip" role="radio" aria-checked="' + (S.form.account === a) + '" data-account="' + esc(a) + '">' + Icon(accountIcon(a)) + esc(accountLabel(a)) + '</button>';
    }).join('');
    var to = $('toAccounts');
    if (S.form.type !== 'Transfer') { to.innerHTML = ''; return; }
    var targets = (S.lists ? S.lists.accounts : []).filter(function (a) { return a !== S.form.account; });
    if (S.form.toAccount === S.form.account) S.form.toAccount = '';
    to.innerHTML = targets.map(function (a) {
      return '<button type="button" class="chip" role="radio" aria-checked="' + (S.form.toAccount === a) + '" data-to="' + esc(a) + '">' + Icon(accountIcon(a)) + esc(accountLabel(a)) + '</button>';
    }).join('');
  }

  function renderDate() {
    var input = $('date');
    if (S.lists) input.min = S.lists.budgetStart;
    input.max = addDays(today(), 31);
    input.value = S.form.date;
    $('dateLabel').textContent = dayLabel(S.form.date);
  }

  function missing() {
    var a = amountValue(S.form.amount);
    if (!S.lists) return 'Ladataan…';
    if (!(a >= 0.01)) return 'Kirjoita summa';
    if (a > 20000) return 'Summa on liian suuri';
    if (S.form.type !== 'Transfer' && !S.form.category) return 'Valitse kategoria';
    if (!S.form.account) return TYPES[S.form.type].pick;
    if (S.form.type === 'Transfer' && !S.form.toAccount) return 'Valitse kohdetili';
    return '';
  }

  function renderSave() {
    var m = missing();
    var btn = $('save');
    if (btn.classList.contains('busy') || btn.classList.contains('done')) return;
    btn.disabled = !!m;
    $('saveLabel').textContent = m || TYPES[S.form.type].save;
  }

  function renderRecent() {
    var el = $('recent');
    if (!S.lists) { el.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>'; return; }
    var hidden = {}, edited = {};
    Queue.items.forEach(function (q) {
      if (q.action === 'delete') hidden[q.id] = true;
      if (q.action === 'update') edited[q.entry.id] = q;
    });
    var pending = Queue.items.filter(function (q) { return q.action === 'add'; }).slice().reverse().map(function (q) {
      return Object.assign({}, q.entry, { amount: amountValue(q.entry.amount), author: S.me ? S.me.name : '', own: true, canEdit: true, pending: true, qid: q.qid, error: q.error });
    });
    var rows = pending.concat(S.recent.filter(function (r) { return !hidden[r.id]; }).map(function (r) {
      return edited[r.id] ? Object.assign({}, r, edited[r.id].entry, { amount: amountValue(edited[r.id].entry.amount), pending: true }) : r;
    })).slice(0, 5);
    if (!rows.length) { el.innerHTML = '<div class="empty">Ei vielä kirjauksia tässä kuussa.</div>'; return; }
    el.innerHTML = rows.map(function (r) {
      var c = category(r.category, r.type);
      var title = [r.shop, c ? c.label : r.category].filter(Boolean).join(' · ');
      var sub = [dayLabel(r.date), r.author, r.account ? accountLabel(r.account) : ''].filter(Boolean).join(' · ');
      var icon = catIcon(c, r.type);
      if (r.type === 'Transfer') { title = accountLabel(r.account) + ' → ' + accountLabel(r.toAccount || ''); sub = [dayLabel(r.date), r.author, 'siirto'].join(' · '); icon = 'transfer'; }
      if (r.type === 'Adjustment') { title = 'Saldokorjaus · ' + accountLabel(r.account); sub = [dayLabel(r.date), r.author].join(' · '); icon = 'receipt'; }
      var tag = r.error ? '<span class="tag">Vaatii korjausta</span>' : r.pending ? '<span class="tag">Odottaa lähetystä</span>' : '';
      var sign = r.type === 'Income' || (r.type === 'Adjustment' && r.amount > 0) ? '+' : '';
      return '<button type="button" class="row' + (r.own ? ' own' : '') + (r.pending ? ' pending' : '') + (r.type === 'Income' ? ' income' : '') + (r.type === 'Savings' ? ' savings' : '') + (r.type === 'Transfer' || r.type === 'Adjustment' ? ' transfer' : '') + '"' +
        (r.canEdit ? ' data-edit="' + esc(r.qid || r.id) + '"' + (r.qid ? ' data-queued="1"' : '') : ' disabled') + '>' +
        '<span class="row-icon">' + Icon(icon) + '</span>' +
        '<span class="row-main"><span class="row-title">' + esc(title || r.category) + '</span><span class="row-sub">' + esc(sub) + '</span>' + tag + '</span>' +
        '<span class="row-amount">' + sign + eur(r.amount, true) + '</span></button>';
    }).join('');
  }

  function renderBanner() {
    var el = $('banner');
    var failed = Queue.failed().length, waiting = Queue.waiting().length;
    var html = '', bad = false;
    if (failed) { bad = true; html = Icon('alert') + '<span>' + failed + (failed === 1 ? ' kirjaus vaatii' : ' kirjausta vaativat') + ' korjausta</span><button type="button" data-fix="1">Näytä</button>'; }
    else if (S.needAuth && waiting) html = Icon('alert') + '<span>' + waiting + ' odottaa – kirjaudu uudelleen</span><button type="button" data-relogin="1">Kirjaudu</button>';
    else if (waiting && Queue.busy) html = Icon('refresh') + '<span>Lähetetään ' + waiting + '…</span>';
    else if (waiting) html = Icon('cloudOff') + '<span>Ei yhteyttä · ' + waiting + (waiting === 1 ? ' kirjaus odottaa' : ' kirjausta odottaa') + ' lähetystä</span><button type="button" data-retry="1">Yritä</button>';
    el.hidden = !html;
    el.className = 'banner' + (bad ? ' bad' : '');
    el.innerHTML = html;
  }

  // ------------------------------------------------------------------ the form
  function onAmountInput() {
    var input = $('amount');
    var v = input.value.replace(/\./g, ',').replace(/[^\d,]/g, '');
    var parts = v.split(',');
    v = parts[0].slice(0, 5) + (parts.length > 1 ? ',' + parts.slice(1).join('').slice(0, 2) : '');
    if (v !== input.value) input.value = v;
    S.form.amount = v;
    input.className = v.length > 7 ? 'longer' : v.length > 5 ? 'long' : '';
    $('amountHint').textContent = '';
    renderSave();
  }

  function resetForm() {
    if (S.form.type !== 'Transfer') { S.form.type = 'Expenses'; S.form.account = S.me ? Store.get(accountKey('Expenses'), '') : ''; }
    S.form.toAccount = ''; S.form.amount = ''; S.form.category = ''; S.form.carType = ''; S.form.shop = ''; S.form.custom = false; S.form.note = ''; S.form.date = today();
    $('amount').value = ''; $('amount').className = ''; $('note').value = ''; $('customShop').value = '';
    renderAll();
  }

  function currentEntry(id) {
    return {
      id: id || B.uuid(), date: S.form.date, type: S.form.type, amount: S.form.amount, category: S.form.category,
      carType: S.form.type === 'Expenses' ? S.form.carType : '', shop: S.form.type !== 'Expenses' ? '' : (S.form.custom ? $('customShop').value.trim() : S.form.shop), account: S.form.account,
      toAccount: S.form.type === 'Transfer' ? S.form.toAccount : '', note: $('note').value.trim()
    };
  }

  function save() {
    if (missing()) return;
    var btn = $('save');
    var entry = currentEntry();
    if (S.me) Store.set(accountKey(entry.type), entry.account);
    Queue.push({ action: 'add', entry: entry });
    celebrate(btn, entry);
    btn.classList.add('done'); btn.disabled = true;
    $('saveLabel').textContent = navigator.onLine === false && !B.DEMO ? 'Tallennettu puhelimeen' : 'Tallennettu!';
    vibrate(25);
    setTimeout(function () { btn.classList.remove('done'); resetForm(); }, 1100);
    renderMonth(); renderRecent(); renderBanner();
    flush();
  }

  function celebrate(btn, entry) {
    var r = btn.getBoundingClientRect();
    var x = r.left + r.width / 2, y = r.top + r.height / 2;
    var burst = $('burst');
    var accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    var html = '<span class="ring" style="left:' + x + 'px;top:' + y + 'px"></span>';
    for (var i = 0; i < 14; i++) {
      var a = Math.PI * 2 * i / 14 + Math.random() * .3, d = 70 + Math.random() * 60;
      html += '<span class="dot" style="left:' + x + 'px;top:' + y + 'px;background:' + (i % 2 ? '#B9A7FF' : accent) + ';--dx:' + (Math.cos(a) * d).toFixed(0) + 'px;--dy:' + (Math.sin(a) * d - 20).toFixed(0) + 'px"></span>';
    }
    html += '<span class="float" style="left:' + x + 'px;top:' + (r.top - 34) + 'px">' + eur(amountValue(entry.amount), true) + '</span>';
    burst.innerHTML = html;
    setTimeout(function () { burst.innerHTML = ''; }, 1200);
  }

  // ------------------------------------------------------------------ bottom sheet
  function openSheet(html, onReady) {
    $('sheetBody').innerHTML = html;
    $('sheet').hidden = false; $('sheetBack').hidden = false;
    document.body.style.overflow = 'hidden';
    if (onReady) onReady($('sheetBody'));
  }
  function closeSheet() {
    $('sheet').hidden = true; $('sheetBack').hidden = true; $('sheetBody').innerHTML = '';
    document.body.style.overflow = '';
  }

  function moreCategories() {
    var spent = {};
    (S.month ? S.month.categories : []).forEach(function (c) { spent[c.name] = c; });
    var html = '<h2>Kaikki kategoriat</h2><div class="grid">' + orderedCategories().slice().sort(function (a, b) { return a.order - b.order; }).map(function (c) {
      var m = S.form.type === 'Expenses' ? spent[c.name] : null, left = m ? m.budget - m.spent : 0;
      return '<button type="button" class="tile" role="radio" aria-checked="' + (c.name === S.form.category) + '" data-pick="' + esc(c.name) + '">' + Icon(catIcon(c, S.form.type)) +
        '<span>' + esc(c.label) + '</span>' + (m && m.budget ? '<small>' + (left >= 0 ? eur(left) + ' jäljellä' : eur(-left) + ' yli') + '</small>' : '') + '</button>';
    }).join('') + '</div>';
    openSheet(html, function (body) {
      body.addEventListener('click', function (e) {
        var t = e.target.closest('[data-pick]'); if (!t) return;
        S.form.category = t.dataset.pick; S.form.carType = '';
        closeSheet(); renderCats(); renderCarTypes(); renderMonth(); renderSave();
      });
    });
  }

  function editForm(r, queued) {
    var rtype = r.type || 'Expenses';
    var cats = S.lists.categories.filter(function (c) { return (c.type || 'Expenses') === rtype; }).sort(function (a, b) { return a.order - b.order; });
    var opt = function (list, val, label) { return list.map(function (x) { var v = typeof x === 'string' ? x : x.name; return '<option value="' + esc(v) + '"' + (v === val ? ' selected' : '') + '>' + esc(label ? label(x) : v) + '</option>'; }).join(''); };
    var isCar = rtype === 'Expenses' && r.category === S.lists.carCategory;
    if (rtype === 'Adjustment') {
      openSheet('<h2>Saldokorjaus</h2><p class="muted">' + esc(accountLabel(r.account) + ' · ' + (r.amount > 0 ? '+' : '') + eur(r.amount, true) + ' · ' + dayLabel(r.date)) +
        '</p><p class="muted small">Korjausta ei muokata. Jos se oli väärin, poista se ja aseta saldo uudelleen Tilit-näkymässä.</p>' +
        '<div class="actions"><button type="button" class="btn-ghost" id="dNo">Peruuta</button><button type="button" class="btn-danger" id="dYes">Poista korjaus</button></div>', function () {
        $('dNo').onclick = closeSheet;
        $('dYes').onclick = function () { Queue.push({ action: 'delete', id: r.id }); closeSheet(); renderAll(); toast('Korjaus poistettu.'); flush(); };
      });
      return;
    }
    var isTr = rtype === 'Transfer';
    var html = '<h2>Muokkaa ' + (rtype === 'Income' ? 'tuloa' : rtype === 'Savings' ? 'säästöä' : isTr ? 'siirtoa' : 'ostosta') + '</h2><div class="stack">' +
      (r.error ? '<div class="banner bad">' + Icon('alert') + '<span>' + esc(r.error) + '</span></div>' : '') +
      '<label class="lbl">Summa (€)<input class="field" id="eAmount" inputmode="decimal" value="' + esc(isNaN(Number(r.amount)) ? String(r.amount) : Number(r.amount).toFixed(2).replace('.', ',')) + '"></label>' +
      '<label class="lbl">Päivä<input class="field" id="eDate" type="date" value="' + esc(r.date) + '" min="' + esc(S.lists.budgetStart) + '" max="' + addDays(today(), 31) + '"></label>' +
      (isTr ? '' : '<label class="lbl">Kategoria<select class="field" id="eCat">' + opt(cats, r.category, function (c) { return c.label; }) + '</select></label>') +
      '<label class="lbl" id="eCarWrap"' + (isCar ? '' : ' hidden') + '>Auton kulutyyppi<select class="field" id="eCar"><option value="">–</option>' + opt(S.lists.carTypes, r.carType) + '</select></label>' +
      (rtype === 'Expenses' ? '<label class="lbl">Kauppa<input class="field" id="eShop" maxlength="60" value="' + esc(r.shop || '') + '"></label>' : '') +
      '<label class="lbl">' + TYPES[rtype].account + '<select class="field" id="eAcc">' + opt(S.lists.accounts, r.account, accountLabel) + '</select></label>' +
      (isTr ? '<label class="lbl">Mille tilille<select class="field" id="eTo">' + opt(S.lists.accounts, r.toAccount, accountLabel) + '</select></label>' : '') +
      '<label class="lbl">Kommentti<input class="field" id="eNote" maxlength="200" value="' + esc(r.note || '') + '"></label>' +
      '<div class="actions"><button type="button" class="btn-danger" id="eDel">' + (queued ? 'Hylkää' : 'Poista') + '</button><button type="button" class="btn-primary" id="eSave">Tallenna</button></div>' +
      '<button type="button" class="btn-ghost" id="eCancel">Peruuta</button></div>';
    openSheet(html, function (body) {
      if (!isTr) $('eCat').addEventListener('change', function () { $('eCarWrap').hidden = rtype !== 'Expenses' || $('eCat').value !== S.lists.carCategory; });
      $('eCancel').onclick = closeSheet;
      $('eSave').onclick = function () {
        var entry = {
          id: r.id, date: $('eDate').value, type: rtype, amount: $('eAmount').value.replace('.', ','), category: isTr ? '' : $('eCat').value,
          carType: rtype === 'Expenses' && $('eCat').value === S.lists.carCategory ? $('eCar').value : '', shop: rtype === 'Expenses' ? $('eShop').value.trim() : '', account: $('eAcc').value,
          toAccount: isTr ? $('eTo').value : '', note: $('eNote').value.trim()
        };
        var ea = amountValue(entry.amount);
        if (!(ea >= 0.01 && ea <= 20000)) { toast('Summan pitää olla 0,01–20 000 €.', true); return; }
        if (isTr && entry.account === entry.toAccount) { toast('Lähde- ja kohdetili ovat samat.', true); return; }
        if (queued) Queue.patch(r.qid, { entry: entry, error: null });
        else Queue.push({ action: 'update', entry: entry });
        closeSheet(); renderAll(); toast('Muutos tallennettu.'); flush();
      };
      $('eDel').onclick = function () {
        if (queued) { Queue.drop(r.qid); closeSheet(); renderAll(); toast('Kirjaus hylätty.'); return; }
        $('sheetBody').innerHTML = '<h2>Poistetaanko kirjaus?</h2><p class="muted">' + esc(eur(r.amount, true) + ' · ' + (isTr ? accountLabel(r.account) + ' → ' + accountLabel(r.toAccount || '') : ((category(r.category, rtype) || {}).label || r.category)) + ' · ' + dayLabel(r.date)) +
          '</p><p class="muted small">Kirjaus merkitään poistetuksi. Se ei katoa taulukosta, mutta sitä ei enää lasketa.</p>' +
          '<div class="actions"><button type="button" class="btn-ghost" id="dNo">Peruuta</button><button type="button" class="btn-danger" id="dYes">Poista</button></div>';
        $('dNo').onclick = closeSheet;
        $('dYes').onclick = function () { Queue.push({ action: 'delete', id: r.id }); closeSheet(); renderAll(); toast('Kirjaus poistettu.'); flush(); };
      };
    });
  }

  // ------------------------------------------------------------------ accounts view
  function kindIcon(kind) { return kind === 'Luottokortti' ? 'card' : kind === 'Laskutili' ? 'receipt' : kind === 'Velkatili' ? 'loan' : kind === 'Palkkatili' ? 'bank' : 'wallet'; }
  function kindLabel(kind) { return { 'Käyttötili': 'käyttötili', 'Laskutili': 'laskut', 'Velkatili': 'velat', 'Palkkatili': 'palkkatili', 'Luottokortti': 'luottokortti' }[kind] || 'tili'; }

  function renderAccountsView() {
    if ($('accountsView').hidden) return;
    var d = new Date();
    $('accToday').textContent = WEEKDAYS[d.getDay()] + ' ' + d.getDate() + '.' + (d.getMonth() + 1) + '.';
    var list = S.balances ? liveBalances() : [];
    var main = list.find(function (b) { return b.name === S.mainAccount; });
    var mainEl = $('mainAccountCard');
    if (!S.balances) { mainEl.innerHTML = '<div class="skeleton"></div>'; }
    else if (!main || main.balance === null) {
      mainEl.innerHTML = '<span class="muted small">Rahaa käytettävissä · ' + esc(S.mainAccount) + '</span><span class="muted">Saldoa ei ole asetettu.</span>' +
        '<button type="button" class="btn-primary" data-acc="' + esc(S.mainAccount) + '">Aseta saldo</button>';
    } else {
      mainEl.innerHTML = '<span class="muted small">Rahaa käytettävissä · ' + esc(main.name) + '</span><span class="big' + (main.balance < 0 ? ' over' : '') + '">' + eur(main.balance, true) + '</span>' +
        '<span class="muted small">Kaikki käyttötilit yhteensä ' + eur(list.filter(function (b) { return b.kind !== 'Luottokortti' && b.balance !== null; }).reduce(function (a, b) { return a + b.balance; }, 0)) + '</span>';
    }
    var unset = function (b) { return '<span class="acc-bal unset">Aseta saldo</span>'; };
    $('accountList').innerHTML = list.filter(function (b) { return b.kind !== 'Luottokortti'; }).map(function (b) {
      return '<button type="button" class="acc' + (b.name === S.mainAccount ? ' main' : '') + '" data-acc="' + esc(b.name) + '">' +
        '<span class="acc-top">' + Icon(kindIcon(b.kind)) + esc(kindLabel(b.kind)) + '</span><span class="acc-name">' + esc(b.name) + '</span>' +
        (b.balance === null ? unset(b) : '<span class="acc-bal' + (b.balance < 0 ? ' neg' : '') + '">' + eur(b.balance) + '</span>') + '</button>';
    }).join('');
    var cards = list.filter(function (b) { return b.kind === 'Luottokortti'; });
    $('cardBlock').hidden = !cards.length;
    $('cardList').innerHTML = cards.map(function (b) {
      var debt = b.balance === null ? null : -b.balance;
      return '<button type="button" class="acc-row" data-acc="' + esc(b.name) + '"><span class="row-icon">' + Icon('card') + '</span>' +
        '<span class="grow"><span class="row-title">' + esc(accountLabel(b.name)) + '</span><span class="row-sub">' + (debt === null ? 'Aseta maksamaton saldo' : debt > 0.005 ? 'maksamatta' : 'ei velkaa') + '</span></span>' +
        '<span class="debt' + (debt > 0.005 ? ' has' : '') + '">' + (debt === null ? '–' : eur(Math.max(0, debt), true)) + '</span></button>';
    }).join('');
    var m = S.month, p = pendingSpend();
    $('monthSummary').innerHTML = !m ? '<div class="skeleton"></div>' :
      '<div class="sum-row"><span>Tulot</span><b>' + eur((m.income || 0) + p.income) + '</b></div>' +
      '<div class="sum-row"><span>Menot</span><b>' + eur(m.spent + p.total) + ' / ' + eur(m.budget) + '</b></div>' +
      '<div class="sum-row"><span>Säästöt</span><b>' + eur((m.savings || 0) + p.savings) + '</b></div>' +
      ((m.incomeLeft || 0) - p.income > 0 ? '<div class="coming">' + Icon('clock') + '<span>Tuloja vielä tulossa <b>' + eur(m.incomeLeft - p.income) + '</b></span></div>' : '') +
      '<div class="bar' + (m.spent + p.total > m.budget ? ' over' : '') + '"><i style="width:' + (m.budget > 0 ? Math.min(100, (m.spent + p.total) / m.budget * 100) : 0).toFixed(1) + '%"></i></div>';
  }

  function balanceSheet(name) {
    var b = (S.balances ? liveBalances() : []).find(function (x) { return x.name === name; }) || { name: name, kind: 'Tili', balance: null };
    var card = b.kind === 'Luottokortti';
    var first = b.balance === null;
    var cur = b.balance === null ? '' : (card ? Math.max(0, -b.balance) : b.balance).toFixed(2).replace('.', ',');
    openSheet('<h2>' + esc(b.name) + '</h2><div class="stack">' +
      '<label class="lbl">' + (card ? 'Maksamaton saldo pankin mukaan (€)' : 'Saldo pankin mukaan nyt (€)') +
      '<input class="field big-input" id="bAmount" inputmode="decimal" value="' + esc(cur) + '" placeholder="0,00"></label>' +
      '<p class="muted small">' + (first ? 'Tästä hetkestä eteenpäin äppi laskee saldon kirjauksista. Aiemmat kirjaukset sisältyvät jo tähän saldoon.'
        : 'Äppi kirjaa erotuksen saldokorjauksena, jos se poikkeaa nykyisestä (' + eur(card ? Math.max(0, -b.balance) : b.balance, true) + ').') + '</p>' +
      '<div class="actions"><button type="button" class="btn-ghost" id="bNo">Peruuta</button><button type="button" class="btn-primary" id="bYes">' + (first ? 'Aseta saldo' : 'Tallenna') + '</button></div></div>', function () {
      var input = $('bAmount'); input.focus(); input.select();
      $('bNo').onclick = closeSheet;
      $('bYes').onclick = function () {
        var v = input.value.replace(/\s/g, '').replace(',', '.').replace('−', '-');
        if (!/^-?\d{1,7}(\.\d{1,2})?$/.test(v)) { toast('Tarkista saldo.', true); return; }
        Queue.push({ action: 'adjust', account: b.name, balance: v, id: B.uuid() });
        closeSheet(); toast('Saldo tallennetaan…'); flush();
      };
    });
  }

  function openEdit(key, queued) {
    if (queued) {
      var q = Queue.items.find(function (i) { return i.qid === key; });
      if (q) editForm(Object.assign({}, q.entry, { qid: q.qid, error: q.error }), true);
      return;
    }
    var r = S.recent.find(function (x) { return x.id === key; });
    var up = Queue.items.find(function (i) { return i.action === 'update' && i.entry.id === key; });
    if (r) editForm(up ? Object.assign({}, r, up.entry) : r, false);
  }

  function showFailed() {
    var f = Queue.failed()[0];
    if (f && f.action !== 'delete') editForm(Object.assign({}, f.entry, { qid: f.qid, error: f.error }), true);
    else if (f) { Queue.drop(f.qid); renderAll(); }
  }

  function userMenu() {
    var accent = Store.get('bq:accent', ACCENTS[0]);
    var html = '<h2>' + esc(S.me ? S.me.name : 'Asetukset') + '</h2>' +
      '<button type="button" class="menu-item" id="mRefresh">' + Icon('refresh') + 'Päivitä tiedot</button>' +
      '<div class="muted small" style="padding:14px 6px 0">Korostusväri</div><div class="swatches" role="radiogroup">' +
      ACCENTS.map(function (c) { return '<button type="button" class="swatch" role="radio" aria-label="' + c + '" aria-checked="' + (c === accent) + '" data-accent="' + c + '" style="background:' + c + '"></button>'; }).join('') + '</div>' +
      (B.DEMO ? '<button type="button" class="menu-item" id="mOffline">' + Icon('cloudOff') + 'Simuloi yhteyskatko: ' + (B.Demo.offline ? 'päällä' : 'pois') + '</button>' +
        '<button type="button" class="menu-item" id="mReset">' + Icon('trash') + 'Tyhjennä demon kirjaukset</button>' : '') +
      '<button type="button" class="menu-item" id="mOut">' + Icon('logout') + 'Kirjaudu ulos</button>';
    openSheet(html, function (body) {
      $('mRefresh').onclick = function () { closeSheet(); load().then(function () { toast('Tiedot päivitetty.'); }); };
      body.querySelectorAll('[data-accent]').forEach(function (b) { b.onclick = function () { setAccent(b.dataset.accent); userMenu(); }; });
      if (B.DEMO) {
        $('mOffline').onclick = function () { B.Demo.offline = !B.Demo.offline; closeSheet(); if (!B.Demo.offline) flush(); renderBanner(); toast(B.Demo.offline ? 'Yhteys katkaistu (demo).' : 'Yhteys palautettu (demo).'); };
        $('mReset').onclick = function () { B.Demo.reset(); Store.del('bq:queue'); Queue.items = []; closeSheet(); load(); };
      }
      $('mOut').onclick = function () {
        if (Queue.items.length && !confirm('Puhelimessa on lähettämättömiä kirjauksia. Ne lähtevät, kun kirjaudut uudelleen. Kirjaudutaanko ulos?')) return;
        Auth.signOut(); Store.del('bq:cache'); S.lists = null; S.me = null; closeSheet(); showSignIn();
      };
    });
  }

  function setAccent(c) {
    if (ACCENTS.indexOf(c) < 0) c = ACCENTS[0];
    document.documentElement.style.setProperty('--accent', c);
    Store.set('bq:accent', c);
  }

  // ------------------------------------------------------------------ events
  function bind() {
    $('tabbar').addEventListener('click', function (e) { var b = e.target.closest('[data-view]'); if (b) setView(b.dataset.view); });
    document.addEventListener('click', function (e) {
      var g = e.target.closest('[data-goto]'); if (g) { setView(g.dataset.goto); return; }
      var a = e.target.closest('[data-acc]'); if (a && !$('accountsView').hidden) balanceSheet(a.dataset.acc);
    });
    $('toAccounts').addEventListener('click', function (e) {
      var t = e.target.closest('[data-to]'); if (!t) return;
      S.form.toAccount = t.dataset.to; renderAccounts(); renderSave();
    });
    $('types').addEventListener('click', function (e) {
      var b = e.target.closest('[data-type]'); if (!b || b.dataset.type === S.form.type) return;
      S.form.type = b.dataset.type; S.form.category = ''; S.form.carType = ''; S.form.shop = ''; S.form.custom = false; S.form.toAccount = '';
      S.form.account = S.me ? Store.get(accountKey(S.form.type), '') : '';
      renderAll();
    });
    $('amount').addEventListener('input', onAmountInput);
    $('amount').addEventListener('keydown', function (e) { if (e.key === 'Enter') e.target.blur(); });
    $('note').addEventListener('input', function () { S.form.note = $('note').value; });
    $('customShop').addEventListener('input', function () { S.form.shop = $('customShop').value; });
    $('date').addEventListener('change', function () {
      var v = $('date').value;
      if (v && (!S.lists || v >= S.lists.budgetStart) && v <= addDays(today(), 31)) S.form.date = v;
      else toast('Päivän pitää olla budjetin alun ja kuukauden päähän väliltä.', true);
      renderDate();
    });
    $('cats').addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t) return;
      if (t.dataset.more) return moreCategories();
      S.form.category = S.form.category === t.dataset.cat ? '' : t.dataset.cat;
      if (S.form.type !== 'Expenses') renderType();
      S.form.carType = '';
      renderCats(); renderCarTypes(); renderMonth(); renderSave();
    });
    $('carTypes').addEventListener('click', function (e) {
      var t = e.target.closest('[data-car]'); if (!t) return;
      S.form.carType = S.form.carType === t.dataset.car ? '' : t.dataset.car; renderCarTypes();
    });
    $('shops').addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t) return;
      if (t.dataset.shopCustom) { S.form.custom = !S.form.custom; S.form.shop = S.form.custom ? $('customShop').value : ''; renderShops(); if (S.form.custom) $('customShop').focus(); return; }
      S.form.custom = false; S.form.shop = S.form.shop === t.dataset.shop ? '' : t.dataset.shop; renderShops();
    });
    $('accounts').addEventListener('click', function (e) {
      var t = e.target.closest('[data-account]'); if (!t) return;
      S.form.account = t.dataset.account; if (S.form.toAccount === S.form.account) S.form.toAccount = ''; renderAccounts(); renderSave();
    });
    $('save').addEventListener('click', save);
    $('recent').addEventListener('click', function (e) {
      var t = e.target.closest('[data-edit]'); if (!t) return;
      openEdit(t.dataset.edit, !!t.dataset.queued);
    });
    $('banner').addEventListener('click', function (e) {
      if (e.target.closest('[data-fix]')) showFailed();
      if (e.target.closest('[data-retry]')) flush();
      if (e.target.closest('[data-relogin]')) Auth.refresh().then(function () { S.needAuth = false; flush(); }, function () { showSignIn('Kirjaudu, niin odottavat kirjaukset lähtevät.'); });
    });
    $('userBtn').addEventListener('click', userMenu);
    $('sheetBack').addEventListener('click', closeSheet);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('sheet').hidden) closeSheet(); });
    $('demoBtn').addEventListener('click', function () { Store.set('bq:demoSigned', true); showApp(); load(); });
    Queue.on(function () { renderBanner(); });
    window.addEventListener('online', function () { flush(); });
    window.addEventListener('offline', renderBanner);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'visible' || $('app').hidden) return;
      renderHeader(); renderDate();
      if (Date.now() - S.loadedAt > 60000) load(); else flush();
    });
  }

  // ------------------------------------------------------------------ start
  function start() {
    setAccent(Store.get('bq:accent', ACCENTS[0]));
    bind();
    var cache = Store.get('bq:cache', null);
    if (cache && cache.lists) {
      S.me = cache.me; S.lists = cache.lists; S.usage = cache.usage || {}; S.month = cache.month; S.recent = cache.recent || []; S.loadedAt = cache.at || 0;
      S.balances = cache.balances || null; S.mainAccount = cache.mainAccount || 'Ruokatili';
      if (S.me) S.form.account = Store.get(accountKey('Expenses'), '');
    }
    renderAll();
    Auth.start(function () {
      // a new Google token arrived (button or silent renewal)
      S.needAuth = false;
      showApp(); load();
    }).then(function () {
      if (B.DEMO) {
        if (Store.get('bq:demoSigned', false)) { showApp(); load(); } else showSignIn();
        return;
      }
      if (Auth.valid()) { showApp(); load(); return; }
      if (cache && cache.lists) {
        showApp();
        Auth.refresh().then(function () { /* onToken loads */ }, function () { S.needAuth = true; renderBanner(); });
        return;
      }
      showSignIn();
      Auth.refresh().catch(function () { /* the button stays */ });
    });
    // on the local preview the offline cache is only used with ?sw, so edits show up straight away
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || /[?&]sw\b/.test(location.search))) {
      // when a new version takes over, reload once so the new screens show at once (not when it is the first install)
      var hadController = !!navigator.serviceWorker.controller, reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (!hadController || reloading || Queue.busy) return;
        reloading = true;
        location.reload();
      });
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
        document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') reg.update().catch(function () { }); });
      }).catch(function () { /* app still works online */ });
    }
  }

  start();
})();
