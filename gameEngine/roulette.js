// gameEngine/roulette.js

const RED_NUMBERS = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);

function spin() {
  return Math.floor(Math.random() * 37); // 0-36
}

function evaluate(number, betType, betValue) {
  const isRed = RED_NUMBERS.has(number);
  const isBlack = number !== 0 && !isRed;
  const isEven = number !== 0 && number % 2 === 0;
  const isOdd = number !== 0 && number % 2 !== 0;

  switch (betType) {
    case 'number':
      if (parseInt(betValue) === number) return { win: true, multiplier: 36 };
      break;
    case 'red':
      if (isRed) return { win: true, multiplier: 2 };
      break;
    case 'black':
      if (isBlack) return { win: true, multiplier: 2 };
      break;
    case 'even':
      if (isEven) return { win: true, multiplier: 2 };
      break;
    case 'odd':
      if (isOdd) return { win: true, multiplier: 2 };
      break;
    case 'low': // 1-18
      if (number >= 1 && number <= 18) return { win: true, multiplier: 2 };
      break;
    case 'high': // 19-36
      if (number >= 19 && number <= 36) return { win: true, multiplier: 2 };
      break;
    case 'dozen1': // 1-12
      if (number >= 1 && number <= 12) return { win: true, multiplier: 3 };
      break;
    case 'dozen2': // 13-24
      if (number >= 13 && number <= 24) return { win: true, multiplier: 3 };
      break;
    case 'dozen3': // 25-36
      if (number >= 25 && number <= 36) return { win: true, multiplier: 3 };
      break;
  }
  return { win: false, multiplier: 0 };
}

function play(betType, betValue) {
  const number = spin();
  const color = number === 0 ? 'green' : RED_NUMBERS.has(number) ? 'red' : 'black';
  const result = evaluate(number, betType, betValue);
  return { number, color, ...result };
}

module.exports = { play, RED_NUMBERS };
