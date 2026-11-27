// learn.phylab.uk — After class, step 1 (Catch-up): one parallel question for each check-in topic the student missed.
// Only what the check-in showed was not yet secure, at most three questions; a student who had everything right goes
// straight on to the platypus. Each question is a new version of the check-in question (new numbers or layout) and is
// marked by the same rules. Teacher side: how many students needed each topic, and how many have it right now.
import { Board } from "/assets/board.js";
import { MAKERS, CHECK_ORDER } from "/before/checkin.js";
import { CHECKIN_KEY, load } from "/assets/store.js";

const MAX = 3;
const DEMO = ["pointField", "force"]; // shown when this browser has no check-in yet, so a reviewer still sees the step
const TOPIC = { vectors: "Adding vectors", pointField: "The electric field of a point charge", coulomb: "Coulomb's law", force: "Forces on charges in an electric field", rod: "The pull of a rod: adding up small pieces" };

/** Which topics this student needs: wrong answers first, then unanswered ones, in check-in order, at most MAX. */
function needed() {
  const subs = load(CHECKIN_KEY, []);
  const last = subs[subs.length - 1];
  if (!last) return { ids: DEMO, demo: true };
  const by = Object.fromEntries(last.results.map((r) => [r.id, r]));
  const wrong = CHECK_ORDER.filter((id) => by[id] && !by[id].ok && !by[id].skipped);
  const blank = CHECK_ORDER.filter((id) => by[id] && by[id].skipped);
  return { ids: [...wrong, ...blank].slice(0, MAX), demo: false, extra: Math.max(0, wrong.length + blank.length - MAX) };
}

/** The simulated class: from the sample check-in, each student's topics to catch up on, and whether the parallel
 *  question was right. Rates are fixed per topic, so the picture is stable. */
async function sampleClass() {
  let data;
  try { data = await (await fetch("/teacher/checkin-sample.json")).json(); } catch { return []; }
  const RATE = { vectors: 0.85, pointField: 0.72, coulomb: 0.66, force: 0.7, rod: 0.4 };
  const hash = (a, b) => ((a * 2654435761 + b * 40503) >>> 0) % 1000 / 1000;
  return data.students.map((s) => {
    const by = Object.fromEntries(s.results.map((r) => [r.id, r]));
    const ids = [...CHECK_ORDER.filter((id) => by[id] && !by[id].ok && !by[id].skipped), ...CHECK_ORDER.filter((id) => by[id] && by[id].skipped)].slice(0, MAX);
    return { ids, right: Object.fromEntries(ids.map((id, k) => [id, hash(s.student, CHECK_ORDER.indexOf(id) + 7 * k) < RATE[id]])) };
  });
}

export async function startCatchup({ student, teacher, rec, onDone }) {
  const need = needed();
  const saved = rec.get("catchup");
  // a stored result belongs to the same set of topics; a new check-in starts the step again
  const done = saved && saved.ids.join() === need.ids.join() ? saved.done : {};
  const keep = () => rec.set("catchup", { ids: need.ids, done });

  // ---------- student ----------
  if (!need.ids.length) {
    student.innerHTML = `
      <div class="card"><p style="margin:0"><strong>Nothing to catch up on.</strong> Your check-in before class was all right, so you go straight on to the platypus.</p></div>`;
  } else {
    student.innerHTML = `
      ${need.demo ? `<p class="note" style="margin:0 0 14px">No check-in has been done in this browser, so this shows a student who missed the check-in questions on the field of a point charge and on forces in a field. Do the <a href="/before/">check-in</a> first to see your own catch-up.</p>` : ""}
      ${need.ids.map((id, i) => `
        <div class="card q" data-cu="${id}">
          <span class="tag">Missed in the check-in · ${TOPIC[id]}</span>
          <div data-body></div>
          <div class="toolbar"><span style="flex:1"></span><button class="btn" data-check>Check</button></div>
          <div data-fb aria-live="polite"></div>
        </div>`).join("")}
      ${need.extra ? `<p class="muted small">${need.extra} more topic${need.extra > 1 ? "s" : ""} from the check-in ${need.extra > 1 ? "are" : "is"} left for the next class, so this step stays short.</p>` : ""}`;

    need.ids.forEach((id, i) => {
      const card = student.querySelector(`[data-cu="${id}"]`), body = card.querySelector("[data-body]");
      const it = MAKERS[id]();
      if (it.custom) {
        body.innerHTML = `<div class="q" style="padding:0;border:0"></div>`;
        it.mount(body.firstElementChild, i + 1, () => {});
      } else {
        body.innerHTML = `
          <p class="stem"><span class="n">${i + 1}.</span>${it.prompt}</p>
          <div class="fieldbox" style="max-width: calc((100svh - 300px) * ${(it.w / it.h).toFixed(3)})"><canvas></canvas></div>
          <div class="readout"></div>`;
        const ro = body.querySelector(".readout");
        it.board = new Board(body.querySelector("canvas"), { w: it.w, h: it.h, grid: it.grid, onChange: () => { if (it.readout) ro.textContent = it.readout(); } });
        it.setup(it.board);
        it.board.paint = (b, ctx) => it.paint(b, ctx, false);
        it.board.draw();
        if (it.readout) ro.textContent = it.readout();
      }
      const btn = card.querySelector("[data-check]"), fb = card.querySelector("[data-fb]");
      if (done[id] !== undefined) { // checked before this reload: the drawing is gone, the result is kept
        btn.hidden = true;
        fb.innerHTML = `<p class="note" style="margin:0">Already checked: ${done[id] ? "right" : "not right yet"}. Reset the demo to try again.</p>`;
        return;
      }
      btn.addEventListener("click", () => {
        if (!it.custom && !it.ready()) { fb.innerHTML = `<p class="muted" style="margin:0">Draw your answer first.</p>`; return; }
        const r = it.judge();
        done[id] = !!r.ok; keep();
        rec.event("catchup-check", { topic: id, ok: !!r.ok });
        btn.hidden = true;
        if (it.custom) { it.lock(); it.showResult(r); }
        else { it.board.locked = true; it.board.paint = (b, ctx) => it.paint(b, ctx, true); it.board.draw(); }
        fb.innerHTML = r.ok
          ? `<p class="note" style="margin:0"><strong>Right.</strong> This one is secure now.</p>`
          : `<div class="card review" style="margin:0"><span class="tag">Not right yet</span><p>${r.error || ""}</p>${it.review(r)}<p class="cap">Green is the answer. Your teacher sees which topics are still not secure and can take them up in the next class.</p></div>`;
        paintTeacher();
      });
    });
  }

  // ---------- teacher ----------
  const cls = await sampleClass();
  teacher.innerHTML = `
    <div class="qhead"><h3>Catch-up · class picture</h3><span class="pct" id="cuPct"></span></div>
    <p class="task">Each student gets one new question for each check-in topic they missed, at most three. ${cls.length} students (simulated).</p>
    <div id="cuStats"></div>`;
  const tq = (id) => teacher.querySelector("#" + id);
  const weakest = (all) => {
    let best = null, low = 2;
    CHECK_ORDER.forEach((id) => { const had = all.filter((s) => s.ids.includes(id)); if (had.length < 3) return; const r = had.filter((s) => s.right[id]).length / had.length; if (r < low) { low = r; best = id; } });
    return best;
  };
  function paintTeacher() {
    const all = cls.slice();
    const mine = Object.keys(done).length && !need.demo ? { ids: need.ids.filter((id) => done[id] !== undefined), right: done } : null;
    if (mine) all.push(mine);
    const none = all.filter((s) => !s.ids.length).length;
    const tasks = all.reduce((n, s) => n + s.ids.length, 0), fixed = all.reduce((n, s) => n + s.ids.filter((id) => s.right[id]).length, 0);
    tq("cuPct").innerHTML = `${tasks ? Math.round((100 * fixed) / tasks) : 0}% <small>right on the second try</small>`;
    tq("cuStats").innerHTML = `
      <table class="err">
        <tr class="rest"><td><strong>Topic</strong></td><td class="n"><strong>right now / needed it</strong></td></tr>
        ${CHECK_ORDER.map((id) => {
          const had = all.filter((s) => s.ids.includes(id)), ok = had.filter((s) => s.right[id]).length;
          return `<tr class="ok"><td>${TOPIC[id]}<div class="bar" style="width:${had.length ? Math.round((100 * ok) / had.length) : 0}%;background:var(--accent)"></div></td><td class="n">${ok} / ${had.length}</td></tr>`;
        }).join("")}
        <tr class="rest"><td>Nothing to catch up on</td><td class="n">${none} / ${all.length}</td></tr>
      </table>
      <p class="how">${weakest(all) ? `Least secure after the catch-up: ${TOPIC[weakest(all)].toLowerCase()}. A topic to take up again in the next class.` : ""}${mine ? " Includes the student on the left." : ""}</p>`;
  }
  paintTeacher();
}
