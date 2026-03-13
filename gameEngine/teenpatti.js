// gameEngine/teenpatti.js

const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
const RANK_VAL = Object.fromEntries(RANKS.map((r, i) => [r, i + 2]));

function createDeck() {
  const deck = [];
  for (const suit of SUITS)
    for (const rank of RANKS)
      deck.push({ suit, rank, value: RANK_VAL[rank] });
  return deck;
}

function shuffle(deck) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function deal(deck, n = 3) {
  return deck.splice(0, n);
}

// Hand rankings (higher = better)
// 6=Trail(3ofKind) 5=PureSeq 4=Seq 3=Flush 2=Pair 1=HighCard
function handRank(cards) {
  const vals = cards.map(c => c.value).sort((a, b) => b - a);
  const suits = cards.map(c => c.suit);
  const isFlush = suits.every(s => s === suits[0]);

  const isSeq = (() => {
    const sorted = [...vals].sort((a,b) => a-b);
    // Normal sequence
    if (sorted[2] - sorted[1] === 1 && sorted[1] - sorted[0] === 1) return true;
    // A-2-3 wrap
    if (sorted[0] === 2 && sorted[1] === 3 && sorted[2] === 14) return true;
    return false;
  })();

  const counts = {};
  vals.forEach(v => counts[v] = (counts[v] || 0) + 1);
  const freq = Object.values(counts).sort((a,b) => b-a);

  if (freq[0] === 3) return { rank: 6, vals }; // Trail
  if (isFlush && isSeq) return { rank: 5, vals }; // Pure Sequence
  if (isSeq) return { rank: 4, vals }; // Sequence
  if (isFlush) return { rank: 3, vals }; // Flush
  if (freq[0] === 2) return { rank: 2, vals }; // Pair
  return { rank: 1, vals }; // High Card
}

function compareHands(a, b) {
  const ra = handRank(a), rb = handRank(b);
  if (ra.rank !== rb.rank) return ra.rank > rb.rank ? 'player' : 'dealer';
  // Same rank — compare high cards
  for (let i = 0; i < ra.vals.length; i++) {
    if (ra.vals[i] !== rb.vals[i]) return ra.vals[i] > rb.vals[i] ? 'player' : 'dealer';
  }
  return 'tie';
}

function rankName(r) {
  return ['','High Card','Pair','Flush','Sequence','Pure Sequence','Trail'][r];
}

function play() {
  const deck = shuffle(createDeck());
  const playerHand = deal(deck);
  const dealerHand = deal(deck);
  const winner = compareHands(playerHand, dealerHand);
  const playerRank = handRank(playerHand);
  const dealerRank = handRank(dealerHand);

  return {
    playerHand,
    dealerHand,
    playerRankName: rankName(playerRank.rank),
    dealerRankName: rankName(dealerRank.rank),
    winner,
    payout: winner === 'player' ? 2 : winner === 'tie' ? 1 : 0
  };
}

module.exports = { play };
