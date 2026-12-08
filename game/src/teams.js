// GOLDEN BOOT DERBY — clubs, players, tactics and commentary.
// Every name, crest and kit here is invented for this game.

export const CLUBS = [
  {
    id: 'fox', name: 'Ember Foxes', short: 'FOX', city: 'Ashford',
    primary: '#e8541e', secondary: '#fff3e2', shorts: '#23232e', pattern: 'sash',
    crest: 'fox', motto: 'Strike while it glows',
    pace: 88, shoot: 84, pass: 76, defend: 72,
    players: ['R. Vane', 'T. Okafor', 'M. Lindqvist', 'J. Park', 'D. Mercer', 'S. Adeyemi', 'K. Brennan'],
    skins: ['#f2c79b', '#7a4a2b', '#f6d7b8', '#e8b98d', '#c98a5e', '#5d3a22', '#f2c79b'],
    hairs: ['#2b1c10', '#101010', '#c9a24b', '#101010', '#4a2c14', '#101010', '#7a4a1e'],
  },
  {
    id: 'npa', name: 'North Pier Athletic', short: 'NPA', city: 'North Pier',
    primary: '#155e9c', secondary: '#eaf6ff', shorts: '#0d2f4d', pattern: 'stripes',
    crest: 'anchor', motto: 'Hold fast, sail home',
    pace: 74, shoot: 76, pass: 88, defend: 82,
    players: ['H. Whitlock', 'P. Nilsen', 'A. Ferreira', 'C. Doyle', 'L. Marchand', 'B. Osei', 'F. Hartley'],
    skins: ['#f6d7b8', '#f2c79b', '#c98a5e', '#f2c79b', '#e8b98d', '#5d3a22', '#f6d7b8'],
    hairs: ['#4a2c14', '#c9a24b', '#101010', '#7a4a1e', '#2b1c10', '#101010', '#2b1c10'],
  },
  {
    id: 'ver', name: 'Verdant Rovers', short: 'VER', city: 'Mossley',
    primary: '#1d8a4e', secondary: '#f4ffe9', shorts: '#ffffff', pattern: 'hoops',
    crest: 'leaf', motto: 'Grow every season',
    pace: 80, shoot: 74, pass: 84, defend: 78,
    players: ['E. Sorensen', 'W. Adebayo', 'N. Kovac', 'I. Brennan', 'O. Tan', 'G. Moretti', 'Y. Haddad'],
    skins: ['#f6d7b8', '#5d3a22', '#f2c79b', '#f2c79b', '#e8b98d', '#c98a5e', '#c98a5e'],
    hairs: ['#c9a24b', '#101010', '#2b1c10', '#7a4a1e', '#101010', '#101010', '#101010'],
  },
  {
    id: 'roy', name: 'Royal Comets', short: 'ROY', city: 'Kingsmere',
    primary: '#5b2ea6', secondary: '#ffd94d', shorts: '#2a1650', pattern: 'plain',
    crest: 'crown', motto: 'Fall fast, shine brighter',
    pace: 84, shoot: 90, pass: 80, defend: 70,
    players: ['V. Castellan', 'D. Mensah', 'R. Almeida', 'T. Vogel', 'H. Tanaka', 'J. O\'Connell', 'M. Diallo'],
    skins: ['#e8b98d', '#5d3a22', '#c98a5e', '#f6d7b8', '#e8b98d', '#f2c79b', '#7a4a2b'],
    hairs: ['#101010', '#101010', '#2b1c10', '#c9a24b', '#101010', '#7a4a1e', '#101010'],
  },
  {
    id: 'har', name: 'Harbor Lanterns', short: 'HAR', city: 'Lantern Bay',
    primary: '#e8a812', secondary: '#20303c', shorts: '#20303c', pattern: 'stripes',
    crest: 'lantern', motto: 'Light the way home',
    pace: 78, shoot: 80, pass: 78, defend: 80,
    players: ['S. Nakamura', 'L. Byrne', 'K. Boateng', 'A. Lindholm', 'P. Reyes', 'C. Mwangi', 'D. Fraser'],
    skins: ['#e8b98d', '#f2c79b', '#5d3a22', '#f6d7b8', '#c98a5e', '#7a4a2b', '#f2c79b'],
    hairs: ['#101010', '#7a4a1e', '#101010', '#c9a24b', '#101010', '#101010', '#4a2c14'],
  },
  {
    id: 'iro', name: 'Iron Wolves', short: 'IRO', city: 'Forge Town',
    primary: '#3a4149', secondary: '#d7dde5', shorts: '#14181d', pattern: 'sash',
    crest: 'wolf', motto: 'The pack does not blink',
    pace: 76, shoot: 78, pass: 72, defend: 90,
    players: ['B. Kessler', 'M. Petrov', 'J. Agyeman', 'R. Novak', 'T. Bergstrom', 'E. Onyema', 'H. Falk'],
    skins: ['#f2c79b', '#f6d7b8', '#7a4a2b', '#f2c79b', '#f6d7b8', '#5d3a22', '#f2c79b'],
    hairs: ['#2b1c10', '#4a2c14', '#101010', '#2b1c10', '#c9a24b', '#101010', '#101010'],
  },
];

// 7-a-side shape: goalkeeper, two defenders, two midfielders, two forwards.
// home is [distance from own goal 0..1, across the pitch 0..1].
export const FORMATION = [
  { role: 'GK', number: 1, home: [0.045, 0.50] },
  { role: 'DF', number: 4, home: [0.20, 0.30] },
  { role: 'DF', number: 5, home: [0.20, 0.70] },
  { role: 'MF', number: 8, home: [0.42, 0.26] },
  { role: 'MF', number: 10, home: [0.46, 0.62] },
  { role: 'FW', number: 9, home: [0.68, 0.38] },
  { role: 'FW', number: 11, home: [0.70, 0.68] },
];

export const TACTICS = [
  { id: 'balanced', name: 'Balanced', blurb: 'Even shape, patient build-up', press: 0.55, line: 0.0, width: 1.0, tempo: 1.0 },
  { id: 'press', name: 'High Press', blurb: 'Hunt in packs, win it high', press: 1.0, line: 0.10, width: 0.9, tempo: 1.12 },
  { id: 'counter', name: 'Counter-Attack', blurb: 'Sit in, then break at pace', press: 0.35, line: -0.08, width: 0.85, tempo: 1.25 },
  { id: 'bus', name: 'Park the Bus', blurb: 'Two walls and a prayer', press: 0.2, line: -0.14, width: 0.7, tempo: 0.85 },
];

export const DIFFICULTIES = [
  { id: 'rookie', name: 'Rookie', aiSpeed: 0.82, aiReact: 0.55, aiShoot: 0.7, keeper: 0.65 },
  { id: 'pro', name: 'Pro', aiSpeed: 0.96, aiReact: 0.85, aiShoot: 0.9, keeper: 0.85 },
  { id: 'legend', name: 'Legend', aiSpeed: 1.08, aiReact: 1.15, aiShoot: 1.08, keeper: 1.05 },
];

export const LENGTHS = [
  { id: 'short', name: '1 min', seconds: 60 },
  { id: 'classic', name: '2 min', seconds: 120 },
  { id: 'full', name: '4 min', seconds: 240 },
];

export const MODES = [
  { id: 'quick', name: 'Quick Match', blurb: 'One derby, winner takes the night' },
  { id: 'cup', name: 'Cup Run', blurb: 'Quarter, semi, final — draws go to penalties' },
  { id: 'pens', name: 'Penalty Shootout', blurb: 'Five each from twelve yards' },
];

export const WEATHERS = [
  { id: 'clear', name: 'Clear night', ballFriction: 0.55, playerGrip: 1.0 },
  { id: 'rain', name: 'Derby rain', ballFriction: 0.32, playerGrip: 0.92 },
  { id: 'breeze', name: 'Sea breeze', ballFriction: 0.5, playerGrip: 1.0 },
];

export const COMMENTARY = {
  kickoff: [
    'And we are under way under the floodlights!',
    'The derby roar rolls around the ground as we kick off.',
    'Two teams, one golden boot, ninety minutes to settle it.',
  ],
  pass: [
    'Neat triangles in midfield.',
    'They are moving it with real purpose now.',
    'One touch, two touch — the crowd likes this.',
  ],
  shot: [
    'He lets fly!',
    'Struck with venom toward goal!',
    'That was hit like it owed him money!',
  ],
  save: [
    'What a save! The keeper read it all the way!',
    'Strong wrists from the goalkeeper!',
    'Denied! Fingertips round the post!',
  ],
  miss: [
    'Wide! He will want that one back.',
    'Over the bar — the away end exhales.',
    'Dragged past the far post.',
  ],
  tackle: [
    'Crunching challenge, and the ball is won cleanly!',
    'Read it, stepped in, derby football at its best.',
    'The crowd rises for that tackle!',
  ],
  foul: [
    'The referee has seen enough — free kick.',
    'Late, clumsy, and the whistle goes.',
    'That one crossed the line. Free kick.',
  ],
  corner: [
    'Corner ball — the big men come up from the back.',
    'Deflected behind. Corner, and the noise rises.',
  ],
  goal: [
    'GOAL! The net bulges and the derby erupts!',
    'INTO THE TOP BIN! Absolute scenes!',
    'He has buried it! Limbs everywhere!',
  ],
  halftime: [
    'Half-time, and both managers earn their money now.',
    'Breathless stuff. Forty-five more to come.',
  ],
  fulltime: [
    'Full-time! The floodlights have their verdict.',
    'The whistle goes on a proper derby.',
  ],
};

export const AD_BOARDS = [
  'GOLDEN BOOT', 'DERBY DAY', 'NO RETREAT', 'TOP BIN TEA',
  'FLOODLIGHT FM', 'PIER & SONS', 'EMBER COLA', 'NINETY MINUTES',
];

export function pick(list, rng) {
  return list[Math.floor(rng() * list.length) % list.length];
}
