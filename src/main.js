import './style.css';
import { EXERCISES, BODYWEIGHT } from './exercises.js';
import { planFor, calories, proteinTarget, weekTarget, weekProgress, lookAhead, milestones, addDays, addMonths, daysBetween } from './plan.js';
import { calorieChart, weightChart, chartDays } from './charts.js';
import * as store from './store.js';
import * as drive from './drive.js';
import { estimateMeal, MODELS } from './estimate.js';

const app = document.querySelector('#app');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const nice = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(d + 'T12:00').toLocaleDateString('en-GB', o);
const short = (d) => nice(d, { day: 'numeric', month: 'short' });
const kg = (n) => `${(Math.round(n * 10) / 10).toFixed(1)} kg`;
const KEY = 'openrouter-key', OLD_KEY = 'anthropic-key';
const model = () => (MODELS.find((m) => m.id === settings.model) ?? MODELS[0]).id;
const notStarted = (d) => d < settings.startDate;
const lastDay = () => { const month = addDays(today(), 28); return settings.goalDate > month ? settings.goalDate : month; };

const ui = { tab: 'today', date: today(), seenDay: today(), video: null, draft: null, busy: false, msg: '', sync: '' };
let data, settings, ticks;

const NUMBERS = ['startKg', 'goalKg', 'heightCm', 'age', 'activity'];
async function refresh({ background = false } = {}) {
  data = await store.load();
  const s = Object.fromEntries(data.settings.map((r) => [r.key, r.value]));
  for (const k of NUMBERS) s[k] = Number(s[k]);
  s.bench = s.bench === 'yes';
  settings = s.startDate ? s : null;
  ticks = new Map(data.ticks.map((r) => [`${r.date}|${r.item}`, r.result]));
  data.food = data.food.filter((f) => !f.deleted);
  data.weight = data.weight.filter((w) => w.kg).map((w) => ({ date: w.date, kg: Number(w.kg) }));
  // Don't redraw under someone who is typing or watching a video; the next tap will.
  if (background && settings && (ui.draft || ui.busy || ui.video || /INPUT|SELECT/.test(document.activeElement?.tagName)
    || [...app.querySelectorAll('[data-form=food] input')].some((i) => i.value))) return;
  render();
}

// ---- Google Drive ---------------------------------------------------------

const SYNCED = 'fitness-last-sync';
function syncStatus() {
  if (ui.sync) return ui.sync;
  const at = localStorage.getItem(SYNCED);
  return at ? `Last synced ${new Date(at).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}.` : 'Not synced yet.';
}
function showSync(text) {
  ui.sync = text;
  for (const el of app.querySelectorAll('[data-sync]')) el.textContent = syncStatus();
}
async function sync() {
  if (!drive.linked() || !drive.signedIn()) return;
  const fresh = !settings;
  showSync('Syncing…');
  try {
    const changed = await store.syncWith(drive);
    localStorage.setItem(SYNCED, new Date().toISOString());
    showSync('');
    if (changed) await refresh({ background: true });
    if (fresh && settings) { ui.tab = 'today'; render(); }
  } catch (e) {
    console.error(e);
    showSync(e.message);
  }
}
let syncTimer;
const syncSoon = (ms = 3000) => { clearTimeout(syncTimer); syncTimer = setTimeout(sync, ms); };
/** Save here first, then copy to Drive shortly after. */
const save = async (table, rows) => { await store.save(table, rows); syncSoon(); };

const syncBar = () => (drive.linked() && !drive.signedIn()
  ? `<div class="syncbar"><span data-sync>${esc(syncStatus())}</span><button data-act="drive">Sync</button></div>` : '');
function driveCard() {
  if (!drive.available) return '';
  return `<section><h2>Google Drive</h2><article class="card">
    ${drive.linked() ? `<p data-sync>${esc(syncStatus())}</p><p class="tip">Syncs by itself while you’re signed in. Google ends that after about an hour, then a Sync button appears on Today.</p>`
      : `<p>${settings ? 'Keep your phone and PC in step.' : 'Already set up on another device? Connect to load your plan.'}</p><p class="tip">Your CSV files go in a Daily Plan folder. The app can’t see anything else in your Drive.</p>`}
    <div class="buttons"><button class="primary" data-act="drive">${drive.linked() ? 'Sync now' : 'Connect Google Drive'}</button>${drive.linked() ? '<button data-act="drive-off">Disconnect</button>' : ''}</div>
  </article></section>`;
}

// ---- Screens --------------------------------------------------------------

function tickCard(item, title, sub, tip) {
  const result = ticks.get(`${ui.date}|${item.id}`);
  const ex = EXERCISES[item.id];
  const btn = (r, label) => `<button class="tick ${r} ${result === r ? 'on' : ''}" data-act="tick" data-item="${item.id}" data-result="${r}" data-target="${esc(item.dumbbell ? `${item.target} @ ${item.kg} kg plates` : item.target)}" aria-pressed="${result === r}">${label}</button>`;
  return `<article class="card ${result ? 'ticked' : ''}">
    <div class="row"><h3>${esc(title)}</h3><strong class="target">${esc(item.target)}</strong></div>
    ${sub ? `<p class="hold">${esc(sub)}</p>` : ''}
    <p class="tip">${esc(tip)}</p>
    ${ui.video === item.id ? `<iframe title="How to do ${esc(title)}" src="https://www.youtube-nocookie.com/embed/${ex.video}?rel=0" referrerpolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>` : ''}
    <div class="buttons">${ui.date > today() ? '' : `${btn('done', 'Done')}${btn('fail', 'Failed')}${item.id === 'spin' ? btn('pain', 'Knees hurt') : ''}`}
    ${ex ? `<button class="link" data-act="video" data-item="${item.id}">${ui.video === item.id ? 'Hide video' : 'Show me how'}</button>` : ''}</div>
  </article>`;
}

function loadCard({ perEnd, kg: total }) {
  return `<article class="card load"><h3>Load both dumbbells once</h3>
    <p>${perEnd.length ? `On each end: <strong>${perEnd.map((p) => `${p} kg`).join(' + ')}</strong>` : '<strong>No plates</strong>, just the bars'}</p>
    <p class="tip">${perEnd.length ? `That’s ${total} kg of plates per dumbbell. ` : ''}Use this for every dumbbell exercise today.</p></article>`;
}

function weightTargets(date) {
  const week = (label, d) => { const t = weekTarget(settings, data.weight, d); return `<div><span>${label}</span><strong class="big">${kg(t.kg)}</strong><small>by ${nice(t.date, { weekday: 'short', day: 'numeric', month: 'short' })}</small></div>`; };
  const own = weekTarget(settings, data.weight, date).date === weekTarget(settings, data.weight, today()).date;
  return `<section><h2>Target weight</h2><article class="card weeks">${week(own ? 'This week' : 'That week', date)}${week(own ? 'Next week' : 'Week after', addDays(date, 7))}</article></section>`;
}

function waitingScreen() {
  const start = settings.startDate, first = [start, today()].sort()[0];
  return `${syncBar()}
  <header class="day">
    <button data-act="day" data-n="-1" aria-label="Previous day" ${ui.date <= first ? 'disabled' : ''}>‹</button>
    <div><h1>${ui.date === today() ? 'Today' : ui.date === addDays(today(), 1) ? 'Tomorrow' : nice(ui.date, { weekday: 'long' })}</h1><p>${nice(ui.date)}</p></div>
    <button data-act="day" data-n="1" aria-label="Next day">›</button>
  </header>
  ${ui.date === today() ? '' : '<div class="back"><button class="link" data-act="today">Back to today</button></div>'}
  <section><article class="card"><h3>Your plan starts on ${nice(start)}</h3><p>Nothing to do until then.</p>
    <div class="buttons"><button class="primary" data-act="first-day">See your first day</button></div></article></section>`;
}

function todayScreen() {
  if (notStarted(ui.date)) return waitingScreen();
  const future = ui.date > today();
  const plan = planFor(settings, future ? lookAhead(settings, ticks, today(), ui.date) : ticks, ui.date);
  const by = (g) => plan.items.filter((i) => i.group === g);
  const cal = calories(settings, data.weight, ui.date);
  const meals = data.food.filter((f) => f.date === ui.date);
  const eaten = meals.reduce((n, f) => n + Number(f.kcal), 0);
  const left = cal.target - eaten;
  const protein = proteinTarget(settings, data.weight, ui.date);
  const proteinEaten = meals.reduce((n, f) => n + Number(f.protein || 0), 0);
  const unknown = meals.filter((f) => !f.protein).length;
  const spinState = plan.state.spin;
  const doneCount = plan.items.filter((i) => ticks.get(`${ui.date}|${i.id}`)).length;

  const strength = by('strength').map((i) => tickCard(i, EXERCISES[i.id].name, i.hold, EXERCISES[i.id].tip)).join('');
  const spin = by('spin').map((i) => tickCard(i, 'Easy spin', null, 'Light resistance, saddle high enough that your knee is only slightly bent at the bottom. Stop if it hurts.')).join('');
  const stand = by('stand').map((i) => tickCard(i, 'Stand at your desk', null, 'Total for the day. Split it into blocks of 15 to 30 minutes.')).join('');
  let spinNote = '';
  if (spinState.pains >= 2) spinNote = '<p class="note">Spinning is off because it has hurt your knees twice. Ask a GP or physio before starting again; you can turn it back on in Settings.</p>';
  else if (spinState.pausedUntil && ui.date < spinState.pausedUntil) spinNote = `<p class="note">Spinning is paused until ${short(spinState.pausedUntil)} to rest your knees.</p>`;

  return `${syncBar()}
  <header class="day">
    <button data-act="day" data-n="-1" aria-label="Previous day" ${ui.date <= [settings.startDate, today()].sort()[0] ? 'disabled' : ''}>‹</button>
    <div><h1>${ui.date === today() ? 'Today' : ui.date === addDays(today(), 1) ? 'Tomorrow' : nice(ui.date, { weekday: 'long' })}</h1><p>${nice(ui.date)}${plan.items.length && !future ? ` · ${doneCount} of ${plan.items.length} ticked` : ''}</p></div>
    <button data-act="day" data-n="1" aria-label="Next day" ${ui.date >= lastDay() ? 'disabled' : ''}>›</button>
  </header>
  ${ui.date === today() ? '' : '<div class="back"><button class="link" data-act="today">Back to today</button></div>'}
  ${future ? '<p class="note">A preview, assuming you complete everything until then. Targets will change with what you tick. The Done and Failed buttons appear on the day itself.</p>' : ''}

  ${weightTargets(ui.date)}

  <section><h2>Food</h2>
    <article class="card">${future ? `<p><strong class="big">${cal.target}</strong> kcal and <strong class="big">${protein}</strong> g protein for the day</p>` : `
      <div class="row"><span><strong class="big">${Math.abs(left)}</strong> kcal ${left >= 0 ? 'left' : 'over'}</span><span class="tip">${eaten} of ${cal.target}</span></div>
      <progress max="${cal.target}" value="${Math.min(eaten, cal.target)}" aria-label="Calories eaten"></progress>
      <div class="row second"><span>${proteinEaten >= protein ? '<strong class="big">✓</strong> Protein target reached' : `<strong class="big">${protein - proteinEaten}</strong> g protein to go`}</span><span class="tip">${proteinEaten} of ${protein} g</span></div>
      <progress max="${protein}" value="${Math.min(proteinEaten, protein)}" aria-label="Protein eaten"></progress>
      ${unknown ? `<p class="tip">${unknown} ${unknown === 1 ? 'meal has' : 'meals have'} no protein figure, so you may have had more.</p>` : ''}
      ${meals.map((f) => `<div class="meal"><span>${esc(f.description)}${f.grams ? ` <small>${esc(f.grams)} g</small>` : ''}</span><span class="end nutrition"><b>${esc(f.kcal)} kcal</b><small class="under">${f.protein ? `${esc(f.protein)} g protein` : 'protein not known'}</small></span><button data-act="delete-food" data-id="${esc(f.id)}" aria-label="Remove ${esc(f.description)}">×</button></div>`).join('')}
      ${foodForm()}`}
    </article>
  </section>

  ${!plan.weighDay ? '' : future ? '<section><h2>Weekly weigh-in</h2><p class="note">Optional weigh-in before breakfast.</p></section>' : weighForm()}
  ${strength ? `<section><h2>Strength <small>${esc(plan.workout)}</small></h2>${loadCard(plan.load)}${strength}</section>` : ''}
  ${spin || spinNote ? `<section><h2>Cardio</h2>${spin}${spinNote}</section>` : ''}
  ${stand ? `<section><h2>Standing</h2>${stand}</section>` : ''}
  ${strength ? '' : `<p class="note">No strength training ${ui.date === today() ? 'today' : 'this day'}. Next session: ${nice(plan.nextStrength)}.</p>`}`;
}

function recentMeals() {
  const seen = new Map();
  for (const f of [...data.food].sort((a, b) => b.updated_at.localeCompare(a.updated_at))) {
    const k = f.description.toLowerCase();
    if (!seen.has(k)) seen.set(k, f);
  }
  return [...seen.values()].slice(0, 5);
}

function foodForm() {
  const d = ui.draft;
  if (d) return `<form data-form="save-food" class="estimate">
      <p><strong>${esc(d.description)}</strong></p>
      ${d.items ? `<ul>${d.items.map((i) => `<li>${esc(i.name)}, ${esc(i.grams)} g <span class="end"><b>${esc(i.kcal)} kcal</b><small class="under">${esc(i.protein)} g protein</small></span></li>`).join('')}</ul><p class="tip">${esc(d.note)}</p>` : ''}
      <label>Calories <input name="kcal" type="number" min="0" max="9999" step="1" required value="${esc(d.kcal ?? '')}"></label>
      <label>Protein in grams${d.items ? '' : ' (optional)'} <input name="protein" type="number" min="0" max="500" step="1" value="${esc(d.protein ?? '')}"></label>
      <div class="buttons"><button class="primary">Add</button><button type="button" data-act="cancel-food">Cancel</button></div>
    </form>`;
  const hasKey = !!localStorage.getItem(KEY);
  const recent = recentMeals();
  return `<form data-form="food">
      <label>What did you eat? <input name="description" required maxlength="500" autocomplete="off" placeholder="Chicken curry with rice"></label>
      <label>Rough weight in grams (optional) <input name="grams" type="number" min="1" max="5000" inputmode="numeric" placeholder="450"></label>
      <div class="buttons">
        ${hasKey ? `<button class="primary" value="estimate" ${ui.busy ? 'disabled' : ''}>${ui.busy ? 'Estimating…' : 'Estimate calories and protein'}</button>` : ''}
        <button class="${hasKey ? 'link' : 'primary'}" value="manual" ${ui.busy ? 'disabled' : ''}>Type them myself</button>
      </div>
      ${hasKey ? '' : '<p class="tip">Add your OpenRouter API key in Settings to have calories and protein estimated for you.</p>'}
    </form>
    ${recent.length ? `<p class="tip">Eat it again:</p><div class="chips">${recent.map((f) => `<button data-act="again" data-id="${esc(f.id)}">${esc(f.description.slice(0, 40))} · ${esc(f.kcal)} kcal${f.protein ? `, ${esc(f.protein)} g` : ''}</button>`).join('')}</div>` : ''}`;
}

function weighForm() {
  const w = data.weight.find((x) => x.date === ui.date);
  return `<section><h2>Weekly weigh-in</h2><article class="card"><form data-form="weight">
    <p class="tip">Optional, once a week before breakfast. This week’s target is ${kg(weekTarget(settings, data.weight, ui.date).kg)}. Next week’s target and your calorie goal adjust to what you enter.</p>
    <input type="hidden" name="date" value="${ui.date}">
    <label>Weight in kg <input name="kg" type="number" step="0.1" min="35" max="250" inputmode="decimal" required value="${w ? w.kg : ''}"></label>
    <div class="buttons"><button class="primary">${w ? 'Update' : 'Save'}</button></div></form></article></section>`;
}

function goalsScreen() {
  const now = today();
  const cal = calories(settings, data.weight, now);
  const last = data.weight.filter((w) => w.date >= settings.startDate).sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  const week = weekProgress(settings, ticks, now);
  const month = weekTarget(settings, data.weight, addDays(now, 28));
  const names = { strength: 'Strength exercises', spin: 'Easy spins', stand: 'Standing days' };
  const nextDay = planFor(settings, ticks, notStarted(now) ? addDays(settings.startDate, -1) : now).nextStrength;
  const upcoming = planFor(settings, lookAhead(settings, ticks, now, nextDay), nextDay);
  return `
  <h1>Goals</h1>
  ${notStarted(now) ? `<p class="note">Your plan starts on ${nice(settings.startDate)}.</p>` : ''}
  <section><h2>Weight</h2><article class="card">
    <div class="row"><span><strong class="big">${kg(cal.goalKg)}</strong> by ${short(settings.goalDate)}</span></div>
    <p>${cal.reached ? 'You’ve reached your goal. Your calories are now set to hold your weight.' : now >= settings.goalDate ? 'Your goal date has passed. Set a new one in Settings.' : `This week: <strong>${kg(weekTarget(settings, data.weight, now).kg)}</strong>. Next week: <strong>${kg(weekTarget(settings, data.weight, addDays(now, 7)).kg)}</strong>. By ${short(month.date)}: <strong>${kg(month.kg)}</strong>.`}</p>
    <p>${last ? `Last weigh-in: ${kg(last.kg)} on ${short(last.date)}.` : `Starting weight: ${kg(settings.startKg)}.`}</p>
    <p>Eat about <strong>${cal.target} kcal</strong> a day. That is ${cal.deficit} below the ${cal.maintenance} or so you use.</p>
    <p>Aim for at least <strong>${proteinTarget(settings, data.weight, now)} g of protein</strong> a day, about ${Math.round(proteinTarget(settings, data.weight, now) / 4)} g in each of four meals or snacks, to help build and keep muscle.</p>
    ${cal.onTime ? '' : '<p class="note">To keep eating enough, your calories can’t go low enough to hit that date. Give yourself longer by moving the goal date in Settings.</p>'}
    ${cal.goalRaised ? `<p class="note">${kg(settings.goalKg)} would be underweight for your height (BMI below 18.5), so the plan stops at ${kg(cal.goalKg)}.</p>` : ''}
  </article></section>
  ${weightSection()}
  ${caloriesSection()}
  <section><h2>This week</h2><article class="card">
    ${Object.entries(names).filter(([g]) => week[g]).map(([g, n]) => `<div class="goal"><div class="row"><span>${n}</span><b>${week[g].done} of ${week[g].total}</b></div><progress max="${week[g].total}" value="${week[g].done}" aria-label="${n}"></progress></div>`).join('') || '<p>Nothing planned.</p>'}
  </article></section>
  <section><h2>Next session <small>${nice(nextDay)}</small></h2><article class="card">
    <p>${esc(upcoming.workout)}. Plates on each end: <strong>${upcoming.load.perEnd.map((p) => `${p} kg`).join(' + ') || 'none'}</strong>.</p>
    ${upcoming.items.filter((i) => i.group === 'strength').map((i) => `<div class="meal"><span>${esc(EXERCISES[i.id].name)}</span><b>${esc(i.target)}</b></div>`).join('')}
    <p class="tip">Targets go up when you tap Done and come down when you tap Failed. Skipped days change nothing.</p>
  </article></section>
  <section><h2>Next milestones</h2><article class="card">
    ${milestones(settings, ticks, now).map((m) => `<div class="meal"><span>${m.id === 'spin' ? 'Easy spin' : m.id === 'stand' ? 'Standing' : EXERCISES[m.id].name}<small class="under">${m.off ? 'Switched off because of knee pain' : `Now ${m.now}`}</small></span>${m.off ? '' : m.next ? `<span class="end"><b>${m.next}</b><small class="under">${m.date ? `about ${short(m.date)}` : 'more than a year away'}</small></span>` : '<b>Top target reached</b>'}</div>`).join('')}
    <p class="tip">Expected dates assume you complete everything from ${notStarted(now) ? 'your start date' : 'today'}. They move back when you fail or skip something.</p>
  </article></section>`;
}

const chartWidth = () => Math.min(640, document.documentElement.clientWidth) - 66;

function caloriesSection() {
  const now = today(), eaten = new Map();
  for (const f of data.food) eaten.set(f.date, (eaten.get(f.date) ?? 0) + Number(f.kcal));
  const days = chartDays(settings.startDate, now).map((date) => ({ date, kcal: eaten.get(date) ?? null, goal: calories(settings, data.weight, date).target }));
  const full = days.filter((d) => d.kcal != null && d.date < now);
  const average = full.length ? Math.round(full.reduce((n, d) => n + d.kcal, 0) / full.length) : null;
  const summary = average ? `Average ${average} kcal over ${full.length} full ${full.length === 1 ? 'day' : 'days'} logged.` : 'Your daily totals appear here as you log meals.';
  return `<section><h2>Calories eaten</h2><article class="card">
    <p class="readout" aria-live="polite">${summary}</p>
    ${calorieChart(days, now, chartWidth(), short)}
    <p class="legend"><span class="key bar"></span>Eaten <span class="key plan"></span>Daily goal</p>
    <details><summary>Show as a table</summary><table><tr><th>Day</th><th>Eaten</th><th>Goal</th></tr>${days.filter((d) => d.date <= now).reverse().map((d) => `<tr><td>${short(d.date)}</td><td>${d.kcal ?? 'Not logged'}</td><td>${d.goal}</td></tr>`).join('')}</table></details>
  </article></section>`;
}

function weightSection() {
  const readings = data.weight.filter((w) => w.date >= settings.startDate).sort((a, b) => a.date.localeCompare(b.date));
  const start = { date: settings.startDate, kg: settings.startKg };
  const points = readings[0]?.date === start.date ? readings : [start, ...readings];
  const plan = { start: settings.startDate, end: settings.goalDate, from: settings.startKg, to: calories(settings, data.weight, today()).goalKg };
  const last = points.at(-1), change = last.kg - settings.startKg;
  const summary = readings.length ? `${kg(last.kg)} on ${short(last.date)}${Math.abs(change) >= 0.05 ? `, ${kg(Math.abs(change))} ${change < 0 ? 'down' : 'up'} since you started` : ''}.` : 'Your weigh-ins appear here. The first dot is your starting weight.';
  return `<section><h2>Weight over time</h2><article class="card">
    <p class="readout" aria-live="polite">${summary}</p>
    ${weightChart(points, plan, chartWidth(), short, kg)}
    <p class="legend"><span class="key trend"></span>Your weight <span class="key plan"></span>Plan</p>
    ${readings.length ? `<details><summary>Show or remove weigh-ins</summary>${[...readings].reverse().map((w) => `<div class="meal"><span>${short(w.date)}</span><b>${kg(w.kg)}</b><button data-act="delete-weight" data-date="${esc(w.date)}" aria-label="Remove weigh-in from ${short(w.date)}">×</button></div>`).join('')}</details>` : ''}
    ${notStarted(today()) ? '' : `<form data-form="weight" class="weigh">
      <label>Weight in kg <input name="kg" type="number" step="0.1" min="35" max="250" inputmode="decimal" required></label>
      <label>Date <input name="date" type="date" required value="${today()}" min="${esc(settings.startDate)}" max="${today()}"></label>
      <button class="primary">Add weigh-in</button>
    </form>`}
    <p class="tip">Once a week is enough, ideally Sunday before breakfast.</p>
  </article></section>`;
}

function settingsScreen() {
  const s = settings ?? { activity: 1.375, startDate: today(), goalDate: addMonths(today(), 4) };
  const opt = (v, label, cur) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${label}</option>`;
  const field = (name, label, attrs) => `<label>${label} <input name="${name}" type="number" required value="${esc(s[name] ?? '')}" ${attrs}></label>`;
  return `
  <h1>${settings ? 'Settings' : 'Set up your plan'}</h1>
  ${settings ? '' : '<p>A few details so the calorie goal fits you. They are only stored in your own CSV files.</p>'}
  ${settings ? '' : driveCard()}
  <article class="card"><form data-form="settings">
    ${field('startKg', settings ? 'Starting weight (kg)' : 'Weight now (kg)', 'step="0.1" min="35" max="250"')}
    ${field('goalKg', 'Goal weight (kg)', 'step="0.1" min="35" max="250"')}
    <label>Start date <input name="startDate" type="date" required value="${esc(s.startDate)}" data-was="${esc(s.startDate)}"></label>
    <label>Goal date <input name="goalDate" type="date" required value="${esc(s.goalDate)}"></label>
    <p class="tip">Changing the start date moves the goal date by the same number of days. Anything ticked, eaten or weighed before the start date stays in your files but doesn’t count.</p>
    ${field('heightCm', 'Height (cm)', 'min="120" max="230"')}
    ${field('age', 'Age', 'min="18" max="100"')}
    <label>Sex (used in the calorie formula) <select name="sex" required><option value="">Choose…</option>${opt('male', 'Male', s.sex)}${opt('female', 'Female', s.sex)}</select></label>
    <label>Activity <select name="activity">${opt(1.2, 'Mostly sitting, little exercise', s.activity)}${opt(1.375, 'Desk job plus this plan', s.activity)}${opt(1.55, 'On my feet a lot plus this plan', s.activity)}</select></label>
    <label class="check"><input type="checkbox" name="bench" ${s.bench ? 'checked' : ''}> I have a weights bench</label>
    <div class="buttons"><button class="primary">${settings ? 'Save' : 'Start my plan'}</button></div>
  </form></article>
  ${settings ? `
  ${planFor(settings, ticks, today()).state.spin.pains >= 2 ? '<section><h2>Spinning</h2><article class="card"><p>Switched off because of knee pain.</p><div class="buttons"><button data-act="spin-on">Start again at 5 minutes</button></div></article></section>' : ''}
  <section><h2>Calorie estimates</h2><article class="card"><form data-form="key">
    <p class="tip">Kept only in this browser, never in your CSV files, and sent only to OpenRouter. Use a key made just for this app, with a low credit limit.</p>
    <label>OpenRouter API key <input name="key" type="password" autocomplete="off" ${localStorage.getItem(KEY) ? '' : 'required'} placeholder="${localStorage.getItem(KEY) ? 'A key is saved' : 'sk-or-…'}"></label>
    <label>Model <select name="model">${MODELS.map((m) => opt(m.id, m.name, model())).join('')}</select></label>
    <div class="buttons"><button class="primary">Save</button>${localStorage.getItem(KEY) ? '<button type="button" data-act="forget-key">Remove key</button>' : ''}${localStorage.getItem(OLD_KEY) ? '<button type="button" data-act="forget-old-key">Remove unused Claude key</button>' : ''}</div>
  </form></article></section>` : ''}
  ${settings ? driveCard() : ''}
  <section><h2>Your data</h2><article class="card">
    <p class="tip">${settings ? 'Download your CSV files as a backup, or load' : 'Already using the app elsewhere? Load'} CSV files from another device. Newer entries win.</p>
    <div class="buttons">${settings ? '<button data-act="export">Download CSVs</button>' : ''}<label class="button">Load CSVs<input type="file" multiple accept=".csv" data-act="import" hidden></label></div>
  </article></section>`;
}

function render() {
  if (!settings) ui.tab = 'settings';
  const screen = { today: todayScreen, goals: goalsScreen, settings: settingsScreen }[ui.tab]();
  app.innerHTML = `<main>${screen}</main>
    <div role="status" class="${ui.msg ? 'toast' : ''}">${esc(ui.msg)}</div>
    ${settings ? `<nav>${[['today', 'Today'], ['goals', 'Goals'], ['settings', 'Settings']].map(([t, l]) => `<button data-act="tab" data-tab="${t}" ${ui.tab === t ? 'aria-current="page"' : ''}>${l}</button>`).join('')}</nav>` : ''}`;
}

let timer;
function say(msg) {
  ui.msg = msg;
  render();
  clearTimeout(timer);
  timer = setTimeout(() => { ui.msg = ''; const t = app.querySelector('.toast'); if (t) { t.className = ''; t.textContent = ''; } }, 6000);
}

// ---- Actions --------------------------------------------------------------

const saveFood = (f) => save('food', [{ id: crypto.randomUUID(), date: ui.date, deleted: '', ...f }]);

const actions = {
  tab: (b) => { ui.tab = b.dataset.tab; ui.video = null; render(); scrollTo(0, 0); },
  day: (b) => { ui.date = addDays(ui.date, Number(b.dataset.n)); ui.video = null; ui.draft = null; render(); },
  'first-day': () => { ui.date = settings.startDate; render(); scrollTo(0, 0); },
  today: () => { ui.date = today(); ui.video = null; ui.draft = null; render(); },
  video: (b) => { ui.video = ui.video === b.dataset.item ? null : b.dataset.item; render(); },
  async tick(b) {
    const { item, result, target } = b.dataset;
    const same = ticks.get(`${ui.date}|${item}`) === result; // tapping again clears it
    if (ui.video === item) ui.video = null;
    await save('ticks', [{ date: ui.date, item, result: same ? '' : result, target }]);
    await refresh();
  },
  'cancel-food': () => { ui.draft = null; render(); },
  async 'delete-food'(b) {
    await save('food', [{ ...data.food.find((f) => f.id === b.dataset.id), deleted: 'yes' }]);
    await refresh();
  },
  async 'delete-weight'(b) { await save('weight', [{ date: b.dataset.date, kg: '' }]); await refresh(); say('Weigh-in removed.'); },
  async again(b) {
    const { description, grams, kcal, protein, source } = data.food.find((f) => f.id === b.dataset.id);
    await saveFood({ description, grams, kcal, protein, source });
    await refresh();
  },
  async drive() {
    if (!drive.signedIn()) await drive.signIn();
    render();
    await sync();
    render();
  },
  'drive-off': () => { drive.unlink(); localStorage.removeItem(SYNCED); say('Disconnected. Your files stay on this device and in Drive.'); },
  async 'spin-on'() { await save('settings', [{ key: 'spinReset', value: today() }]); await refresh(); },
  'forget-old-key': () => { localStorage.removeItem(OLD_KEY); say('Old Claude key removed from this device.'); },
  'forget-key': () => { localStorage.removeItem(KEY); say('Key removed.'); },
  async export() {
    for (const { name, text } of await store.exportFiles()) {
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(['\uFEFF' + text], { type: 'text/csv' })), download: name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      await new Promise((r) => setTimeout(r, 300));
    }
  },
};

const forms = {
  async settings(f) {
    const v = Object.fromEntries(f);
    v.bench = f.has('bench') ? 'yes' : 'no';
    if (Number(v.goalKg) > Number(v.startKg)) return say('This plan is for losing weight, so the goal must be below your starting weight.');
    if (daysBetween(v.startDate, v.goalDate) < 28) return say('The goal date must be at least four weeks after the start date.');
    await save('settings', Object.entries(v).map(([key, value]) => ({ key, value })));
    navigator.storage.persist?.();
    const first = !settings;
    if (first) ui.tab = 'today';
    ui.date = today();
    await refresh();
    if (!first) say('Saved.');
  },
  async key(f) {
    const key = f.get('key').trim();
    if (key) localStorage.setItem(KEY, key);
    if (f.get('model') !== model()) await save('settings', [{ key: 'model', value: f.get('model') }]);
    await refresh();
    say('Saved.');
  },
  async weight(f) { await save('weight', [{ date: f.get('date'), kg: f.get('kg') }]); await refresh(); say('Weight saved.'); },
  async food(f, how) {
    const description = f.get('description').trim(), grams = f.get('grams');
    if (!description) return;
    if (how === 'manual') { ui.draft = { description, grams, source: 'typed' }; return render(); }
    ui.busy = true;
    for (const b of app.querySelectorAll('[data-form=food] button')) b.disabled = true;
    app.querySelector('[data-form=food] [value=estimate]').textContent = 'Estimating…';
    try {
      const r = await estimateMeal(localStorage.getItem(KEY), model(), description, grams);
      ui.draft = { description, grams: grams || r.items.reduce((n, i) => n + i.grams, 0), source: model(), ...r };
    } catch (e) {
      // Keep what was typed, so the calories can be entered by hand.
      ui.draft = { description, grams, source: 'typed' };
      ui.msg = e.message;
    }
    ui.busy = false;
    ui.msg ? say(ui.msg) : render();
  },
  async 'save-food'(f) {
    const { description, grams, source } = ui.draft;
    await saveFood({ description, grams, source, kcal: String(Math.round(Number(f.get('kcal')))), protein: f.get('protein') });
    ui.draft = null;
    await refresh();
  },
};

const guard = async (fn) => { try { await fn(); } catch (e) { console.error(e); say(e.message || 'Something went wrong.'); } };
app.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act]');
  if (b) guard(() => actions[b.dataset.act](b));
});
// Show a chart's value when it is hovered, tapped or focused.
for (const type of ['pointerover', 'click', 'focusin']) app.addEventListener(type, (e) => {
  const tip = e.target.closest?.('[data-tip]')?.dataset.tip;
  if (tip) e.target.closest('.card').querySelector('.readout').textContent = tip;
});
let drawnWidth = innerWidth;
addEventListener('resize', () => {
  // A phone keyboard only changes the height, so it never redraws over a half-typed form.
  if (innerWidth === drawnWidth) return;
  drawnWidth = innerWidth;
  if (settings && ui.tab === 'goals') render();
});
// Left and right arrow keys change the day too, unless a form field is in use.
addEventListener('keydown', (e) => {
  if (ui.tab !== 'today' || ui.draft || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || /INPUT|SELECT/.test(e.target.tagName)) return;
  const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (n) app.querySelector(`[data-act=day][data-n="${n}"]`)?.click();
});
app.addEventListener('submit', (e) => {
  e.preventDefault();
  guard(() => forms[e.target.dataset.form](new FormData(e.target), e.submitter?.value));
});
app.addEventListener('change', (e) => {
  if (e.target.name === 'startDate' && e.target.value) {
    const goal = e.target.form.elements.goalDate;
    if (goal.value) goal.value = addDays(goal.value, daysBetween(e.target.dataset.was, e.target.value));
    e.target.dataset.was = e.target.value;
  }
  if (e.target.dataset.act === 'import') guard(async () => { await store.importFiles([...e.target.files]); await refresh(); syncSoon(); say('Files loaded.'); });
});
// Move to the new day when the app is reopened after midnight.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  syncSoon(0);
  if (ui.seenDay === today()) return;
  ui.seenDay = ui.date = today();
  if (settings && !ui.draft && !ui.busy) render();
});

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // The first visit loads before the worker is ready, so hand it the files to keep.
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then((reg) =>
    reg.active.postMessage({ cache: ['./', ...performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(location.origin))] }));
}
addEventListener('online', () => syncSoon(0));
if (drive.available) drive.prepare().catch(() => {}); // offline: tried again on tap
guard(async () => { await refresh(); syncSoon(0); });
