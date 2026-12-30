const $ = id => document.getElementById(id);
const HALF_TIDE = 6.2103 * 3600;                 // average seconds from high to low water
const DUBLIN = { name: 'Dublin Bay', lat: 53.3, lon: -6.1, tz: 'Europe/Dublin' };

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
function sunAltitude(seconds) {
  const s = d => Math.sin(d * Math.PI / 180), c = d => Math.cos(d * Math.PI / 180);
  const n = seconds / 86400 + 2440587.5 - 2451545;
  const g = 357.528 + .9856003 * n, L = 280.46 + .9856474 * n + 1.915 * s(g) + .02 * s(2 * g);
  const tilt = 23.439, declination = Math.asin(s(tilt) * s(L));
  const ascension = Math.atan2(c(tilt) * s(L), c(L)) * 180 / Math.PI;
  const hourAngle = (18.697374558 + 24.06570982441908 * n) * 15 + place.lon - ascension;
  return Math.asin(s(place.lat) * Math.sin(declination) + c(place.lat) * Math.cos(declination) * c(hourAngle)) * 180 / Math.PI;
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
    getJSON(`https://api.open-meteo.com/v1/forecast?${where}&current=pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m&hourly=pressure_msl&past_days=2&forecast_days=1`),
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
  }
  failed = sea.status === 'rejected' || air.status === 'rejected';
  if (sea.status === 'fulfilled' && air.status === 'fulfilled' || data) { data = next; save('data', data); }
  else if (sea.status === 'fulfilled' || air.status === 'fulfilled') data = next.turns ? next : { ...next, turns: null };
  draw();
  retry = setTimeout(refresh, failed ? 60000 : 15 * 60000);
}

/* ---------- Settings ---------- */
function setPlace(p) {
  place = p; data = null; failed = false;
  save('place', p);
  $('results').replaceChildren();
  $('query').value = '';
  draw();
  refresh();
}
$('search').addEventListener('submit', async event => {
  event.preventDefault();
  const q = $('query').value.trim();
  if (!q) return;
  const list = $('results');
  const say = text => { const li = document.createElement('li'); li.textContent = text; list.replaceChildren(li); };
  say('Searching…');
  try {
    const found = (await getJSON(`https://geocoding-api.open-meteo.com/v1/search?count=5&name=${encodeURIComponent(q)}`)).results;
    if (!found) return say(`Nothing found for “${q}”. Check the spelling or try a bigger town nearby.`);
    list.replaceChildren(...found.map(f => {
      const li = document.createElement('li'), b = document.createElement('button');
      b.type = 'button';
      b.textContent = [f.name, f.admin1, f.country].filter(Boolean).join(', ');
      b.onclick = () => setPlace({ name: f.name, lat: f.latitude, lon: f.longitude, tz: f.timezone });
      li.append(b);
      return li;
    }));
  } catch { say('Search didn’t work. Check your connection and try again.'); }
});
$('openSettings').onclick = () => $('settings').showModal();
$('closeSettings').onclick = () => $('settings').close();
$('showReadings').checked = load('readings') ?? true;
$('showReadings').onchange = event => { save('readings', event.target.checked); $('readings').hidden = !event.target.checked; };
$('readings').hidden = !$('showReadings').checked;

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
  idle = setTimeout(() => document.body.classList.add('idle'), 4000);
}
['pointermove', 'pointerdown', 'keydown'].forEach(type => addEventListener(type, stir));
stir();

draw();
refresh();
setInterval(draw, 30000);
