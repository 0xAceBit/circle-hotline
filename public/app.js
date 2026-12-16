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
        j.minSalary && j.maxSalary ? `Pay: ${money(j.minSalary)} to ${money(j.maxSalary)} a year` : "Pay not listed",
        j.locationRestrictions?.length ? `Open in ${j.locationRestrictions.length} countr${j.locationRestrictions.length===1?"y":"ies"}: ${j.locationRestrictions.slice(0,6).join(", ")}${j.locationRestrictions.length>6?" and more":""}` : "Remote, no country restriction listed",
        j.publishedAt ? `Posted ${j.publishedAt.slice(0,10)}` : null,
        `Source: ${source}`,
      ].filter(Boolean).map(item=>`<li>${esc(item)}</li>`).join("")}</ul>
      <p style="margin-top:12px"><a href="${esc(j.url)}" target="_blank" rel="noopener">View and apply on Himalayas</a></p>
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
  const slug = $("#r-name").value.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
  const [chain, chainId] = $("#r-chain").value.split("|");
  const body = { id: slug || "my-circle", name: $("#r-name").value, protocol: $("#r-protocol").value,
    kind: $("#r-kind").value, chain, chainId: Number(chainId),
    contract: $("#r-contract").value || null, status: $("#r-status").value,
    members:null, potUsd:null, volumeUsd:null, joins7d:null };
  const res = await fetch("/api/register",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
  const data = await res.json();
  $("#register-result").textContent = data.errors ? "Not valid yet: " + data.errors.join("; ") : data.note;
});
