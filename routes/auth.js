// routes/auth.js
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');

const JWT_SECRET = process.env.JWT_SECRET || 'casino_secret_key_2024';

const requireAuth = (req, res, next) => {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'No token' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
};

const createRouter = (db) => {
  const router = express.Router();

  router.post('/register', async (req, res) => {
    try {
      const { username, password } = req.body;
      if (!username || !password) return res.status(400).json({ error: 'Username and password required' });
      if (username.length < 3) return res.status(400).json({ error: 'Min 3 chars' });
      if (password.length < 4) return res.status(400).json({ error: 'Min 4 chars' });
      const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
      if (existing) return res.status(409).json({ error: 'Username taken' });
      const hash = await bcrypt.hash(password, 10);
      const id = uuidv4();
      db.prepare('INSERT INTO users (id, username, password, balance) VALUES (?, ?, ?, ?)').run(id, username, hash, 1000);
      const token = jwt.sign({ id, username }, JWT_SECRET, { expiresIn: '7d' });
      res.json({ token, user: { id, username, balance: 1000 } });
    } catch (err) { res.status(500).json({ error: 'Server error' }); }
  });

  router.post('/login', async (req, res) => {
    try {
      const { username, password } = req.body;
      if (!username || !password) return res.status(400).json({ error: 'Credentials required' });
      const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
      if (!user) return res.status(401).json({ error: 'Invalid credentials' });
      const valid = await bcrypt.compare(password, user.password);
      if (!valid) return res.status(401).json({ error: 'Invalid credentials' });
      const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '7d' });
      res.json({ token, user: { id: user.id, username: user.username, balance: user.balance } });
    } catch (err) { res.status(500).json({ error: 'Server error' }); }
  });

  router.get('/balance', requireAuth, (req, res) => {
    const user = db.prepare('SELECT id, username, balance FROM users WHERE id = ?').get(req.user.id);
    if (!user) return res.status(404).json({ error: 'Not found' });
    res.json({ balance: user.balance });
  });

  router.get('/me', requireAuth, (req, res) => {
    const user = db.prepare('SELECT id, username, balance FROM users WHERE id = ?').get(req.user.id);
    if (!user) return res.status(404).json({ error: 'Not found' });
    res.json(user);
  });

  return router;
};

module.exports = { createRouter, requireAuth };
