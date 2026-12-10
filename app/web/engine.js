/* Soru-cevap arama motoru: Türkçe normalizasyon + kök (ilk 5 harf) + BM25 benzeri puanlama
   + yazım hatası toleransı + eş anlamlılar + yaş algılama + bağlam (devam soruları). */
(function (root) {
  'use strict';

  const STOP = new Set(('ne nedir neler nelerdir nasil nasildir mi mu mudur midir mıdır bir ve veya ile icin bu su o de da ki gibi ' +
    'hangi hangisi acaba lutfen bana beni benim biz bizim siz sizin onlar onun sey seyi seyler olarak olan olur olursa ' +
    'mısın misin musun mi? ya yani peki hem ama fakat ancak ise eger her cok daha en az bile sadece hic var yok ' +
    'kadar? yapmaliyim yapmali yapabilirim yapilmali edebilirim etmeli etmeliyim nedenle icinde uzerinde hakkinda ' +
    'miyim misin musun muyum miyiz misiniz musunuz mudur midir kizi kizimiz oglu oglumuz esi esim esiyle esimle yonetici yoneticim yoneticimin patronum mudurum komsum komsumun akrabam kardesim ablam abim teyzem halam dayim amcam tesekkurler tesekkur ederim sagol sagolun harika harikasin super cok guzel rica sekilde sekil bicimde turlu ben sen eder ederse ederim durumda durum yapmalidir yapmaliyiz yapmali soyle anlat anlatir anlatin aciklar aciklayin bilgi ver verir misin olmali midir neden? the').split(/\s+/));

  // Eş anlamlı / ilişkili kavramlar (kök biçiminde, düşük ağırlıkla eklenir)
  const SYN = {
    tablet: ['ekran', 'cihaz'], telef: ['ekran', 'cihaz'], telev: ['ekran', 'telev'], tv: ['telev', 'ekran'],
    ipad: ['tablet', 'ekran'], youtu: ['ekran', 'video'], bilgi: [], bilgis: ['ekran', 'cihaz'], cihaz: ['ekran'],
    sinir: ['sure', 'kural'], limit: ['sinir', 'sure'], saat: ['sure'], dakik: ['sure'], sikli: ['sure'],
    zarar: ['risk', 'olums'], kotu: ['risk', 'olums'], tehli: ['risk'], olums: ['zarar', 'risk'],
    fayda: ['yarar', 'olumlu', 'destek'], yarar: ['fayda'], olumlu: ['fayda'],
    ofke: ['tekno', 'nobet'], sinirl: ['ofke'], agla: ['ofke', 'nobet'], kriz: ['ofke', 'nobet'], tantr: ['ofke', 'nobet'],
    bagim: ['tehli', 'isare'], uyum: ['uyku'], uyuy: ['uyku'], uyku: ['uyku'], yatma: ['uyku', 'yatak'],
    who: ['dso', 'dunya', 'saglik', 'orgut'], dso: ['dunya', 'saglik', 'orgut'], aap: ['pedia', 'akade'],
    instag: ['sosya', 'medya'], tiktok: ['sosya', 'medya'], faceb: ['sosya', 'medya'], snapc: ['sosya', 'medya'],
    whats: ['mesaj', 'arkad'], konso: ['oyun'], plays: ['oyun', 'konso'], roblo: ['oyun'], minec: ['oyun'],
    yemek: ['besle'], besle: ['yemek'], emzir: ['besle', 'bebek'], mama: ['besle', 'bebek'],
    bebek: ['bebek'], yenid: ['bebek'], anaok: ['okul', 'once'], kres: ['okul', 'once'],
    hafiz: ['bellek'], bellek: ['hafiz'], dikka: ['yurut', 'islev'], odakl: ['dikka'],
    sport: ['hareket', 'fizik'], spor: ['fizik', 'hareket', 'aktiv'], hareke: ['fizik'],
    kural: ['plan', 'sozle'], sozle: ['plan', 'kural'], anlas: ['sozle'],
    ceza: ['ceza'], deger: ['etkin', 'aktiv'], veli: ['ebeve'], velil: ['ebeve'], vakit: ['zaman'], odul: ['ceza'], ai: ['yapay'], chatg: ['yapay'],
  };

  const TR_MAP = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u', 'â': 'a', 'î': 'i', 'û': 'u', 'İ': 'i', 'I': 'i' };

  const NUMW = { iki: '2', uc: '3', dort: '4', bes: '5', alti: '6', yedi: '7', sekiz: '8', dokuz: '9' };
  function norm(s) {
    s = String(s || '').replace(/[İI]/g, (c) => (c === 'İ' ? 'i' : 'ı')).toLowerCase();
    s = s.replace(/[çğıöşüâîû]/g, (c) => TR_MAP[c] || c).replace(/̇/g, '');
    s = s.replace(/\bartt(?=[iı])/g, 'art').replace(/zaman ayarlayic/g, 'zamanlayic');
    s = s.replace(/\b(iki|uc|dort|bes|yedi|sekiz|dokuz)\b/g, (w) => NUMW[w]);
    s = s.replace(/[’'`´]/g, ' ').replace(/[^a-z0-9\-+ ]+/g, ' ').replace(/\s+/g, ' ').trim();
    return s;
  }
  function stem(w) {
    if (w.startsWith('zamanlay') || w.startsWith('zamanayar')) return 'zmlay';
    if (/^\d/.test(w)) return w.replace(/[^0-9\-+]/g, '') || w;
    return w.length > 5 ? w.slice(0, 5) : w;
  }
  function words(s) {
    return norm(s).split(' ').flatMap((w) => (/^\d+-\d+$/.test(w) ? [w] : w.split('-'))).filter(Boolean);
  }
  const QWORDS = ['nasil', 'neden', 'nedir', 'hangi', 'nelerdir', 'midir', 'mudur', 'olmali', 'gerekir', 'nerede', 'nerelerde'];
  function isQTypo(w) {
    if (w.length < 4 || w.length > 9) return false;
    for (const q of QWORDS) {
      if (q.length !== w.length || q === w) continue;
      for (let i = 0; i < w.length - 1; i++) {
        if (w[i] === q[i + 1] && w[i + 1] === q[i] && w.slice(0, i) === q.slice(0, i) && w.slice(i + 2) === q.slice(i + 2)) return true;
      }
    }
    return false;
  }
  function tokens(s, keepStop) {
    return words(s).filter((w) => keepStop || (!STOP.has(w) && !isQTypo(w))).filter((w) => w.length > 1 || /\d/.test(w)).map(stem);
  }
  function osa(a, b) {
    const m = a.length, n = b.length;
    if (Math.abs(m - n) > 2) return 9;
    const d = Array.from({ length: m + 1 }, (_, i) => { const r = new Array(n + 1).fill(0); r[0] = i; return r; });
    for (let j = 0; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[m][n];
  }
  function lev(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    const m = a.length, n = b.length; let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }

  // ---------- Yaş algılama ----------
  function ageGroupOf(years) {
    if (years < 2) return '0-2';
    if (years < 5) return '2-5';
    if (years < 8) return '5-8';
    if (years <= 12) return '8-12';
    return '12+';
  }
  const AGE_SKIP_RE = /\b(beyin|beyni|beynin|beyninde|noral|norol|noron|yuzde)\w*/;
  function detectAge(q) {
    const n = norm(q);
    if (AGE_SKIP_RE.test(n) && !/\b(cocugum|oglum|kizim|bebegim|cocugumuz)\b/.test(n)) return null;
    let m = n.match(/\b(0|1|2|5|8)\s*-\s*(1|2|5|8|12)\b/);
    if (m) { const map = { '0-1': '0-2', '0-2': '0-2', '1-5': '2-5', '2-5': '2-5', '5-8': '5-8', '5-12': '5-8', '8-12': '8-12' }; const k = m[1] + '-' + m[2]; if (map[k]) return { years: null, group: map[k], label: k + ' yaş' }; }
    m = n.match(/\b(\d{1,2})\s*(?:-|ile|ve)\s*(\d{1,2})\s*(?:yas|yasindaki|yasinda|yaslarindaki|yaslarinda|yaslari|yas arasi|yas arasindaki)/);
    if (m && +m[1] < +m[2]) {
      const a = +m[1], b = +m[2];
      const G = [['0-2', 0, 2], ['2-5', 2, 5], ['5-8', 5, 8], ['8-12', 8, 12], ['12+', 13, 99]];
      const g = G.find(([, lo, hi]) => a >= lo && b <= hi);
      const label = a + '-' + b + ' yaş';
      if (g) return { years: (a + b) / 2, group: g[0], label, range: [a, b], within: true };
      return { years: null, group: ageGroupOf(a), label, range: [a, b], below: b + 1, above: a, incl: true };
    }
    m = n.match(/(\d{1,2})\s*yas(?:in|inin)?\s*(alti|altinda|altindaki|kucuk)/);
    if (m) { const y = Math.max(0.5, +m[1] - 0.5); return { years: y, group: ageGroupOf(y), label: m[1] + ' yaş altı', below: +m[1] }; }
    m = n.match(/(\d{1,2})\s*yas(?:tan|indan|in)?\s*(buyuk|ustu|uzeri|ve ustu|ve uzeri|sonra)/);
    if (m) { const y = +m[1]; const incl = /ustu|uzeri/.test(m[2]); return { years: incl ? y : y + 0.5, group: ageGroupOf(incl ? y : y + 0.5), label: incl ? y + ' yaş ve üstü' : y + ' yaştan büyükler', above: y, incl }; }
    m = n.match(/(\d{1,2})\s*(yas|yasinda|yasindaki|yasina|yasli|yaslarinda|yasim)/);
    if (m) { const y = +m[1]; return { years: y, group: ageGroupOf(y), label: y + ' yaş' }; }
    m = n.match(/(\d{1,2})\s*(aylik|ayli|ayinda|ay)\b/);
    if (m) { const mo = +m[1]; return { years: mo / 12, group: ageGroupOf(mo / 12), label: mo + ' aylık' }; }
    if (/\b(yenidogan|bebek|bebegim|bebegime|bebegin|bebegimi|bebekler)/.test(n)) return { years: 0.5, group: '0-2', label: 'bebek' };
    if (/okul ?once|anaokul|kres/.test(n)) return { years: 4, group: '2-5', label: 'okul öncesi' };
    if (/ilkokul/.test(n)) return { years: 7, group: '5-8', label: 'ilkokul' };
    if (/ortaokul|on ergen/.test(n)) return { years: 11, group: '8-12', label: 'ortaokul' };
    if (/ergen|lise|genc/.test(n)) return { years: 14, group: '12+', label: 'ergen' };
    return null;
  }
  function detectHours(q) {
    const n = norm(q);
    let m = n.match(/(\d+(?:[.,]\d+)?)\s*(saat|sa)\b/);
    let h = null;
    if (m) h = parseFloat(m[1].replace(',', '.'));
    const md = n.match(/(\d+)\s*(dakika|dk)\b/);
    if (md && !/(\d+)\s*-\s*(\d+)\s*dakika/.test(n)) h = (h || 0) + (+md[1]) / 60;
    if (h === null && /yarim saat/.test(n)) h = 0.5;
    if (h === null && /bir saat/.test(n)) h = 1;
    if (h === null && /iki saat/.test(n)) h = 2;
    if (h === null && /uc saat/.test(n)) h = 3;
    return h;
  }
  const SCREEN_RE = /ekran|tablet|telefon|televizyon|\btv\b|cizgi film|youtube|ipad|bilgisayar|oyun oyna|video|izle/;
  const DURATION_RE = /kac saat|kac dakika|ne kadar|sure|sikl|ne zaman kadar|sinir|limit|gunde|haftada|saat/;
  const SOCIAL_RE = /sosyal medya|instagram|tiktok|snapchat|facebook|youtube hesab/;

  function fmtH(h) {
    if (h < 1) return Math.round(h * 60) + ' dakika';
    const whole = Math.floor(h), mins = Math.round((h - whole) * 60);
    return whole + ' saat' + (mins ? ' ' + mins + ' dakika' : '');
  }

  const LIMITS = {
    '0-2': { h: 0, txt: 'Sunuma göre **0-2 yaş** için ekran başında zaman geçirmek **hiç önerilmez.** Gerçekten kullanmak isterseniz günde **en fazla 10-15 dakika** ile sınırlayın ve mutlaka **birlikte** kullanın.' },
    '2-5': { h: 1, txt: 'Sunuma göre **2-5 yaş** için ekran başında günde **1 saatten fazla** zaman geçirmek önerilmez. Ayrıca 0-5 yaş çocuklar tek seferde 1 saatten uzun hareketsiz kalmamalı ve günde **3 saat** fiziksel aktivite güne yayılmalıdır.' },
    '5-8': { h: 2, txt: 'Sunuma göre **5-12 yaş** için eğlence amaçlı ekran süresi günde **2 saati geçmemelidir.** Bunun yanında her gün **en az 1 saat** orta-güçlü fiziksel aktivite önerilir.' },
    '8-12': { h: 2, txt: 'Sunuma göre **5-12 yaş** için eğlence amaçlı ekran süresi günde **2 saati geçmemelidir.** 8-12 yaş bölümünde ayrıca evrensel bir sınırdan çok ekran zamanının **sağlıklı** olmasına odaklanılması, gerekirse ebeveyn denetimi uygulaması kullanılması ve hedefin **otokontrol** olduğu vurgulanır.' },
    '12+': { h: null, txt: 'Sunumdaki ekran süresi önerileri 0-12 yaşı kapsar; **13 yaş ve üstü için net bir saat sınırı verilmez.** En yakın referans 5-12 yaş için önerilen **eğlence amaçlı günde en fazla 2 saattir.** Sunumun 8-12 yaş yaklaşımı bu yaşta da geçerlidir: evrensel bir süre sınırından çok ekran zamanının **sağlıklı** olmasına odaklanın; hedef **otokontroldür.**\n\nBu yaşta önerilenler: sabit ekransız zamanlar (yemek, ders, uyku), yatak odasında cihaz bulundurmamak, **yazılı aile sözleşmesi** ve tehlike işaretlerini (uyku bozukluğu, okul başarısında düşüş, kullanımı gizleme) takip etmek.' },
  };

  function Engine(kb) {
    this.kb = kb;
    this.docs = kb.qa.map((e) => {
      const qT = tokens(e.q);
      const altT = e.alt.map((a) => tokens(a));
      const kwT = e.kw.flatMap((k) => tokens(k));
      const aT = tokens(e.a.replace(/\*\*/g, ''));
      const title = new Set([...qT, ...altT.flat(), ...kwT]);
      const qMain = new Set(qT);
      const aCount = {}; aT.forEach((t) => (aCount[t] = (aCount[t] || 0) + 1));
      const phrases = [e.q, ...e.alt].map((p) => norm(p).replace(/\?/g, '').trim()).filter((p) => p.length > 2);
      return { e, title, qMain, aCount, phrases, pol: polarity(norm(e.q)) };
    });
    // kısa kök desteği: 'sureleri' -> 'surel' için 'sure' de eklenir
    const shortW = new Set();
    const allT = (d) => [...d.title, ...Object.keys(d.aCount)];
    this.docs.forEach((d) => allT(d).forEach((t) => { if (t.length === 4 && !/\d/.test(t)) shortW.add(t); }));
    this.shortW = shortW;
    this.docs.forEach((d) => {
      [...d.title].forEach((t) => { if (t.length === 5 && shortW.has(t.slice(0, 4))) d.title.add(t.slice(0, 4)); });
      Object.keys(d.aCount).forEach((t) => { const p = t.slice(0, 4); if (t.length === 5 && shortW.has(p) && !d.aCount[p]) d.aCount[p] = d.aCount[t]; });
    });
    const N = this.docs.length, dfT = {}, dfA = {};
    this.docs.forEach((d) => { d.title.forEach((t) => (dfT[t] = (dfT[t] || 0) + 1)); Object.keys(d.aCount).forEach((t) => (dfA[t] = (dfA[t] || 0) + 1)); });
    const idf = (c) => Math.log(1 + (N - c + 0.5) / (c + 0.5));
    this.idfT = {}; this.idfA = {}; this.idf = {};
    Object.entries(dfT).forEach(([t, c]) => (this.idfT[t] = idf(c)));
    Object.entries(dfA).forEach(([t, c]) => (this.idfA[t] = idf(c)));
    new Set([...Object.keys(dfT), ...Object.keys(dfA)]).forEach((t) => (this.idf[t] = Math.max(this.idfT[t] || 0, this.idfA[t] || 0)));
    this.vocab = Object.keys(this.idf);
    this.byId = {}; kb.qa.forEach((e) => (this.byId[e.id] = e));
    this.docById = {}; this.docs.forEach((d) => (this.docById[d.e.id] = d));
    this.wordVocab = new Set([...STOP]);
    kb.qa.forEach((e) => [e.q, e.a, ...e.alt, ...e.kw].forEach((t) => words(String(t).replace(/\*\*/g, '')).forEach((w) => this.wordVocab.add(w))));
    ['veli', 'veliler', 'velilere', 'velilerin', 'nasil', 'neden', 'nedir', 'hangi', 'nelerdir', 'olmali', 'gerekir', 'cocuklar', 'cocuklarin', 'cocuklara'].forEach((w) => this.wordVocab.add(w));
    this.wordList = [...this.wordVocab].filter((w) => w.length >= 4 && !/\d/.test(w));
    this.sents = [];
    kb.qa.forEach((e) => {
      if (e.small) return;
      String(e.a).split('\n').forEach((line) => {
        const l = line.replace(/^\s*([-•>]|\d+\.)\s*/, '').trim(); if (!l) return;
        l.split(/(?<=[.!?])\s+(?=[A-ZÇĞİÖŞÜ“"*])/).forEach((x) => {
          const t = x.trim(); if (t.length < 25) return;
          const tk = new Set(tokens(t.replace(/\*\*/g, '')).flatMap((w) => [w, w.slice(0, 4)]));
          this.sents.push({ e, text: t, tk });
        });
      });
    });
    this.history = [];
    this.lastIds = [];
  }

  Engine.prototype.expand = function (toks) {
    const out = [];
    toks.forEach((t) => {
      if (t.length === 5 && this.shortW.has(t.slice(0, 4))) out.push([t.slice(0, 4), 0.8]);
      if (this.idf[t] !== undefined) out.push([t, 1]);
      else {
        // yazım hatası toleransı / kök eşleşmesi
        let best = null, bd = 9;
        if (t.length >= 4 && !/^\d/.test(t)) {
          for (const v of this.vocab) {
            if (v.length < 3) continue;
            if (v.startsWith(t) || t.startsWith(v)) { if (Math.min(v.length, t.length) >= 4) { const d = 0.5; if (d < bd) { bd = d; best = v; } } continue; }
            const d = lev(t, v);
            if (d < bd) { bd = d; best = v; }
          }
        }
        if (best && (bd <= 0.5 || (bd <= 1 && t.length >= 5 && best.slice(0, 3) === t.slice(0, 3)))) out.push([best, 0.8]);
      }
      const syn = SYN[t];
      if (syn) syn.forEach((s) => this.idf[s] !== undefined && out.push([s, 0.35]));
    });
    return out;
  };

  Engine.prototype.rank = function (query, prevQuery) {
    const nq = norm(query).replace(/\?/g, '').trim();
    const stripAge = (x) => !detectAge(x) ? norm(x) : norm(x).replace(/(^|\s)\d{1,2}\s*(yas\w*|ay|aylik\w*|ayinda\w*)(?=\s|$)/g, ' $2');
    let qt = this.expand(tokens(stripAge(query)));
    if (prevQuery) qt = qt.concat(this.expand(tokens(stripAge(prevQuery))).map(([t, w]) => [t, w * 0.55]));
    const age = detectAge(query) || (prevQuery ? detectAge(prevQuery) : null);
    const pol = polarity(nq);
    const qTopics = new Set(qt.filter(([, w]) => w >= 0.8).map(([t]) => t));
    const covGroups = tokens(query).filter((t) => !GENERIC.has(t) && !/^\d+$/.test(t)).map((t) => new Set(this.expand([t]).filter(([, w]) => w >= 0.8).map(([x]) => x).concat([t])));
    const res = this.docs.map((d) => {
      let s = 0, hit = 0, exact = false;
      const best = {};
      qt.forEach(([t, w]) => {
        let v = 0;
        if (d.title.has(t)) v += (this.idfT[t] + 0.6) * (d.qMain.has(t) ? 2.6 : 2.1);
        const c = d.aCount[t];
        if (c) v += (this.idfA[t] || 0) * 0.55 * Math.min(1.6, 0.7 + 0.3 * c);
        v *= w;
        if (v > (best[t] || 0)) best[t] = v;
      });
      Object.entries(best).forEach(([t, v]) => { s += v; if (qTopics.has(t) && d.title.has(t)) hit++; });
      if (qTopics.size) s += 3 * (hit / qTopics.size);
      let covHit = 0; covGroups.forEach((g) => { for (const x of g) if (d.title.has(x) || d.aCount[x]) { covHit++; break; } });
      const cov = covGroups.length ? covHit / covGroups.length : 1;
      // ifade bonusu
      if (nq.length > 3) {
        if (d.phrases.includes(nq)) { s += 12; exact = true; }
        else for (const p of d.phrases) {
          if (p.length >= 6 && (nq.includes(p))) { s += 3 + Math.min(5, p.length / 6); break; }
          if (nq.length >= 8 && p.includes(nq)) { s += 4; break; }
        }
      }
      // yaş bonusu
      if (age && d.e.ages.length) {
        if (d.e.ages.includes(age.group)) s += age.group === '12+' ? 2.5 : 2.2;
        else if (age.group === '12+') s += d.e.ages.includes('8-12') ? 0.5 : -1;
        else s -= 1.5;
      } else if (age && age.group === '12+' && d.e.cat === 'yas') s -= 1;
      if (d.e.small && nq.split(' ').length > 3) s -= 4;
      // olumlu / olumsuz kutup uyumu
      if (pol) {
        const tp = d.pol;
        if (tp && tp !== pol) s *= 0.35;
        else if (tp === pol) s += 4;
      }
      return { e: d.e, s, cov, exact };
    });
    res.sort((x, y) => y.s - x.s);
    return { res, age };
  };

  const GENERIC = new Set(['arasi', 'arasin', 'arasind', 'izliy', 'izle', 'oynuy', 'bakiy', 'geciri', 'gecir', 'harci', 'cocuk', 'cocug', 'kizim', 'oglum', 'kiz', 'ogul', 'yasin', 'yas', 'yasind', 'yasli', 'kulla', 'sikli', 'sure', 'saat', 'kac', 'kadar', 'gunde', 'gun', 'izin', 'verme', 'verey', 'verel', 'olur', 'olabi', 'yapab', 'peki', 'dakik', 'zaman', 'sikl', 'aylik', 'nasil', 'ne', 'iyi', 'dogru', 'uygun', 'mumku', 'tamam', 'sorun', 'bence', 'sence', 'fazla', 'normal', 'norma']);
  const GENERAL_W = new Set(['onlem', 'tedbi', 'almal', 'alma', 'dikka', 'gerek', 'neler', 'oneri', 'onerm', 'onerir', 'tavsi', 'ipucu', 'ipucl', 'yapma', 'yapal', 'neler', 'genel', 'bilgi', 'teknol', 'tekno', 'ekran']);
  const stripAgeG = (x) => norm(x).replace(/(^|\s)\d{1,2}\s*(yas\w*|ay|aylik\w*|ayinda\w*)(\s+(alti\w*|ustu\w*|uzeri\w*|buyuk\w*|kucuk\w*|ve ustu|ve uzeri|sonra\w*))?(?=\s|$)/g, ' ');
  // ---------- Uyku süresi tablosu (sunum) ----------
  const SLEEP_ROWS = [
    { k: 'yd', name: 'Yeni doğanlar (0-2 ay)', h: '14-17 saat' },
    { k: 'bb', name: 'Bebekler (4-11 ay)', h: '12-15 saat' },
    { k: 'kc', name: 'Küçük çocuklar (1-2 yaş)', h: '11-14 saat' },
    { k: 'oo', name: 'Okul öncesi (3-5 yaş)', h: '10-13 saat' },
    { k: 'ik', name: 'İlkokul çocukları', h: '9-11 saat' },
    { k: 'er', name: '8-12 yaş ve ergenler', h: '8-10 saat' },
    { k: 'yt', name: 'Yetişkinler', h: '7-9 saat' },
  ];
  const SR = (k, extra) => Object.assign({}, SLEEP_ROWS.find((r) => r.k === k), extra || {});
  const SLEEP_RE = /\b(uyu|uyku|uykus|uyumal|uyumas|uyusun|uyuma)/;
  function sleepIntent(n) {
    if (!SLEEP_RE.test(n)) return false;
    if (/(yatmadan|uykudan|uyumadan|uyku ?dan) ?(once|onceki)|90 dakika|ekrani? kapat/.test(n)) return false;
    return /kac saat|ne kadar|ne kadar sure|sure|saat|uyumali|uyumasi gerek|yeterli uyku|uyku ihtiyac/.test(n);
  }
  function detectSleepGroup(q) {
    const n = norm(q);
    let m = n.match(/(\d{1,2})\s*(aylik|ayli|ayinda|ay)\b/);
    if (m) {
      const mo = +m[1];
      if (mo <= 2) return SR('yd', { label: mo + ' aylık' });
      if (mo === 3) return SR('bb', { label: '3 aylık', note: 'Not: Sunumdaki tabloda 3. ay ayrıca yer almaz; yeni doğanlar (0-2 ay) için **14-17 saat**, bebekler (4-11 ay) için **12-15 saat** verilir. 3 aylık bebek bu iki grubun geçişindedir; en yakın grup aşağıdadır.' });
      if (mo <= 11) return SR('bb', { label: mo + ' aylık' });
      if (mo <= 35) return SR('kc', { label: mo + ' aylık' });
      return detectSleepGroup(Math.floor(mo / 12) + ' yas');
    }
    m = n.match(/(\d{1,2})\s*(yas|yasinda|yasindaki|yasina|yasli|yaslarinda)/);
    if (m) {
      const y = +m[1];
      if (y === 0) return SR('bb');
      if (y <= 2) return SR('kc');
      if (y <= 5) return SR('oo');
      if (y <= 7) return SR('ik');
      if (y <= 17) return SR('er', y >= 13 ? {} : {});
      return SR('yt');
    }
    if (/yeni ?dogan/.test(n)) return SR('yd');
    if (/\bbebek|bebegim|bebegin/.test(n)) return SR('bb', { extra: 'Yeni doğanlar (0-2 ay) için bu süre **14-17 saat**, 1-2 yaş için **11-14 saattir.**' });
    if (/kucuk cocuk|yurume cag|tipis/.test(n)) return SR('kc');
    if (/okul ?once|anaokul|kres/.test(n)) return SR('oo');
    if (/ilkokul|ilk okul/.test(n)) return SR('ik');
    if (/ergen|genc|lise|ortaokul|on ergen/.test(n)) return SR('er');
    if (/yetiskin|anne|baba|ebeveyn|biz kac|ben kac/.test(n)) return SR('yt');
    return null;
  }
  const ACT_RE = /aktivite|etkinlik|hareket|oynamak|oynamali|oynasin|oyunlar|ne oynay|spor|egzersiz/;
  const ACT_ROWS = [
    { min: 0, max: 1, name: '0-1 yaş (bebekler)', text: '- **Fiziksel aktivite:** Gün içinde **yerde oynanan oyunlar**; uyanık geçen süre değiştiği için kesin bir süre verilmez.\n- **Önerilen aktiviteler:** Uzanmaya, yuvarlanmaya ve keşfetmeye teşvik eden oyuncaklar; hareketi teşvik eden müzik; banyoda hareket etme fırsatı.\n- **Oturarak geçen zaman:** Ekran **hiç önerilmez**; tek seferde 1 saatten uzun hareketsiz kalmamalı (uyku hariç).' },
    { min: 1, max: 5, name: '1-5 yaş (küçük ve okul öncesi çocuklar)', text: '- **Fiziksel aktivite:** Güne yayılmış **günde 3 saat** hafif, orta ve güçlü aktivite.\n- **Önerilen aktiviteler:** Top ve balon oyunları, hareket oyunları, koşma, yürüme, sekme, yuvarlanma, tırmanma, emekleme, zıplama.\n- **Oturarak geçen zaman:** 0-2 yaş için ekran hiç önerilmez, 2-5 yaş için günde en fazla 1 saat; tek seferde 1 saatten uzun hareketsiz kalmamalı (uyku hariç).' },
    { min: 5, max: 13, name: '5-12 yaş', text: '- **Fiziksel aktivite:** Her gün **en az 1 saat** orta-güçlü aktivite; daha fazlası ek fayda sağlar.\n- **Önerilen aktiviteler:** Koşma, tırmanma, sörf, bisiklet, engelli koşu gibi aerobik aktiviteler; oyun alanları, parklar, plaj ve göller; bahçıvanlık, oyunlar ve tenis, futbol, savaş sanatları, basketbol gibi planlı dersler.\n- **Oturarak geçen zaman:** Ekran günde en fazla 2 saat; uzun pasif süreleri bu aktivitelerden biriyle bölün.' },
  ];
  function polarity(n) {
    const neg = /\b(olumsuz\w*|zarar\w*|riskl?\w*|kotu\w*|tehlike\w*|dezavantaj\w*)/.test(n);
    const pos = /\b(olumlu\w*|fayda\w*|yarar\w*|iyi yan\w*|avantaj\w*|katki\w*|destekle\w*)/.test(n);
    return pos && !neg ? 'pos' : neg && !pos ? 'neg' : null;
  }
  const AGE_SUM = [
    { min: 0, max: 2, id: 'k02', name: '0-2 yaş', text: '- Ekran **önerilmez**; gerekirse günde en fazla 10-15 dakika ve birlikte.\n- En iyi öğrenme gerçek etkileşim ve nesnelerle olur; beslerken telefona dalmayın.' },
    { min: 2, max: 5, id: 'k25', name: '2-5 yaş', text: '- Günde **en fazla 1 saat** ekran; katı kurallar, zamanlayıcı ve iki yumuşak hatırlatma.\n- Ekranı dijital emzik yapmayın; korkutucu içerik ve haberlerden uzak tutun; içerik üretmeye teşvik eden uygulamaları seçin.' },
    { min: 5, max: 8, id: 'k58', name: '5-8 yaş', text: '- Eğlence amaçlı günde **en fazla 2 saat**; gördüklerini gerçek hayatla ilişkilendirin.\n- Okul ve uyku öncesi hızlı aksiyonlu içerik yok; ses sınırı, doğru duruş ve 20-20-20-20 kuralı; teknolojiyi ceza ya da ödül yapmayın.' },
    { min: 8, max: 13, id: 'k812', name: '8-12 yaş', text: '- **Sosyal medya:** Tanıtmakta acele etmeyin; arkadaş baskısı olmadığından, yeterli olgunluk ve duygusal-sosyal becerilere sahip olduğundan emin olun.\n- **Oyunlar:** Sosyalleşmeyi destekleyen, eğitici oyunlar seçin; mümkünse birlikte oynayın, saldırgan ve şiddet içerikli oyunlardan uzak durun.\n- **Kitaplar:** E-kitap ve sesli kitaplar iyi alternatiftir ama gerçek kitapların yerini almamalıdır.\n- **Uyku:** Yatak odası teknolojisiz kalsın; bildirimler uyku döngüsünü bozar.\n- **Gözetim:** Ekran zamanını takip edin, gerekirse ebeveyn denetimi uygulaması kullanın; hedef otokontrol.\n- **Güvenlik:** Uygunsuz içerik riskine karşı düzenli sohbet edin ve internetteki yaşamına aktif katılın; arkadaşlarıyla çevrimiçi iletişimin onun sosyalleşme yolu olduğunu anlayın.\n- **Dikkat:** Tek iş yapmayı öğretin; çoklu görev bir efsanedir.\n- **Sözleşme:** Hangi teknolojiyi ne zaman, nerede, kiminle ve ne kadar kullanacağını içeren yazılı ortak bir sözleşme hazırlayıp düzenli gözden geçirin.' },
    { min: 13, max: 99, id: 'x7', name: '13 yaş ve üstü', text: '- Sunumda ayrı bir süre verilmez; 8-12 yaş ilkeleri sürdürülür: yazılı sözleşme, telefonsuz yatak odası, açık ve şeffaf iletişim.\n- **Uyku:** 8-10 saat; yatmadan önceki 90 dakika ekran yok, telefon gece odanın dışında şarj edilsin.\n- **Sosyal medya:** Türkiye’de 15 yaş altına hesap açılamaz; 15 yaş ve üstünde hesaplar varsayılan olarak gizli olur ve ebeveynler süre sınırlayabilir.\n- **Tehlike işaretleri:** Uyku bozukluğu, okul başarısında düşüş, kullanımı gizleme gibi işaretler varsa bir uzmana başvurun.' },
  ];
  const DEVICE_RE = /\b(ipad|iphone|ipod|samsung|galaxy|huawei|xiaomi|apple|telefon\w*|tablet\w*|akilli saat\w*|playstation|nintendo|switch|xbox|konsol\w*|bilgisayar\w*|laptop|dizustu\w*|cihaz\w*|alet\w*|kulaklik\w*|alexa|akilli hoparlor\w*|vr|sanal gerceklik|oculus|kindle|robot\w*|akilli oyuncak\w*|kamera\w*|drone\w*|akilli tv|akilli bileklik\w*)/;
  const GIVE_RE = /\b(ver\w*|al(ma|in|abilir|ali|alir)\w*|alinir|kullan\w*|olur mu|uygun mu|dogru mu|izin)/;
  const BRANDS = [[/samsung|galaxy/, 'Samsung'], [/iphone/, 'iPhone'], [/ipad/, 'iPad'], [/ipod/, 'iPod'], [/huawei/, 'Huawei'], [/xiaomi/, 'Xiaomi'], [/apple watch|akilli saat/, 'akıllı saat'], [/playstation/, 'PlayStation'], [/nintendo|switch/, 'Nintendo Switch']];
  const DEVICE_ANS = {
    '0-2': { rel: 'k02', lead: '**Hayır, önerilmez.** Sunuma göre 0-2 yaşta ekran başında zaman geçirmek hiç önerilmez; beyin yapısının yüzde 85’i ilk iki yılda oluşur ve bu yaşta en iyi öğrenme gerçek etkileşim ve nesnelerle olur.', items: ['Çocuğun **kendi cihazı olmamalı**; telefonu oyuncak gibi eline vermeyin.', 'Gerçekten kullanacaksanız günde **en fazla 10-15 dakika** ve mutlaka **birlikte** kullanın (ör. hayvanat bahçesinde çektiğiniz fotoğraflara birlikte bakmak).', 'Beslerken ve oyun oynarken telefona dalmayın; bebeğin göz temasına ihtiyacı var.'] },
    '2-5': { rel: 'k25', lead: '**Çocuğa kendine ait {D2} vermek önerilmez.** Sizin gözetiminizde, kısa süreli ve mümkünse birlikte kullanılabilir.', items: ['Tüm ekranlar dahil günde **en fazla 1 saat**; tek seferde 1 saatten uzun hareketsiz kalmamalı.', 'Ne kadar kullanacağını baştan belirleyin; **zamanlayıcı** kullanın, kapatmadan önce **iki yumuşak hatırlatma** yapın ve cihazı çocuğun kendisinin kapatmasını teşvik edin.', 'Telefonu **dijital emzik** gibi, yani ağladığında ya da sıkıldığında susturmak için vermeyin.', 'Korkutucu içerik ve haberlerden uzak tutun; YouTube izlemek yerine dijital kitap yapmak, sesini kaydetmek gibi **üretmeye teşvik eden** uygulamaları seçin.', 'Yemek masasında, yatak odasında ve uykudan önceki **90 dakikada** cihaz olmasın.'] },
    '5-8': { rel: 'k58', lead: '**Kendine ait {D2} için henüz erken.** Aile cihazı olarak, ortak alanda ve sizin belirlediğiniz kurallarla kullanılabilir.', items: ['Eğlence amaçlı ekran günde **en fazla 2 saat**.', 'Cihazda **ebeveyn denetimi** kurun ve evin ortak alanlarında kullandırın.', 'Teknolojinin **oyuncak değil araç** olduğunu öğretin; ekranı ceza ya da ödül olarak kullanmayın.', 'Ses seviyesini sınırlayın, doğru duruşu ve **20-20-20-20 kuralını** hatırlatın.', 'Okuldan ve yatmadan önce hızlı aksiyonlu oyunlardan uzak durun.'] },
    '8-12': { rel: 'x6', lead: 'Sunum kesin bir yaş vermez; **acele etmeyin** ve kararı çocuğun olgunluğuna, duygusal-sosyal becerilerine ve arkadaş baskısı olup olmadığına göre verin.', items: ['İhtiyaç yalnızca iletişimse basit bir telefon ya da akıllı saat yeterli olabilir.', 'Vermeden önce ne zaman, nerede, kiminle ve ne kadar kullanılacağını içeren **yazılı bir aile sözleşmesi** hazırlayın.', '**Ebeveyn denetimi** kurun; telefon gece **yatak odasının dışında** kalsın.', 'Sosyal medyaya geçişte acele etmeyin; Türkiye’de 15 yaş altına sosyal medya hesabı açılamaz.'] },
    '12+': { rel: 'x13', lead: 'Bu yaşta telefon çoğu zaman bir iletişim ihtiyacıdır; önemli olan **kuralları birlikte belirlemek** ve hedefin **otokontrol** olmasıdır.', items: ['Kullanımı **yazılı bir sözleşmeyle** belirleyin ve düzenli gözden geçirin.', 'Telefon gece odanın dışında şarj edilsin; yatmadan önceki 90 dakika ekran yok.', 'Denetimi gizli değil açık yapın; yaşı büyüdükçe sorumluluğu artırın.', 'Türkiye’de 15 yaş altına sosyal medya hesabı açılamaz.'] },
  };
  // ---------- Sunumda adı geçmeyen diğer teknolojik aletler ----------
  const DEV_LEX = [
    [/akilli saat|apple watch|smart ?watch|akilli bileklik|fitness bileklik/, 'akıllı saat / bileklik', 'watch'],
    [/akilli hoparlor|\balexa\b|\bsiri\b|google home|google asistan|sesli asistan|akilli asistan/, 'akıllı hoparlör / sesli asistan', 'voice'],
    [/\bvr\b|sanal gerceklik|oculus|meta quest|vision pro|vr gozlu/, 'sanal gerçeklik (VR) gözlüğü', 'vr'],
    [/xbox|playstation|\bps ?[345]\b|nintendo|\bswitch\b|oyun konsol|\bkonsol/, 'oyun konsolu', 'console'],
    [/bilgisayar|laptop|dizustu|macbook|\bpc\b|masaustu/, 'bilgisayar', 'pc'],
    [/\bkulaklik|airpods|kulak ustu/, 'kulaklık', 'audio'],
    [/akilli oyuncak|robot oyuncak|konusan oyuncak|\brobot|interaktif oyuncak|elektronik oyuncak/, 'akıllı / elektronik oyuncak', 'toy'],
    [/kindle|e ?kitap okuyucu|e ?okuyucu/, 'e-kitap okuyucu', 'ereader'],
    [/akilli tv|smart ?tv|akilli televizyon/, 'akıllı televizyon', 'tv'],
    [/bebek kamerasi|bebek telsizi/, 'bebek kamerası / telsizi', 'other'],
    [/\bkamera|fotograf makinesi|gopro/, 'kamera', 'camera'],
    [/\bdrone|insansiz hava/, 'drone', 'other'],
    [/projektor|tablet kalem|akilli gozluk|akilli kalem|3d yazici|kodlama robotu/, 'bu teknolojik alet', 'other'],
  ];
  function detectDevice(q) {
    const n = norm(q);
    for (const [re, name, cat] of DEV_LEX) if (re.test(n)) return { name, cat };
    return null;
  }
  const DEV_NOTE = {
    watch: 'Akıllı saat ve bilekliklerin bildirimleri dikkati dağıtır ve uyku döngüsünü bozabilir; sunumdaki öneriye göre bu cihazlar da gece **yatak odasında olmamalı**. Yalnızca iletişim için veriliyorsa sadece gereken özellikler açık kalsın.',
    voice: 'Ekranı olmasa da sürekli açık müzik, radyo ya da konuşma, sunumdaki **arka planda açık televizyon** gibi aile içi sohbeti ve dil gelişimini azaltabilir. Çocukla konuşmanın yerini almamalı; bilgi ararken de önce düşünmeye ve hatırlamaya teşvik edin (sunumdaki “organik arama” önerisi).',
    vr: 'Görüş alanını tamamen kaplayan yoğun görsel uyarı, sunumda anlatılan **aşırı uyarılma** riskini artırır. Yalnızca kısa süreli, gözetim altında ve üreticinin belirttiği **yaş sınırına** uyarak kullanın.',
    console: 'Sunumun oyun önerileri geçerlidir: süreyi saatle değil **seviye ya da bölüm** sayısıyla sınırlayın, mümkünse **birlikte oynayın**, saldırgan ve şiddet içerikli oyunlardan uzak durun; okuldan ve uykudan önce hızlı aksiyonlu oyun oynatmayın.',
    pc: 'Bilgisayar evin **ortak alanında** durmalı ve **ebeveyn denetimi** kurulmalıdır. Ödev yaparken bildirimleri kapatıp **tek iş** yapmasını sağlayın; sadece tüketmek yerine içerik üretmeye (hikâye, sunum, video) teşvik edin.',
    audio: 'Sunuma göre cihazlarda **maksimum ses seviyesini sınırlayın** ve çocuğa **dış sesleri kesen kulaklıklar** kullandırın; böylece sesi yükseltme ihtiyacı azalır. Uzun süre kesintisiz kullanmasına izin vermeyin.',
    toy: 'Sunuma göre grafikleri ne kadar gelişmiş olursa olsun **hiçbir dijital deneyim elle dokunulan gerçek oyunun yerini alamaz**; çocukların blok, kum ve su gibi gerçek malzemelerle oynamaya ihtiyacı vardır. Elektronik oyuncaklar geleneksel oyunun yerine geçmemeli, onu tamamlamalıdır.',
    ereader: 'Sunuma göre e-kitaplar ve sesli kitaplar geleneksel kitaplara **iyi bir alternatiftir**, ancak gerçek kitap deneyiminin yerini almamalıdır. Yatmadan önceki 90 dakika kuralı ekranlı okuyucular için de geçerlidir.',
    tv: 'Sunuma göre **arka planda açık televizyon** dil gelişimini ve aile içi etkileşimi olumsuz etkiler; kimse izlemiyorsa kapatın, mümkün olduğunca **birlikte izleyip** izlenenler hakkında konuşun.',
    camera: 'Kamera, sunumda anlatılan **içerik üretme** fırsatını destekleyebilir (video çekip düzenlemek, dijital hikâye hazırlamak). Ancak her anı kaydetmeye çalışmak yerine anı yaşamayı ve paylaşım konusunda mahremiyeti de öğretin.',
    other: 'Her teknolojik alet için temel soru aynıdır: **Çocuğun gelişimine destek mi oluyor, köstek mi?** Bu alet ilişkilerin, dilin, uykunun, oyunun, hareketin, beslenmenin ve dikkat becerilerinin yerini almıyorsa ve sizin gözetiminizde kullanılıyorsa olumlu bir araç olabilir.',
  };
  const DEV_RULES = ['Ne zaman, nerede, ne kadar ve kiminle kullanılacağını **aile medya planında** belirleyin.', 'Ekranlı cihazlarda yaşa göre sınırlara uyun: 0-2 yaş hiç önerilmez, 2-5 yaş günde en fazla 1 saat, 5-12 yaş eğlence amaçlı en fazla 2 saat.', '**Yatak odası, yemek masası ve oyun alanı** teknolojisiz kalsın; uykudan önceki 90 dakika ekran yok.', 'Mümkün olduğunca **birlikte kullanın** ve kendi kullanımınızla **örnek olun**.'];
  const DEV_OK = new Set(['d1', 'd2', 'k812c', 'x12', 'i8', 'k812d', 'y2b', 'e5', 'y4', 'f5', 'u3', 'i4', 'x14', 'i1']);
  // ---------- Yaşa göre karşılaşılabilecek sıkıntılar ----------
  const CHALLENGE_RE = /sikinti|sorun|zorluk|karsi karsiya|karsilas|problem|\brisk|tehlike|neler bekli|ne bekle|endise|nelere dikkat|zorlan/;
  const CHALLENGES = {
    '5-8': { rel: ['k58', 'o3', 'i8'], items: [
      ['Ekranı kapatırken tartışmalar', 'Süre konusunda pazarlık ve öfke. **Ne yapmalı:** Zamanlayıcı ya da basılı ekran programı kullanın, net olun ve planınıza bağlı kalın.'],
      ['Ekranın ödül ya da ceza aracına dönüşmesi', 'Teknoloji bir hediye haline gelirse değeri abartılır. **Ne yapmalı:** Onun bir araç olduğunu öğretin; ekrandan uzaklaştırmayı ceza olarak kullanmayın.'],
      ['Okul ve uyku öncesi aşırı uyarılma', 'Hızlı aksiyonlu oyunlar odaklanmayı ve uykuya dalmayı zorlaştırır. **Ne yapmalı:** Okuldan ve yatmadan önce bu tür içerikleri kaldırın.'],
      ['Göz, kulak ve duruş sorunları', '**Ne yapmalı:** Ses seviyesini sınırlayın, doğru duruşu ve 20-20-20-20 kuralını hatırlatın.'],
      ['Uygunsuz içerikle karşılaşma', '**Ne yapmalı:** Ebeveyn denetimi kurun, cihazları ortak alanda kullandırın ve gördüklerini birlikte konuşun.'],
    ] },
    '8-12': { rel: ['k812', 'k812b', 'r3'], items: [
      ['Sosyal medya ve telefon isteği', 'Arkadaş baskısıyla hesap ve kendi telefonunu isteyebilir. **Ne yapmalı:** Acele etmeyin; olgunluğuna ve duygusal-sosyal becerilerine bakın. Türkiye’de 15 yaş altına sosyal medya hesabı açılamaz.'],
      ['Uygunsuz içerik', 'Pornografi, şiddet ve korkutucu içerikle karşılaşma riski artar. **Ne yapmalı:** Düzenli sohbet edin, internetteki hayatına aktif katılın, ebeveyn denetimi kullanın.'],
      ['Oyunlarda şiddet ve aşırı süre', '**Ne yapmalı:** Sosyalleşmeyi destekleyen oyunları seçin, mümkünse birlikte oynayın, süreyi seviye ya da bölümle sınırlayın.'],
      ['Uyku ve yatak odası', 'Bildirimler ve gece kullanımı uykuyu bozar. **Ne yapmalı:** Yatak odasını teknolojisiz tutun.'],
      ['Dikkat dağınıklığı', 'Ödev yaparken birden fazla işe bölünme. **Ne yapmalı:** Tek iş yapmayı öğretin; çoklu görev bir efsanedir.'],
      ['Kuralların belirsizliği', '**Ne yapmalı:** Ne zaman, nerede, kiminle ve ne kadar kullanacağını içeren yazılı bir sözleşme hazırlayın.'],
    ] },
    '12+': { rel: ['x7', 'x13', 'x11'], items: [
      ['Sosyal medya baskısı', 'Arkadaşlarının çoğu sosyal medyadayken hesap açmak için baskı hissedebilir. Türkiye’de **15 yaş altı sosyal medya hesabı açamaz**; 15 yaşından sonra hesaplar varsayılan olarak gizli olur ve ebeveynler süreyi sınırlayabilir. **Ne yapmalı:** Bu geçişi önceden konuşun ve kuralları birlikte belirleyin.'],
      ['Uyku düzeninin bozulması', 'Gece geç saate kadar telefon, bildirimler ve geç yatma. Bu yaşta **8-10 saat** uyku gerekir. **Ne yapmalı:** Telefon gece odanın dışında şarj edilsin; yatmadan önceki 90 dakika ekran yok.'],
      ['Aşırı kullanım ve bağımlılık işaretleri', 'Süreyi gizleme, okul başarısında düşüş, sosyal ortamdan çekilme, eskiden sevdiği etkinliklerden uzaklaşma. **Ne yapmalı:** Bu işaretleri izleyin; görürseniz bir uzmana başvurun.'],
      ['Ders ve dikkat sorunları', 'Ders çalışırken sürekli telefona bakma. **Ne yapmalı:** Çalışırken telefon başka odada dursun, bildirimler kapansın; tek işe odaklanmayı öğretin.'],
      ['Zararlı içerik ve beden imajı', 'Pornografi, şiddet ve özellikle **sağlıksız beden görüntüleri** ergenlikte daha etkili olabilir. **Ne yapmalı:** Gördükleri hakkında yargılamadan konuşun.'],
      ['Siber zorbalık ve mahremiyet', 'Çevrimiçi dışlanma, alay ya da aşırı kişisel paylaşım. **Ne yapmalı:** Size cezalandırılmadan anlatabileceğini bilsin; ekran görüntüsü alma, engelleme ve bildirmeyi öğretin.'],
      ['Denetim ve güven gerginliği', 'Telefonun kontrol edilmesi tartışmaya dönüşebilir. **Ne yapmalı:** Gizli değil açık denetim yapın, yazılı bir sözleşmeyle kuralları birlikte koyun ve yaşı büyüdükçe sorumluluğu artırın. Hedef **otokontrol**.'],
    ] },
  };
  function yearSfx(y) {
    const d = y % 10, t = Math.floor(y / 10) % 10;
    if (d === 0) return ({ 1: 'da', 2: 'de', 3: 'da', 4: 'ta', 5: 'de', 6: 'ta', 7: 'te', 8: 'de', 9: 'da', 0: 'de' })[t] || 'de';
    return ({ 1: 'de', 2: 'de', 3: 'te', 4: 'te', 5: 'te', 6: 'da', 7: 'de', 8: 'de', 9: 'da' })[d];
  }
  function detectName(q) {
    const m = String(q).match(/(?:[Aa]d[ıi]|[İi]smi|[Kk]ız[ıi](?:m|mız)?(?:ın)?|[Oo]ğl(?:um|u|umuz)(?:un)?|[Çç]ocuğ(?:um|u|umuz)(?:un)?|[Bb]ebeğ(?:im|i|imiz)(?:in)?)\s*(?:da|de)?\s*[:,]?\s*([A-ZÇĞİÖŞÜ][a-zçğıöşü]{1,20}(?:\s+[A-ZÇĞİÖŞÜ][a-zçğıöşü]{1,20})?)/);
    return m ? m[1].replace(/\s+(ile|ve)$/, '') : null;
  }
  const BABY_TIPS = (y) => 'Bebeklik döneminde en önemli önlem, ekranı neredeyse hiç kullanmamak ve gerçek etkileşimi artırmaktır. Anne ve babanın bu yaşta dikkat etmesi gerekenler:\n\n' +
    '- **Beslerken telefona ve televizyona dalmayın:** Beslenme saati, bebeğin yüzünüze bakarak “yüz haritası” çıkardığı ve göz teması kurduğu en değerli zamandır.\n' +
    '- **Yerde oyun:** Gün içinde uzanmaya, yuvarlanmaya ve keşfetmeye teşvik eden oyuncaklar verin, hareketi müzikle destekleyin; tek seferde 1 saatten uzun hareketsiz bırakmayın.\n' +
    '- **Uyku:** ' + (y * 12 < 3 ? 'Yeni doğanlar günde 14-17 saat' : 'Bu dönemde (4-11 ay) bebekler günde 12-15 saat') + ' uyur; bebeğin uyuduğu odada ekran olmasın.\n' +
    '- **Arka planda açık televizyon olmasın:** Evde konuşulan kelime sayısını ve bebekle etkileşimi azaltır.\n' +
    '- **Anne-baba olarak örnek olun:** Telefonunuza sınır koyun (tekno-ihmal), her anı çekip paylaşmak yerine anı yaşayın.\n\n';
  const CORR_RE = /\b(sormadim|demedim|kastetmedim|onu sormadim|bunu sormadim|yanlis anladin|yanlis cevap|alakasiz|ilgisiz|bu degil|o degil|istedigim bu degil)\b/;
  const FOLLOW_RE = /^(peki|ya |ya\b|o zaman|bunu|bu durumda|onun|onu|bunlar|ayrica|bir de|o halde|ne sikl|ne kadar|kac saat|kac dakika|ne zaman)/;

  Engine.prototype._ask = function (query) {
    const t0 = (typeof performance !== 'undefined' ? performance : Date).now();
    let correction = false;
    {
      const n0 = norm(query);
      if (CORR_RE.test(n0)) {
        correction = true;
        const m = n0.split(/\b(?:ama|fakat|ancak|yalnizca|sadece|asil|bunun yerine)\b/);
        if (m.length > 1 && m[m.length - 1].trim().length > 3) query = m[m.length - 1].replace(/\b(diye sordum|diye soruyorum|demek istedim|sordum)\b/g, ' ');
        else query = n0.replace(CORR_RE, ' ');
        query = query.replace(/\b(bunu|onu|bu|o|diye|sordum|soruyorum|sormustum|demek istedim|istedim)\b/g, ' ').replace(/[,.;]/g, ' ').trim();
        if (tokens(query).length === 0 && this.history.length) {
          const prevQ = this.history[this.history.length - 1];
          const lid = this.lastIds[this.lastIds.length - 1];
          const alt = this.rank(prevQ).res.filter((r) => r.e.id !== lid && !r.e.small).slice(0, 4).map((r) => r.e);
          return { found: false, correction: true, ms: 0, usedContext: true, answer: 'Kusura bakmayın, sorunuzu yanlış anlamışım. Sorunuzu biraz farklı kelimelerle yazabilir misiniz? Ya da şunlardan birini mi sormak istediniz?', related: alt };
        }
      }
    }
    // "...şeklinde yazdın, peki X?" → asıl soru "peki"den sonraki kısımdır; öncesi yalnızca bağlamdır
    let preamble = null;
    {
      const n1 = norm(query);
      const m = n1.match(/^(.{12,}?)\s+(?:peki|o zaman|o halde|bu durumda)\s+(.{4,})$/);
      if (m && tokens(m[2]).length >= 1) { preamble = m[1]; query = m[2]; }
    }
    const nq = norm(query);
    const prev = correction ? null : (this.history.length ? this.history[this.history.length - 1] : null);
    const lastId = this.lastIds.length ? this.lastIds[this.lastIds.length - 1] : null;
    let { res, age } = this.rank(query);
    if (preamble && !res[0].exact) { const rp = this.rank(query, preamble); if (rp.res[0].s > res[0].s) { res = rp.res; age = rp.age; } }
    let usedContext = false;
    const topicToks = tokens(query).filter((t) => !/^\d/.test(t) && !GENERIC.has(t));
    const isFollow = FOLLOW_RE.test(nq) || topicToks.length === 0;
    if (prev && !res[0].exact && (isFollow || res[0].s < 5)) {
      const r2 = this.rank(query, prev);
      if (isFollow || r2.res[0].s > Math.max(5, res[0].s * 1.6)) { res = r2.res; age = r2.age; usedContext = true; }
    }
    if (correction && lastId) {
      const i = res.findIndex((r) => r.e.id === lastId);
      if (i >= 0) res.splice(i, 1);
    }
    const best = res[0];
    const hours = detectHours(query);
    const ctxText = usedContext && prev ? prev + ' ' + query : query;
    const nctx = norm(ctxText);
    let answer = null, entry = null, kind = 'kb';

    const social = SOCIAL_RE.test(nctx);
    const screenish = SCREEN_RE.test(nctx) || /ekran|sure/.test(nctx);
    const durationIntent = DURATION_RE.test(usedContext ? nctx : nq) || hours !== null;

    const generalOnly = age && !usedContext && tokens(stripAgeG(query)).filter((t) => !GENERIC.has(t) && !GENERAL_W.has(t) && !/^\d/.test(t)).length === 0;
    const actIntent = ACT_RE.test(nq) || (usedContext && ACT_RE.test(nctx) && age && !SLEEP_RE.test(nq) && !SCREEN_RE.test(nq));
    let actRows = null;
    if (actIntent && age && !SLEEP_RE.test(nq)) {
      const y = age.years === null ? { '0-2': 0.5, '2-5': 3, '5-8': 6, '8-12': 10, '12+': 13 }[age.group] : age.years;
      if (age.above !== undefined) actRows = ACT_ROWS.filter((r) => r.max > age.above);
      else actRows = ACT_ROWS.filter((r) => y >= r.min && y < r.max);
      if (!actRows.length) actRows = [ACT_ROWS[ACT_ROWS.length - 1]];
    }
    const ownSleep = SLEEP_RE.test(nq);
    const otherTopic = !ownSleep && (SCREEN_RE.test(nq) || /ekran|sosyal|oyun|beslen|yemek/.test(nq));
    const sleepRow = !otherTopic && (sleepIntent(usedContext ? nctx : nq) || (usedContext && SLEEP_RE.test(nctx) && detectSleepGroup(nq))) ? (detectSleepGroup(nq) || (usedContext ? detectSleepGroup(nctx) : null)) : null;
    const devQ = age && !SLEEP_RE.test(nq) && !SOCIAL_RE.test(nq) && DEVICE_RE.test(nq) && GIVE_RE.test(nq) && hours === null;
    if (devQ) {
      const D = DEVICE_ANS[age.group];
      const brands = [];
      for (const [re, name] of BRANDS) if (re.test(nq)) brands.push(name);
      const what = brands.length ? brands.join(', ') + ' gibi cihazlar' : 'Telefon ve tablet gibi cihazlar';
      const L = age.label;
      const who = /^\d+ yaş$/.test(L) ? L + 'ındaki bir çocuk' : /aylık$/.test(L) ? L + ' bir bebek' : L === 'bebek' ? 'bebekler' : /yaş/.test(L) ? L + ' çocuklar' : L + ' çocuklar';
      const dv = detectDevice(query);
      const phone = !dv || /telefon|tablet|ipad|iphone|samsung|galaxy|huawei|xiaomi/.test(nq);
      const dname = phone ? null : dv.name.split(' / ')[0];
      D.leadX = D.lead.replace('{D2}', 'bir ' + (phone ? (/tablet|ipad/.test(nq) ? 'tablet' : 'telefon') : dname));
      const head = (dv && !phone && !brands.length ? dv.name : what);
      answer = '**' + (/^i[A-Z]/.test(head) ? head : head.charAt(0).toLocaleUpperCase('tr') + head.slice(1)) + ' ' + who + ' için:** ' + D.leadX + (dv && !phone ? '\n\n' + DEV_NOTE[dv.cat] : '') + '\n\n' + D.items.map((x) => '- ' + x).join('\n') + '\n\n**Marka fark etmez:** Samsung da iPhone da, tablet de akıllı saat de aynı kurallara tabidir; önemli olan neden, ne zaman, nerede, ne kadar ve kiminle kullanıldığıdır.';
      answer = answer.replace(/(\d+) yaşındaki/, '$1 yaşındaki');
      entry = { id: 'd1', cat: 'risk', q: 'Cihaz kullanımı: ' + age.label, src: 'sunum', a: answer, ages: [], rel: [D.rel, 'd2', 'd1'] }; kind = 'calc';
    }
    const ranged = age && (age.below !== undefined || age.above !== undefined);
    if (devQ) {
      // cihaz cevabı yukarıda hazırlandı
    } else if (ranged && !actRows && SLEEP_RE.test(nq)) {
      entry = this.byId['u1']; answer = entry.a; kind = 'age';
    } else if (ranged && !actRows && durationIntent && (SCREEN_RE.test(nq) || /ekran/.test(nq))) {
      entry = this.byId['e0']; answer = entry.a; kind = 'age';
    } else if (actRows) {
      const teen = age.years !== null && age.years >= 13 && age.above === undefined;
      answer = (teen ? 'Sunumdaki aktivite tabloları 12 yaşa kadardır; en yakın grup olan **5-12 yaş** önerileri bu yaşta da yol göstericidir.\n\n' : '') +
        (actRows.length > 1 ? 'Sunumdaki fiziksel aktivite tablolarına göre **' + age.label + '** için öneriler:\n\n' : 'Sunumdaki fiziksel aktivite tablosuna göre **' + actRows[0].name + '** için öneriler:\n\n') +
        actRows.map((r) => (actRows.length > 1 ? '**' + r.name + '**\n' : '') + r.text).join('\n\n');
      entry = { id: 'e6', cat: 'ekran', q: 'Önerilen aktiviteler: ' + (actRows.length > 1 ? age.label : actRows[0].name), src: 'sunum', a: answer, ages: [], rel: ['a3', 'e6', 'y5'] }; kind = 'calc';
    } else if (sleepRow) {
      const all = SLEEP_ROWS.map((r) => '- ' + (r.k === sleepRow.k ? '**' + r.name + ': ' + r.h + '** ← sorduğunuz grup' : r.name + ': ' + r.h)).join('\n');
      answer = (sleepRow.note ? sleepRow.note + '\n\n' : '') + 'Sunumdaki tabloya göre (Avustralya Uyku Sağlığı Derneği kılavuzu) **' + sleepRow.name + '** için gereken uyku süresi günde **' + sleepRow.h + '** olmalıdır.' + (sleepRow.extra ? '\n\n' + sleepRow.extra : '') + '\n\nUyku kalitesi için sunumun önerileri: uykudan önceki **90 dakika** ekran kullanmayın ve yatak odasını **teknolojisiz** tutun (bildirimler uyku döngüsünü bozar).\n\nKarşılaştırma için tablonun tamamı:\n' + all;
      entry = { id: 'u1', cat: 'uyku', q: 'Uyku süresi: ' + sleepRow.name, src: 'sunum', a: answer, ages: [], rel: ['u2', 'u3', 'y3'] }; kind = 'calc';
    } else if (generalOnly && !durationIntent && (age.below !== undefined || age.above !== undefined)) {
      const lo = age.above !== undefined ? age.above + (age.incl ? 0 : 1) : 0, hi = age.below !== undefined ? age.below : 99;
      const rows = AGE_SUM.filter((r) => r.max > lo && r.min < hi).map((r) => {
        const a = Math.max(r.min, lo), b = Math.min(r.max - 1, hi - 1);
        if (a === r.min && b === r.max - 1) return r;
        const nm = r.max >= 99 && b >= 98 ? a + ' yaş ve üstü' : (a === b ? a + ' yaş' : a + '-' + b + ' yaş');
        return Object.assign({}, r, { name: nm + ' (sunumda ' + r.name + ' grubunda yer alır)' });
      });
      if (rows.length === 1) { entry = this.byId[rows[0].id]; answer = entry.a; kind = 'age'; } else {
      answer = 'Sunumdaki yaşa göre önerilerin **' + age.label + '** için özeti:\n\n' + rows.map((r) => '**' + r.name + '**\n' + r.text).join('\n\n') +
        '\n\n**Tüm yaşlar için ortak:** Uykudan önceki 90 dakika ekran yok; yatak odası, oyun alanı ve yemek masası teknolojisiz; mümkün olduğunca birlikte kullanın ve kendiniz örnek olun.\n\nHer yaş grubunun ayrıntısı için aşağıdaki bağlantılara tıklayabilirsiniz.';
      entry = { id: 'agesum', cat: 'yas', q: 'Yaşa göre öneriler: ' + age.label, src: 'sunum', a: answer, ages: [], rel: rows.map((r) => r.id).slice(0, 3) }; kind = 'calc';
      }
    } else if (generalOnly && !durationIntent) {
      const gid = { '0-2': 'k02', '2-5': 'k25', '5-8': 'k58', '8-12': 'k812', '12+': 'x7' }[age.group];
      entry = this.byId[gid]; answer = entry.a; kind = 'age';
      const pn = detectName(this._orig || query);
      if (pn || (age.years !== null && age.above === undefined && age.below === undefined)) {
        answer = '**' + (pn ? pn + ' için' : 'Bu yaş için') + ' (' + age.label + '):** ' + (age.group === '0-2' && age.years !== null && age.years < 1 ? BABY_TIPS(age.years) : '') + entry.a;
        entry = Object.assign({}, entry, { a: answer, rel: age.group === '0-2' ? ['y1b', 'e1', 'u1'] : entry.rel });
      }
    } else if (age && durationIntent && !social && (screenish || hours !== null || usedContext)) {
      // Hesaplanan, yaşa özel ekran süresi cevabı
      const L = LIMITS[age.group];
      let txt = (age.label && age.years !== null && age.group !== '12+' ? 'Belirttiğiniz yaş (**' + age.label + '**) sunumdaki **' + (age.group === '5-8' || age.group === '8-12' ? '5-12' : age.group) + ' yaş** grubuna giriyor.\n\n' : '') + L.txt;
      if (hours !== null && L.h === null) {
        txt += '\n\n**Değerlendirme:** Belirttiğiniz **' + fmtH(hours) + '**' + (hours > 2 ? ', 5-12 yaş için önerilen 2 saatlik üst sınırın üzerinde. Bu yaşta kesin bir sınır olmasa da uyku, ders, fiziksel aktivite ve yüz yüze ilişkiler aksıyorsa süreyi birlikte, yazılı bir sözleşmeyle azaltmanız önerilir.' : ', 5-12 yaş için önerilen 2 saatlik sınırın içinde. Yine de içerik ve uyku düzeni de önemlidir.');
      }
      if (hours !== null && L.h !== null) {
        if (L.h === 0) txt += '\n\n**Değerlendirme:** Belirttiğiniz **' + fmtH(hours) + '**, bu yaş grubu için önerilenin üzerinde. Ekranı mümkün olduğunca gerçek etkileşim, yerde oyun ve birlikte geçirilen zamanla değiştirmeyi deneyin.';
        else if (hours > L.h + 0.01) txt += '\n\n**Değerlendirme:** Belirttiğiniz **' + fmtH(hours) + '**, önerilen üst sınırın (**' + fmtH(L.h) + '**) yaklaşık **' + fmtH(hours - L.h) + '** üzerinde. Süreyi kademeli azaltmak için zamanlayıcı, “süreye değil miktara” odaklanma (bölüm/seviye sayısı) ve önceden planlanmış ekransız etkinlikler işe yarar.';
        else txt += '\n\n**Değerlendirme:** Belirttiğiniz **' + fmtH(hours) + '**, önerilen üst sınırın (**' + fmtH(L.h) + '**) içinde. Yine de sunuma göre süre kadar **içerik** ve yedi yapıtaşı için günlük fırsatlar da önemlidir.';
      }
      txt += '\n\nUnutmayın: Uykudan önceki **90 dakika** ekran olmamalı; yatak odaları, oyun alanları ve yemek yenen yerler teknolojisiz kalmalı.';
      answer = txt; kind = 'calc';
      const ageEntry = { '0-2': 'k02', '2-5': 'k25', '5-8': 'k58', '8-12': 'k812', '12+': 'x7' }[age.group];
      entry = { id: 'calc', cat: 'ekran', q: 'Ekran süresi değerlendirmesi', src: age.group === '12+' ? 'ek' : 'sunum', srcNote: age.group === '12+' ? 'Sunumdaki 5-12 yaş sınırı ve 8-12 yaş ilkeleri 13+ yaşa uyarlanmıştır.' : undefined, a: txt, rel: age.group === '12+' ? ['x7', 'x9', 'x13'] : [ageEntry, 'e0', 'e4'] };
    } else if (social && age && durationIntent) {
      const e = this.byId[age.years !== null && age.years >= 15 ? 'x11' : 'k812b'];
      let pre = 'Sunumda **' + (age.label || age.group) + '** için sosyal medyaya özel net bir **süre ya da kullanım sıklığı belirtilmemiştir.**';
      if (age.years !== null && age.years < 15) pre += ' Ayrıca Türkiye’de yeni düzenlemeyle **15 yaş altındaki çocukların sosyal medya hesabı açması yasaklanmıştır.**';
      else if (age.years !== null && age.years >= 15) pre += ' Türkiye’deki yeni düzenlemeye göre 15 yaşını dolduranlar hesap açabilir; ebeveynler **kullanım süresini sınırlayabilir.** Süreyi aile sözleşmesinde birlikte belirlemeniz önerilir.';
      pre += '\n\n';
      answer = pre + e.a; entry = Object.assign({}, e, { a: answer }); kind = 'calc';
    } else {
      entry = best.e; answer = best.e.a;
      if (age && age.group === '12+' && !entry.ages.includes('12+') && !entry.small && entry.cat !== 'ek') {
        answer = 'Not: Sunumdaki yaşa özel öneriler 0-12 yaşı kapsar; **' + age.label + '** için ayrı bir öneri yoktur. Aşağıdaki ilkeler bu yaşta da geçerlidir.\n\n' + answer;
        entry = Object.assign({}, entry, { a: answer, rel: ['x7', 'x13'] });
      }
    }

    const conf = best.s;
    const threshold = 7;
    const dt = ((typeof performance !== 'undefined' ? performance : Date).now() - t0);
    this.history.push(usedContext && prev ? prev + ' ' + query : query);
    this.lastIds.push(entry ? entry.id : null); if (this.lastIds.length > 5) this.lastIds.shift();
    if (this.history.length > 5) this.history.shift();

    const cov = best.cov;
    if (kind === 'kb' && age && SCREEN_RE.test(nctx) && (conf < threshold || cov < 0.5 || (cov <= 0.5 && conf < 25))) {
      const gid = { '0-2': 'k02', '2-5': 'k25', '5-8': 'k58', '8-12': 'k812', '12+': 'x7' }[age.group];
      const ge = this.byId[gid];
      return { found: true, ms: dt, usedContext, entry: ge, answer: ge.a, related: (age.group === '12+' ? ['x9', 'x13', 'x10'] : ['e0', 'e4', 't1']).map((id) => this.byId[id]), score: conf, kind: 'age' };
    }
    // Bilgi bankasında hiç geçmeyen anahtar kelimeler (ör. "odacık", "boyut") → konu sunumun dışında
    const unknown = kind === 'kb' ? this.unknownWords(query) : [];
    if (kind === 'kb' && unknown.length && cov < 0.75) {
      const nqq = norm(query);
      const medical = /\b(beyin|beyn|noron|noral|hastal|ilac|tedavi|doktor|tibbi|ameliyat|ventrik|odacik|kafatas|hormon|vitamin|tahlil|teshis|sendrom|otizm|dehb|epilep|nobet gecir|ates|gozluk|numara)/.test(nqq);
      const neuro = /\b(beyin|beyn|noron|noral|ventrik|odacik|kafatas|epilep|otizm|dehb)/.test(nqq);
      const rel = res.slice(0, 4).filter((x) => x.s > 15 && !x.e.small).map((x) => x.e);
      const topic = rel.length && res[0].s > 25 ? '**' + (this.kb.cats[rel[0].cat] || '') + '**' : '';
      return {
        found: false, ms: dt, usedContext, outOfScope: true,
        answer: 'Sunumda **“' + unknown.join(' ') + '”** hakkında bir bilgi yer almıyor, bu yüzden bu soruya güvenilir bir cevap veremem. Sunum, teknolojinin çocuk gelişimi üzerindeki etkilerini ve ebeveynlere yönelik önerileri ele alır.' +
          (medical ? '\n\nBu, tıbbi bir konu olduğu için bir çocuk doktoruna ya da ilgili uzmana' + (neuro ? ' (ör. çocuk nöroloğu)' : '') + ' danışmanızı öneririm.' : '') +
          (topic ? '\n\nSunumda bu konuya en yakın ' + topic + ' başlığında yer alan sorular aşağıdadır.' : '\n\nSunumda yer alan konulardan birini aşağıdan seçebilirsiniz.'),
        related: topic ? rel.slice(0, 3) : ['e0', 'y0', 'i0'].map((id) => this.byId[id]),
      };
    }
    if (kind === 'kb' && (conf < threshold || (conf < 30 && (cov < 0.5 || (cov <= 0.5 && conf < 25))))) {
      return {
        found: false, ms: dt, usedContext,
        answer: 'Bu soruya sunumda doğrudan bir karşılık bulamadım. Sorunuzu farklı kelimelerle yazmayı deneyebilir ya da aşağıdaki yakın konulardan birini seçebilirsiniz.',
        related: (() => { const r = res.slice(0, 4).filter((x) => x.s > 10 && !x.e.small).map((x) => x.e); return r.length >= 2 ? r : ['e0', 'y0', 'o3', 'i0'].map((id) => this.byId[id]); })(),
      };
    }
    const relIds = new Set([entry.id]);
    let related = [];
    if (entry.rel) entry.rel.forEach((id) => { if (this.byId[id] && !relIds.has(id)) { relIds.add(id); related.push(this.byId[id]); } });
    for (const r of res) {
      if (related.length >= 3) break;
      if (relIds.has(r.e.id) || r.e.small) continue;
      if (r.s >= conf * 0.4) { relIds.add(r.e.id); related.push(r.e); }
    }
    if (related.length < 2) {
      for (const e of this.kb.qa) { if (related.length >= 3) break; if (e.cat === entry.cat && !relIds.has(e.id) && !e.small) { relIds.add(e.id); related.push(e); } }
    }
    return { found: true, ms: dt, usedContext, correction, entry, answer, related: related.slice(0, 3), score: conf, kind };
  };

  Engine.prototype.reset = function () { this.history = []; this.lastIds = []; this.lastAnswers = []; };

  // ---------- Önceki cevabın bölümlerine dayalı devam soruları ----------
  const FORMAT_W = new Set(['olan', 'olani', 'icin', 'kism', 'madde', 'maddel', 'yaz', 'yazar', 'yazin', 'yazab', 'liste', 'ozetl', 'ozet', 'kisac', 'acikl', 'anlat', 'detay', 'ayrin', 'feraf', 'siral', 'sagla', 'olmal', 'etmel', 'yapma', 'gerek', 'nedir', 'nelerd', 'tekra', 'daha', 'biraz', 'bana', 'once', 'onceki', 'yukar', 'bahse', 'soyle', 'soyled', 'yazdi', 'bunla', 'kisim', 'kismi', 'bolum']);
  const REF_RE = /\b(bunu|bunlari|bunlar|yukaridaki|onceki cevap|bahsettigin|soyledigin|yazdigin|bu maddeleri|o maddeleri|bu kismi|o kismi|bu bolumu|ilk madde|son madde|ikinci madde)\b/;

  function sectionsOf(answer) {
    const lines = String(answer).split('\n');
    const secs = [];
    let cur = null, hadList = false;
    const close = () => { if (cur && cur.body.length) secs.push({ title: cur.title, text: cur.body.join('\n').trim() }); cur = null; hadList = false; };
    for (const raw of lines) {
      const l = raw.trim();
      let m = l.match(/^\*\*(.+?):?\*\*:?$/);
      if (m) { close(); cur = { title: m[1].replace(/:$/, ''), body: [] }; continue; }
      const it = l.match(/^[-•]\s+\*\*(.+?):?\*\*:?\s*(.*)$/);
      if (it && it[2]) secs.push({ title: it[1].replace(/:$/, ''), text: '**' + it[1].replace(/:$/, '') + ':** ' + it[2], item: true });
      if (cur) {
        if (!l) { if (hadList) close(); else if (cur.body.length) cur.body.push(''); continue; }
        if (/^([-•]|\d+\.)\s/.test(l)) hadList = true;
        cur.body.push(raw);
      }
    }
    close();
    return secs;
  }

  Engine.prototype.matchSection = function (query, prevA) {
    const q = tokens(query).filter((t) => !GENERIC.has(t) && !FORMAT_W.has(t) && !/^\d+$/.test(t) && !STOP.has(t));
    if (!q.length) return null;
    const groups = q.map((t) => new Set(this.expand([t]).filter(([, w]) => w >= 0.8).map(([x]) => x).concat([t, t.slice(0, 4)])));
    let best = null;
    for (const sec of sectionsOf(prevA.answer)) {
      const tt = new Set(tokens(sec.title).flatMap((t) => [t, t.slice(0, 4)]));
      const bt = new Set(tokens(sec.text).flatMap((t) => [t, t.slice(0, 4)]));
      let hitT = 0, hitB = 0;
      groups.forEach((g) => { let a = false, b = false; for (const x of g) { if (tt.has(x)) a = true; if (bt.has(x)) b = true; } if (a) hitT++; if (b) hitB++; });
      if (!hitT) continue;
      const cov = hitT / groups.length;
      const sc = cov * 10 + hitB + (sec.item ? 0 : 1);
      if (!best || sc > best.sc) best = Object.assign({ cov, sc, hitT }, sec);
    }
    if (!best) return null;
    const ok = groups.length === 1 ? best.cov === 1 : best.cov >= 0.6;
    if (!ok) return null;
    best.strong = best.cov === 1 && groups.length >= 2;
    return best;
  };

  const LIKE_RE = /\b(ne gibi(dir)?|neye benz\w*|neye benzetil\w*|neye benzer\w*|nasil bir sey)\b/;
  const PRED_W = new Set(['norma', 'normal', 'iyi', 'dogru', 'uygun', 'fazla', 'mumku', 'dogal']);
  const NEG_RE = /\b(degil|degildir|yok|hayir|asla|hicbir|hic)\b|\w(maz|mez|mamal|memel)(?!sa|se)\w*\b/;
  const YESNO_RE = /\b(mi|mu|mı|mü|midir|mudur|mıdır|müdür|miyim|miyiz|mu?dur)\s*\??\s*$/;
  Engine.prototype.matchSentence = function (query, preferIds, mainId, likeQ) {
    const q = tokens(query).filter((t) => (PRED_W.has(t) || !GENERIC.has(t)) && !FORMAT_W.has(t) && !/^\d+$/.test(t) && !STOP.has(t));
    if (q.length < 2) return null;
    const groups = q.map((t) => ({ t, w: this.idf[t] || this.idf[t.slice(0, 4)] || 1.5, set: new Set(this.expand([t]).filter(([, w]) => w >= 0.8).map(([x]) => x).concat([t, t.slice(0, 4)])) }));
    const tot = groups.reduce((a, g) => a + g.w, 0);
    let best = null;
    for (const st of this.sents) {
      let hit = 0, n = 0;
      for (const g of groups) { for (const x of g.set) if (st.tk.has(x)) { hit += g.w; n++; break; } }
      if (n < 2) continue;
      const cov = hit / tot;
      const d = this.docById[st.e.id];
      const tcov = d ? groups.filter((g) => [...g.set].some((x) => d.title.has(x))).length / groups.length : 0;
      const likeB = likeQ && /\b(gibi\w*|benz\w*)\b/.test(norm(st.text)) ? 0.3 : 0;
      const sc = cov + likeB + 0.2 * tcov + (preferIds.includes(st.e.id) ? 0.12 : 0) + (st.e.id === mainId ? 0.15 : 0) - st.text.length / 4000;
      if (!best || sc > best.sc) best = { st, cov, n, sc, groups };
    }
    if (!best || best.cov < 0.75) return null;
    return best;
  };

  Engine.prototype.sentenceAnswer = function (query, m, t0) {
    const nq = norm(query);
    const txt = m.st.text.replace(/\*\*/g, '');
    const ntx = norm(txt);
    let lead = '';
    if (YESNO_RE.test(nq)) {
      const last = m.groups[m.groups.length - 1];
      const verbHit = [...last.set].some((x) => m.st.tk.has(x));
      if (verbHit) lead = NEG_RE.test(ntx) ? '**Hayır.** ' : '**Evet.** ';
    }
    const e = m.st.e;
    const declarative = /(r|ir|ır|ur|ür|ar|er|dir|dır|dur|dür|tir|tır|tur|tür|lar|ler|abilir|ebilir)[.)]*$/.test(ntx.replace(/[^a-z ]/g, '').trim().split(' ').pop() || '');
    const body = lead + (/^sunum/i.test(txt) || !declarative ? txt.charAt(0).toLocaleUpperCase('tr') + txt.slice(1) : 'Sunuma göre ' + txt.charAt(0).toLocaleLowerCase('tr') + txt.slice(1));
    const answer = body + '\n\nBu bilgi sunumdaki **“' + e.q + '”** konusunda yer alıyor; ayrıntı için aşağıdaki bağlantıya tıklayabilirsiniz.';
    const rel = [e].concat((e.rel || []).map((id) => this.byId[id]).filter(Boolean)).slice(0, 3);
    return { found: true, kind: 'sentence', ms: (typeof performance !== 'undefined' ? performance : Date).now() - t0, entry: { id: e.id, q: e.q, src: e.src, srcNote: e.srcNote, cat: e.cat, ages: e.ages || [], small: false }, answer, related: rel, score: m.cov * 10 };
  };

  // ---------- Sohbet / nezaket ifadeleri ----------
  const CHAT = [
    { re: /\b(harika\w*|super(?! kahraman)\w*|mukemmel\w*|muthis\w*|bravo|tebrik\w*|eline saglik|ellerine saglik|cok guzel|ne guzel|cok iyi|cok basarili|basarili\w*|begendim|cok faydali|cok yararli|harikasin|iyisin|tesekkur\w*|sag ?ol\w*|eyvallah|mersi|cok yardimci)/,
      a: 'Teşekkür ederim, çok naziksiniz! Beğenmenize sevindim. Sunumla ilgili merak ettiğiniz başka bir konu olursa sormaktan çekinmeyin; ekran süresi, uyku, tekno-öfke ya da yaşa göre öneriler gibi konularda yardımcı olabilirim.' },
    { re: /\b(gorusuruz|hosca kal\w*|gule gule|iyi gunler|iyi aksamlar|iyi geceler|bay bay|kendine iyi bak)/,
      a: 'Görüşmek üzere! Katılımınız ve ilginiz için teşekkür ederim. Aklınıza yeni bir soru gelirse buradayım.' },
    { re: /^(tamam\w*|anladim|anlasildi|peki|ok|oldu|tamamdir|evet|aynen|haklisin\w*|dogru)$/,
      a: 'Ne güzel! Başka bir sorunuz olursa buradayım.' },
  ];
  function chatReply(q) {
    const n = norm(q);
    if (!n) return null;
    if (/\b(nasil|neden|nedir|neler|hangi|kac|ne zaman|nerede|nerelerde|mi|mu|midir|mudur)\b|\?/.test(q.toLocaleLowerCase('tr').replace(/[ıi]/g, 'i').replace(/ü/g, 'u'))) return null;
    if (n.split(' ').length > 14) return null;
    for (const c of CHAT) if (c.re.test(n)) return c.a;
    return null;
  }

  Engine.prototype.unknownWords = function (query) {
    const out = [];
    words(query).forEach((w) => {
      if (STOP.has(w) || isQTypo(w) || w.length < 4 || /\d/.test(w)) return;
      const t = stem(w);
      if (GENERIC.has(t) || FORMAT_W.has(t) || STOP.has(t)) return;
      if (this.idf[t] !== undefined || (t.length === 5 && this.shortW.has(t.slice(0, 4))) || SYN[t]) return;
      // yalnızca küçük yazım hatalarını tolere et (aynı ilk 4 harf, 1 harf fark)
      if (t.length >= 5 && this.vocab.some((v) => v.length >= 5 && v.slice(0, 4) === t.slice(0, 4) && lev(v, t) <= 1)) return;
      out.push(w);
    });
    const raw = String(query).split(/\s+/).map((x) => x.replace(/[^\p{L}\p{N}-]/gu, '')).filter(Boolean);
    return out.map((w) => {
      const i = raw.findIndex((r) => norm(r) === w);
      if (i < 0) return w;
      let ph = raw[i];
      const nx = raw[i + 1];
      if (nx && /(in|ın|un|ün|nin|nın|nun|nün)$/i.test(raw[i]) && /(i|ı|u|ü|si|sı|su|sü)$/i.test(nx) && !STOP.has(norm(nx))) ph += ' ' + nx;
      return ph;
    });
  };

  Engine.prototype.correct = function (query) {
    const ws = norm(query).split(' ');
    let changed = false;
    const out = ws.map((w) => {
      if (w.length < 4 || /\d/.test(w) || this.wordVocab.has(w)) return w;
      if (this.idf[stem(w)] !== undefined) return w;
      let best = null, bd = 9;
      const maxd = w.length >= 8 ? 2 : 1;
      const sameLenOnly = w.length === 4;
      for (const v of this.wordList) {
        if (Math.abs(v.length - w.length) > maxd || v[0] !== w[0] || (sameLenOnly && v.length !== 4)) continue;
        const d = osa(w, v);
        if (d < bd || (d === bd && best && v.length === w.length && best.length !== w.length)) { bd = d; best = v; }
        if (bd === 1 && best.length === w.length) break;
      }
      if (best && bd <= maxd) { changed = true; return best; }
      return w;
    });
    return changed ? out.join(' ') : query;
  };

  Engine.prototype.ask = function (query) {
    const t0 = (typeof performance !== 'undefined' ? performance : Date).now();
    const origQuery = query;
    {
      const parts = String(query).split(/\s+/);
      const kept = parts.filter((w, i) => {
        if (i === 0 || !/^[A-ZÇĞİÖŞÜ][a-zçğıöşü]/.test(w)) return true;
        const base = norm(w.replace(/[’'].*$/, ''));
        if (!base || this.wordVocab.has(base) || this.idf[stem(base)] !== undefined || detectDevice(w)) return true;
        return /[.!?]$/.test(parts[i - 1] || '');
      });
      query = kept.join(' ');
    }
    this._orig = origQuery;
    query = this.correct(query);
    const chat = chatReply(query);
    if (chat) return { found: true, kind: 'chat', ms: (typeof performance !== 'undefined' ? performance : Date).now() - t0, entry: { id: 'chat', q: '', small: true, src: 'sunum', ages: [] }, answer: chat, related: [] };
    let prevA = null, sec = null;
    for (const a of (this.lastAnswers || []).slice().reverse()) { const m = this.matchSection(query, a); if (m) { prevA = a; sec = m; break; } }
    const nqA = norm(query);
    const ageA = detectAge(query);
    const nm0 = detectName(origQuery); if (nm0) this.childName = nm0;
    // Yaşa göre sıkıntılar
    if (ageA && ageA.years !== null && ageA.years < 18 && CHALLENGE_RE.test(nqA) && !SLEEP_RE.test(nqA) && !/kontrol|denetle/.test(nqA)) {
      const name = nm0 || null;
      const gender = /\bkiz(im|imin|imiz)\b/.test(nqA) ? 'kızınız' : /\bogl(um|umun|umuz)\b/.test(nqA) ? 'oğlunuz' : 'çocuğunuz';
      const who = name || gender.charAt(0).toLocaleUpperCase('tr') + gender.slice(1);
      let ans, rel;
      if (ageA.group === '0-2' || ageA.group === '2-5') {
        const e = this.byId['k05']; ans = '**' + who + ' için (' + ageA.label + '):** ' + e.a; rel = (e.rel || []);
      } else {
        const C = CHALLENGES[ageA.group];
        const after = /sonra|sonrasi|ileride|gelecek|girdiginde|geldiginde|olacak/.test(nqA);
        let timeline = '';
        const ym = nqA.match(/\b(20\d\d)\b/);
        const months = ['ocak', 'subat', 'mart', 'nisan', 'mayis', 'haziran', 'temmuz', 'agustos', 'eylul', 'ekim', 'kasim', 'aralik'];
        const mo = months.find((m) => new RegExp('\\b' + m).test(nqA));
        if (ym && ageA.years < 15 && /olacak|girecek|dolduracak/.test(nqA)) {
          const y15 = +ym[1] + (15 - ageA.years);
          const MO = { ocak: 'Ocak', subat: 'Şubat', mart: 'Mart', nisan: 'Nisan', mayis: 'Mayıs', haziran: 'Haziran', temmuz: 'Temmuz', agustos: 'Ağustos', eylul: 'Eylül', ekim: 'Ekim', kasim: 'Kasım', aralik: 'Aralık' };
          timeline = '\n\n**Takvim:** ' + who + ' ' + (mo ? MO[mo] + ' ' : '') + ym[1] + '’' + yearSfx(+ym[1]) + ' ' + ageA.years + ' yaşına, ' + (mo ? MO[mo] + ' ' : '') + y15 + '’' + yearSfx(y15) + ' 15 yaşına girecek. 15 yaşına kadar sosyal medya hesabı açamayacak; 15’ten sonra hesap açabilecek ama hesabı varsayılan olarak gizli olacak ve siz kullanım süresini sınırlayabileceksiniz. Bu geçişi şimdiden konuşmak en büyük tartışmalardan birini önler.';
        }
        const gen = (nm) => { const v = (nm.toLocaleLowerCase('tr').match(/[aeıioöuü]/g) || ['e']).pop(); const h = { a: 'ı', ı: 'ı', e: 'i', i: 'i', o: 'u', u: 'u', ö: 'ü', ü: 'ü' }[v]; return nm + '’' + (/[aeıioöuü]$/i.test(nm) ? 'n' : '') + h + 'n'; };
        const poss = name ? gen(name) : { 'kızınız': 'kızınızın', 'oğlunuz': 'oğlunuzun', 'çocuğunuz': 'çocuğunuzun' }[gender];
        const closing = (ageA.group === '12+' ? 'Sunum bu dönem için ayrı bir süre vermez; 8-12 yaş ilkeleri sürdürülür. ' : '') + 'Nihai hedef, ' + poss + ' teknolojiyi kendi kendine sağlıklı biçimde yönetebilmesidir (**otokontrol**).';
        ans = '**' + who + ' için (' + ageA.label + (after ? ' ve sonrası' : '') + ') karşılaşabileceğiniz teknolojik sıkıntılar:**\n\n' + C.items.map(([t, d]) => '- **' + t + ':** ' + d).join('\n') + timeline + '\n\n' + closing;
        rel = C.rel;
      }
      const r0 = { found: true, kind: 'calc', ms: (typeof performance !== 'undefined' ? performance : Date).now() - t0, entry: { id: 'chal', q: 'Karşılaşılabilecek sıkıntılar: ' + who + ' (' + ageA.label + ')', src: ageA.group === '12+' ? 'ek' : 'sunum', srcNote: ageA.group === '12+' ? 'Sunumdaki 8-12 yaş, tehlike işaretleri, uyku ve zararlı içerik bölümleri ile Türkiye’deki 2026 sosyal medya düzenlemesine dayanır.' : undefined, ages: [] }, answer: ans, related: rel.map((id) => this.byId[id]).filter(Boolean) };
      this.history.push(query); this.lastIds.push('chal');
      this.lastAnswers = (this.lastAnswers || []).concat([{ entry: r0.entry, answer: ans, related: r0.related }]).slice(-3);
      return r0;
    }
    const adult = (ageA && ageA.years !== null && ageA.years >= 18 && ageA.above === undefined && ageA.below === undefined) || /\byetiskin\w*/.test(nqA) || (/\b(ebeveyn|anne baba) olarak/.test(nqA) && /kullan|telefon|ekran|cihaz|alet|teknoloji/.test(nqA));
    if (adult && !SLEEP_RE.test(nqA) && !/sosyal medya|paylas|taklit|rol model|ornek ol/.test(nqA)) {
      const e = this.byId['ad1'];
      if (e) {
        const pre = ageA && ageA.years >= 18 ? '**' + ageA.years + ' yaşında bir yetişkin için:** ' : '';
        const ans = pre ? pre + e.a.charAt(0).toLocaleLowerCase('tr') + e.a.slice(1) : e.a;
        const r0 = { found: true, kind: 'kb', ms: (typeof performance !== 'undefined' ? performance : Date).now() - t0, entry: Object.assign({}, e, { a: ans }), answer: ans, related: (e.rel || []).map((id) => this.byId[id]).filter(Boolean), score: 50 };
        this.history.push(query); this.lastIds.push('ad1');
        this.lastAnswers = (this.lastAnswers || []).concat([{ entry: r0.entry, answer: ans, related: r0.related }]).slice(-3);
        return r0;
      }
    }
    let r = this._ask(query);
    const dev = detectDevice(query);
    if (dev && r.kind !== 'calc' && r.kind !== 'age' && !(r.found && r.entry && DEV_OK.has(r.entry.id) && (r.score || 0) > 20)) {
      const nm = dev.name;
      const ans = 'Sunumdaki teknoloji ilkeleri **' + nm + '** için de geçerlidir.\n\n' + DEV_NOTE[dev.cat] + '\n\n**Tüm teknolojik aletler için ortak kurallar:**\n' + DEV_RULES.map((x) => '- ' + x).join('\n') + '\n\nKısacası teknoloji bir hediye ya da oyuncak değil, bir **araçtır**; marka ve cihaz türü değil, kullanım biçimi önemlidir.';
      const relIds = { watch: ['u3', 'x6', 'd2'], voice: ['y2b', 'r5', 'd1'], vr: ['b6', 'r4', 'd1'], console: ['k812c', 'o3', 'x12'], pc: ['i1', 'x14', 'f5'], audio: ['i8', 'r4', 'k58'], toy: ['y4', 'a3', 'd1'], ereader: ['k812d', 'u2', 'd1'], tv: ['y2b', 'e5', 'e0'], camera: ['f5', 'g5', 'd1'], other: ['d1', 'd2', 'i0'] }[dev.cat];
      r = { found: true, kind: 'device', ms: (typeof performance !== 'undefined' ? performance : Date).now() - t0, entry: { id: 'dev', q: 'Teknolojik alet: ' + nm, src: 'ek', srcNote: 'Sunumdaki ilkelerin bu cihaza uygulanması.', cat: 'risk', ages: [] }, answer: ans, related: relIds.map((id) => this.byId[id]).filter(Boolean) };
    }
    if (sec && (REF_RE.test(norm(query)) || (r.kind !== 'calc' && (!r.found || sec.strong || (r.entry && r.entry.id === prevA.entry.id))))) {
      const pe = prevA.entry;
      const text = sec.text + '\n\nBu bilgi bir önceki cevaptaki **“' + (pe.q || '') + '”** başlığının bir bölümüdür.';
      r = { found: true, kind: 'section', usedContext: true, ms: (typeof performance !== 'undefined' ? performance : Date).now() - t0,
        entry: { id: pe.id, q: 'Önceki cevaptan: ' + sec.title, src: pe.src, srcNote: pe.srcNote, cat: pe.cat, ages: pe.ages || [] },
        answer: text, related: [pe.id && this.byId[pe.id] ? this.byId[pe.id] : null].concat(prevA.related || []).filter(Boolean).slice(0, 3), score: sec.sc };
      if (this.lastIds.length) this.lastIds[this.lastIds.length - 1] = pe.id;
      return r; // önceki cevap bağlamı korunur
    }
    // Cümle düzeyinde arama: kayıtlı başlık yoksa ya da evet/hayır sorusu bir cevabın içindeki ayrıntıyı soruyorsa
    if (r.kind !== 'calc' && r.kind !== 'age' && !r.correction) {
      const prefer = (this.lastAnswers || []).map((a) => a.entry && a.entry.id).filter(Boolean);
      const yesno = YESNO_RE.test(norm(query));
      let useSent = false, m = null;
      const likeQ = LIKE_RE.test(norm(query));
      if (!r.found || yesno || likeQ) m = this.matchSentence(query, prefer, r.found && r.entry ? r.entry.id : null, likeQ);
      if (m) {
        if (!r.found || (likeQ && /\b(gibi\w*|benz\w*)\b/.test(norm(m.st.text)))) useSent = true;
        else {
          const d = this.docs.find((x) => x.e.id === r.entry.id);
          const qt = m.groups;
          const tcov = d ? qt.filter((g) => [...g.set].some((x) => d.title.has(x))).length / qt.length : 1;
          const pred = m.groups[m.groups.length - 1];
          const predInSent = [...pred.set].some((x) => m.st.tk.has(x));
          const predInTitle = d ? [...pred.set].some((x) => d.title.has(x)) : true;
          if ((tcov < 0.6 && m.cov >= 0.85) || (m.cov >= 0.9 && predInSent && !predInTitle && m.st.e.id !== r.entry.id)) useSent = true;
        }
      }
      if (useSent) r = this.sentenceAnswer(query, m, t0);
    }
    if (r.found && r.entry) { this.lastAnswers = (this.lastAnswers || []).concat([{ entry: r.entry, answer: r.answer, related: r.related }]).slice(-3); }
    return r;
  };

  const api = { Engine, norm, tokens, detectAge, detectHours, detectDevice };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.QAEngine = api;
})(this);
