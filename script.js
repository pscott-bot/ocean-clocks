const $ = id => document.getElementById(id);
const HALF_TIDE = 6.2103 * 3600;                 // average seconds from high to low water
const DUBLIN = { name: 'Dublin Bay', detail: 'Ireland', lat: 53.3, lon: -6.1, tz: 'Europe/Dublin' };

const load = key => { try { return JSON.parse(localStorage.getItem('oceanClocks.' + key)); } catch { return null; } };
const save = (key, value) => { try { localStorage.setItem('oceanClocks.' + key, JSON.stringify(value)); } catch {} };

let place = load('place') || DUBLIN;
let data = load('data');
if (data?.lat !== place.lat || data?.lon !== place.lon) data = null;
let failed = false;

/* ---------- Moon (main terms of Meeus, good to a fraction of a degree) ---------- */
function moonElongation(date) {
  const T = (date / 86400000 + 2440587.5 + 70 / 86400 - 2451545) / 36525;
  const s = d => Math.sin(d * Math.PI / 180);
  const D = 297.8502 + 445267.1115 * T, M = 357.5291 + 35999.0503 * T;
  const m = 134.9634 + 477198.8676 * T, F = 93.2721 + 483202.0175 * T;
  const moon = 218.3165 + 481267.8813 * T + 6.2888 * s(m) + 1.2740 * s(2 * D - m) + .6583 * s(2 * D)
    + .2136 * s(2 * m) - .1851 * s(M) - .1143 * s(2 * F) + .0588 * s(2 * D - 2 * m)
    + .0571 * s(2 * D - M - m) + .0533 * s(2 * D + m) + .0458 * s(2 * D - M) - .0409 * s(M - m)
    - .0347 * s(D) - .0304 * s(M + m);
  const sun = 280.4665 + 36000.7698 * T + 1.9146 * s(M) + .02 * s(2 * M);
  return ((moon - sun) % 360 + 360) % 360;
}
function moonName(e) {
  const near = a => Math.abs((e - a + 540) % 360 - 180) < 6;
  if (near(0)) return 'New moon';
  if (near(90)) return 'First quarter';
  if (near(180)) return 'Full moon';
  if (near(270)) return 'Last quarter';
  return e < 90 ? 'Waxing crescent' : e < 180 ? 'Waxing gibbous' : e < 270 ? 'Waning gibbous' : 'Waning crescent';
}

/* ---------- Sun ---------- */
function sunPosition(seconds) {
  const s = d => Math.sin(d * Math.PI / 180), c = d => Math.cos(d * Math.PI / 180);
  const n = seconds / 86400 + 2440587.5 - 2451545;
  const g = 357.528 + .9856003 * n, L = 280.46 + .9856474 * n + 1.915 * s(g) + .02 * s(2 * g);
  const tilt = 23.439, declination = Math.asin(s(tilt) * s(L));
  const ascension = Math.atan2(c(tilt) * s(L), c(L)) * 180 / Math.PI;
  const hourAngle = (18.697374558 + 24.06570982441908 * n) * 15 + place.lon - ascension;
  return {
    altitude: Math.asin(s(place.lat) * Math.sin(declination) + c(place.lat) * Math.cos(declination) * c(hourAngle)) * 180 / Math.PI,
    hourAngle: ((hourAngle + 180) % 360 + 360) % 360 - 180,  // degrees past its highest point
  };
}
const sunAltitude = seconds => sunPosition(seconds).altitude;
// When the sun is highest, in seconds after midnight. Clock noon is only a first guess.
function sunApex(midnight) {
  let t = 43200;
  for (let i = 0; i < 3; i++) t -= sunPosition(midnight + t).hourAngle * 240;
  return t;
}
function secondsToday(now) {
  const parts = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23', timeZone: place.tz }).formatToParts(now * 1000);
  const get = type => +parts.find(p => p.type === type).value;
  return get('hour') * 3600 + get('minute') * 60 + get('second');
}
// When the sun climbs above and drops below an altitude, in seconds after midnight.
function crossings(midnight, altitude) {
  const STEP = 600, found = { up: null, down: null, startsAbove: sunAltitude(midnight) > altitude };
  let before = sunAltitude(midnight) - altitude;
  for (let t = STEP; t <= 86400; t += STEP) {
    const after = sunAltitude(midnight + t) - altitude;
    if ((before > 0) !== (after > 0)) found[after > 0 ? 'up' : 'down'] = t - STEP * after / (after - before);
    before = after;
  }
  return found;
}
function sector({ up, down, startsAbove }, r) {
  if (up == null && down == null) return startsAbove ? `M0 ${-r} A${r} ${r} 0 1 1 0 ${r} A${r} ${r} 0 1 1 0 ${-r}Z` : '';
  const from = up ?? 0;
  let to = down ?? 86400;
  if (to < from) to += 86400;
  return `${arc(dayAngle(from), dayAngle(to), r)} L0 0Z`;
}
const HORIZON = -.833;                           // allows for refraction and the sun's own width
function drawSun(now) {
  const today = secondsToday(now), midnight = now - today;
  const day = crossings(midnight, HORIZON);
  $('duskOuter').setAttribute('d', sector(crossings(midnight, -12), 172));
  $('duskInner').setAttribute('d', sector(crossings(midnight, -6), 172));
  $('daylight').setAttribute('d', sector(day, 172));
  const apex = sunApex(midnight), height = Math.round(sunAltitude(midnight + apex));
  $('dayMark').setAttribute('transform', `translate(${pt(dayAngle(apex), 128)})`);
  $('heightText').textContent = `Highest at ${clockTime(midnight + apex)}, ${
    height ? `${Math.abs(height)}° ${height > 0 ? 'above' : 'below'}` : 'level with'} the horizon`;
  const steady = day.up == null && day.down == null;
  $('dayMark').style.display = steady && !day.startsAbove ? 'none' : '';
  $('nightMark').style.display = steady && day.startsAbove ? 'none' : '';
  point('sunHand', dayAngle(today));

  const next = [0, 1].flatMap(d => {
    const { up, down } = crossings(midnight + d * 86400, HORIZON);
    return [['Sunrise', up], ['Sunset', down]].filter(([, t]) => t != null).map(([name, t]) => ({ name, t: midnight + d * 86400 + t }));
  }).filter(event => event.t > now).sort((a, b) => a.t - b.t)[0];
  $('sunText').textContent = next ? `${next.name} at ${clockTime(next.t)}, in ${duration(next.t - now)}`
    : day.startsAbove ? 'The sun stays up all day' : 'The sun stays down all day';
}

/* ---------- Wind ---------- */
const beaufort = kmh => (kmh / 3.6 / .836) ** (2 / 3);
const WINDS = ['Northerly', 'North-easterly', 'Easterly', 'South-easterly', 'Southerly', 'South-westerly', 'Westerly', 'North-westerly'];
function windWords({ speed, from, gust }) {
  const force = Math.min(12, Math.round(beaufort(speed)));
  return force ? `${WINDS[Math.round(from / 45) % 8]}, force ${force}, gusts ${Math.round(gust)} km/h` : 'Calm';
}

/* ---------- Temperature ---------- */
function tempWords({ now, earlier }) {
  const t = Math.round(now), words = `${t < 0 ? '−' + -t : Math.abs(t)}°C`;
  if (earlier == null) return words;
  const change = t - Math.round(earlier);
  return change ? `${words}, ${Math.abs(change)}° ${change > 0 ? 'warmer' : 'colder'} than yesterday` : `${words}, same as yesterday`;
}

/* ---------- Tide ---------- */
// High and low waters from hourly sea levels, fitting a parabola through each peak.
function findTurns(times, levels) {
  const turns = [];
  for (let i = 1; i < levels.length - 1; i++) {
    const [a, b, c] = [levels[i - 1], levels[i], levels[i + 1]];
    if (a == null || b == null || c == null) continue;
    const high = b > a && b >= c, low = b < a && b <= c;
    if (!high && !low) continue;
    const turn = { t: times[i] + 3600 * (a - c) / (2 * (a - 2 * b + c)), high, level: b };
    const last = turns.at(-1);
    if (last?.high === high) {
      if (high ? b > last.level : b < last.level) turns[turns.length - 1] = turn;
    } else turns.push(turn);
  }
  return turns;
}
function nextTurn(turns, now) {
  if (!turns?.length) return null;
  const known = turns.find(turn => turn.t > now);
  if (known) return { ...known, estimated: false };
  const last = turns.at(-1), steps = Math.floor((now - last.t) / HALF_TIDE) + 1;
  return { t: last.t + steps * HALF_TIDE, high: steps % 2 ? !last.high : last.high, estimated: true };
}
function tideAngle(turn, now) {
  const back = Math.min(180, (turn.t - now) / 3600 * HOUR);
  return (turn.high ? 360 : 180) - back;
}

/* ---------- Hands ---------- */
const shown = {};
function point(id, angle) {
  const from = shown[id] ?? angle;
  shown[id] = from + ((angle - from) % 360 + 540) % 360 - 180;   // always go the short way round
  $(id).style.transform = `rotate(${shown[id]}deg)`;
  $(id).classList.remove('unknown');
}
const park = id => $(id).classList.add('unknown');

const clockTime = seconds => new Intl.DateTimeFormat('en-IE',
  { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: place.tz }).format(seconds * 1000);
function duration(seconds) {
  const min = Math.max(0, Math.round(seconds / 60)), h = Math.floor(min / 60);
  return h ? `${h} h ${min % 60} min` : `${min} min`;
}

function draw() {
  const now = Date.now() / 1000;

  drawSun(now);

  const e = moonElongation(now * 1000);
  point('moonHand', e + 180);
  $('nightMoon').innerHTML = moonIcon(e, 14);     // the small moon on the sun dial
  $('moonText').textContent = `${moonName(e)}, ${Math.round((1 - Math.cos(e * Math.PI / 180)) * 50)}% lit`;

  const turn = nextTurn(data?.turns, now);
  if (turn) {
    point('tideHand', tideAngle(turn, now));
    $('tideText').textContent = `${turn.high ? 'High' : 'Low'} tide at ${turn.estimated ? 'about ' : ''}${clockTime(turn.t)}, in ${duration(turn.t - now)}`;
  } else {
    park('tideHand');
    $('tideText').textContent = data ? `No tide data for ${place.name}. Choose somewhere on the coast.`
      : failed ? 'Couldn’t load the tide. Trying again shortly.' : 'Loading tide…';
  }

  if (data?.pressure != null) {
    point('pressureHand', pressureAngle(data.pressure));
    let words = `${Math.round(data.pressure)} hPa`;
    if (data.earlier != null) {
      point('earlierHand', pressureAngle(data.earlier));
      const change = Math.round(data.pressure) - Math.round(data.earlier);
      words += change ? `, ${change > 0 ? 'up' : 'down'} ${Math.abs(change)} since yesterday` : ', same as yesterday';
    } else park('earlierHand');
    if (now - data.pressureTime > 3 * 3600) {
      const day = new Intl.DateTimeFormat('en-IE', { day: 'numeric', month: 'short', timeZone: place.tz }).format(data.pressureTime * 1000);
      words = `${Math.round(data.pressure)} hPa when last updated, ${day} ${clockTime(data.pressureTime)}`;
    }
    $('pressureText').textContent = words;
  } else {
    park('pressureHand'); park('earlierHand');
    $('pressureText').textContent = failed || data ? 'Couldn’t load the pressure. Trying again shortly.' : 'Loading pressure…';
  }
  if (data?.temp) {
    point('tempHand', tempAngle(data.temp.now));
    if (data.temp.earlier != null) point('tempEarlierHand', tempAngle(data.temp.earlier)); else park('tempEarlierHand');
    $('tempText').textContent = now - data.pressureTime > 3 * 3600 ? 'Temperature also from the last update' : tempWords(data.temp);
  } else {
    park('tempHand'); park('tempEarlierHand');
    $('tempText').textContent = failed ? 'Couldn’t load the temperature. Trying again shortly.' : 'Loading temperature…';
  }

  if (data?.wind) {
    point('windHand', data.wind.from);
    point('forceHand', forceAngle(beaufort(data.wind.speed)));
    $('windText').textContent = now - data.pressureTime > 3 * 3600 ? 'Wind also from the last update' : windWords(data.wind);
  } else {
    park('windHand'); park('forceHand');
    $('windText').textContent = failed ? 'Couldn’t load the wind. Trying again shortly.' : 'Loading wind…';
  }
  $('placeName').textContent = place.name;
}

/* ---------- Data ---------- */
async function getJSON(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
  return res.json();
}
let retry;
async function refresh() {
  clearTimeout(retry);
  const here = place, where = `latitude=${here.lat}&longitude=${here.lon}&timeformat=unixtime`;
  const [sea, air] = await Promise.allSettled([
    getJSON(`https://marine-api.open-meteo.com/v1/marine?${where}&hourly=sea_level_height_msl&past_days=1&forecast_days=7`),
    getJSON(`https://api.open-meteo.com/v1/forecast?${where}&current=pressure_msl,temperature_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m&hourly=pressure_msl,temperature_2m&past_days=2&forecast_days=1`),
  ]);
  if (here !== place) return;                    // the place changed while this was loading
  const next = { ...data, lat: here.lat, lon: here.lon };
  if (sea.status === 'fulfilled') next.turns = findTurns(sea.value.hourly.time, sea.value.hourly.sea_level_height_msl);
  if (air.status === 'fulfilled') {
    const { current, hourly } = air.value;
    next.pressure = current.pressure_msl;
    next.pressureTime = current.time;
    next.wind = { speed: current.wind_speed_10m, from: current.wind_direction_10m, gust: current.wind_gusts_10m };
    const i = hourly.time.findIndex(t => t >= current.time - 86400);
    next.earlier = i < 0 ? null : hourly.pressure_msl[i];
    next.temp = { now: current.temperature_2m, earlier: i < 0 ? null : hourly.temperature_2m[i] };
  }
  failed = sea.status === 'rejected' || air.status === 'rejected';
  if (sea.status === 'fulfilled' && air.status === 'fulfilled' || data) { data = next; save('data', data); }
  else if (sea.status === 'fulfilled' || air.status === 'fulfilled') data = next.turns ? next : { ...next, turns: null };
  draw();
  retry = setTimeout(refresh, failed ? 60000 : 15 * 60000);
}

/* ---------- City dropdown ---------- */
let options = [], active = -1, typing, searchId = 0, optionsFor = null;
const label = p => [p.name, p.detail].filter(Boolean).join(', ');
const same = (a, b) => a.lat === b.lat && a.lon === b.lon;

function setPlace(p) {
  save('recent', [p, ...recentPlaces().filter(r => !same(r, p))].slice(0, 5));
  place = p; data = null; failed = false;
  save('place', p);
  draw();
  refresh();
}
const recentPlaces = () => [place, ...(load('recent') || []).filter(r => !same(r, place))].slice(0, 5);

function highlight(i) {
  active = i;
  [...$('results').children].forEach((li, n) => li.setAttribute('aria-selected', n === i));
  if (i < 0) $('query').removeAttribute('aria-activedescendant');
  else $('query').setAttribute('aria-activedescendant', `option${i}`);
}
function showOptions(found, q, note = '') {
  options = found;
  optionsFor = q;
  $('results').replaceChildren(...found.map((p, i) => {
    const li = document.createElement('li');
    li.id = `option${i}`;
    li.setAttribute('role', 'option');
    li.classList.toggle('current', same(p, place));
    li.textContent = label(p);
    li.onpointermove = () => { if (active !== i) highlight(i); };
    li.onpointerdown = event => event.preventDefault();      // keep the cursor in the box
    li.onclick = () => choose(i);
    return li;
  }));
  $('results').hidden = !found.length;
  $('query').setAttribute('aria-expanded', found.length > 0);
  $('searchNote').textContent = note;
  highlight(found.length ? 0 : -1);
}
async function suggest() {
  clearTimeout(typing);
  const q = $('query').value.trim(), id = ++searchId;        // a newer search makes older answers stale
  if (!q) return showOptions(recentPlaces(), q);
  if (q.length < 2) return showOptions([], q);
  try {
    const { results = [] } = await getJSON(`https://geocoding-api.open-meteo.com/v1/search?count=10&name=${encodeURIComponent(q)}`);
    if (id !== searchId) return;
    const found = results.map(f => ({
      name: f.name, detail: [f.admin1, f.country].filter(Boolean).join(', '),
      lat: f.latitude, lon: f.longitude, tz: f.timezone || 'UTC',
    }));
    const unique = found.filter((p, i) => found.findIndex(other => label(other) === label(p)) === i).slice(0, 6);
    showOptions(unique, q, unique.length ? '' : `Nothing found for “${q}”. Check the spelling or try a bigger town nearby.`);
  } catch {
    if (id === searchId) showOptions([], q, 'Search didn’t work. Check your connection and try again.');
  }
}
function openCity() {
  $('cityPanel').hidden = false;
  $('cityButton').setAttribute('aria-expanded', true);
  $('query').value = '';
  suggest();
  $('query').focus();
}
function closeCity(returnFocus = true) {
  if ($('cityPanel').hidden) return;
  clearTimeout(typing);
  searchId++;
  if (returnFocus) $('cityButton').focus();
  $('cityPanel').hidden = true;
  $('cityButton').setAttribute('aria-expanded', false);
}
function choose(i) {
  const p = options[i];
  closeCity();
  if (!same(p, place)) setPlace(p);
}
$('cityButton').onclick = () => $('cityPanel').hidden ? openCity() : closeCity();
$('query').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(suggest, 200); });
$('query').addEventListener('keydown', event => {
  if (!options.length || !['ArrowDown', 'ArrowUp'].includes(event.key)) return;
  event.preventDefault();
  highlight((active + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
});
$('search').addEventListener('submit', event => {
  event.preventDefault();
  if (options.length && optionsFor === $('query').value.trim()) choose(active);
  else suggest();
});
$('city').addEventListener('keydown', event => {
  if (event.key === 'Escape' && !$('cityPanel').hidden) { event.preventDefault(); closeCity(); }
});
$('city').addEventListener('focusout', event => {
  if (event.relatedTarget && !$('city').contains(event.relatedTarget)) closeCity(false);
});
document.addEventListener('pointerdown', event => { if (!$('city').contains(event.target)) closeCity(false); });

/* ---------- Full screen, keeping the display awake ---------- */
let wake;
async function keepAwake() {
  if (document.fullscreenElement && document.visibilityState === 'visible') {
    try { wake = await navigator.wakeLock?.request('screen'); } catch {}
  } else { wake?.release(); wake = null; }
}
$('fullscreen').hidden = !document.fullscreenEnabled;
$('fullscreen').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
document.addEventListener('fullscreenchange', () => {
  $('fullscreen').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
  keepAwake();
});
document.addEventListener('visibilitychange', () => { keepAwake(); if (!document.hidden) draw(); });

let idle;
function stir() {
  document.body.classList.remove('idle');
  clearTimeout(idle);
  idle = setTimeout(() => $('cityPanel').hidden ? document.body.classList.add('idle') : stir(), 4000);
}
['pointermove', 'pointerdown', 'keydown'].forEach(type => addEventListener(type, stir));
stir();

draw();
refresh();
setInterval(draw, 30000);
