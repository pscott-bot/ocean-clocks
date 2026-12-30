const $ = id => document.getElementById(id);
const HALF_TIDE = 6.2103 * 3600;                 // average seconds from high to low water
const DUBLIN = { name: 'Dublin Bay', detail: 'Ireland', lat: 53.3, lon: -6.1, tz: 'Europe/Dublin' };

const load = key => { try { return JSON.parse(localStorage.getItem('oceanClocks.' + key)); } catch { return null; } };
const save = (key, value) => { try { localStorage.setItem('oceanClocks.' + key, JSON.stringify(value)); } catch {} };

let place = load('place') || DUBLIN;
let data = null;
function useCached() {                           // the last readings, if they were for this city
  const last = load('data');
  data = last?.lat === place.lat && last?.lon === place.lon ? last : null;
}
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
const HORIZON = -.833;                           // allows for refraction and the sun's own width
const SKY = { duskOuter: -12, duskInner: -6, daylight: HORIZON };

// A band of sky as the angle of its middle and half its width, so any two can be blended.
function band({ up, down, startsAbove }, apex) {
  if (up == null && down == null) return { mid: apex, half: startsAbove ? 180 : 0 };
  const from = up ?? 0;
  let to = down ?? 86400;
  if (to < from) to += 86400;
  return { mid: dayAngle((from + to) / 2), half: (to - from) / 480 };
}
function bandPath({ mid, half }, r) {
  if (half < .05) return '';
  if (half > 179.9) return `M0 ${-r} A${r} ${r} 0 1 1 0 ${r} A${r} ${r} 0 1 1 0 ${-r}Z`;
  return `${arc(mid - half, mid + half, r)} L0 0Z`;
}
let sky = null, skyFrame;
function paintSky(next) {
  sky = next;
  for (const id in SKY) $(id).setAttribute('d', bandPath(next[id], 172));
  $('dayMark').setAttribute('transform', `translate(${pt(next.apex, 128)})`);
}
const turnBetween = (a, b, k) => a + (((b - a) % 360 + 540) % 360 - 180) * k;
function glideSky(to) {
  cancelAnimationFrame(skyFrame);
  const from = sky;
  const still = !from || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches
    || Object.keys(SKY).every(id => Math.abs(to[id].half - from[id].half) < .5 && Math.abs(turnBetween(0, to[id].mid - from[id].mid, 1)) < .5);
  if (still) return paintSky(to);
  let start;
  const step = time => {
    start ??= time;
    const t = Math.min(1, (time - start) / 1600), k = t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
    const now = { apex: turnBetween(from.apex, to.apex, k) };
    for (const id in SKY) now[id] = { mid: turnBetween(from[id].mid, to[id].mid, k), half: from[id].half + (to[id].half - from[id].half) * k };
    paintSky(t < 1 ? now : to);
    if (t < 1) skyFrame = requestAnimationFrame(step);
  };
  skyFrame = requestAnimationFrame(step);
}
function drawSun(now) {
  const today = secondsToday(now), midnight = now - today;
  const day = crossings(midnight, HORIZON);
  const apex = sunApex(midnight), height = Math.round(sunAltitude(midnight + apex));
  const target = { apex: dayAngle(apex) };
  for (const id in SKY) target[id] = band(crossings(midnight, SKY[id]), target.apex);
  glideSky(target);
  $('heightText').textContent = `Highest at ${clockTime(midnight + apex)}, ${
    height ? `${Math.abs(height)}° ${height > 0 ? 'above' : 'below'}` : 'level with'} the horizon`;
  $('dayMark').style.opacity = target.daylight.half ? 1 : 0;
  $('nightMark').style.opacity = target.daylight.half < 180 ? 1 : 0;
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
const whole = t => { const r = Math.round(t); return r < 0 ? '−' + -r : String(Math.abs(r)); };

// The usual daily low and high: the past ten years, a week either side of today's date.
const typicalKey = p => `${p.lat},${p.lon},${new Date().toISOString().slice(5, 10)}`;
const typicalFor = p => (load('typical') || []).find(t => t.key === typicalKey(p));
async function loadTypical(here) {
  if (typicalFor(here)) return;
  const key = typicalKey(here), today = new Date(), day = ms => new Date(ms).toISOString().slice(0, 10);
  const middles = range(1, 10).map(back => Date.UTC(today.getUTCFullYear() - back, today.getUTCMonth(), today.getUTCDate()));
  const each = value => middles.map(value).join(',');            // one request, asking for each year in turn
  let found;
  try {
    found = (await getJSON(`https://archive-api.open-meteo.com/v1/archive?latitude=${each(() => here.lat)}&longitude=${each(() => here.lon)}`
      + `&start_date=${each(ms => day(ms - 7 * 86400000))}&end_date=${each(ms => day(ms + 7 * 86400000))}`
      + '&timezone=auto&daily=temperature_2m_min,temperature_2m_max')).map(year => year.daily);
  } catch { return; }                              // the dial works without it; the next refresh tries again
  const mean = name => {
    const all = found.flatMap(d => d[name]).filter(t => t != null);
    return all.reduce((sum, t) => sum + t, 0) / all.length;
  };
  const low = mean('temperature_2m_min'), high = mean('temperature_2m_max');
  if (Number.isNaN(low) || Number.isNaN(high)) return;
  save('typical', [{ key, low, high }, ...(load('typical') || []).filter(t => t.key !== key)].slice(0, 8));
  if (here === place) draw();
}
function drawTypical(typical) {
  $('wall').classList.toggle('has-typical', !!typical);
  if (!typical) return;
  const from = tempAngle(typical.low), to = tempAngle(typical.high);
  $('typical').style.transform = `rotate(${from - 90}deg)`;
  $('typical').style.strokeDasharray = `${to - from} 360`;
}
function tempWords({ now, earlier }) {
  const words = `${whole(now)}°C`;
  if (earlier == null) return words;
  const change = Math.round(now) - Math.round(earlier);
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
// Sea level at any moment, as a smooth curve through the hourly values.
function seaLevel(sea, t) {
  const x = (t - sea.start) / 3600, i = Math.floor(x), f = x - i;
  const [a, b, c, d] = [-1, 0, 1, 2].map(n => sea.levels[i + n]);
  if (a == null || b == null || c == null || d == null) return null;
  return b + f / 2 * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
}
function tideLevel(sea, now) {
  const level = sea && seaLevel(sea, now);
  if (level == null) return null;
  const midnight = now - secondsToday(now);
  const day = range(0, 86400, 600).map(t => seaLevel(sea, midnight + t)).filter(l => l != null);
  return { level, max: Math.max(level, ...day), min: Math.min(level, ...day) };
}
function metres(m) {
  const text = Math.abs(m).toFixed(1);
  return (text === '0.0' ? '' : m < 0 ? '−' : '+') + text;
}
function drawWater(tide) {
  $('wall').classList.toggle('has-level', !!tide);
  $('levelText').textContent = tide ? `Sea at ${metres(tide.level)}\u00a0m, today ${metres(tide.min)} to ${metres(tide.max)}\u00a0m` : '';
  if (!tide) return;
  const share = (tide.level - tide.min) / (tide.max - tide.min || 1);
  $('water').style.transform = `translateY(${(TIDE_MARK * (1 - 2 * share)).toFixed(1)}px)`;
  $('tideMax').textContent = `${metres(tide.max)} m`;
  $('tideMin').textContent = `${metres(tide.min)} m`;
}
// Inland cities, and coastal ones the model misses, borrow the nearest coastal town's tide.
function kmBetween(a, b) {
  const s = d => Math.sin(d * Math.PI / 360) ** 2, c = d => Math.cos(d * Math.PI / 180);
  return 12742 * Math.asin(Math.sqrt(s(b.lat - a.lat) + c(a.lat) * c(b.lat) * s(b.lon - a.lon)));
}
const nearestCoast = here => COAST.map(([name, lat, lon]) => ({ name, lat, lon, km: kmBetween(here, { lat, lon }) }))
  .reduce((best, town) => town.km < best.km ? town : best);
async function loadSea(here) {
  const levels = async p => (await getJSON(`https://marine-api.open-meteo.com/v1/marine?latitude=${p.lat}&longitude=${p.lon}`
    + '&timeformat=unixtime&hourly=sea_level_height_msl&past_days=1&forecast_days=7')).hourly;
  if (!data?.coast) {
    const hourly = await levels(here);
    if (hourly.sea_level_height_msl.some(l => l != null)) return { hourly, coast: null };
  }
  const coast = data?.coast || nearestCoast(here);
  return { hourly: await levels(coast), coast };
}
function drawCoast(coast) {
  $('wall').classList.toggle('has-coast', !!coast);
  $('coastText').textContent = '';
  if (!coast) return;
  const km = coast.km < 100 ? Math.round(coast.km) : Math.round(coast.km / 10) * 10;
  $('coastText').textContent = `Tide at ${coast.name}, the nearest coast, about ${km}\u00a0km away`;
  const name = $('tidePlaceName');
  if (name.textContent === coast.name) return;
  name.textContent = coast.name;
  name.setAttribute('font-size', 21);
  const width = name.getComputedTextLength();
  if (width > 185) name.setAttribute('font-size', (21 * 185 / width).toFixed(1));   // keep long names inside the ring
}
function tideAngle(turn, now) {
  const back = Math.min(180, (turn.t - now) / 3600 * HOUR);
  return (turn.high ? 360 : 180) - back;
}

/* ---------- Hands ---------- */
let openClock = null;                            // the clock whose card is showing
const shown = {};
function point(id, angle) {
  const from = shown[id] ?? angle;
  shown[id] = from + ((angle - from) % 360 + 540) % 360 - 180;   // always go the short way round
  $(id).style.transform = `rotate(${shown[id]}deg)`;
  $(id).classList.remove('unknown');
}
// Hands wait where they are while a new city loads, then sweep across.
const park = id => { if (data || failed) $(id).classList.add('unknown'); };

const clockTime = seconds => new Intl.DateTimeFormat('en-IE',
  { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: place.tz }).format(seconds * 1000);
function duration(seconds) {
  const min = Math.max(0, Math.round(seconds / 60)), h = Math.floor(min / 60);
  return (h ? `${h} h ${min % 60} min` : `${min} min`).replaceAll(' ', '\u00a0');   // keep numbers with their units
}

function draw() {
  const now = Date.now() / 1000;

  drawSun(now);

  const e = moonElongation(now * 1000);
  point('moonHand', e + 180);
  $('nightMoon').innerHTML = moonIcon(e, 14);     // the small moon on the sun dial
  $('moonText').textContent = `${moonName(e)}, ${Math.round((1 - Math.cos(e * Math.PI / 180)) * 50)}% lit`;

  if (data || failed) {
    drawWater(tideLevel(data?.sea, now));
    drawCoast(data?.coast);
  }
  const turn = nextTurn(data?.turns, now);
  if (turn) {
    point('tideHand', tideAngle(turn, now));
    $('tideText').textContent = `${turn.high ? 'High' : 'Low'} tide at ${turn.estimated ? 'about ' : ''}${clockTime(turn.t)}, in ${duration(turn.t - now)}`;
  } else {
    park('tideHand');
    $('tideText').textContent = data?.turns ? `No tide data for ${place.name}`   // an answer, but an empty one
      : failed ? 'Couldn’t load the tide. Trying again shortly.' : 'Loading tide…';
  }

  // Once a reading is over three hours old, say when it's from instead of comparing it.
  const old = data?.pressureTime && now - data.pressureTime > 3 * 3600 && `, last updated ${
    new Intl.DateTimeFormat('en-IE', { day: 'numeric', month: 'short', timeZone: place.tz }).format(data.pressureTime * 1000)} ${clockTime(data.pressureTime)}`;
  const missing = what => failed || data ? `Couldn’t load the ${what}. Trying again shortly.` : `Loading ${what}…`;

  if (data?.pressure != null) {
    point('pressureHand', pressureAngle(data.pressure));
    let words = `${Math.round(data.pressure)} hPa`;
    if (data.earlier != null) {
      point('earlierHand', pressureAngle(data.earlier));
      const change = Math.round(data.pressure) - Math.round(data.earlier);
      if (!old) words += change ? `, ${change > 0 ? 'up' : 'down'} ${Math.abs(change)} since yesterday` : ', same as yesterday';
    } else park('earlierHand');
    $('pressureText').textContent = words + (old || '');
  } else {
    park('pressureHand'); park('earlierHand');
    $('pressureText').textContent = missing('pressure');
  }

  const typical = typicalFor(place);
  drawTypical(typical);
  $('typicalText').textContent = typical ? `Usually ${whole(typical.low)} to ${whole(typical.high)}°C at this time of year` : '';
  if (data?.temp) {
    point('tempHand', tempAngle(data.temp.now));
    if (data.temp.earlier != null) point('tempEarlierHand', tempAngle(data.temp.earlier)); else park('tempEarlierHand');
    $('tempText').textContent = old ? `${whole(data.temp.now)}°C${old}` : tempWords(data.temp);
  } else {
    park('tempHand'); park('tempEarlierHand');
    $('tempText').textContent = missing('temperature');
  }

  if (data?.wind) {
    point('windHand', data.wind.from);
    point('forceHand', forceAngle(beaufort(data.wind.speed)));
    $('windText').textContent = windWords(data.wind) + (old || '');
  } else {
    park('windHand'); park('forceHand');
    $('windText').textContent = missing('wind');
  }
  $('placeName').textContent = place.name;
  placeCard();                                   // new words can change a card's size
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
  const here = place;
  loadTypical(here);
  const where = `latitude=${here.lat}&longitude=${here.lon}&timeformat=unixtime`;
  const [sea, air] = await Promise.allSettled([
    loadSea(here),
    getJSON(`https://api.open-meteo.com/v1/forecast?${where}&current=pressure_msl,temperature_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m&hourly=pressure_msl,temperature_2m&past_days=2&forecast_days=1`),
  ]);
  if (here !== place) return;                    // the place changed while this was loading
  const next = { ...data, lat: here.lat, lon: here.lon };
  if (sea.status === 'fulfilled') {
    const { time, sea_level_height_msl: levels } = sea.value.hourly;
    next.turns = findTurns(time, levels);
    next.sea = { start: time[0], levels };
    next.coast = sea.value.coast;
  }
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
const label = p => p.country ? `${p.country} (opens ${p.name})` : [p.name, p.detail].filter(Boolean).join(', ');
const same = (a, b) => a.lat === b.lat && a.lon === b.lon;

function setPlace(p, addToHistory = true) {
  save('recent', [p, ...recentPlaces().filter(r => !same(r, p))].slice(0, 5));
  place = p; data = null; failed = false;
  save('place', p);
  showInAddress(addToHistory);
  draw();
  refresh();
}
const toPlace = f => ({
  id: f.id, name: f.name, detail: [f.admin1, f.country].filter(Boolean).join(', '),
  lat: f.latitude, lon: f.longitude, tz: f.timezone || 'UTC',
});
const getCity = id => getJSON(`https://geocoding-api.open-meteo.com/v1/get?id=${id}`);
const capitalOf = f => f.feature_code?.startsWith('PCL') && CAPITALS[f.country_code];
async function lookUp(id) {
  const f = await getCity(id), capital = capitalOf(f);
  return toPlace(capital ? await getCity(capital[1]) : f);
}
// Countries are offered by name but stand for their capital.
const capitalOption = (country, [name, id]) => ({ country, name, id });
function nicknames(q) {                            // countries the search doesn't know by these names
  const typed = q.toLowerCase();
  return NICKNAMES.filter(([name]) => name.length < 4 ? name.toLowerCase() === typed : typed.length > 2 && name.toLowerCase().startsWith(typed))
    .map(([name, capital]) => capitalOption(name, capital));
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
    const found = [...nicknames(q), ...results.flatMap(f => {
      const capital = capitalOf(f);
      if (!capital) return toPlace(f);
      return results.some(other => other.id === capital[1]) ? [] : capitalOption(f.name, capital);   // Singapore is already there
    })];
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
async function choose(i) {
  let p = options[i];
  if (p.country) {
    const id = ++searchId;
    $('searchNote').textContent = `Opening ${p.name}…`;
    try { p = await lookUp(p.id); } catch {
      if (id === searchId) $('searchNote').textContent = `Couldn’t open ${p.name}. Check your connection and try again.`;
      return;
    }
    if (id !== searchId) return;                   // they typed something else or closed the list
  }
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

/* ---------- City in the address, as ?city=galway-2964180 ---------- */
// The number is the city's id at Open-Meteo; the name is only there for people to read.
function cityCode(p) {
  const name = p.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return same(p, DUBLIN) ? name : p.id ? [name, p.id].filter(Boolean).join('-') : null;
}
async function showInAddress(addToHistory) {
  const here = place;
  document.title = `${here.name}: sun, moon, tide and weather clocks`;
  const write = method => {
    const code = cityCode(here);
    try { history[method]({ place: here }, '', location.pathname + (code ? `?city=${code}` : '')); } catch {}  // refused when opened as a file
  };
  write(addToHistory ? 'pushState' : 'replaceState');
  if (cityCode(here)) return;
  try {                                            // cities saved before links existed have no id yet
    const { results = [] } = await getJSON(`https://geocoding-api.open-meteo.com/v1/search?count=20&name=${encodeURIComponent(here.name)}`);
    here.id = results.find(f => same(toPlace(f), here))?.id;
    if (!here.id || here !== place) return;
    save('place', here);
    write('replaceState');
  } catch {}
}
async function placeFromAddress() {
  const code = new URLSearchParams(location.search).get('city');
  if (!code) return null;
  if (code === cityCode(DUBLIN)) return DUBLIN;
  const id = +code.match(/\d+$/)?.[0];
  if (!id) throw new Error('No city in that link');
  return recentPlaces().find(p => p.id === id) || lookUp(id);
}
addEventListener('popstate', event => {
  closeCity(false);
  if (event.state?.place && !same(event.state.place, place)) setPlace(event.state.place, false);
});

/* ---------- Cards ---------- */
function placeCard() {
  if (!openClock) return;
  const card = $(openClock + 'Card'), dial = $(openClock).querySelector('.case').getBoundingClientRect();
  const w = card.offsetWidth, h = card.offsetHeight, W = document.documentElement.clientWidth, H = innerHeight, gap = 14, edge = 12;
  const x = Math.max(edge, Math.min(W - w - edge, dial.left + (dial.width - w) / 2));
  const y = Math.max(edge, Math.min(H - h - edge, dial.top + (dial.height - h) / 2));
  // Beside the clock if there's room, otherwise below or above, so its own dial stays in view.
  const [left, top] = [[dial.right + gap, y], [dial.left - gap - w, y], [x, dial.bottom + gap], [x, dial.top - gap - h]]
    .find(([l, t]) => l >= edge && l + w <= W - edge && t >= edge && t + h <= H - edge) || [x, y];
  card.style.left = `${left + scrollX}px`;
  card.style.top = `${top + scrollY}px`;
}
function closeCard(returnFocus = false) {
  if (!openClock) return;
  const clock = $(openClock);
  $(openClock + 'Card').hidden = true;
  clock.setAttribute('aria-expanded', false);
  openClock = null;
  if (returnFocus) clock.focus({ preventScroll: true });
}
function toggleCard(id) {
  const again = openClock === id;
  closeCard(again);
  if (again) return;
  openClock = id;
  learnt();
  $(id + 'Card').hidden = false;
  $(id).setAttribute('aria-expanded', true);
  placeCard();
  $(id + 'Card').focus({ preventScroll: true });
}
for (const clock of document.querySelectorAll('.clock')) {
  clock.addEventListener('click', () => toggleCard(clock.id));
  clock.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleCard(clock.id); }
  });
}
document.addEventListener('pointerdown', event => { if (!event.target.closest('.clock, .card')) closeCard(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') closeCard(true); });
addEventListener('resize', placeCard);
tallScreen.addEventListener('change', placeCard);          // after hang() has moved the clocks

function showHint(text) {
  $('hint').textContent = text;
  $('hint').hidden = false;
  setTimeout(() => $('hint').classList.add('gone'), 15000);  // don't linger on a wall display
}
// Until someone has opened a card, each visit starts with a short hint that they can.
function learnt() {
  save('hintDone', true);
  $('hint').classList.add('gone');
}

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

async function start() {
  const tap = matchMedia('(hover: none)').matches ? 'Tap' : 'Click';
  let hint = load('hintDone') ? '' : `${tap} a clock for its readings`;
  $('placeName').textContent = 'Loading…';
  try {
    place = await placeFromAddress() || place;     // a link's city shows without replacing the saved one
  } catch {
    hint = `Couldn’t open the city in that link, so this is ${place.name}`;
  }
  if (hint) showHint(hint);
  useCached();
  showInAddress(false);
  draw();
  refresh();
  setInterval(draw, 30000);
}
start();
