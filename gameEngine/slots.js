// gameEngine/slots.js

const SYMBOLS = [
  { icon: '🍒', weight: 30, name: 'cherry' },
  { icon: '🍋', weight: 25, name: 'lemon' },
  { icon: '🍊', weight: 20, name: 'orange' },
  { icon: '🍇', weight: 15, name: 'grapes' },
  { icon: '🔔', weight: 10, name: 'bell' },
  { icon: '⭐', weight: 7,  name: 'star' },
  { icon: '💎', weight: 4,  name: 'diamond' },
  { icon: '7️⃣', weight: 2,  name: 'seven' },
];

const TOTAL_WEIGHT = SYMBOLS.reduce((s, sym) => s + sym.weight, 0);

function randomSymbol() {
  let r = Math.random() * TOTAL_WEIGHT;
  for (const sym of SYMBOLS) {
    r -= sym.weight;
    if (r <= 0) return sym;
  }
  return SYMBOLS[0];
}

// Payout table: multipliers for 3-of-a-kind
const PAYOUTS = {
  cherry:  2,
  lemon:   3,
  orange:  4,
  grapes:  5,
  bell:    10,
  star:    15,
  diamond: 25,
  seven:   100,
};

// 2-of-a-kind payouts (partial wins)
const PARTIAL_PAYOUTS = {
  diamond: 3,
  seven:   5,
  star:    2,
};

function play() {
  const reels = [randomSymbol(), randomSymbol(), randomSymbol()];
  const names = reels.map(r => r.name);

  // Check 3-of-a-kind
  if (names[0] === names[1] && names[1] === names[2]) {
    return {
      reels,
      win: true,
      type: 'three_of_a_kind',
      multiplier: PAYOUTS[names[0]] || 2,
      description: `3× ${reels[0].icon}`
    };
  }

  // Check 2-of-a-kind for premium symbols
  const counts = {};
  names.forEach(n => counts[n] = (counts[n] || 0) + 1);
  for (const [name, count] of Object.entries(counts)) {
    if (count === 2 && PARTIAL_PAYOUTS[name]) {
      return {
        reels,
        win: true,
        type: 'two_of_a_kind',
        multiplier: PARTIAL_PAYOUTS[name],
        description: `2× ${SYMBOLS.find(s => s.name === name).icon}`
      };
    }
  }

  return {
    reels,
    win: false,
    type: 'no_match',
    multiplier: 0,
    description: 'No match'
  };
}

module.exports = { play, SYMBOLS };
