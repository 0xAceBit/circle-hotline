const $ = (s) => document.querySelector(s);
const money = (v) => v === null || v === undefined ? "unknown" : "$" + Number(v).toLocaleString("en-US",{maximumFractionDigits:2});
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

/* waveform */
if($("#wave")) $("#wave").innerHTML = Array.from({length:42},(_,i)=>`<i style="animation-delay:${(i%14)*0.11}s"></i>`).join("");

/* call simulator */
const history = [];
function addMsg(who, text){
  const div = document.createElement("div");
  div.className = "msg " + who;
  div.innerHTML = `<span class="who">${who === "agent" ? "Circle Hotline" : "You"}</span>${esc(text)}`;
  $("#transcript").appendChild(div);
  $("#transcript").scrollTop = $("#transcript").scrollHeight;
  return div;
}
async function ask(text){
  if(!text.trim()) return;
  addMsg("caller", text);
  const pending = addMsg("agent", "Reading the chain…");
  try{
    const res = await fetch("/api/ask",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({text,history})});
    const data = await res.json();
    pending.innerHTML = `<span class="who">Circle Hotline</span>${esc(data.reply ?? data.error ?? "Something went wrong.")}`;
    $("#engine-label").textContent = data.engine === "claude" ? "Claude engine" : "deterministic engine · no keys needed";
    history.push({role:"user",content:text},{role:"assistant",content:data.reply ?? ""});
  }catch{ pending.innerHTML = `<span class="who">Circle Hotline</span>The line crackled. Try that again.`; }
  $("#transcript").scrollTop = $("#transcript").scrollHeight;
}
if($("#ask-form")) $("#ask-form").addEventListener("submit", e => { e.preventDefault(); const v = $("#ask-input").value; $("#ask-input").value=""; ask(v); });
document.querySelectorAll(".chip").forEach(chip => chip.addEventListener("click", () => ask(chip.dataset.q)));

/* live data */
async function load(){
  try{
    const [health, trending, circles] = await Promise.all([
      fetch("/api/health").then(r=>r.json()),
      fetch("/api/trending").then(r=>r.json()),
      fetch("/api/circles").then(r=>r.json()),
    ]);
    if($("#health-pill")) $("#health-pill").innerHTML = `<b>● Live</b> · ${health.circles} pools and circles registered`;
    if($("#ranking-why")) $("#ranking-why").textContent = trending.explanation;
    const top = Math.max(...trending.ranking.map(r=>r.score), 0.001);
    if($("#ranking")) $("#ranking").innerHTML = trending.ranking.map((r,i)=>`
      <div class="rank-row">
        <div class="rank-n">${i+1}</div>
        <div><b>${esc(r.name)}</b> <span class="badge ${esc(r.status)}">${esc(r.status)}</span>
          <div style="color:var(--muted);font-size:13px">${esc(r.chain)} · pot ${money(r.potUsd)}${r.members ? ` · ${r.members} members` : ""}</div>
          <div class="bar"><i style="width:${Math.round(r.score/top*100)}%"></i></div></div>
        <div style="font-family:var(--mono);color:var(--lime)">${r.score.toFixed(3)}</div>
      </div>`).join("");
    if($("#circle-grid")) $("#circle-grid").innerHTML = circles.circles.map(c=>`
      <article class="card circle-card">
        <div class="top"><div><p class="chain">${esc(c.chain)}${c.kind === "savings-pool" ? " · active savings pool" : ""}</p><h3>${esc(c.name)}</h3></div>
        <span class="badge ${esc(c.status)}">${esc(c.status)}</span></div>
        <div class="facts">
          <div class="fact"><b>${money(c.potUsd)}</b><span>${c.kind === "savings-pool" ? "Pool size" : "Pot"}</span></div>
          ${typeof c.live?.netApy === "number" ? `<div class="fact"><b>${(c.live.netApy*100).toFixed(2)}%</b><span>Net APY</span></div>
          <div class="fact"><b>${c.live.health ? Math.round(c.live.health.weightedUtilization*100) + "%" : "—"}</b><span>Utilisation</span></div>
          <div class="fact"><b>${c.live.health ? (c.live.health.weightedBorrowApy*100).toFixed(2) + "%" : "—"}</b><span>Borrower rate</span></div>`
          : `<div class="fact"><b>${c.members ?? "—"}</b><span>Members</span></div>
          <div class="fact"><b>${c.contribution ? `${c.contribution.amount} ${esc(c.contribution.token)}` : "—"}</b><span>Per round</span></div>
          <div class="fact"><b>${c.roundLengthDays ? c.roundLengthDays + " days" : "—"}</b><span>Round length</span></div>`}
        </div>
        <ul class="note-list">${[
          ...(c.sourceNote ?? "").split(/(?<=\.)\s+/).filter(Boolean),
          ...(c.live?.health ? [`Health: ${c.live.health.verdict}`, `Largest collateral ${c.live.health.topCollateral} at ${Math.round(c.live.health.topCollateralShare*100)}% of allocations`, ...c.live.health.flags.map(f=>`Flag: ${f}`)] : []),
          ...(typeof c.live?.performanceFee === "number" ? [`Curator performance fee ${Math.round(c.live.performanceFee*100)}%, already in the net rate`] : []),
          ...(c.live?.activity ? [`Last ${c.live.activity.windowBlocks} blocks: ${c.live.activity.events} events, ${c.live.activity.deposits} deposits, ${c.live.activity.withdrawals} withdrawals`] : []),
          ...(c.live?.sharePriceUsdc ? [`Share price ${c.live.sharePriceUsdc.toFixed(4)} USDC`] : []),
          ...(c.live?.block ? [`Read at ${c.chain} block ${c.live.block.toLocaleString()} · ${c.live.readAt}`] : []),
          ...(c.live?.error ? [`Live read failed: ${c.live.error}`] : []),
        ].map(item=>`<li>${esc(item)}</li>`).join("")}</ul>
        <div class="card-actions">
          <button type="button" class="btn small save-btn" data-save="${esc(c.id)}">${member.saved.includes(c.id) ? "Saved ✓" : "Save circle"}</button>
          <button type="button" class="btn small alert-btn" data-alert="${esc(c.id)}">${member.alerts.some(a=>a.circleId===c.id) ? "Alert set ✓" : "Set alert"}</button>
        </div>
      </article>`).join("");
  }catch{
    if($("#health-pill")) $("#health-pill").textContent = "Registry unreachable";
    if($("#ranking")) $("#ranking").innerHTML = "<p>Could not read the registry. Refresh in a moment.</p>";
  }
}
load();
if($("#job-grid")) fetch("/api/jobs").then(r=>r.json()).then(({jobs,source})=>{
  $("#job-grid").innerHTML = jobs.length ? jobs.map(j=>`
    <article class="card circle-card">
      <div class="top"><div><p class="chain">${esc(j.company)}${j.employmentType ? " · " + esc(j.employmentType) : ""}</p><h3>${esc(j.title)}</h3></div>
      <span class="badge ${j.isNew ? "live" : ""}">${j.isNew ? "new" : "tracked"}</span></div>
      <ul class="note-list">${[
        j.minSalary && j.maxSalary ? `Pay: ${money(j.minSalary)} to ${money(j.maxSalary)} a year` : j.salaryText ? `Pay: ${j.salaryText}` : "Pay not listed",
        j.locationRestrictions?.length ? `Open in ${j.locationRestrictions.length} countr${j.locationRestrictions.length===1?"y":"ies"}: ${j.locationRestrictions.slice(0,6).join(", ")}${j.locationRestrictions.length>6?" and more":""}` : "Remote, no country restriction listed",
        j.publishedAt ? `Posted ${j.publishedAt.slice(0,10)}` : null,
        `Source: ${j.source ?? source}`,
      ].filter(Boolean).map(item=>`<li>${esc(item)}</li>`).join("")}</ul>
      <p style="margin-top:12px"><a href="${esc(j.url)}" target="_blank" rel="noopener">View and apply</a></p>
    </article>`).join("") : "<p>No tracked openings right now. Refresh in a few minutes.</p>";
}).catch(()=>{ $("#job-grid").innerHTML = "<p>Could not read the jobs feed. Refresh in a moment.</p>"; });
fetch("/api/calls").then(r=>r.json()).then(({calls})=>{
  if(!calls?.length) return;
  if(!$("#call-list")) return;
  $("#call-list").innerHTML = calls.map(c=>`
    <div class="rank-row"><div class="rank-n">◉</div>
      <div><b>${esc(c.from)}</b> · ${c.turns.length} turns · ${c.interruptions} interruptions
      <div style="color:var(--muted);font-size:13px">${esc(c.startedAt)}${c.turns[0] ? " · “" + esc(c.turns[0].question) + "”" : ""}</div></div>
      <span class="badge">${c.endedAt ? "ended" : "live"}</span></div>`).join("");
}).catch(()=>{});

/* register */
if($("#register-form")) $("#register-form").addEventListener("submit", async e => {
  e.preventDefault();
  if(!member.user){ openAuth("register", () => $("#register-form").requestSubmit()); return; }
  const slug = $("#r-name").value.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
  const [chain, chainId] = $("#r-chain").value.split("|");
  const body = { id: slug || "my-circle", name: $("#r-name").value, protocol: $("#r-protocol").value,
    kind: $("#r-kind").value, chain, chainId: Number(chainId),
    contract: $("#r-contract").value || null, status: $("#r-status").value,
    members:null, potUsd:null, volumeUsd:null, joins7d:null };
  const res = await fetch("/api/register",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
  const data = await res.json();
  $("#register-result").textContent = data.errors ? "Not valid yet: " + data.errors.join("; ") : (data.note ?? data.error);
});

/* ---- members: sign-in only at moments of value ----
   Browsing stays public. The prompt appears when registering a pool,
   saving a circle or setting an alert, framed as the benefit it unlocks.
   The dial-in number is a member benefit and only arrives from the
   authenticated /api/auth/me response, never in public page source. */
let member = { user: null, saved: [], alerts: [], hotlineNumber: null };
const BENEFITS = {
  register: ["Make it yours", "Create your free account to register your pool or circle. The listing stays yours to manage, and members also get the dial-in number, saved circles and alerts. We email you a magic sign-in link, no password to remember."],
  save: ["Keep your circles close", "Create your free account to save this circle to your list. Members also get the dial-in number and alerts when things move. We email you a magic sign-in link, no password to remember."],
  alert: ["Hear it when it moves", "Create your free account to set an alert on this circle. Members also get the dial-in number and a saved list. We email you a magic sign-in link, no password to remember."],
  member: ["Your member line", "Members get the dial-in number, saved circles, alerts, and ownership of any pool or circle they register. Browsing stays free for everyone. We email you a magic sign-in link, no password to remember."],
};
let afterAuth = null;

function authModal(){
  if($("#auth-modal")) return $("#auth-modal");
  const wrap = document.createElement("div");
  wrap.id = "auth-modal";
  wrap.className = "auth-backdrop";
  wrap.hidden = true;
  wrap.innerHTML = `
    <div class="auth-card" role="dialog" aria-modal="true" aria-labelledby="auth-title">
      <button type="button" class="auth-close" aria-label="Close">×</button>
      <p class="eyebrow">Circle Hotline members</p>
      <h3 id="auth-title"></h3>
      <p class="auth-benefit"></p>
      <form id="auth-form">
        <label id="auth-name-wrap">Your name <span>(optional, new members)</span><input id="auth-name" autocomplete="name" placeholder="e.g. Adaeze"></label>
        <label>Email<input id="auth-email" type="email" required autocomplete="email" placeholder="you@example.com"></label>
        <button class="btn primary" type="submit" id="auth-submit" style="width:100%">Email me a sign-in link</button>
        <p class="auth-error" aria-live="polite"></p>
        <p class="auth-sent" aria-live="polite" hidden></p>
      </form>
      
      <p class="auth-fine">Free. No wallet, no seed phrase, ever. We store your email, saved circles and alerts so the hotline can serve you.</p>
    </div>`;
  document.body.appendChild(wrap);
  wrap.addEventListener("click", e => { if(e.target === wrap) closeAuth(); });
  wrap.querySelector(".auth-close").addEventListener("click", closeAuth);
  wrap.querySelector("#auth-form").addEventListener("submit", submitAuth);
  return wrap;
}
function renderAuthMode(){
  const modal = authModal();
  modal.querySelector(".auth-sent").hidden = true;
  modal.querySelector("#auth-form").hidden = false;
}
function openAuth(benefit = "member", next = null){
  const modal = authModal();
  const [title, copy] = BENEFITS[benefit] ?? BENEFITS.member;
  modal.querySelector("#auth-title").textContent = title;
  modal.querySelector(".auth-benefit").textContent = copy;
  modal.querySelector(".auth-error").textContent = "";
  afterAuth = next;
  renderAuthMode();
  modal.hidden = false;
  modal.querySelector("#auth-email").focus();
}
function closeAuth(){ authModal().hidden = true; afterAuth = null; }
async function submitAuth(e){
  e.preventDefault();
  const modal = authModal();
  const submit = modal.querySelector("#auth-submit");
  submit.disabled = true;
  submit.textContent = "Sending your link…";
  try {
    const res = await fetch("/api/auth/magic", { method: "POST", headers: {"content-type":"application/json"},
      body: JSON.stringify({ email: $("#auth-email").value, name: $("#auth-name").value || null }) });
    const data = await res.json();
    if(!res.ok){ modal.querySelector(".auth-error").textContent = (data.errors ?? [data.error]).join(" "); return; }
    // Not signed in yet: the emailed link does that. Say so plainly.
    modal.querySelector("#auth-form").hidden = true;
    const sent = modal.querySelector(".auth-sent");
    sent.hidden = false;
    sent.innerHTML = `<b>Check your inbox.</b> ${esc(data.message)} Open the link on this device and you will land back here signed in, with your member line at the top.`;
  } catch {
    modal.querySelector(".auth-error").textContent = "That did not send. Check your connection and try again.";
  } finally {
    submit.disabled = false;
    submit.textContent = "Email me a sign-in link";
  }
}
function refreshMemberUI(){
  let bar = $("#member-bar");
  if(member.user){
    if(!bar){
      bar = document.createElement("div");
      bar.id = "member-bar";
      bar.className = "member-bar";
      document.querySelector("header")?.after(bar);
    }
    const pretty = member.hotlineNumber ? member.hotlineNumber.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "+1 $1 $2 $3") : null;
    bar.innerHTML = `<div class="wrap member-bar-inner">
      <span>${pretty ? `Your member line: <a href="tel:${esc(member.hotlineNumber)}"><b>${esc(pretty)}</b></a> · dial in and ask what is hot` : "You are signed in"}</span>
      <span class="member-meta">${member.saved.length} saved · ${member.alerts.length} alert${member.alerts.length === 1 ? "" : "s"} · ${esc(member.user.email)} <button type="button" id="sign-out">Sign out</button></span>
    </div>`;
    bar.querySelector("#sign-out").addEventListener("click", async () => {
      await fetch("/api/auth/logout", { method: "POST" });
      member = { user: null, saved: [], alerts: [], hotlineNumber: null };
      refreshMemberUI();
      load();
    });
  } else if(bar) bar.remove();
  let btn = $("#auth-button");
  if(!btn){
    btn = document.createElement("button");
    btn.id = "auth-button";
    btn.type = "button";
    btn.className = "btn small";
    document.querySelector(".nav")?.appendChild(btn);
    btn.addEventListener("click", () => { if(!member.user) openAuth("member"); });
  }
  btn.textContent = member.user ? "Member ✓" : "Sign in";
}
async function memberAction(path, body, benefit){
  if(!member.user){ openAuth(benefit, () => memberAction(path, body, benefit)); return; }
  const res = await fetch(path, { method: "POST", headers: {"content-type":"application/json"}, body: JSON.stringify(body) });
  const data = await res.json();
  if(res.status === 401){ member = { user: null, saved: [], alerts: [], hotlineNumber: null }; openAuth(benefit); return; }
  if(res.ok){ member = data; refreshMemberUI(); load(); }
}
document.addEventListener("click", e => {
  const save = e.target.closest("[data-save]");
  const alert = e.target.closest("[data-alert]");
  if(save) memberAction("/api/me/saved", { circleId: save.dataset.save }, "save");
  if(alert) memberAction("/api/me/alerts", { circleId: alert.dataset.alert, kind: "round-activity" }, "alert");
});
if(new URLSearchParams(location.search).get("signin") === "expired"){
  setTimeout(() => openAuth("member"), 400);
}
fetch("/api/auth/me").then(r => r.json()).then(data => {
  member = data.user ? data : { user: null, saved: [], alerts: [], hotlineNumber: null };
  refreshMemberUI();
  if(member.user) load();
}).catch(() => refreshMemberUI());

/* landing demo sound: browsers only autoplay muted, so one tap unmutes
   and restarts the voice line from the top */
const demoVideo = $("#demo-video");
const demoSound = $("#demo-sound");
if(demoVideo && demoSound){
  demoSound.addEventListener("click", () => {
    if(demoVideo.muted){
      demoVideo.muted = false;
      demoVideo.currentTime = 0;
      demoVideo.play();
      demoSound.textContent = "Sound on · tap to mute";
      demoSound.setAttribute("aria-pressed", "true");
    } else {
      demoVideo.muted = true;
      demoSound.textContent = "Tap for sound";
      demoSound.setAttribute("aria-pressed", "false");
    }
  });
}
