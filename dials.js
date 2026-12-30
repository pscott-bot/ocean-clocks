// Draws the three dials. Every angle is in degrees clockwise from 12 o'clock.
const rad = d => d * Math.PI / 180;
const pt = (a, r) => [r * Math.sin(rad(a)), -r * Math.cos(rad(a))].map(n => +n.toFixed(2));
const range = (from, to, step = 1) =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

// Arc from angle a to b. Clockwise unless b < a.
const arc = (a, b, r) =>
  `M${pt(a, r)} A${r} ${r} 0 ${Math.abs(b - a) > 180 ? 1 : 0} ${b > a ? 1 : 0} ${pt(b, r)}`;

let pathId = 0;
function curvedText(html, a, b, r, attrs) {
  const id = `curve${pathId++}`;
  return `<path id="${id}" d="${arc(a, b, r)}" fill="none"/>
    <text text-anchor="middle" ${attrs}><textPath href="#${id}" startOffset="50%">${html}</textPath></text>`;
}
function arrowHead(a, r, size, dir = 1) {
  const [x, y] = pt(a, r);
  return `<path transform="translate(${x} ${y}) rotate(${dir > 0 ? a : a + 180})"
    d="M${size} 0 L${-size * .7} ${-size * .7} V${size * .7}Z" stroke="none"/>`;
}
const waves = (a, r, rows) => {
  const [x, y] = pt(a, r);
  return `<g transform="translate(${x} ${y})" fill="none" stroke="#cfd8d2" stroke-width="1.1" opacity=".75">${
    range(0, rows - 1).map(i => `<path d="M-10 ${i * 4.5 - rows * 2} q2.5 -3 5 0 t5 0 t5 0 t5 0"/>`).join('')}</g>`;
};

// Moon icon for an elongation of 0 (new) to 360 degrees.
function moonIcon(elong, R) {
  if (elong % 360 === 0) return `<circle r="${R}" fill="none" stroke="#f2f3ee" stroke-width="1.8"/>`;
  const waning = elong > 180, e = waning ? 360 - elong : elong;
  const rx = Math.abs(Math.cos(rad(e))) * R;
  return `<path ${waning ? 'transform="scale(-1 1)"' : ''} fill="#f2f3ee"
    d="M0 ${-R} A${R} ${R} 0 0 1 0 ${R} A${rx.toFixed(2)} ${R} 0 0 ${e < 90 ? 0 : 1} 0 ${-R}Z"/>`;
}

// Wooden case, dial face, then glass over everything passed as `inner`.
function clock({ id, R, r, face, inner, base = '' }) {
  const grain = range(0, 8).map(i => {
    const g = r + 9 + (R - r - 10) * i / 8;
    return `<circle r="${g}" fill="none" stroke="${i % 3 ? '#8f5d2c' : '#f6d3a0'}" stroke-width="${i % 2 ? .8 : 1.4}" opacity="${i % 3 ? .22 : .35}"/>`;
  }).join('');
  return `<g id="${id}" class="clock" role="button" tabindex="0" aria-haspopup="dialog" aria-expanded="false" aria-label="${id[0].toUpperCase() + id.slice(1)} clock">
    <circle class="halo" r="${R + 7}"/>
    <circle pointer-events="none" r="${R}" cx="16" cy="22" fill="#4b4038" opacity=".42" filter="url(#soft)"/>
    <circle class="case" r="${R}" fill="url(#oak)"/>${grain}
    ${base}
    <circle r="${R - .8}" fill="none" stroke="#7d5128" stroke-opacity=".45" stroke-width="1.6"/>
    <circle r="${r + 8}" fill="url(#wallInside)"/>
    <circle r="${r}" fill="url(#${face})"/>
    ${inner}
    <circle r="${r}" fill="url(#edge)"/>
    <circle r="${r}" fill="url(#glass)"/>
  </g>`;
}

const defs = `<defs>
  <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="17"/></filter>
  <filter id="handShadow" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="4" dy="6" stdDeviation="3" flood-color="#000" flood-opacity=".35"/></filter>
  <linearGradient id="oak" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#e2b172"/><stop offset=".35" stop-color="#d09a5b"/><stop offset=".7" stop-color="#c58d50"/><stop offset="1" stop-color="#dcae72"/></linearGradient>
  <linearGradient id="wallInside" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#8f8a82"/><stop offset=".5" stop-color="#c9c2b6"/><stop offset="1" stop-color="#f1e9dc"/></linearGradient>
  <radialGradient id="green" cx=".4" cy=".3" r=".85"><stop stop-color="#24403b"/><stop offset="1" stop-color="#172b28"/></radialGradient>
  <radialGradient id="navy" cx=".55" cy=".2" r=".95"><stop stop-color="#3d557e"/><stop offset=".5" stop-color="#2a3e62"/><stop offset="1" stop-color="#1c2943"/></radialGradient>
  <radialGradient id="white" cx=".5" cy=".4" r=".75"><stop stop-color="#faf6f4"/><stop offset="1" stop-color="#eee5e0"/></radialGradient>
  <radialGradient id="ochre" cx=".45" cy=".3" r=".85"><stop stop-color="#dba544"/><stop offset="1" stop-color="#bd8428"/></radialGradient>
  <radialGradient id="sky" cx=".45" cy=".3" r=".85"><stop stop-color="#c6dade"/><stop offset="1" stop-color="#9dbac3"/></radialGradient>
  <radialGradient id="rust" cx=".45" cy=".3" r=".85"><stop stop-color="#b5644a"/><stop offset="1" stop-color="#87402f"/></radialGradient>
  <linearGradient id="sea" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="380"><stop stop-color="#2f7d92"/><stop offset="1" stop-color="#153f5f"/></linearGradient>
  <clipPath id="tideFace"><circle r="302"/></clipPath>
  <radialGradient id="edge"><stop offset=".9" stop-opacity="0"/><stop offset="1" stop-opacity=".2"/></radialGradient>
  <linearGradient id="glass" x1=".1" y1="0" x2=".8" y2="1"><stop stop-color="#fff" stop-opacity=".13"/><stop offset=".38" stop-color="#fff" stop-opacity=".05"/><stop offset=".385" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <linearGradient id="bolt" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#8d6530"/><stop offset=".4" stop-color="#d3a45c"/><stop offset="1" stop-color="#b98743"/></linearGradient>
</defs>`;

/* Moon: full at the top, waning down the right, new at the bottom, waxing up the left.
   Icons are nudged 12 degrees towards the quarters so crescents and gibbous moons read clearly. */
const moonDial = `
  <g fill="#f2f3ee" text-anchor="middle" font-size="21" letter-spacing=".6">
    <text y="-188" font-weight="700">FULL</text><text y="-163" font-weight="400">MOON</text>
  </g>
  ${range(0, 330, 30).filter(e => e !== 180).map(e =>
    `<g transform="translate(${pt(180 + e, 196)})">${moonIcon(e + 12 * Math.sign(Math.sin(rad(2 * e)).toFixed(6)), 15)}</g>`).join('')}
  ${waves(19, 158, 3)}${waves(82, 166, 1)}${waves(199, 158, 3)}${waves(262, 166, 1)}
  <g fill="none" stroke="#dfe5df" stroke-width="1.3">
    <path d="${arc(35, 63, 98)}"/><path d="${arc(117, 148, 98)}"/>
    <path d="${arc(213, 243, 98)}"/><path d="${arc(297, 328, 98)}"/>
  </g>
  <g fill="#dfe5df">${arrowHead(149, 98, 5)}${arrowHead(329, 98, 5)}
    ${curvedText('WANING MOON', 50, 130, 95, 'font-size="9" font-weight="600" letter-spacing=".5"')}
    ${curvedText('WAXING MOON', 230, 310, 95, 'font-size="9" font-weight="600" letter-spacing=".5"')}
  </g>
  <g filter="url(#handShadow)"><g class="hand" id="moonHand">
    <rect x="-17" y="-34" width="34" height="62" rx="17" fill="#1b322e"/>
    <rect x="-6" y="-174" width="12" height="146" rx="6" fill="#f4f3ee"/>
    <g transform="translate(0 13) rotate(-90)">${moonIcon(50, 8)}</g>
  </g></g>`;

/* Tide: each hour is 1/6.21 of a half turn, counted back from the next high or low. */
const HOUR = 180 / 6.2103;
const tideNumbers = range(1, 5).flatMap(h => [360 - h * HOUR, 180 - h * HOUR].map(a => {
  const [dx, dy] = pt(a, 252), [tx, ty] = pt(a, 226);
  return `<circle cx="${dx}" cy="${dy}" r="2.8"/><text x="${tx}" y="${ty + 7}" text-anchor="middle">${h}</text>`;
})).join('');
const kayak = `
  <g fill="none" stroke="#a9b7d0" stroke-width="1" opacity=".38">
    <path d="M22 -72 C44 -40 30 -20 58 4 S62 60 96 96"/><path d="M34 -74 C66 -48 52 -16 78 8 S88 70 124 108"/>
    <path d="M46 -80 C90 -66 76 -26 104 -6"/><path d="M14 -66 C28 -36 42 -8 40 18"/><path d="M60 24 C76 58 80 100 112 146"/>
  </g>
  <g transform="translate(4 -120) rotate(-31)">
    <path d="M0 -54 C13 -50 17 -28 16 0 C16 26 13 44 8 50 Q0 55 -8 50 C-13 44 -16 26 -16 0 C-17 -28 -13 -50 0 -54Z" fill="#eda78c"/>
    <path d="M0 -47 C8 -44 11 -28 10 -14 Q0 -4 -10 -14 C-11 -28 -8 -44 0 -47Z" fill="#f8d9c8"/>
    <path d="M-7 4 V43 M0 6 V46 M7 4 V43" stroke="#c97661" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M-29 -34 L29 -12" stroke="#f8d9c8" stroke-width="2" stroke-linecap="round"/>
    <ellipse cx="-31" cy="-35" rx="8" ry="3.4" transform="rotate(21 -31 -35)" fill="#eda78c"/>
    <ellipse cx="31" cy="-11" rx="8" ry="3.4" transform="rotate(21 31 -11)" fill="#eda78c"/>
    <path d="M-9 -16 Q-11 -26 0 -27 Q11 -26 9 -14 Q0 -8 -9 -16Z" fill="#22324f"/><circle cy="-22" r="5.6" fill="#7a4436"/>
  </g>`;
// The face fills with water: its surface sits between today's lowest and highest marks.
const TIDE_MARK = 165;
const tideWater = `
  <g clip-path="url(#tideFace)"><g id="water">
    <path d="M-400 0 ${'q20 -9 40 0 t40 0 '.repeat(10)}V700 H-400Z" fill="url(#sea)"/>
    <path d="M-400 0 ${'q20 -9 40 0 t40 0 '.repeat(10)}" fill="none" stroke="#d9eef0" stroke-opacity=".7" stroke-width="1.8"/>
  </g></g>
  <g id="tideRange" fill="#e8e4df" font-size="14" font-weight="500" text-anchor="middle">
    <path d="M-250 ${-TIDE_MARK} H250 M-250 ${TIDE_MARK} H250" stroke="#e8e4df" stroke-opacity=".55" stroke-width="1.2" stroke-dasharray="2 6" stroke-linecap="round"/>
    <text x="-178" y="${-TIDE_MARK - 7}" letter-spacing="1.2">MAX</text><text id="tideMax" x="180" y="${-TIDE_MARK - 7}"></text>
    <text x="-184" y="${TIDE_MARK + 19}" letter-spacing="1.2">MIN</text><text id="tideMin" x="176" y="${TIDE_MARK + 19}"></text>
  </g>`;
const tideDial = `
  ${tideWater}
  ${kayak}
  <g id="tidePlace" text-anchor="middle" fill="#fff" stroke="#1d3a59" stroke-opacity=".6" stroke-width="4" stroke-linejoin="round" paint-order="stroke">
    <text y="48" font-size="11" font-weight="500" letter-spacing="1.4">NEAREST COAST</text>
    <text id="tidePlaceName" y="72" font-weight="600"></text>
  </g>
  <g fill="#e8e4df">
    ${curvedText('<tspan font-weight="700">HIGH</tspan> TIDE', -40, 40, 256, 'font-size="25" letter-spacing="2.4"')}
    ${curvedText('<tspan font-weight="700">LOW</tspan> TIDE', 220, 140, 268, 'font-size="25" letter-spacing="2.4"')}
    <g font-size="20">${tideNumbers}</g>
    ${curvedText('HOURS UNTIL HIGH WATER', 220, 340, 134, 'font-size="12.5" font-weight="500" letter-spacing="1.5"')}
    ${curvedText('HOURS UNTIL LOW WATER', 40, 160, 134, 'font-size="12.5" font-weight="500" letter-spacing="1.5"')}
    ${arrowHead(343, 138, 5)}${arrowHead(163, 138, 5)}
  </g>
  <g fill="none" stroke="#e8e4df" stroke-width="1.3"><path d="${arc(330, 342, 138)}"/><path d="${arc(150, 162, 138)}"/></g>
  <g filter="url(#handShadow)"><g class="hand unknown" id="tideHand">
    <rect x="-6" y="-184" width="12" height="190" rx="6" fill="#f0e3cf"/>
  </g>
    <circle r="14" fill="#c9ab7c"/><circle r="9.5" fill="#efdcbc"/><circle r="9.5" fill="none" stroke="#a98752" stroke-width="1"/>
  </g>`;

/* Barometer: 1012 hPa is straight up, and 10 hPa is 26.4 degrees. */
const pressureAngle = hPa => (Math.min(1056, Math.max(964, hPa)) - 1012) * 2.64;
const INK = '#3b3433';
const cloud = 'M-17 11 H15 A8 8 0 0 0 17 -4 A10 10 0 0 0 3 -11 A12 12 0 0 0 -13 -4 A7.6 7.6 0 0 0 -17 11Z';
const pressureDial = `
  <g fill="${INK}" font-size="12.5" text-anchor="middle">
    ${range(970, 1050, 10).map(p => `<g transform="rotate(${pressureAngle(p)})"><text y="-108">${p}</text></g>`).join('')}
    ${range(965, 1055, 5).map(p => { const [x, y] = pt(pressureAngle(p), 133); return `<circle cx="${x}" cy="${y}" r="${p % 10 ? .8 : 1.4}"/>`; }).join('')}
    <g transform="translate(${pt(138, 112)}) rotate(-42)"><text>hPa</text></g>
    ${curvedText('IMPROVEMENT', 35, 98, 182, 'font-size="14.5" letter-spacing="1.3"')}
    ${curvedText('DETERIORATION', 262, 325, 182, 'font-size="14.5" letter-spacing="1.3"')}
    ${arrowHead(105, 187, 5)}${arrowHead(255, 187, 5, -1)}
  </g>
  <g fill="none" stroke="${INK}" stroke-width="1.3">
    <path d="${arc(10, 39, 187)}"/><path d="${arc(321, 350, 187)}"/><path d="${arc(94, 104, 187)}"/><path d="${arc(256, 266, 187)}"/>
    <g stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">
      <path d="${cloud}" transform="translate(0 -187)"/>
      <g transform="translate(${pt(243, 187)})"><path d="${cloud}" transform="translate(0 -5)"/>
        <path d="M-9 10 l-5 8 h6 l-4 9 M2 11 h13 M0 16 h9 M4 21 h10"/></g>
      <g transform="translate(${pt(117, 187)})"><circle r="11"/>${range(0, 345, 15).map(a =>
        `<path d="M${pt(a, 16)} L${pt(a, a % 30 ? 19 : 22)}"/>`).join('')}</g>
    </g>
  </g>
  <g filter="url(#handShadow)">
    <g class="hand unknown" id="earlierHand"><path d="M-1.4 14 L-.7 -138 H.7 L1.4 14Z" fill="#2c2523"/></g>
    <g class="hand unknown" id="pressureHand"><g transform="rotate(90)">
      <path d="M-124 0 L-18 0 L-42 -17 L114 14 L14 14 L38 33Z" fill="url(#bolt)" stroke="#4a3216" stroke-width="1.6" stroke-linejoin="round"/>
    </g></g>
  </g>`;

const navyBase = `<path d="${arc(122, 238, (271 + 253) / 2)}" fill="none" stroke="#20253a" stroke-width="18"/>`;

/* Sun: a 24-hour dial with midday at the top. script.js shades the day and puts the sun symbol at its highest point. */
const dayAngle = seconds => seconds / 240 + 180;
const SUN_INK = '#3d2a12';
const sunDial = `
  <circle r="172" fill="#2c2944"/>
  <path id="duskOuter" fill="#5a4560"/><path id="duskInner" fill="#a8604f"/><path id="daylight" fill="#efbd55"/>
  <circle r="172" fill="none" stroke="${SUN_INK}" stroke-opacity=".5" stroke-width="1.2"/>
  <g id="dayMark" transform="translate(0 -128)" fill="none" stroke="${SUN_INK}" stroke-width="1.8" stroke-linecap="round">
    <circle r="9"/>${range(0, 330, 30).map(a => `<path d="M${pt(a, 14)} L${pt(a, 18)}"/>`).join('')}</g>
  <g id="nightMark" transform="translate(0 128)"><circle r="14" fill="#f2f3ee" fill-opacity=".07" stroke="#f2f3ee" stroke-opacity=".4"/><g id="nightMoon"></g></g>
  <g fill="${SUN_INK}">
    ${range(0, 23).map(h => { const [x, y] = pt(dayAngle(h * 3600), 183); return `<circle cx="${x}" cy="${y}" r="${h % 2 ? 1.3 : 2.4}"/>`; }).join('')}
    ${range(2, 22, 2).filter(h => h !== 12).map(h => { const [x, y] = pt(dayAngle(h * 3600), 209); return `<text x="${x}" y="${y + 6.5}" text-anchor="middle" font-size="18">${h}</text>`; }).join('')}
    ${curvedText('<tspan font-weight="700">MID</tspan>DAY', -40, 40, 203, 'font-size="21" letter-spacing="2"')}
    ${curvedText('<tspan font-weight="700">MID</tspan>NIGHT', 220, 140, 217, 'font-size="21" letter-spacing="2"')}
  </g>
  <g filter="url(#handShadow)"><g class="hand" id="sunHand">
    <rect x="-5" y="-150" width="10" height="172" rx="5" fill="#fbf3e2"/>
    <circle cy="-150" r="14" fill="#fbf3e2"/><circle cy="-150" r="8.5" fill="#d98a1f"/>
  </g><circle r="12" fill="#8d6530"/><circle r="8" fill="#efdcbc"/></g>`;

/* Wind: the vane points to where the wind comes from; the thin needle shows the Beaufort force. */
const forceAngle = force => Math.min(12, force) * 22.5 - 135;
const WIND_INK = '#22344a';
const windDial = `
  <g fill="${WIND_INK}" text-anchor="middle">
    ${['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].map((name, i) => {
      const [x, y] = pt(i * 45, i % 2 ? 196 : 198), size = i % 2 ? 17 : 29;
      return `<text x="${x}" y="${y + size * .36}" font-size="${size}" font-weight="${i % 2 ? 400 : 700}">${name}</text>`;
    }).join('')}
    ${range(0, 350, 10).map(a => { const [x, y] = pt(a, 226); return `<circle cx="${x}" cy="${y}" r="${a % 30 ? 1.2 : 2.4}"/>`; }).join('')}
    ${curvedText('WIND FROM', -50, 50, 158, 'font-size="13" font-weight="500" letter-spacing="1.8"')}
    ${range(0, 12).map(f => { const [x, y] = pt(forceAngle(f), 97); return `<text x="${x}" y="${y + 5}" font-size="14">${f}</text>`; }).join('')}
    <text y="101" font-size="12" font-weight="500" letter-spacing="1.6">FORCE</text>
  </g>
  <path d="${arc(-135, 135, 118)}" fill="none" stroke="${WIND_INK}" stroke-width="1.2"/>
  <g fill="none" stroke="${WIND_INK}" stroke-width="1.6" stroke-linecap="round" transform="translate(0 143)">
    <path d="M-26 -5 H10 a6 6 0 1 0 -6 -6 M-18 2 H22 a6 6 0 1 1 -6 6 M-26 9 H2"/></g>
  <g filter="url(#handShadow)">
    <g class="hand unknown" id="forceHand"><path d="M-1.6 22 L-.8 -84 H.8 L1.6 22Z" fill="#1c2636"/></g>
    <g class="hand unknown" id="windHand">
      <path d="M0 -178 L15 -140 L4 -146 V96 L17 112 V146 L0 130 L-17 146 V112 L-4 96 V-146 L-15 -140Z" fill="#c08c49" stroke="#4a3216" stroke-width="1.5" stroke-linejoin="round"/></g>
    <circle r="12" fill="#8d6530"/><circle r="8" fill="#efdcbc"/>
  </g>`;

/* Temperature: 10 °C is straight up and each degree is 4.5 degrees round. The thin hand is this time yesterday,
   and the pale band is the usual low to high for the time of year. */
const tempAngle = celsius => (Math.min(42, Math.max(-22, celsius)) - 10) * 4.5;
const CREAM = '#f8eadc';
const tempDial = `
  <circle id="typical" r="217" fill="none" stroke="#f3c58a" stroke-width="17" pathLength="360"/>
  <g fill="${CREAM}">
    ${range(-20, 40, 2).map(t => { const [x, y] = pt(tempAngle(t), 217); return `<circle cx="${x}" cy="${y}" r="${t % 10 ? 1.3 : 2.8}"/>`; }).join('')}
    ${range(-20, 40, 10).map(t => { const [x, y] = pt(tempAngle(t), 188); return `<text x="${x}" y="${y + 8}" text-anchor="middle" font-size="22">${t < 0 ? '−' + -t : t}</text>`; }).join('')}
    ${curvedText('COLDER', 270, 330, 138, 'font-size="12.5" font-weight="500" letter-spacing="1.6"')}
    ${curvedText('WARMER', 30, 90, 138, 'font-size="12.5" font-weight="500" letter-spacing="1.6"')}
    ${arrowHead(254, 142, 5, -1)}${arrowHead(106, 142, 5)}
    <text y="140" text-anchor="middle" font-size="25" letter-spacing="1"><tspan font-weight="700">°C</tspan></text>
  </g>
  <g fill="none" stroke="${CREAM}" stroke-width="1.3" stroke-linecap="round">
    <path d="${arc(255, 276, 142)}"/><path d="${arc(84, 105, 142)}"/>
    <g transform="translate(${pt(200, 184)})" stroke-width="1.8">${range(0, 300, 60).map(a =>
      `<path transform="rotate(${a})" d="M0 0 V-17 M-4.5 -15 L0 -10.5 L4.5 -15"/>`).join('')}</g>
    <g transform="translate(${pt(160, 184)})" stroke-width="1.8"><circle r="8.5"/>${range(0, 330, 30).map(a =>
      `<path d="M${pt(a, 13)} L${pt(a, 17)}"/>`).join('')}</g>
  </g>
  <g filter="url(#handShadow)">
    <g class="hand unknown" id="tempEarlierHand"><path d="M-1.6 24 L-.9 -160 H.9 L1.6 24Z" fill="${CREAM}"/></g>
    <g class="hand unknown" id="tempHand">
      <rect x="-7.5" y="-166" width="15" height="170" rx="7.5" fill="${CREAM}"/><circle r="21" fill="${CREAM}"/>
      <rect x="-2.5" y="-150" width="5" height="150" rx="2.5" fill="#c0392b"/><circle r="13.5" fill="#c0392b"/></g>
  </g>`;

document.getElementById('wall').innerHTML = defs +
  clock({ id: 'moon', R: 285, r: 250, face: 'green', inner: moonDial }) +
  clock({ id: 'tide', R: 332, r: 302, face: 'navy', inner: tideDial }) +
  clock({ id: 'pressure', R: 271, r: 245, face: 'white', inner: pressureDial, base: navyBase }) +
  clock({ id: 'sun', R: 275, r: 243, face: 'ochre', inner: sunDial }) +
  clock({ id: 'wind', R: 262, r: 236, face: 'sky', inner: windDial }) +
  clock({ id: 'temperature', R: 262, r: 236, face: 'rust', inner: tempDial });

/* Where each clock hangs. Keep the wide and tall viewBox sizes in step with .stage in styles.css. */
const walls = {
  wide: { view: '210 150 2025 1310', moon: [570, 497], tide: [1230, 520], sun: [1885, 490], pressure: [640, 1097], temperature: [1230, 1152], wind: [1815, 1085] },
  tall: { view: '255 167 1453 2143', moon: [600, 512], tide: [1316, 790], pressure: [671, 1122], sun: [1330, 1430], wind: [690, 1702], temperature: [1290, 1995] },
};
const tallScreen = matchMedia('(max-aspect-ratio: 1/1)');
function hang() {
  const { view, ...spots } = walls[tallScreen.matches ? 'tall' : 'wide'];
  document.getElementById('wall').setAttribute('viewBox', view);
  for (const [id, [x, y]] of Object.entries(spots)) document.getElementById(id).setAttribute('transform', `translate(${x} ${y})`);
}
tallScreen.addEventListener('change', hang);
hang();
