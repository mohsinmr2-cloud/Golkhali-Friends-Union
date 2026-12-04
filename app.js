import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, createUserWithEmailAndPassword, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { deleteApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getFirestore, collection, doc, getDoc, getDocs, setDoc, addDoc, query, where, orderBy, limit, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig), auth = getAuth(app), db = getFirestore(app);
const ADMIN_UID = "GCIhQs8QU4Z0bVXZqrapirnXc1N2";
const $ = id => document.getElementById(id);
const money = n => "৳ " + Number(n||0).toLocaleString("bn-BD");
const bn = n => Number(n||0).toLocaleString("bn-BD");
const todayISO = () => new Date().toISOString().slice(0,10);
const monthNames = ["জানুয়ারি","ফেব্রুয়ারি","মার্চ","এপ্রিল","মে","জুন","জুলাই","আগস্ট","সেপ্টেম্বর","অক্টোবর","নভেম্বর","ডিসেম্বর"];
let currentUser=null, isAdmin=false, members=[], deposits=[], investments=[], profits=[], ledger=[];

function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2600)}
function setOptions(el, rows, label){el.innerHTML=rows.map(x=>`<option value="${x.id}">${label(x)}</option>`).join("")}
function showPage(name){document.querySelectorAll(".page").forEach(p=>p.classList.add("hidden"));$("page-"+name)?.classList.remove("hidden");document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===name));$("pageTitle").textContent=({dashboard:"ড্যাশবোর্ড",members:"সদস্য ব্যবস্থাপনা",deposits:"মাসিক জমা",investments:"বিনিয়োগ ও লভ্যাংশ",expenses:"আয় ও ব্যয়",ledger:"লেনদেনের খাতা"})[name]||"ড্যাশবোর্ড";$("sidebar").classList.remove("open")}
function adminOnly(){document.querySelectorAll(".admin-only").forEach(el=>el.classList.toggle("hidden",!isAdmin))}
async function loadAll(){
  if(isAdmin){
    const [m,d,i,p,e]=await Promise.all([
      getDocs(collection(db,"Members")),getDocs(collection(db,"deposits")),
      getDocs(collection(db,"investments")),getDocs(collection(db,"dividends")),
      getDocs(collection(db,"expenses"))
    ]);
    members=m.docs.map(x=>({id:x.id,...x.data()}));
    deposits=d.docs.map(x=>({id:x.id,...x.data()})).sort((a,b)=>(b.date||"").localeCompare(a.date||""));
    investments=i.docs.map(x=>({id:x.id,...x.data()}));
    profits=p.docs.map(x=>({id:x.id,...x.data()}));
    ledger=e.docs.map(x=>({id:x.id,...x.data()})).sort((a,b)=>(b.date||"").localeCompare(a.date||""));
  }else{
    // Member queries are constrained to their own UID/member ID to satisfy Firestore Rules.
    const ownSnap=await getDocs(query(collection(db,"Members"),where("authUid","==",currentUser.uid)));
    members=ownSnap.docs.map(x=>({id:x.id,...x.data()}));
    const own=members[0];
    if(own){
      const ownDeposits=await getDocs(query(collection(db,"deposits"),where("memberId","==",own.id)));
      deposits=ownDeposits.docs.map(x=>({id:x.id,...x.data()})).sort((a,b)=>(b.date||"").localeCompare(a.date||""));
    }else deposits=[];
    investments=[];profits=[];ledger=[];
  }
  renderAll();
}
function renderAll(){
  const sum=(arr,key)=>arr.reduce((s,x)=>s+Number(x[key]||0),0);
  const totalDeposits=sum(deposits,"amount"), fineCollected=sum(deposits,"fineCollected"), invested=sum(investments,"amount"), profit=sum(profits,"amount"), expenses=sum(ledger.filter(x=>x.type==="expense"),"amount"), otherIncome=sum(ledger.filter(x=>x.type==="income"),"amount");
  const balance=totalDeposits+fineCollected+profit+otherIncome-invested-expenses;
  $("statMembers").textContent=bn(members.length);$("statDeposits").textContent=money(totalDeposits);$("statFines").textContent=money(fineCollected);$("statInvestments").textContent=money(invested);$("statProfits").textContent=money(profit);$("statBalance").textContent=money(balance);
  $("sumDeposits").textContent=money(totalDeposits);$("sumFines").textContent=money(fineCollected);$("sumProfit").textContent=money(profit+otherIncome);$("sumInvestment").textContent=money(invested);$("sumExpenses").textContent=money(expenses);$("sumBalance").textContent=money(balance);
  $("recentDeposits").innerHTML=deposits.slice(0,8).map(x=>`<tr><td>${x.date||"—"}</td><td>${esc(x.memberName||x.memberId)}</td><td>${esc(x.monthLabel||"—")}</td><td>${money(x.amount)}</td><td>${money(x.fineCollected)}</td></tr>`).join("")||'<tr><td colspan="5" class="empty">এখনো কোনো জমা নেই</td></tr>';
  $("membersTable").innerHTML=members.map(x=>`<tr><td>${x.id}</td><td>${esc(x.name||"নাম যোগ হয়নি")}</td><td>${esc(x.phone||"—")}</td><td>${money(x.monthlyAmount||1000)}</td><td>${esc(x.status||"সক্রিয়")}</td><td>${x.authUid?"<span class='status-ok'>অ্যাকাউন্ট আছে</span>":"<span class='status-pending'>নেই</span>"}</td></tr>`).join("")||'<tr><td colspan="6" class="empty">কোনো সদস্য পাওয়া যায়নি</td></tr>';
  if($("accountMember")) setOptions($("accountMember"),members,x=>`${x.id} · ${x.name||"নাম নেই"}`);
  $("depositsTable").innerHTML=deposits.map(x=>`<tr><td>${x.date||"—"}</td><td>${esc(x.memberName||x.memberId)}</td><td>${esc(x.monthLabel||"—")}</td><td>${money(x.amount)}</td><td>${money(x.fine)}</td><td>${money(x.fineCollected)}</td><td>${esc(x.receiptNo||"—")}</td></tr>`).join("")||'<tr><td colspan="7" class="empty">কোনো জমা নেই</td></tr>';
  $("depositCount").textContent=bn(deposits.length)+"টি এন্ট্রি";
  $("investmentsTable").innerHTML=investments.map(x=>`<tr><td>${x.date||"—"}</td><td>${esc(x.title)}</td><td>${money(x.amount)}</td></tr>`).join("")||'<tr><td colspan="3" class="empty">কোনো বিনিয়োগ নেই</td></tr>';
  const allLedger=[...profits.map(x=>({...x,type:"income",title:x.title||"লভ্যাংশ"})),...ledger,...investments.map(x=>({...x,type:"investment",title:x.title}))].sort((a,b)=>(b.date||"").localeCompare(a.date||""));
  $("ledgerTable").innerHTML=allLedger.map(x=>`<tr><td>${x.date||"—"}</td><td>${x.type==="expense"?"খরচ":x.type==="investment"?"বিনিয়োগ":"আয়"}</td><td>${esc(x.title||"—")}</td><td>${money(x.amount)}</td></tr>`).join("")||'<tr><td colspan="4" class="empty">লেনদেন নেই</td></tr>';
  setOptions($("depositMember"),members,x=>`${x.id} · ${x.name||"নাম নেই"}`);
}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function initFormOptions(){
  const ids=Array.from({length:22},(_,i)=>({id:String(2401+i)}));
  setOptions($("memberId"),ids,x=>x.id);
  const months=[];const now=new Date();for(let i=0;i<24;i++){const d=new Date(now.getFullYear(),now.getMonth()-i,1);months.push({id:`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`,label:`${monthNames[d.getMonth()]} ${d.getFullYear()}`})}
  $("depositMonth").innerHTML=months.map(x=>`<option value="${x.id}">${x.label}</option>`).join("");
  $("depositDate").value=todayISO();$("investmentDate").value=todayISO();$("profitDate").value=todayISO();$("expenseDate").value=todayISO();$("today").textContent=new Date().toLocaleDateString("bn-BD",{year:"numeric",month:"long",day:"numeric"});
}
$("loginForm").addEventListener("submit",async e=>{e.preventDefault();$("loginError").textContent="";try{await signInWithEmailAndPassword(auth,$("email").value.trim(),$("password").value)}catch(err){$("loginError").textContent=authMessage(err.code)}});
function authMessage(code){
  const messages={
    "auth/invalid-credential":"ইমেইল বা পাসওয়ার্ড সঠিক নয়।",
    "auth/api-key-not-valid":"Firebase API Key বৈধ নয়—Firebase Console-এর Web App Config যাচাই করুন।",
    "auth/email-already-in-use":"এই ইমেইল দিয়ে আগে থেকেই অ্যাকাউন্ট আছে।",
    "auth/invalid-email":"ইমেইল ঠিকানাটি সঠিক নয়।",
    "auth/weak-password":"পাসওয়ার্ড আরও শক্তিশালী করুন (কমপক্ষে ৬ অক্ষর)।",
    "auth/operation-not-allowed":"Firebase Console-এ Email/Password sign-in চালু করুন।",
    "auth/user-not-found":"এই ইমেইলে কোনো সদস্য অ্যাকাউন্ট পাওয়া যায়নি।",
    "auth/too-many-requests":"অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।",
    "permission-denied":"Firestore Rules-এ অ্যাডমিনের অনুমতি যাচাই করুন।"
  };
  return messages[code]||("কাজটি সম্পন্ন হয়নি: "+(code||"অজানা সমস্যা"));
}
$("logoutBtn").onclick=()=>signOut(auth);
$("menuBtn").onclick=()=>$("sidebar").classList.toggle("open");
$("nav").addEventListener("click",e=>{const b=e.target.closest("[data-page]");if(b)showPage(b.dataset.page)});
document.querySelectorAll("[data-goto]").forEach(b=>b.onclick=()=>showPage(b.dataset.goto));
$("memberForm").addEventListener("submit",async e=>{e.preventDefault();const id=$("memberId").value;try{await setDoc(doc(db,"Members",id),{name:$("memberName").value.trim(),phone:$("memberPhone").value.trim(),monthlyAmount:Number($("memberMonthly").value),status:$("memberStatus").value,updatedAt:serverTimestamp()},{merge:true});e.target.reset();$("memberMonthly").value=1000;await loadAll();toast("সদস্যের তথ্য সংরক্ষিত হয়েছে")}catch(err){toast("সংরক্ষণ ব্যর্থ: "+err.code)}});
$("memberAccountForm").addEventListener("submit",async e=>{
  e.preventDefault();
  if(!isAdmin || currentUser?.uid!==ADMIN_UID) return toast("শুধু অ্যাডমিন এই কাজ করতে পারবেন");
  const memberId=$("accountMember").value, member=members.find(x=>x.id===memberId);
  const email=$("accountEmail").value.trim().toLowerCase(), password=$("accountPassword").value;
  if(!member) return toast("আগে সদস্যের তথ্য সংরক্ষণ করুন");
  if(member.authUid) return toast("এই সদস্যের লগইন অ্যাকাউন্ট আগে থেকেই আছে");
  if(password.length<6) return toast("পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে");
  let secondaryApp;
  try{
    // Use a separate Firebase Auth instance so creating a member account does not sign the admin out.
    secondaryApp=initializeApp(firebaseConfig,"member-account-"+Date.now());
    const secondaryAuth=getAuth(secondaryApp);
    const credential=await createUserWithEmailAndPassword(secondaryAuth,email,password);
    await setDoc(doc(db,"Members",memberId),{email,authUid:credential.user.uid,accountCreatedAt:serverTimestamp(),updatedAt:serverTimestamp()},{merge:true});
    await signOut(secondaryAuth);
    await deleteApp(secondaryApp);
    e.target.reset();
    await loadAll();
    toast("সদস্যের লগইন অ্যাকাউন্ট তৈরি হয়েছে");
  }catch(err){
    if(secondaryApp){try{await deleteApp(secondaryApp)}catch(_){}}
    toast(authMessage(err.code));
    console.error(err);
  }
});
$("resetPasswordForm").addEventListener("submit",async e=>{
  e.preventDefault();
  if(!isAdmin || currentUser?.uid!==ADMIN_UID) return toast("শুধু অ্যাডমিন এই কাজ করতে পারবেন");
  const email=$("resetEmail").value.trim().toLowerCase();
  try{
    await sendPasswordResetEmail(auth,email);
    e.target.reset();
    toast("পাসওয়ার্ড রিসেট লিংক ইমেইলে পাঠানো হয়েছে");
  }catch(err){toast(authMessage(err.code));console.error(err)}
});
$("depositForm").addEventListener("submit",async e=>{e.preventDefault();const memberId=$("depositMember").value,member=members.find(x=>x.id===memberId);if(!member)return toast("সদস্য নির্বাচন করুন");const date=$("depositDate").value,day=Number(date.slice(-2)),fine=day>10?50:0,fineCollected=Number($("fineCollected").value);if(fineCollected>fine)return toast("জরিমানার পরিমাণ নিয়মের সঙ্গে মিলছে না");const month=$("depositMonth").value,monthLabel=monthNames[Number(month.slice(5))-1]+" "+month.slice(0,4),receiptNo="GFU-"+Date.now();try{await addDoc(collection(db,"deposits"),{memberId,memberName:member.name||"",date,month,monthLabel,amount:Number($("depositAmount").value),fine,fineCollected,note:$("depositNote").value.trim(),receiptNo,createdBy:currentUser.uid,createdAt:serverTimestamp()});e.target.reset();$("depositDate").value=todayISO();$("depositAmount").value=1000;await loadAll();toast("জমা সংরক্ষিত · রসিদ "+receiptNo)}catch(err){toast("জমা সংরক্ষণ ব্যর্থ: "+err.code)}});
$("investmentForm").addEventListener("submit",async e=>{e.preventDefault();try{await addDoc(collection(db,"investments"),{title:$("investmentTitle").value.trim(),date:$("investmentDate").value,amount:Number($("investmentAmount").value),createdBy:currentUser.uid,createdAt:serverTimestamp()});e.target.reset();$("investmentDate").value=todayISO();await loadAll();toast("বিনিয়োগ সংরক্ষণ হয়েছে")}catch(err){toast("ব্যর্থ: "+err.code)}});
$("profitForm").addEventListener("submit",async e=>{e.preventDefault();try{await addDoc(collection(db,"dividends"),{title:$("profitTitle").value.trim(),date:$("profitDate").value,amount:Number($("profitAmount").value),createdBy:currentUser.uid,createdAt:serverTimestamp()});e.target.reset();$("profitDate").value=todayISO();await loadAll();toast("লভ্যাংশ সংরক্ষণ হয়েছে")}catch(err){toast("ব্যর্থ: "+err.code)}});
$("expenseForm").addEventListener("submit",async e=>{e.preventDefault();try{await addDoc(collection(db,"expenses"),{title:$("expenseTitle").value.trim(),date:$("expenseDate").value,type:$("expenseType").value,amount:Number($("expenseAmount").value),createdBy:currentUser.uid,createdAt:serverTimestamp()});e.target.reset();$("expenseDate").value=todayISO();await loadAll();toast("হিসাব সংরক্ষণ হয়েছে")}catch(err){toast("ব্যর্থ: "+err.code)}});
$("memberSearch").addEventListener("input",()=>{const q=$("memberSearch").value.toLowerCase();document.querySelectorAll("#membersTable tr").forEach(r=>r.classList.toggle("hidden",!r.textContent.toLowerCase().includes(q)))});
onAuthStateChanged(auth,async user=>{currentUser=user;if(!user){$("app").classList.add("hidden");$("loginScreen").classList.remove("hidden");return}isAdmin=user.uid===ADMIN_UID;$("loginScreen").classList.add("hidden");$("app").classList.remove("hidden");$("userName").textContent=user.email||"সদস্য";$("userRole").textContent=isAdmin?"অ্যাডমিন":"সদস্য";$("userAvatar").textContent=isAdmin?"অ্যা":"স";adminOnly();initFormOptions();try{await loadAll();showPage("dashboard")}catch(err){toast("ডেটা লোড হয়নি: "+err.code);console.error(err)}});
$("year").textContent=new Date().getFullYear();
