const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const bn = v => String(v).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
const tk = v => '৳' + Number(v).toLocaleString('bn-BD');
const today = () => new Date().toLocaleDateString('en-CA', {timeZone:'Asia/Dhaka'});
const say = t => { $('msg').textContent = t; $('msg').hidden = !t; };
const table = (head, rows) => rows.length ? `<div class="scroll"><table><tr>${head.map(h=>`<th>${h}</th>`).join('')}</tr>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>` : '<p>এখনো কোনো তথ্য নেই।</p>';
const field = (n, l, t='text', extra='required') => `<label>${l}<input name="${n}" type="${t}" ${extra}></label>`;
const list = async ref => (await ref.get()).docs.map(d => ({id:d.id, ...d.data()}));

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth(), db = firebase.firestore();
// নতুন সদস্য বানানোর সময় অ্যাডমিন যেন লগআউট না হয়, তাই আলাদা instance
const maker = firebase.initializeApp(firebaseConfig, 'maker').auth();
maker.setPersistence(firebase.auth.Auth.Persistence.NONE);
let isAdmin = false, page = 'home', month = today().slice(0,7);

async function run(fn, done) {
  say('');
  try { await fn(); await render(); if (done) say(done); }
  catch (e) { console.error(e); say('কাজটি হয়নি: ' + (e.code || e.message)); }
}
function onForm(id, fn, done) {
  $(id).onsubmit = ev => {
    ev.preventDefault();
    const btn = ev.target.querySelector('button'); btn.disabled = true;
    run(() => fn(Object.fromEntries(new FormData(ev.target))), done).finally(() => btn.disabled = false);
  };
}
function onClick(attr, fn, done) {
  document.querySelectorAll(`[data-${attr}]`).forEach(b => b.onclick = () => { b.disabled = true; run(() => fn(b.dataset[attr]), done); });
}

auth.onAuthStateChanged(async user => {
  say(''); page = 'home';
  try {
    isAdmin = !!user && (await db.doc('admins/' + user.uid).get()).exists;
    await render();
  } catch (e) { console.error(e); say('তথ্য আনা যায়নি: ' + (e.code || e.message)); }
});

async function render() {
  const user = auth.currentUser, app = $('app'), nav = $('nav');
  if (!user) {
    nav.innerHTML = '';
    app.innerHTML = `<section class="narrow"><h1>লগইন</h1><form id="login">${field('email','ইমেইল','email')}${field('password','পাসওয়ার্ড','password')}<button>লগইন</button></form><p><button class="ghost" id="reset">পাসওয়ার্ড ভুলে গেছেন?</button></p></section>`;
    $('login').onsubmit = ev => { ev.preventDefault(); const f = new FormData(ev.target); auth.signInWithEmailAndPassword(f.get('email'), f.get('password')).catch(() => say('ইমেইল বা পাসওয়ার্ড ভুল।')); };
    $('reset').onclick = () => { const email = $('login').email.value; if (!email) return say('আগে ইমেইল লিখুন।'); auth.sendPasswordResetEmail(email).then(() => say('অ্যাকাউন্ট থাকলে রিসেট লিংক ইমেইলে যাবে।')).catch(e => say(e.code)); };
    return;
  }
  const tabs = isAdmin ? [['home','ড্যাশবোর্ড'],['members','সদস্য'],['dues','জমা আদায়'],['expenses','খরচ']] : [];
  nav.innerHTML = tabs.map(t => `<button data-tab="${t[0]}">${t[1]}</button>`).join('') + '<button class="ghost" id="out">লগআউট</button>';
  $('out').onclick = () => auth.signOut();
  onClick('tab', t => { page = t; });

  if (!isAdmin) {
    const me = (await db.doc('members/' + user.uid).get()).data();
    if (!me) { app.innerHTML = '<p>এই অ্যাকাউন্ট সমিতিতে যুক্ত নয়।</p>'; return; }
    const paid = Object.fromEntries((await list(db.collection('payments').where('uid','==',user.uid))).map(p => [p.month, p]));
    const months = new Set(Object.keys(paid));
    for (let [y,m] = me.joined.slice(0,7).split('-').map(Number); `${y}-${String(m).padStart(2,'0')}` <= today().slice(0,7); m === 12 ? (y++, m=1) : m++) if (me.active) months.add(`${y}-${String(m).padStart(2,'0')}`);
    let due = 0;
    const rows = [...months].sort().reverse().map(m => { if (!paid[m]) due += me.monthly; return [bn(m), tk(paid[m]?.amount ?? me.monthly), paid[m] ? '<span class="ok">পরিশোধিত</span>' : '<span class="due">বকেয়া</span>']; });
    app.innerHTML = `<h1>${esc(me.name)}</h1><p>মোট বকেয়া <b>${tk(due)}</b></p>` + table(['মাস','টাকা','অবস্থা'], rows);
    return;
  }

  const members = (await list(db.collection('members'))).sort((a,b) => a.name.localeCompare(b.name,'bn'));
  if (page === 'members') {
    app.innerHTML = `<h1>সদস্য</h1><section><form id="add"><div class="grid">${field('name','নাম')}${field('phone','মোবাইল','tel','')}${field('monthly','মাসিক জমা (৳)','number','required min="1" step="1"')}${field('email','ইমেইল','email')}${field('password','পাসওয়ার্ড (৬+)','password','required minlength="6"')}</div><button>সদস্য যোগ করুন</button></form></section>` +
      table(['নাম','মোবাইল','মাসিক',''], members.map(m => [esc(m.name), esc(m.phone), tk(m.monthly), `<button class="ghost" data-toggle="${m.id}">${m.active?'বন্ধ করুন':'চালু করুন'}</button>`]));
    onForm('add', async f => {
      const { user: u } = await maker.createUserWithEmailAndPassword(f.email, f.password);
      try { await db.doc('members/' + u.uid).set({name:f.name.trim(), phone:f.phone, monthly:parseInt(f.monthly,10), joined:today(), active:true}); }
      catch (e) { await u.delete(); throw e; }
      await maker.signOut();
    }, 'সদস্য যোগ হয়েছে।');
    onClick('toggle', id => db.doc('members/' + id).update({active: !members.find(m => m.id === id).active}));
  } else if (page === 'dues') {
    const paid = Object.fromEntries((await list(db.collection('payments').where('month','==',month))).map(p => [p.uid, p]));
    let got = 0, due = 0;
    const rows = members.filter(m => paid[m.id] || (m.active && m.joined.slice(0,7) <= month)).map(m => {
      const p = paid[m.id]; p ? got += p.amount : due += m.monthly;
      return [esc(m.name), tk(p ? p.amount : m.monthly), p ? `<span class="ok">পরিশোধিত ${bn(p.paidOn)}</span>` : '<span class="due">বকেয়া</span>',
        p ? `<button class="ghost" data-undo="${m.id}">বাতিল</button>` : `<button data-collect="${m.id}">জমা নিন</button>`];
    });
    app.innerHTML = `<h1>জমা আদায়</h1><label>মাস<input type="month" id="month" value="${month}"></label><p>আদায় <b>${tk(got)}</b> · বকেয়া <b>${tk(due)}</b></p>` + table(['সদস্য','টাকা','অবস্থা',''], rows);
    $('month').onchange = e => { if (e.target.value) { month = e.target.value; run(async () => {}); } };
    onClick('collect', id => db.doc(`payments/${id}_${month}`).set({uid:id, month, amount:members.find(m => m.id === id).monthly, paidOn:today()}), 'জমা নেওয়া হয়েছে।');
    onClick('undo', id => db.doc(`payments/${id}_${month}`).delete(), 'জমা বাতিল হয়েছে।');
  } else if (page === 'expenses') {
    const items = (await list(db.collection('expenses'))).sort((a,b) => b.date.localeCompare(a.date));
    app.innerHTML = `<h1>খরচ</h1><section><form id="spend"><div class="grid">${field('title','বিবরণ')}${field('amount','টাকা','number','required min="1" step="1"')}</div><button>খরচ যোগ করুন</button></form></section>` + table(['তারিখ','বিবরণ','টাকা'], items.map(x => [bn(x.date), esc(x.title), tk(x.amount)]));
    onForm('spend', f => db.collection('expenses').add({title:f.title.trim(), amount:parseInt(f.amount,10), date:today()}), 'খরচ যোগ হয়েছে।');
  } else {
    const sum = a => a.reduce((s,x) => s + x.amount, 0);
    const income = sum(await list(db.collection('payments'))), spent = sum(await list(db.collection('expenses')));
    app.innerHTML = '<h1>ড্যাশবোর্ড</h1><div class="stats">' + [['সক্রিয় সদস্য', bn(members.filter(m=>m.active).length)], ['মোট জমা', tk(income)], ['মোট খরচ', tk(spent)], ['বর্তমান তহবিল', tk(income-spent)]].map(([k,v]) => `<div><small>${k}</small><strong>${v}</strong></div>`).join('') + '</div>';
  }
}
