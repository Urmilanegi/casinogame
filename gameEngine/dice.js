// gameEngine/dice.js

// Roll: 0.00 - 99.99
// Under: win if roll < target  (e.g. under 50 → ~50% win, 2x payout)
// Over: win if roll > target

function roll() {
  return parseFloat((Math.random() * 100).toFixed(2));
}

function calculateMultiplier(target, direction) {
  // House edge 1%
  const houseEdge = 0.99;
  if (direction === 'under') {
    const winChance = target / 100;
    return parseFloat((houseEdge / winChance).toFixed(4));
  } else {
    const winChance = (100 - target) / 100;
    return parseFloat((houseEdge / winChance).toFixed(4));
  }
}

function play(target, direction) {
  if (target < 2 || target > 98) return { error: 'Target must be between 2 and 98' };
  if (direction !== 'under' && direction !== 'over') return { error: 'Direction must be under or over' };

  const result = roll();
  const multiplier = calculateMultiplier(target, direction);
  const win = direction === 'under' ? result < target : result > target;

  return {
    result,
    target,
    direction,
    multiplier,
    win,
    winChance: direction === 'under' ? target : 100 - target
  };
}

module.exports = { play, calculateMultiplier };
