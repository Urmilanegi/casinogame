// gameEngine/aviator.js
const { EventEmitter } = require('events');

class AviatorEngine extends EventEmitter {
  constructor(broadcast) {
    super();
    this.broadcast = broadcast;
    this.state = 'waiting'; // waiting | flying | crashed
    this.multiplier = 1.00;
    this.crashPoint = 1.00;
    this.activeBets = new Map(); // userId -> { amount, cashedOut, cashoutMultiplier }
    this.roundId = 0;
    this.countdown = 5;
    this._interval = null;
    this.history = [];
  }

  generateCrashPoint() {
    // House edge ~3% — provably fair style
    const r = Math.random();
    if (r < 0.01) return 1.00;
    const crash = Math.floor(100 / (1 - r * 0.97)) / 100;
    return Math.max(1.00, Math.min(crash, 1000));
  }

  async startRound() {
    this.roundId++;
    this.crashPoint = this.generateCrashPoint();
    this.multiplier = 1.00;
    this.activeBets = new Map();
    this.state = 'waiting';
    this.countdown = 5;

    this.broadcast({ type: 'aviator_waiting', roundId: this.roundId, countdown: this.countdown });

    // Countdown
    await new Promise(resolve => {
      const cd = setInterval(() => {
        this.countdown--;
        this.broadcast({ type: 'aviator_countdown', countdown: this.countdown, roundId: this.roundId });
        if (this.countdown <= 0) { clearInterval(cd); resolve(); }
      }, 1000);
    });

    // Fly
    this.state = 'flying';
    this.broadcast({ type: 'game_start', game: 'aviator', roundId: this.roundId });

    await new Promise(resolve => {
      this._interval = setInterval(() => {
        this.multiplier = parseFloat((this.multiplier * 1.006).toFixed(2));
        this.broadcast({ type: 'game_update', game: 'aviator', multiplier: this.multiplier, roundId: this.roundId });

        if (this.multiplier >= this.crashPoint) {
          clearInterval(this._interval);
          this.state = 'crashed';

          // Mark uncashed bets as lost
          this.activeBets.forEach((bet, userId) => {
            if (!bet.cashedOut) {
              this.emit('bet_lost', { userId, amount: bet.amount });
            }
          });

          this.history.unshift(this.crashPoint);
          if (this.history.length > 20) this.history.pop();

          this.broadcast({
            type: 'game_result',
            game: 'aviator',
            crashPoint: this.crashPoint,
            roundId: this.roundId,
            history: this.history.slice(0, 10)
          });

          resolve();
        }
      }, 100);
    });

    // Wait before next round
    await new Promise(r => setTimeout(r, 3000));
    this.startRound();
  }

  placeBet(userId, amount) {
    if (this.state !== 'waiting') return { success: false, error: 'Round already started' };
    if (this.activeBets.has(userId)) return { success: false, error: 'Bet already placed' };
    this.activeBets.set(userId, { amount, cashedOut: false, cashoutMultiplier: null });
    this.broadcast({ type: 'player_bet', game: 'aviator', userId, amount, roundId: this.roundId });
    return { success: true };
  }

  cashout(userId) {
    if (this.state !== 'flying') return { success: false, error: 'Not in flight' };
    const bet = this.activeBets.get(userId);
    if (!bet) return { success: false, error: 'No active bet' };
    if (bet.cashedOut) return { success: false, error: 'Already cashed out' };

    bet.cashedOut = true;
    bet.cashoutMultiplier = this.multiplier;
    const winAmount = parseFloat((bet.amount * this.multiplier).toFixed(2));

    this.broadcast({ type: 'player_cashout', game: 'aviator', userId, multiplier: this.multiplier, winAmount });
    this.emit('cashout_win', { userId, amount: bet.amount, winAmount });

    return { success: true, multiplier: this.multiplier, winAmount };
  }

  getState() {
    return {
      state: this.state,
      multiplier: this.multiplier,
      roundId: this.roundId,
      countdown: this.countdown,
      history: this.history.slice(0, 10)
    };
  }
}

module.exports = AviatorEngine;
