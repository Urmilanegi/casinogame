// routes/wallet.js
const express = require('express');
const { requireAuth } = require('./auth');

const createRouter = (db) => {
  const router = express.Router();

  router.post('/deposit', requireAuth, (req, res) => {
    const { amount } = req.body;
    const amt = parseFloat(amount);
    if (!amt || amt < 10 || amt > 100000) return res.status(400).json({ error: 'Amount must be 10-100000' });
    const result = db.prepare('UPDATE users SET balance = balance + ? WHERE id = ?').run(amt, req.user.id);
    if (result.changes === 0) return res.status(404).json({ error: 'User not found' });
    const user = db.prepare('SELECT balance FROM users WHERE id = ?').get(req.user.id);
    res.json({ balance: user.balance, deposited: amt });
  });

  router.post('/withdraw', requireAuth, (req, res) => {
    const { amount } = req.body;
    const amt = parseFloat(amount);
    if (!amt || amt < 10) return res.status(400).json({ error: 'Minimum withdrawal is 10' });
    const user = db.prepare('SELECT balance FROM users WHERE id = ?').get(req.user.id);
    if (!user || user.balance < amt) return res.status(400).json({ error: 'Insufficient balance' });
    db.prepare('UPDATE users SET balance = balance - ? WHERE id = ?').run(amt, req.user.id);
    const updated = db.prepare('SELECT balance FROM users WHERE id = ?').get(req.user.id);
    res.json({ balance: updated.balance, withdrawn: amt });
  });

  router.post('/bet', requireAuth, (req, res) => {
    const { amount } = req.body;
    const amt = parseFloat(amount);
    if (!amt || amt < 1) return res.status(400).json({ error: 'Minimum bet is 1' });
    const user = db.prepare('SELECT balance FROM users WHERE id = ?').get(req.user.id);
    if (!user || user.balance < amt) return res.status(400).json({ error: 'Insufficient balance' });
    db.prepare('UPDATE users SET balance = balance - ? WHERE id = ?').run(amt, req.user.id);
    const updated = db.prepare('SELECT balance FROM users WHERE id = ?').get(req.user.id);
    res.json({ balance: updated.balance, bet: amt });
  });

  return router;
};

module.exports = { createRouter };
