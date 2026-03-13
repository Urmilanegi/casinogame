// server.js
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const Database = require('better-sqlite3');
const jwt = require('jsonwebtoken');

const { createRouter: authRouter, requireAuth } = require('./routes/auth');
const { createRouter: walletRouter } = require('./routes/wallet');
const AviatorEngine = require('./gameEngine/aviator');
const teenpatti = require('./gameEngine/teenpatti');
const roulette = require('./gameEngine/roulette');
const dice = require('./gameEngine/dice');
const slots = require('./gameEngine/slots');

const JWT_SECRET = process.env.JWT_SECRET || 'casino_secret_key_2024';
const PORT = process.env.PORT || 3000;

// ─── Database ────────────────────────────────────────────────
const db = new Database('./casino.db');
db.pragma('journal_mode = WAL');
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    balance REAL NOT NULL DEFAULT 1000,
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS bets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    game TEXT NOT NULL,
    amount REAL NOT NULL,
    result TEXT,
    win REAL DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
  );
`);

// ─── Express app ─────────────────────────────────────────────
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─── WebSocket server ─────────────────────────────────────────
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const wsClients = new Map(); // clientId -> ws

function broadcast(data) {
  const msg = JSON.stringify(data);
  wss.clients.forEach(ws => {
    if (ws.readyState === WebSocket.OPEN) ws.send(msg);
  });
}

function sendToUser(userId, data) {
  const msg = JSON.stringify(data);
  wss.clients.forEach(ws => {
    if (ws.readyState === WebSocket.OPEN && ws.userId === userId) ws.send(msg);
  });
}

wss.on('connection', (ws, req) => {
  ws.on('message', raw => {
    try {
      const msg = JSON.parse(raw);
      // Authenticate via WS
      if (msg.type === 'auth') {
        try {
          const payload = jwt.verify(msg.token, JWT_SECRET);
          ws.userId = payload.id;
          ws.username = payload.username;
          ws.send(JSON.stringify({ type: 'auth_ok', userId: payload.id }));
          // Send current aviator state
          ws.send(JSON.stringify({ type: 'aviator_state', ...aviator.getState() }));
        } catch {
          ws.send(JSON.stringify({ type: 'auth_error' }));
        }
      }

      // Aviator bet via WS
      if (msg.type === 'aviator_bet' && ws.userId) {
        const amount = parseFloat(msg.amount);
        if (!amount || amount < 1) return;
        const user = db.prepare('SELECT balance FROM users WHERE id = ?').get(ws.userId);
        if (!user || user.balance < amount) {
          ws.send(JSON.stringify({ type: 'error', message: 'Insufficient balance' }));
          return;
        }
        const result = aviator.placeBet(ws.userId, amount);
        if (result.success) {
          db.prepare('UPDATE users SET balance = balance - ? WHERE id = ?').run(amount, ws.userId);
          const updated = db.prepare('SELECT balance FROM users WHERE id = ?').get(ws.userId);
          ws.send(JSON.stringify({ type: 'bet_placed', game: 'aviator', amount, balance: updated.balance }));
        } else {
          ws.send(JSON.stringify({ type: 'error', message: result.error }));
        }
      }

      // Aviator cashout via WS
      if (msg.type === 'aviator_cashout' && ws.userId) {
        const result = aviator.cashout(ws.userId);
        if (result.success) {
          db.prepare('UPDATE users SET balance = balance + ? WHERE id = ?').run(result.winAmount, ws.userId);
          const updated = db.prepare('SELECT balance FROM users WHERE id = ?').get(ws.userId);
          ws.send(JSON.stringify({ type: 'cashout_success', multiplier: result.multiplier, winAmount: result.winAmount, balance: updated.balance }));
        } else {
          ws.send(JSON.stringify({ type: 'error', message: result.error }));
        }
      }
    } catch (e) { /* ignore bad messages */ }
  });

  ws.on('close', () => {});
});

// ─── Aviator engine ───────────────────────────────────────────
const aviator = new AviatorEngine(broadcast);
aviator.on('bet_lost', ({ userId }) => { /* balance already deducted at bet time */ });
aviator.on('cashout_win', ({ userId, winAmount }) => { /* handled in WS handler above */ });
aviator.startRound();

// ─── API Routes ───────────────────────────────────────────────
app.use('/api', authRouter(db));
app.use('/api/wallet', walletRouter(db));

// Teen Patti
app.post('/api/games/teenpatti', requireAuth, (req, res) => {
  const { amount } = req.body;
  const bet = parseFloat(amount);
  if (!bet || bet < 1) return res.status(400).json({ error: 'Invalid bet' });
  const user = db.prepare('SELECT balance FROM users WHERE id = ?').get(req.user.id);
  if (!user || user.balance < bet) return res.status(400).json({ error: 'Insufficient balance' });

  db.prepare('UPDATE users SET balance = balance - ? WHERE id = ?').run(bet, req.user.id);
  const result = teenpatti.play();
  const winAmount = parseFloat((bet * result.payout).toFixed(2));
  if (winAmount > 0) db.prepare('UPDATE users SET balance = balance + ? WHERE id = ?').run(winAmount, req.user.id);

  const updated = db.prepare('SELECT balance FROM users WHERE id = ?').get(req.user.id);
  broadcast({ type: 'game_result', game: 'teenpatti', result: { ...result, bet, winAmount } });
  res.json({ ...result, bet, winAmount, balance: updated.balance });
});

// Roulette
app.post('/api/games/roulette', requireAuth, (req, res) => {
  const { amount, betType, betValue } = req.body;
  const bet = parseFloat(amount);
  if (!bet || bet < 1) return res.status(400).json({ error: 'Invalid bet' });
  if (!betType) return res.status(400).json({ error: 'Bet type required' });

  const user = db.prepare('SELECT balance FROM users WHERE id = ?').get(req.user.id);
  if (!user || user.balance < bet) return res.status(400).json({ error: 'Insufficient balance' });

  db.prepare('UPDATE users SET balance = balance - ? WHERE id = ?').run(bet, req.user.id);
  const result = roulette.play(betType, betValue);
  const winAmount = result.win ? parseFloat((bet * result.multiplier).toFixed(2)) : 0;
  if (winAmount > 0) db.prepare('UPDATE users SET balance = balance + ? WHERE id = ?').run(winAmount, req.user.id);

  const updated = db.prepare('SELECT balance FROM users WHERE id = ?').get(req.user.id);
  broadcast({ type: 'game_result', game: 'roulette', result: { ...result, bet, winAmount } });
  res.json({ ...result, bet, winAmount, balance: updated.balance });
});

// Dice
app.post('/api/games/dice', requireAuth, (req, res) => {
  const { amount, target, direction } = req.body;
  const bet = parseFloat(amount);
  const tgt = parseFloat(target);
  if (!bet || bet < 1) return res.status(400).json({ error: 'Invalid bet' });

  const user = db.prepare('SELECT balance FROM users WHERE id = ?').get(req.user.id);
  if (!user || user.balance < bet) return res.status(400).json({ error: 'Insufficient balance' });

  db.prepare('UPDATE users SET balance = balance - ? WHERE id = ?').run(bet, req.user.id);
  const result = dice.play(tgt, direction);
  if (result.error) {
    db.prepare('UPDATE users SET balance = balance + ? WHERE id = ?').run(bet, req.user.id);
    return res.status(400).json({ error: result.error });
  }
  const winAmount = result.win ? parseFloat((bet * result.multiplier).toFixed(2)) : 0;
  if (winAmount > 0) db.prepare('UPDATE users SET balance = balance + ? WHERE id = ?').run(winAmount, req.user.id);

  const updated = db.prepare('SELECT balance FROM users WHERE id = ?').get(req.user.id);
  broadcast({ type: 'game_result', game: 'dice', result: { ...result, bet, winAmount } });
  res.json({ ...result, bet, winAmount, balance: updated.balance });
});

// Slots
app.post('/api/games/slots', requireAuth, (req, res) => {
  const { amount } = req.body;
  const bet = parseFloat(amount);
  if (!bet || bet < 1) return res.status(400).json({ error: 'Invalid bet' });

  const user = db.prepare('SELECT balance FROM users WHERE id = ?').get(req.user.id);
  if (!user || user.balance < bet) return res.status(400).json({ error: 'Insufficient balance' });

  db.prepare('UPDATE users SET balance = balance - ? WHERE id = ?').run(bet, req.user.id);
  const result = slots.play();
  const winAmount = result.win ? parseFloat((bet * result.multiplier).toFixed(2)) : 0;
  if (winAmount > 0) db.prepare('UPDATE users SET balance = balance + ? WHERE id = ?').run(winAmount, req.user.id);

  const updated = db.prepare('SELECT balance FROM users WHERE id = ?').get(req.user.id);
  broadcast({ type: 'game_result', game: 'slots', result: { ...result, bet, winAmount } });
  res.json({ ...result, bet, winAmount, balance: updated.balance });
});

// Aviator state REST fallback
app.get('/api/games/aviator/state', (req, res) => {
  res.json(aviator.getState());
});

// ─── Start ─────────────────────────────────────────────────────
server.listen(PORT, () => {
  console.log(`\n🎰 Casino Engine running on http://localhost:${PORT}`);
  console.log(`   WebSocket: ws://localhost:${PORT}`);
  console.log(`   Default balance: ₹1000 on registration\n`);
});
