import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, createUserWithEmailAndPassword, sendPasswordResetEmail, updatePassword, reauthenticateWithCredential, EmailAuthProvider, inMemoryPersistence, setPersistence } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, query, where, runTransaction, writeBatch } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig), auth = getAuth(app), db = getFirestore(app);
const NAME = 'গোয়ালখালী ফ্রেন্ডস ইউনিয়ন';
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tk = n => '৳ ' + Number(n || 0).toLocaleString('bn-BD');
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
const sum = (a, k = 'amount') => a.reduce((s, x) => s + Number(x[k] || 0), 0);
const toast = t => { $('toast').textContent = t; clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').textContent = '', 4000); };
const inp = (n, l, type = 'text', extra = 'required') => `<label>${l}<input name="${n}" type="${type}" ${type === 'number' ? 'min="0" step="1"' : ''} ${extra}></label>`;
const sel = (n, l, opts) => `<label>${l}<select name="${n}" required>${opts.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('')}</select></label>`;
const table = (h, rows) => rows.length ? `<div class="scroll"><table><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>` : '<p>এখনো কোনো তথ্য নেই।</p>';
const card = (title, body) => `<div class="card">${title ? `<h2>${title}</h2>` : ''}${body}</div>`;
const stats = list => `<div class="stats">${list.map(([k, v]) => card('', `<small>${k}</small><strong>${v}</strong>`)).join('')}</div>`;
const form = (id, body, btn) => `<form id="${id}"><div class="grid">${body}</div><button>${btn}</button></form>`;

let user, isAdmin = false, me = null, page = 'home', month = today().slice(0, 7), D = {}, actions = {};

const all = async (name, ...cond) => (await getDocs(cond.length ? query(collection(db, name), ...cond) : collection(db, name))).docs.map(d => ({ id: d.id, ...d.data() }));
async function load() {
  D = { members: [], deposits: [], loans: [], investments: [], ledger: [], bank: [] };
  D.set = (await getDoc(doc(db, 'meta', 'settings'))).data() || {};
  D.prof = (await getDoc(doc(db, 'profiles', user.uid))).data() || {};
  if (isAdmin) {
    await Promise.all(['members', 'deposits', 'loans', 'investments', 'ledger', 'bank'].map(async n => D[n] = await all(n)));
  } else {
    D.members = await all('members', where('authUid', '==', user.uid));
    if (D.members[0]) for (const n of ['deposits', 'loans']) D[n] = await all(n, where('memberId', '==', D.members[0].id));
  }
  D.logs = []; D.logErr = '';
  if (isAdmin) { try { D.logs = (await all('logs')).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 300); } catch (e) { D.logErr = e.code || ''; } }
  D.sum = null; D.sumErr = '';
  if (isAdmin && !window.__fixedUsers) {
    // স্বয়ংক্রিয় মেরামত: লগইন আছে এমন প্রত্যেক সদস্যের users document নিশ্চিত করা
    window.__fixedUsers = true;
    for (const m of D.members.filter(x => x.authUid)) {
      try { await setDoc(doc(db, 'users', m.authUid), { memberId: m.id }); } catch (e) { console.error(e); }
    }
  }
  try {
    if (isAdmin) {
      // সদস্যরাও মোট হিসাব দেখতে পায়, তাই নামহীন সারসংক্ষেপ meta/summary-তে রাখা হয়
      D.sum = makeSummary(true); const st = makeSummary(false);
      const old = (await getDoc(doc(db, 'meta', 'summary'))).data();
      if (JSON.stringify(old || {}) !== JSON.stringify(st)) await setDoc(doc(db, 'meta', 'summary'), st);
    } else D.sum = (await getDoc(doc(db, 'meta', 'summary'))).data() || null;
  } catch (e) { console.error(e); D.sumErr = e.code || e.message || ''; }
  me = D.members.find(m => m.authUid === user.uid) || null;
  D.members.sort((a, b) => a.id.localeCompare(b.id));
  for (const n of ['deposits', 'loans', 'investments', 'ledger', 'bank']) D[n].sort((a, b) => b.date.localeCompare(a.date));
}
const mname = id => D.members.find(m => m.id === id)?.name || id;
const memberOpts = () => D.members.filter(m => m.active).map(m => [m.id, `${m.id} · ${m.name}`]);
function money() {
  const dep = sum(D.deposits) + sum(D.deposits, 'fine');
  const income = sum(D.ledger.filter(x => x.type === 'income')), expense = sum(D.ledger.filter(x => x.type === 'expense'));
  const back = D.investments.filter(x => x.returned != null);
  const plogs = D.investments.flatMap(i => (i.plog || []).map((p, k) => ({ ...p, inv: i.id, k, title: i.title })));
  const profit = sum(back, 'returned') - sum(back) + sum(plogs);
  const invested = sum(D.investments.filter(x => x.returned == null));
  const loanDue = sum(D.loans) - sum(D.loans, 'paid');
  const fund = dep + income + profit - expense;
  const bank = sum(D.bank.filter(x => x.type === 'in')) - sum(D.bank.filter(x => x.type === 'out'));
  return { plogs, dep, income, expense, profit, invested, loanDue, fund, bank, cash: fund - invested - loanDue - bank };
}
// সাল অনুযায়ী চাঁদা ঠিক করা থাকলে সেটি, না থাকলে সদস্যের বর্তমান চাঁদা
const rate = (m, k) => D.set.rates?.[k.slice(0, 4)] ?? m.monthly;
const myName = () => isAdmin ? D.prof.name || 'অ্যাডমিন' : me?.name || user.email;
const avatar = big => photo(isAdmin ? D.prof.photo : me?.photo, myName(), big);
function shrink(file) { // ছবি ছোট করে ৩২০×৩২০ করা হয়
  return new Promise((ok, no) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const c = document.createElement('canvas'), s = Math.min(img.width, img.height); c.width = c.height = 320;
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 320, 320); URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.8)); };
    img.onerror = () => no(new Error('ছবিটি খোলা যায়নি')); img.src = url;
  });
}
let reportYear = today().slice(0, 4), editId = '', memForm = false, popupSeen = false, hist = [], showBulk = false;
function goPage(p) { if (p !== page) { hist.push(page); if (hist.length > 30) hist.shift(); } page = p; memForm = false; editId = ''; showBulk = false; render(); scrollTo(0, 0); }
function goBack() { if (page === 'members' && memForm) { memForm = false; editId = ''; render(); } else { page = hist.pop() || 'home'; render(); } scrollTo(0, 0); }
const FINE = 50;
const photo = (src, name, big) => src?.startsWith('data:image/') ? `<img class="avatar ${big ? 'big' : ''}" src="${esc(src)}" alt="">` : `<span class="avatar ${big ? 'big' : ''}">${esc([...(name || '?')][0])}</span>`;
const dmy = v => v ? v.split('-').reverse().join('/') : '—';
const info = m => `<dl class="info">${[['পিতার নাম', m.father], ['নমিনি', m.nominee], ['মোবাইল', m.phone], ['এনআইডি', m.nid], ['জন্ম তারিখ', dmy(m.dob)], ['বর্তমান ঠিকানা', m.address], ['স্থায়ী ঠিকানা', m.permanent], ['যোগদানের তারিখ', dmy(m.joined)]].map(([k, v]) => `<dt>${k}</dt><dd>${esc(v || '—')}</dd>`).join('')}<dt>অবস্থা</dt><dd><span class="badge ${m.active ? '' : 'off'}">${m.active ? 'সক্রিয়' : 'নিষ্ক্রিয়'}</span></dd></dl>`;
// জরিমানা শুরুর মাস থেকে ধরা হয়, যাতে পুরোনো হিসাবে হঠাৎ জরিমানা না বসে
const fineFrom = () => D.set.fineFrom || '2026-12';
function fineFor(m, k) {
  const last = `${k}-10`;
  if (k < fineFrom() || jd(m) > last) return 0;
  const d = D.deposits.find(x => x.memberId === m.id && x.type === 'monthly' && x.month === k);
  if (d) return d.date > last ? Math.max(0, FINE - (d.fine || 0)) : 0;
  return m.active && today() > last ? FINE : 0;
}
function fineDue(m, only = '') {
  let total = 0; let [y, mo] = fineFrom().split('-').map(Number);
  for (let k = fineFrom(); k <= today().slice(0, 7); ) {
    if (k.startsWith(only)) total += fineFor(m, k);
    mo === 12 ? (y++, mo = 1) : mo++; k = `${y}-${String(mo).padStart(2, '0')}`;
  }
  return total;
}
const paidTotal = m => sum(D.deposits.filter(d => d.memberId === m.id));
function dueBoxes(m) {
  const due = monthlyDue(m), fine = fineDue(m);
  return stats([['মোট জমা', tk(paidTotal(m))], ['মোট বকেয়া', `<span class="due">${tk(due + fine)}</span>`], ['চাঁদা বকেয়া', tk(due)], ['জরিমানা বকেয়া', tk(fine)]]);
}
function popup() {
  document.querySelector('.modal')?.remove();
  if (isAdmin || !me || !me.active || popupSeen) return;
  const k = today().slice(0, 7), day = +today().slice(8), fine = fineDue(me);
  const unpaid = k >= jm(me) && !D.deposits.some(d => d.memberId === me.id && d.type === 'monthly' && d.month === k);
  const lines = [];
  if (unpaid && (day === 9 || day === 10) && k >= fineFrom() && jd(me) <= `${k}-10`) lines.push(`এই মাসের চাঁদা ${tk(rate(me, k))} এখনো জমা হয়নি। ১০ তারিখের মধ্যে না দিলে ${tk(FINE)} জরিমানা যোগ হবে।`);
  if (fine) lines.push(`আপনার ${tk(fine)} জরিমানা বকেয়া আছে।`);
  if (!lines.length) return;
  document.body.insertAdjacentHTML('beforeend', `<div class="modal" role="alertdialog" aria-modal="true"><div class="card"><h2>জরিমানার নোটিশ</h2>${lines.map(l => `<p>${l}</p>`).join('')}<button>বুঝেছি</button></div></div>`);
  document.querySelector('.modal button').onclick = () => { popupSeen = true; document.querySelector('.modal').remove(); };
}
// সদস্যের যোগদানের মাস থেকে বেছে নেওয়া মাস পর্যন্ত মাসিক হিসাব
function monthlyDue(m) {
  let due = 0; let [y, mo] = jm(m).split('-').map(Number);
  for (let k = jm(m); k <= today().slice(0, 7); ) {
    if (m.active && !D.deposits.some(d => d.memberId === m.id && d.type === 'monthly' && d.month === k)) due += rate(m, k);
    mo === 12 ? (y++, mo = 1) : mo++; k = `${y}-${String(mo).padStart(2, '0')}`;
  }
  return due;
}
const del = (col, id) => isAdmin ? `<button class="light" data-act="del" data-id="${col}/${esc(id)}">মুছুন</button>` : '';
const depRows = list => list.map(d => [d.date, esc(mname(d.memberId)), d.type === 'monthly' ? d.month : 'এককালীন', tk(d.amount), tk(d.fine), esc(d.method || '—'),
  `<button class="light" data-act="receipt" data-id="${esc(d.id)}">রসিদ</button> ${isAdmin ? `<button class="light" data-act="edit" data-id="${esc(d.id)}">অঙ্ক বদলান</button>` : ''} ${del('deposits', d.id)}`]);
const START = '2024-03';
const startM = () => (typeof D === 'object' && D.set?.start) || START;
const jd = m => m.dueFrom === 'joined' && (m.joined || '') > startM() + '-01' ? m.joined : startM() + '-01';
const jm = m => jd(m).slice(0, 7);
// শুধু এই ইমেইলের প্রধান অ্যাডমিন "পুরোনো জমা একসাথে পূরণ" দেখতে পান
const OWNER_EMAIL = 'mohsinmr2@gmail.com';
const isOwner = () => isAdmin && (user?.email || '').toLowerCase() === OWNER_EMAIL;
const METHODS = ['নগদ (ক্যাশ)', 'বিকাশ (MFS)', 'রকেট (MFS)', 'নগদ (MFS)', 'ব্যাংক'];
const methodSel = () => sel('method', 'পেমেন্ট পদ্ধতি', METHODS.map(x => [x, x]));
const depHead = ['তারিখ', 'সদস্য', 'মাস/ধরন', 'টাকা', 'জরিমানা', 'পদ্ধতি', ''];

const LOGS = { fd: 'মাসিক জমা নিয়েছেন', fo: 'এককালীন জমা নিয়েছেন', fbulk: 'পুরোনো জমা একসাথে পূরণ করেছেন', fe: 'জমার অঙ্ক বদলেছেন', fm: 'সদস্যের তথ্য সংরক্ষণ করেছেন', fa: 'সদস্যের লগইন তৈরি করেছেন', fi: 'বিনিয়োগ যোগ করেছেন', fpm: 'বিনিয়োগের মুনাফা যোগ করেছেন', fr: 'বিনিয়োগ ফেরত লিখেছেন', fl: 'ঋণ দিয়েছেন', fp: 'ঋণের কিস্তি নিয়েছেন', fg: 'আয়/খরচ যোগ করেছেন', fb: 'ব্যাংক লেনদেন যোগ করেছেন', fy: 'সালভিত্তিক হার বদলেছেন', fs: 'তথ্য/সেটিংস বদলেছেন', fc: 'কমিটি বদলেছেন' };
const logAct = t => { if (isAdmin) addDoc(collection(db, 'logs'), { at: new Date().toISOString(), uid: user.uid, by: myName(), t }).catch(console.error); };
function logForm(id, f) {
  if (!LOGS[id]) return;
  const who = f.memberId || (id === 'fm' || id === 'fa' ? f.id : '');
  const nm = who ? ' · ' + mname(who) : '';
  const amt = f.amount ? ' · ৳' + f.amount : '';
  const mon = f.month ? ' · ' + f.month : '';
  logAct(LOGS[id] + nm + mon + amt + (id === 'fbulk' ? ` · ${f.from} থেকে ${f.to}` : '') + (f.title ? ' · ' + f.title : ''));
}
function onForm(id, fn, msg = 'সংরক্ষণ হয়েছে') {
  const f = $(id); if (!f) return;
  f.onsubmit = async e => {
    e.preventDefault(); const b = f.querySelector('button'); b.disabled = true;
    try { const fv = Object.fromEntries(new FormData(f)); await fn(fv); logForm(id, fv); await load(); render(); toast(msg); }
    catch (err) { console.error(err); toast('হয়নি: ' + (err.code || err.message)); b.disabled = false; }
  };
}

const MONTHS = ['জানু','ফেব্রু','মার্চ','এপ্রিল','মে','জুন','জুলাই','আগস্ট','সেপ্টে','অক্টো','নভে','ডিসে'];
let year = +today().slice(0, 4), bookId = '';
// ১২ মাসের পাসবই: জমা হলে সিল, বকেয়া হলে লাল
function passbook() {
  const m = isAdmin ? (D.members.find(x => x.id === bookId) || D.members[0]) : me;
  if (!m) return '';
  const cells = MONTHS.map((name, i) => {
    const k = `${year}-${String(i + 1).padStart(2, '0')}`;
    const paid = D.deposits.some(d => d.memberId === m.id && d.type === 'monthly' && d.month === k);
    const late = !paid && m.active && k >= jm(m) && k <= today().slice(0, 7);
    return `<div class="seal ${paid ? 'paid' : late ? 'late' : ''}"><b>${name}</b>${paid ? 'পরিশোধিত' : late ? 'বকেয়া' : '—'}</div>`;
  }).join('');
  const years = []; for (let y = +today().slice(0, 4) + 1; y >= Math.min(+jm(m).slice(0, 4), year); y--) years.push(y);
  return card('মাসিক জমার পাসবই', `<div class="grid">${isAdmin ? `<label>সদস্য<select id="bm">${D.members.map(x => `<option value="${esc(x.id)}" ${x.id === m.id ? 'selected' : ''}>${esc(x.id + ' · ' + x.name)}</option>`).join('')}</select></label>` : ''}<label>সাল<select id="by">${years.map(y => `<option ${y === year ? 'selected' : ''}>${y}</option>`).join('')}</select></label></div><div class="book">${cells}</div>`);
}
const bd = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
function makeSummary(names) {
  const x = money(), ids = D.members.map(m => m.id);
  const acts = [
    ...D.deposits.map(d => ({ d: d.date, t: (d.type === 'monthly' ? 'মাসিক চাঁদা জমা' : 'এককালীন জমা') + (names ? ' · ' + mname(d.memberId) : ''), i: '＋', c: 'g' })),
    ...D.investments.map(v => ({ d: v.date, t: 'বিনিয়োগ প্রদান · ' + v.title, i: '↗', c: 'o' })),
    ...D.investments.flatMap(v => (v.plog || []).map(p => ({ d: p.date, t: 'বিনিয়োগের মুনাফা · ' + v.title, i: '＋', c: 'g' }))),
    ...D.ledger.map(l => ({ d: l.date, t: (l.type === 'income' ? 'আয় · ' : 'খরচ · ') + l.title, i: l.type === 'income' ? '＋' : '−', c: l.type === 'income' ? 'g' : 'r' }))
  ].sort((p, q) => q.d.localeCompare(p.d)).slice(0, 5);
  return { n: D.members.length, i0: ids[0] || '', i1: ids[ids.length - 1] || '', dep: x.dep, invested: x.invested, profit: x.profit, income: x.income, expense: x.expense, fund: x.fund, loanDue: x.loanDue, acts };
}
// ড্যাশবোর্ড: অ্যাডমিন ও সদস্য একই সারসংক্ষেপ থেকে দেখে
function dash(S) {
  const now = S.fund - S.invested - S.loanDue;
    const tile = (cls, icon, label, val, sub) => `<div class="tile ${cls}"><span class="ico">${icon}</span><div><small>${label}</small><b>${val}</b>${sub ? `<em>${sub}</em>` : ''}</div></div>`;
  const acts = S.acts || [];
  const parts = [['জমা টাকা', S.dep, '#2D8CF0'], ['লভ্যাংশ', Math.max(0, S.profit), '#F29A2E'], ['বিনিয়োগ', S.invested, '#2DBF6C']];
  const tot = sum(parts.map(p => ({ amount: p[1] })));
  let acc = 0; const grad = tot > 0 ? parts.map(p => { const from = acc / tot * 100; acc += p[1]; return `${p[2]} ${from}% ${acc / tot * 100}%`; }).join(',') : '#e3edf0 0 100%';
  return `<div class="tiles">${tile('t1', '👥', 'মোট সদস্য', bd(S.n) + ' জন', S.i0 ? `(আইডি: ${esc(S.i0)}–${esc(S.i1)})` : '')}${tile('t2', '৳', 'মোট জমা টাকা', tk(S.dep), '')}${tile('t3', '↗', 'বিনিয়োগ পরিমাণ', tk(S.invested), '')}${tile('t4', '★', 'লভ্যাংশ (Profit)', tk(S.profit), '')}</div>
      <div class="bal"><div class="main"><span class="pill">মোট ব্যালেন্স (Total Balance)</span><strong>${tk(S.fund)}</strong><small>(জমা টাকা + লভ্যাংশ${S.income ? ' + অন্যান্য আয়' : ''}${S.expense ? ' − খরচ' : ''} = ${tk(S.dep + S.profit + S.income - S.expense)})</small></div><div class="side"><small>বর্তমানে আছে</small><strong>${tk(now)}</strong><small>(${S.loanDue ? 'বিনিয়োগ ও ঋণের' : 'বিনিয়োগের'} পর হাতে আছে)</small></div></div>
      <div class="trio">
        <section class="pn"><h3 class="gr">বিনিয়োগের বিবরণ</h3><div class="bd"><p><span>বিনিয়োগে দেওয়া টাকা</span><b>${tk(S.invested)}</b></p><p><span>লভ্যাংশ (Profit)</span><b>${tk(S.profit)}</b></p>${S.expense ? `<p><span>খরচ (বিয়োগ)</span><b>− ${tk(S.expense)}</b></p>` : ''}<p class="sum"><span>মোট ব্যালেন্স</span><b>${tk(S.fund)}</b></p><div class="note">বিনিয়োগ থেকে প্রাপ্ত লভ্যাংশ সমিতির মোট সম্পদের সাথে যুক্ত হয়েছে।</div></div></section>
        <section class="pn"><h3 class="bl">সাম্প্রতিক কার্যক্রম</h3><div class="bd">${acts.length ? acts.map(a => `<p class="act"><i class="${a.c}">${a.i}</i><span>${esc(a.t)}</span><em>${bd(dmy(a.d).replace(/\//g, '-'))}</em></p>`).join('') : '<p>এখনো কোনো কার্যক্রম নেই।</p>'}<button class="light more" data-act="go" data-id="ledger">আরও দেখুন →</button></div></section>
        <section class="pn"><h3 class="pu">সম্পদের চিত্র</h3><div class="bd pie"><div class="disc" style="background:conic-gradient(${grad})"></div><ul>${parts.map(p => `<li><i style="background:${p[2]}"></i><span>${p[0]}<br><b>${tk(p[1])}</b>${tot > 0 ? ` · ${bd((p[1] / tot * 100).toFixed(1))}%` : ''}</span></li>`).join('')}</ul></div></section>
      </div>`;
}
const PAGES = {
  home: ['ড্যাশবোর্ড', () => {
    const S = D.sum;
    if (!S) return card('', 'ড্যাশবোর্ডের তথ্য এখনো প্রস্তুত হয়নি। অ্যাডমিন একবার অ্যাপ খুললে এটি দেখা যাবে।' + (D.sumErr ? ' (কারণ: ' + esc(D.sumErr) + ')' : '')) + (me ? dueBoxes(me) : '');
    if (!isAdmin) return dash(S) + (me ? dueBoxes(me) : '');
    const k = today().slice(0, 7), act = D.members.filter(m => m.active), x = money();
    const got = sum(D.deposits.filter(d => d.type === 'monthly' && d.month === k));
    const due = act.filter(m => jm(m) <= k && !D.deposits.some(d => d.memberId === m.id && d.month === k)).reduce((s, m) => s + rate(m, k), 0);
    return dash(S) + stats([['সক্রিয় সদস্য', bd(act.length)], ['এই মাসে জমা আদায়', tk(got)], ['এই মাসে বকেয়া', tk(due)], ['ব্যাংক ব্যালেন্স', tk(x.bank)]]) + passbook() +
      '<p class="foot">নিরাপদ, স্বচ্ছ ও ডিজিটাল সমিতি ব্যবস্থাপনা</p>';
  }],
  account: ['আমার হিসাব', () => {
    if (!me) return card('', 'আপনার লগইনের সাথে কোনো সদস্য রেকর্ড যুক্ত নেই।');
    const mine = D.deposits.filter(d => d.memberId === me.id), loan = D.loans.filter(l => l.memberId === me.id);
    return dueBoxes(me) + passbook() + stats([['মাসিক জমা', tk(sum(mine.filter(d => d.type === 'monthly')))], ['এককালীন জমা', tk(sum(mine.filter(d => d.type === 'onetime')))], ['ঋণ বকেয়া', tk(sum(loan) - sum(loan, 'paid'))]]) +
      card('আমার সাম্প্রতিক জমা', table(depHead, depRows(mine)));
  }],
  profile: ['আমার প্রোফাইল', () => {
    const head = `<div class="center">${avatar(true)}<h2>${esc(myName())}</h2>${isAdmin && D.prof.role ? `<p>${esc(D.prof.role)}</p>` : ''}</div>`;
    if (isAdmin) return card('', head + form('fpr', `<label>ছবি<input type="file" name="file" accept="image/*"></label>` + inp('name', 'নাম', 'text', `required value="${esc(D.prof.name)}"`) + inp('role', 'পদবী', 'text', `value="${esc(D.prof.role)}"`) + inp('phone', 'মোবাইল', 'tel', `value="${esc(D.prof.phone)}"`) + inp('address', 'ঠিকানা', 'text', `value="${esc(D.prof.address)}"`), 'প্রোফাইল সংরক্ষণ'));
    if (!me) return card('', head + 'কোনো সদস্য রেকর্ড যুক্ত নেই।');
    return card('', head) + dueBoxes(me) + card('সদস্য তথ্য', info(me));
  }],
  members: ['সদস্য', () => {
    const m = D.members.find(x => x.id === editId) || {};
    const text = (k, l, type = 'text') => inp(k, l, type, `value="${esc(m[k])}"`);
    const back = '<p><button class="light" data-act="lista">← সদস্য তালিকায় ফিরুন</button></p>';
    if (memForm) {
      return back + card(m.id ? `সদস্য সম্পাদনা: ${esc(m.name)}` : 'নতুন সদস্য', form('fm',
        inp('id', 'সদস্য আইডি (যেমন 2401)', 'text', `required pattern="[A-Za-z0-9\\-]+" value="${esc(m.id)}" ${m.id ? 'readonly' : ''}`) + inp('name', 'নাম', 'text', `required value="${esc(m.name)}"`) +
        `<label>ছবি<input type="file" name="file" accept="image/*"></label>` + text('father', 'পিতার নাম') + text('nominee', 'নমিনি') + text('phone', 'মোবাইল', 'tel') + text('nid', 'এনআইডি') + text('dob', 'জন্ম তারিখ', 'date') + text('address', 'বর্তমান ঠিকানা') + text('permanent', 'স্থায়ী ঠিকানা') +
        inp('monthly', 'মাসিক জমা', 'number', `required value="${m.monthly || 1000}"`) + inp('joined', 'যোগদানের তারিখ', 'date', `required value="${m.joined || today()}"`) + sel('dueFrom', 'বকেয়া গণনা শুরু', m.dueFrom === 'joined' ? [['joined', 'যোগদানের তারিখ থেকে (পরে যোগ দিয়েছেন)'], ['start', '২০২৪ মার্চ থেকে (শুরু থেকেই সদস্য)']] : [['start', '২০২৪ মার্চ থেকে (শুরু থেকেই সদস্য)'], ['joined', 'যোগদানের তারিখ থেকে (পরে যোগ দিয়েছেন)']]) +
        sel('active', 'অবস্থা', m.active === false ? [['0', 'নিষ্ক্রিয়'], ['1', 'সক্রিয়']] : [['1', 'সক্রিয়'], ['0', 'নিষ্ক্রিয়']]), 'সংরক্ষণ') + '') +
      (m.id ? dueBoxes(m) + card('প্রোফাইল', `<div class="center">${photo(m.photo, m.name, true)}</div>` + info(m)) : '');
    }
    return '<p><button data-act="newm">＋ নতুন সদস্য যোগ করুন</button></p>' +
      card('সদস্য তালিকা', table(['আইডি', 'নাম', 'মোট জমা', 'মোট বকেয়া', 'অবস্থা', 'লগইন', ''], D.members.map(x => [esc(x.id), esc(x.name), tk(paidTotal(x)), tk(monthlyDue(x) + fineDue(x)), x.active ? 'সক্রিয়' : 'নিষ্ক্রিয়', x.authUid ? 'আছে' : 'নেই', `<button class="light" data-act="member" data-id="${esc(x.id)}">দেখুন / সম্পাদনা</button>`]))) +
      card('সদস্যের লগইন তৈরি', form('fa', sel('id', 'সদস্য', D.members.filter(x => !x.authUid).map(x => [x.id, `${x.id} · ${x.name}`])) + inp('email', 'ইমেইল', 'email') + inp('password', 'অস্থায়ী পাসওয়ার্ড', 'password', 'required minlength="6"'), 'অ্যাকাউন্ট তৈরি'));
  }],
  monthly: ['মাসিক জমা', () => {
    const rows = D.members.filter(m => jm(m) <= month && (isAdmin ? true : m.id === me?.id)).map(m => {
      const d = D.deposits.find(x => x.memberId === m.id && x.type === 'monthly' && x.month === month);
      return [esc(m.name), tk(rate(m, month)), tk(d?.amount), d ? '<span class="ok">পরিশোধিত</span>' : '<span class="due">বকেয়া</span>'];
    });
    return (isAdmin ? card('নতুন মাসিক জমা', form('fd', sel('memberId', 'সদস্য', memberOpts()) + inp('month', 'মাস', 'month', `required value="${month}"`) + inp('amount', 'চাঁদার অঙ্ক (বদলানো যাবে)', 'number', 'required min="1"') + inp('date', 'জমার তারিখ', 'date', `required value="${today()}"`) + inp('fine', 'জরিমানা আদায় (১০ তারিখের পরে ৫০)', 'number', 'value="0"') + methodSel(), 'জমা নিন')) + (!isOwner() ? '' : showBulk ? card('⚠ পুরোনো জমা একসাথে পূরণ (সতর্কতা)', '<p><b>এই কাজে একসাথে শত শত জমা তৈরি হয় এবং মোট ব্যালেন্স বদলে যায়।</b> সব সক্রিয় সদস্যের নির্বাচিত মাসগুলোর চাঁদা জমা ধরা হবে (আগে থেকে থাকা মাস বাদ যাবে)। অঙ্ক সালভিত্তিক হার অনুযায়ী বসবে, তারিখ ধরা হবে ওই মাসের ১০ তারিখ। মোছার সহজ উপায় নেই, তাই আগে অঙ্ক ও হার ভালো করে দেখে নিন।</p>' + form('fbulk', inp('from', 'শুরুর মাস', 'month', 'required value=\"2024-03\"') + inp('to', 'শেষ মাস', 'month', 'required value=\"2025-12\"') + methodSel() + inp('confirm', 'নিশ্চিত করতে এখানে লিখুন: পূরণ করুন', 'text', 'required autocomplete=\"off\"'), 'সবার জমা পূরণ করুন') + '<p><button class=\"light\" data-act=\"bulk\">বাতিল</button></p>') : '<p><button class=\"light\" data-act=\"bulk\">⚙ উন্নত: পুরোনো জমা একসাথে পূরণ</button></p>') + card('সাল অনুযায়ী চাঁদা', form('fy', inp('y', 'সাল', 'number', 'required min="2000" max="2100"') + inp('v', 'ওই সালের মাসিক চাঁদা', 'number', 'required min="1"'), 'ঠিক করুন') + table(['সাল', 'চাঁদা (সব সদস্য)', ''], Object.entries(D.set.rates || {}).filter(([, v]) => v != null).map(([y, v]) => [y, tk(v), `<button class="light" data-act="unrate" data-id="${esc(y)}">বাতিল</button>`]))) : '') +
      card('মাসভিত্তিক অবস্থা', `<label>মাস<input type="month" id="mp" value="${month}"></label>` + table(['সদস্য', 'নির্ধারিত', 'জমা', 'অবস্থা'], rows)) +
      card('জমার তালিকা', table(depHead, depRows(D.deposits.filter(d => d.type === 'monthly' && d.month === month))));
  }],
  onetime: ['এককালীন জমা', () => {
    const target = D.set.onetime || 0, list = D.deposits.filter(d => d.type === 'onetime');
    return stats([['নির্ধারিত (প্রতি সদস্য)', tk(target)], ['মোট আদায়', tk(sum(list))]]) +
      (isAdmin ? card('নতুন এককালীন জমা', form('fo', sel('memberId', 'সদস্য', memberOpts()) + inp('amount', 'টাকা', 'number', 'required min="1"') + inp('date', 'তারিখ', 'date', `required value="${today()}"`) + methodSel(), 'জমা নিন')) +
        card('সদস্যভিত্তিক', table(['সদস্য', 'জমা', 'বাকি'], D.members.map(m => { const p = sum(list.filter(d => d.memberId === m.id)); return [esc(m.name), tk(p), tk(Math.max(0, target - p))]; }))) : '') +
      card('রেকর্ড', table(depHead, depRows(list)));
  }],
  invest: ['বিনিয়োগ', () => stats([['চলমান বিনিয়োগ', tk(money().invested)], ['মোট প্রাপ্ত মুনাফা', tk(money().profit)]]) +
    card('নতুন বিনিয়োগ', form('fi', inp('title', 'প্রকল্প/খাত') + inp('amount', 'টাকা', 'number', 'required min="1"') + inp('date', 'তারিখ', 'date', `required value="${today()}"`), 'যোগ করুন')) +
    card('বিনিয়োগ তালিকা', table(['তারিখ', 'খাত', 'টাকা', 'ফেরত', ''], D.investments.map(i => [i.date, esc(i.title), tk(i.amount), i.returned != null ? tk(i.returned) : 'চলমান', del('investments', i.id)]))) +
    (D.investments.length ? card('বিনিয়োগ থেকে প্রাপ্ত মুনাফা যোগ', form('fpm', sel('id', 'কোন বিনিয়োগ থেকে', D.investments.map(i => [i.id, `${i.title} (${i.amount})`])) + inp('amount', 'প্রাপ্ত মুনাফা (টাকা)', 'number', 'required min="1"') + inp('date', 'প্রাপ্তির তারিখ', 'date', `required value="${today()}"`), 'মুনাফা যোগ করুন')) : '') +
    card('মুনাফা প্রাপ্তির তালিকা', table(['তারিখ', 'খাত', 'মুনাফা', ''], money().plogs.sort((a, b) => b.date.localeCompare(a.date)).map(p => [p.date, esc(p.title), tk(p.amount), isAdmin ? `<button class="light" data-act="delp" data-id="${esc(p.inv)}|${p.k}">মুছুন</button>` : '']))) +
    (D.investments.some(i => i.returned == null) ? card('বিনিয়োগ ফেরত', form('fr', sel('id', 'বিনিয়োগ', D.investments.filter(i => i.returned == null).map(i => [i.id, `${i.title} (${i.amount})`])) + inp('returned', 'মোট ফেরত (আসল+লাভ; আলাদা মুনাফা যোগ করে থাকলে শুধু আসল)', 'number'), 'ফেরত লিখুন')) : '')],
  loans: ['ঋণ', () => (isAdmin ? card('ঋণ বিতরণ', form('fl', sel('memberId', 'সদস্য', memberOpts()) + inp('amount', 'টাকা', 'number', 'required min="1"') + inp('date', 'তারিখ', 'date', `required value="${today()}"`), 'ঋণ দিন')) +
      (D.loans.some(l => l.paid < l.amount) ? card('কিস্তি আদায়', form('fp', sel('id', 'ঋণ', D.loans.filter(l => l.paid < l.amount).map(l => [l.id, `${mname(l.memberId)} · বাকি ${l.amount - l.paid}`])) + inp('pay', 'টাকা', 'number', 'required min="1"'), 'আদায় লিখুন')) : '') : '') +
    card('ঋণের তালিকা', table(['তারিখ', 'সদস্য', 'ঋণ', 'আদায়', 'বাকি', ''], D.loans.map(l => [l.date, esc(mname(l.memberId)), tk(l.amount), tk(l.paid), tk(l.amount - l.paid), del('loans', l.id)])))],
  ledger: ['জমা-খরচ', () => card('আয় বা ব্যয় যোগ', form('fg', sel('type', 'ধরন', [['expense', 'খরচ'], ['income', 'আয়']]) + inp('title', 'বিবরণ') + inp('amount', 'টাকা', 'number', 'required min="1"') + inp('date', 'তারিখ', 'date', `required value="${today()}"`), 'যোগ করুন')) +
    card('খতিয়ান', table(['তারিখ', 'ধরন', 'বিবরণ', 'টাকা', ''], D.ledger.map(l => [l.date, l.type === 'income' ? 'আয়' : 'খরচ', esc(l.title), tk(l.amount), del('ledger', l.id)])))],
  bank: ['ব্যাংক হিসাব', () => stats([['ব্যাংক ব্যালেন্স', tk(money().bank)], ['হাতে নগদ', tk(money().cash)]]) +
    card('ব্যাংক লেনদেন', form('fb', sel('type', 'ধরন', [['in', 'ব্যাংকে জমা'], ['out', 'ব্যাংক থেকে তোলা']]) + inp('title', 'বিবরণ') + inp('amount', 'টাকা', 'number', 'required min="1"') + inp('date', 'তারিখ', 'date', `required value="${today()}"`), 'যোগ করুন')) +
    card('', table(['তারিখ', 'ধরন', 'বিবরণ', 'টাকা', ''], D.bank.map(l => [l.date, l.type === 'in' ? 'জমা' : 'তোলা', esc(l.title), tk(l.amount), del('bank', l.id)])))],
  receipts: ['রসিদ', () => card('', table(depHead, depRows(D.deposits)))],
  report: ['রিপোর্ট', () => {
    const years = [...new Set([today().slice(0, 4), ...[...D.deposits, ...D.ledger, ...D.investments].map(r => r.date.slice(0, 4)), ...D.deposits.filter(d => d.month).map(d => d.month.slice(0, 4)), ...D.members.map(m => jm(m).slice(0, 4))])].sort().reverse();
    const pick = `<label>সাল<select id="ry"><option value="all">সব বছর</option>${years.map(y => `<option ${y === reportYear ? 'selected' : ''}>${y}</option>`).join('')}</select></label><button data-act="print">প্রিন্ট</button><p></p>`;
    if (reportYear !== 'all') {
      const Y = reportYear, inY = r => r.date.startsWith(Y);
      // জমার তারিখ যে সালেরই হোক, মাসিক চাঁদা ধরা হয় যে সালের চাঁদা সেই সালে
      const dep = D.deposits.filter(d => (d.month || d.date).startsWith(Y));
      const income = sum(D.ledger.filter(r => inY(r) && r.type === 'income')), expense = sum(D.ledger.filter(r => inY(r) && r.type === 'expense'));
      const due = m => { let t = 0; for (let i = 1; i <= 12; i++) { const k = `${Y}-${String(i).padStart(2, '0')}`; if (m.active && k >= jm(m) && k <= today().slice(0, 7) && !dep.some(d => d.memberId === m.id && d.month === k)) t += rate(m, k); } return t; };
      return pick + card(`${Y} সালের হিসাব`, table(['খাত', 'টাকা'], [['মাসিক জমা', tk(sum(dep.filter(d => d.type === 'monthly')))], ['এককালীন জমা', tk(sum(dep.filter(d => d.type === 'onetime')))], ['জরিমানা', tk(sum(dep, 'fine'))], ['অন্যান্য আয়', tk(income)], ['খরচ', tk(expense)], ['ওই সালে বিনিয়োগ', tk(sum(D.investments.filter(inY)))]])) +
        card('সদস্যভিত্তিক হিসাব', table(['সদস্য', 'জমা', 'চাঁদা বকেয়া', 'জরিমানা বকেয়া'], D.members.map(m => [esc(m.name), tk(sum(dep.filter(d => d.memberId === m.id))), tk(due(m)), tk(fineDue(m, Y))])));
    }
    const x = money(); return pick +
    card('সার্বিক হিসাব', table(['খাত', 'টাকা'], [['সদস্য জমা ও জরিমানা', tk(x.dep)], ['অন্যান্য আয়', tk(x.income)], ['বিনিয়োগের লাভ/ক্ষতি', tk(x.profit)], ['খরচ', tk(x.expense)], ['মোট তহবিল', tk(x.fund)]])) +
    card('সদস্যভিত্তিক হিসাব', table(['সদস্য', 'মোট জমা', 'চাঁদা বকেয়া', 'জরিমানা বকেয়া'], D.members.map(m => [esc(m.name), tk(paidTotal(m)), tk(monthlyDue(m)), tk(fineDue(m))]))); }],
  info: ['তথ্য ও যোগাযোগ', () => card(NAME, table(['তথ্য', 'বিবরণ'], [['ঠিকানা', esc(D.set.address)], ['ফোন', esc(D.set.phone)], ['ব্যাংক / মোবাইল ব্যাংকিং', esc(D.set.account)]])) +
    (isAdmin ? card('তথ্য সম্পাদনা', form('fs', ['address:ঠিকানা', 'phone:ফোন', 'account:ব্যাংক/বিকাশ তথ্য', 'onetime:এককালীন জমার পরিমাণ'].map(s => { const [k, l] = s.split(':'); return inp(k, l, k === 'onetime' ? 'number' : 'text', `value="${esc(D.set[k])}"`).replace(' required', ''); }).join(''), 'সংরক্ষণ')) : '')],
  committee: ['কমিটি', () => card('পরিচালনা কমিটি', table(['পদবী', 'নাম', 'মোবাইল'], (D.set.committee || '').split('\n').filter(Boolean).map(l => l.split(',').map(esc)))) +
    (isAdmin ? card('কমিটি সম্পাদনা', `<form id="fc"><label>প্রতি লাইনে: পদবী, নাম, মোবাইল<textarea name="committee" rows="7">${esc(D.set.committee)}</textarea></label><button>সংরক্ষণ</button></form>`) : '')],
  logs: ['কার্যবিবরণ (কে কী করেছেন)', () => D.logErr ? card('', 'কার্যবিবরণ দেখা যাচ্ছে না। Firebase Rules-এ logs-এর নিয়মটি যোগ করে Publish করুন। (' + esc(D.logErr) + ')') : card('সাম্প্রতিক ৩০০টি কাজ', table(['সময়', 'অ্যাডমিন', 'কাজ'], D.logs.map(l => [new Date(l.at).toLocaleString('bn-BD', { dateStyle: 'medium', timeStyle: 'short' }), esc(l.by), esc(l.t)])))],
  password: ['পাসওয়ার্ড বদলান', () => card('', form('fw', inp('old', 'বর্তমান পাসওয়ার্ড', 'password') + inp('a', 'নতুন পাসওয়ার্ড', 'password', 'required minlength="6"') + inp('b', 'আবার লিখুন', 'password', 'required minlength="6"'), 'বদলান'))]
};
const ADMIN_ONLY = ['members', 'invest', 'ledger', 'bank', 'report', 'logs'];

function receipt(id) {
  const d = D.deposits.find(x => x.id === id);
  $('main').innerHTML = card(`<img src="logo-mark.png" alt="" style="width:44px;height:44px;border-radius:50%;vertical-align:middle;margin-right:8px">${NAME} — মানি রসিদ`, table(['বিষয়', 'বিবরণ'], [['রসিদ নং', esc(d.receipt)], ['তারিখ', d.date], ['সদস্য', esc(mname(d.memberId))], ['ধরন/মাস', d.type === 'monthly' ? d.month : 'এককালীন'], ['জমা', tk(d.amount)], ['জরিমানা', tk(d.fine)], ['পেমেন্ট পদ্ধতি', esc(d.method || '—')], ['মোট', tk(d.amount + (d.fine || 0))]])) + '<button data-act="print">প্রিন্ট</button> <button class="light" data-act="back">ফিরে যান</button>';
  bindActions();
}
actions = {
  go: id => goPage(id),
  print: () => window.print(), back: () => render(), receipt,
  member: id => { editId = id; memForm = true; render(); scrollTo(0, 0); },
  edit: id => {
    const d = D.deposits.find(x => x.id === id);
    $('main').innerHTML = card(`${esc(mname(d.memberId))} · ${d.type === 'monthly' ? d.month : 'এককালীন'}`, form('fe', inp('amount', 'নতুন অঙ্ক', 'number', `required min="1" value="${d.amount}"`) + inp('fine', 'জরিমানা', 'number', `required value="${d.fine || 0}"`), 'সংরক্ষণ')) + '<button class="light" data-act="back">ফিরে যান</button>';
    bindActions(); onForm('fe', f => updateDoc(doc(db, 'deposits', id), { amount: +f.amount, fine: +f.fine }));
  },
  unrate: async y => { try { await setDoc(doc(db, 'meta', 'settings'), { rates: { [y]: null } }, { merge: true }); await load(); render(); } catch (e) { toast(e.code); } },
  delp: async (id, b) => {
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'নিশ্চিত?'; return; }
    try { const [iid, k] = id.split('|'); const v = D.investments.find(i => i.id === iid); await updateDoc(doc(db, 'investments', iid), { plog: (v.plog || []).filter((_, n) => n !== +k) }); logAct('বিনিয়োগের মুনাফা মুছেছেন · ' + v.title); await load(); render(); toast('মোছা হয়েছে'); } catch (e) { toast(e.code); }
  },
  bulk: () => { showBulk = !showBulk; render(); },
  newm: () => { editId = ''; memForm = true; render(); scrollTo(0, 0); },
  lista: () => { editId = ''; memForm = false; render(); scrollTo(0, 0); },
  del: async (path, b) => {
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'নিশ্চিত?'; return; }
    try { await deleteDoc(doc(db, path)); logAct('মুছেছেন · ' + ({ deposits: 'জমা', loans: 'ঋণ', investments: 'বিনিয়োগ', ledger: 'আয়/খরচ', bank: 'ব্যাংক এন্ট্রি', members: 'সদস্য' }[path.split('/')[0]] || path)); await load(); render(); toast('মোছা হয়েছে'); } catch (e) { toast(e.code); }
  }
};
function bindActions() { document.querySelectorAll('[data-act]').forEach(b => b.onclick = () => actions[b.dataset.act](b.dataset.id, b)); }

const deposit = async (id, data) => runTransaction(db, async t => {
  const ref = id ? doc(db, 'deposits', id) : doc(collection(db, 'deposits'));
  if (id && (await t.get(ref)).exists()) throw new Error('এই মাসের জমা আগেই নেওয়া হয়েছে');
  t.set(ref, { ...data, receipt: 'GFU-' + Date.now() });
});

function bindForms() {
  const add = (col, o) => addDoc(collection(db, col), o);
  onForm('fm', async f => {
    if (f.id !== editId && D.members.some(m => m.id === f.id)) throw new Error('এই আইডি আছে। তালিকা থেকে সম্পাদনা চাপুন');
    const data = { monthly: +f.monthly, active: f.active === '1', dueFrom: f.dueFrom };
    for (const k of ['name', 'father', 'nominee', 'phone', 'nid', 'dob', 'address', 'permanent', 'joined']) data[k] = f[k];
    if (f.file?.size) data.photo = await shrink(f.file);
    await setDoc(doc(db, 'members', f.id), data, { merge: true });
    editId = ''; memForm = false;
  });
  onForm('fa', async f => {
    const second = initializeApp(firebaseConfig, 'm' + Date.now());
    try {
      const a = getAuth(second); await setPersistence(a, inMemoryPersistence);
      const { user: u } = await createUserWithEmailAndPassword(a, f.email, f.password);
      try { const b = writeBatch(db); b.update(doc(db, 'members', f.id), { authUid: u.uid }); b.set(doc(db, 'users', u.uid), { memberId: f.id }); await b.commit(); }
      catch (e) { await u.delete(); throw e; }
    } finally { await deleteApp(second); }
  }, 'অ্যাকাউন্ট তৈরি হয়েছে');
  onForm('fd', f => { month = f.month; return deposit(`${f.memberId}_${f.month}`, { memberId: f.memberId, type: 'monthly', month: f.month, date: f.date, fine: +f.fine || 0, amount: +f.amount, method: f.method }); });
  onForm('fbulk', async f => {
    if (!isOwner()) throw new Error('শুধু প্রধান অ্যাডমিন এটি করতে পারবেন');
    if ((f.confirm || '').trim() !== 'পূরণ করুন') throw new Error('নিশ্চিতকরণের লেখা মেলেনি');
    if (f.from > f.to) throw new Error('শুরুর মাস শেষ মাসের পরে হতে পারে না');
    const jobs = [];
    for (const m of D.members.filter(x => x.active)) for (let k = f.from < jm(m) ? jm(m) : f.from; k <= f.to; ) {
      if (!D.deposits.some(d => d.memberId === m.id && d.type === 'monthly' && d.month === k))
        jobs.push([`${m.id}_${k}`, { memberId: m.id, type: 'monthly', month: k, date: `${k}-10`, amount: +rate(m, k), fine: 0, method: f.method, receipt: `GFU-${k.replace('-', '')}-${m.id}` }]);
      let [y, mo] = k.split('-').map(Number); mo++; if (mo > 12) { mo = 1; y++; } k = `${y}-${String(mo).padStart(2, '0')}`;
    }
    for (let i = 0; i < jobs.length; i += 400) { const b = writeBatch(db); jobs.slice(i, i + 400).forEach(([id, d]) => b.set(doc(db, 'deposits', id), d)); await b.commit(); }
    showBulk = false;
  }, 'সবার পুরোনো জমা পূরণ হয়েছে');
  onForm('fo', f => deposit(null, { memberId: f.memberId, type: 'onetime', date: f.date, amount: +f.amount, fine: 0, method: f.method }));
  onForm('fy', f => setDoc(doc(db, 'meta', 'settings'), { rates: { [f.y]: +f.v } }, { merge: true }));
  onForm('fpr', async f => {
    const data = isAdmin ? { name: f.name, role: f.role, phone: f.phone, address: f.address } : {};
    if (f.file?.size) data.photo = await shrink(f.file);
    await setDoc(doc(db, 'profiles', user.uid), data, { merge: true });
  });
  const fd = $('fd'); if (fd) { const set = () => { const m = D.members.find(x => x.id === fd.memberId.value); if (!m) return; const k = fd.month.value || month; fd.amount.value = rate(m, k); fd.fine.value = k >= fineFrom() && jd(m) <= `${k}-10` && fd.date.value > `${k}-10` ? FINE : 0; }; fd.memberId.onchange = fd.month.onchange = fd.date.onchange = set; set(); }
  const ry = $('ry'); if (ry) ry.onchange = () => { reportYear = ry.value; render(); };
  onForm('fi', f => add('investments', { title: f.title, amount: +f.amount, date: f.date }));
  onForm('fpm', async f => { const v = D.investments.find(i => i.id === f.id); await updateDoc(doc(db, 'investments', f.id), { plog: [...(v.plog || []), { date: f.date, amount: +f.amount }] }); });
  onForm('fr', f => updateDoc(doc(db, 'investments', f.id), { returned: +f.returned }));
  onForm('fl', f => add('loans', { memberId: f.memberId, amount: +f.amount, date: f.date, paid: 0 }));
  onForm('fp', f => runTransaction(db, async t => {
    const r = doc(db, 'loans', f.id), l = (await t.get(r)).data();
    if (+f.pay > l.amount - l.paid) throw new Error('বাকির চেয়ে বেশি');
    t.update(r, { paid: l.paid + +f.pay });
  }));
  onForm('fg', f => add('ledger', { type: f.type, title: f.title, amount: +f.amount, date: f.date }));
  onForm('fb', f => add('bank', { type: f.type, title: f.title, amount: +f.amount, date: f.date }));
  onForm('fs', f => setDoc(doc(db, 'meta', 'settings'), { ...f, onetime: +f.onetime || 0 }, { merge: true }));
  onForm('fc', f => setDoc(doc(db, 'meta', 'settings'), f, { merge: true }));
  onForm('fw', async f => {
    if (f.a !== f.b) throw new Error('নতুন পাসওয়ার্ড দুটি মেলেনি');
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, f.old));
    await updatePassword(user, f.a);
  }, 'পাসওয়ার্ড বদলানো হয়েছে');
  const by = $('by'); if (by) by.onchange = () => { year = +by.value; render(); };
  const bm = $('bm'); if (bm) bm.onchange = () => { bookId = bm.value; render(); };
  const mp = $('mp'); if (mp) mp.onchange = () => { if (mp.value) { month = mp.value; render(); } };
}

function render() {
  const keys = Object.keys(PAGES).filter(k => isAdmin || !ADMIN_ONLY.includes(k));
  if (!keys.includes(page)) page = 'home';
  $('root').innerHTML = `<header><button class="light" id="menu" aria-label="মেনু">☰</button><img class="mark" src="logo-mark.png" alt=""><b><small>${NAME}</small>${esc(myName())}</b><button class="light" data-page="profile" aria-label="প্রোফাইল" style="padding:0;background:none">${avatar()}</button></header>
    <aside id="side"><div class="me">${avatar()}<b>${esc(myName())}</b></div>${keys.map(k => `<button data-page="${k}" class="${k === page ? 'on' : ''}">${PAGES[k][0]}</button>`).join('')}<button id="out" class="logout">লগআউট</button></aside>
    <main id="main"><h1>${PAGES[page][0]}</h1>${PAGES[page][1]()}${page === 'home' ? '' : '<p class="backrow"><button class="light" id="backb">← পেছনে যান</button></p>'}</main>`;
  $('menu').onclick = e => { e.stopPropagation(); $('side').classList.toggle('open'); };
  $('main').onclick = () => $('side').classList.remove('open');
  $('out').onclick = () => signOut(auth);
  document.querySelectorAll('[data-page]').forEach(b => b.onclick = () => goPage(b.dataset.page));
  if ($('backb')) $('backb').onclick = goBack;
  bindActions(); bindForms();
  if (['home', 'account', 'profile'].includes(page)) popup(); else document.querySelector('.modal')?.remove();
}
function loginScreen() {
  $('root').innerHTML = `<div class="login">
    <div class="top"><span class="ring"><img src="logo-mark.png" alt="লোগো"></span><h1>${NAME}</h1><p>সঞ্চয় ও হিসাব ব্যবস্থাপনা</p></div>
    <div class="sheet"><h2>স্বাগতম</h2><p class="sub">আপনার অ্যাকাউন্টে লগইন করুন</p>
      <form id="lf">${inp('email', 'ইমেইল', 'email', 'required autocomplete="username" placeholder="আপনার ইমেইল"')}
        <label>পাসওয়ার্ড<span class="pw"><input name="password" type="password" required autocomplete="current-password" placeholder="আপনার পাসওয়ার্ড"><button type="button" id="eye">দেখুন</button></span></label>
        <button class="go">লগইন করুন</button></form>
      <button class="link" id="forgot">পাসওয়ার্ড ভুলে গেছেন?</button></div></div>`;
  $('eye').onclick = () => { const i = $('lf').password, show = i.type === 'password'; i.type = show ? 'text' : 'password'; $('eye').textContent = show ? 'লুকান' : 'দেখুন'; };
  $('lf').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target); signInWithEmailAndPassword(auth, f.get('email'), f.get('password')).catch(err => toast('লগইন হয়নি: ' + err.code)); };
  $('forgot').onclick = () => { const m = $('lf').email.value; if (!m) return toast('আগে ইমেইল লিখুন'); sendPasswordResetEmail(auth, m).then(() => toast('রিসেট লিংক ইমেইলে যাবে')).catch(e => toast(e.code)); };
}
onAuthStateChanged(auth, async u => {
  user = u; page = 'home'; hist = []; popupSeen = false; editId = ''; memForm = false; document.querySelector('.modal')?.remove();
  if (!u) return loginScreen();
  try { isAdmin = (await getDoc(doc(db, 'admins', u.uid))).exists(); await load(); render(); }
  catch (e) { console.error(e); loginScreen(); toast('তথ্য আনা যায়নি: ' + e.code + ' (Rules যাচাই করুন)'); }
});
