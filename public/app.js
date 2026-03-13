// public/app.js — RoyalFlush Casino Frontend

const API = '';  // Same origin
let token = localStorage.getItem('casino_token');
let user  = JSON.parse(localStorage.getItem('casino_user') || 'null');
let ws    = null;

// ── State ─────────────────────────────────────────────────────
const avi = {
  state: 'waiting',
  multiplier: 1.00,
  betPlaced: false,
  cashedOut: false,
  betAmount: 0,
  autoCashout: null,
  canvas: null,
  ctx: null,
  points: [],
  animFrame: null,
};

const rouState = { betType: null, betValue: '' };
const diceState = { direction: 'under' };

// ── Init ──────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  buildRouletteGrid();
  initAviatorCanvas();
  updateDiceUI();

  if (token && user) {
    onLogin(user, token);
  } else {
    showPage('auth');
  }
});

// ── Navigation ────────────────────────────────────────────────
function showPage(name) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  const page = document.getElementById('page-' + name);
  if (page) page.classList.add('active');

  // Highlight nav
  const navItems = document.querySelectorAll('.nav-item');
  navItems.forEach(item => {
    if (item.textContent.toLowerCase().includes(name)) item.classList.add('active');
  });

  if (name === 'wallet') refreshWalletBalance();
}

// ── Auth ──────────────────────────────────────────────────────
function switchAuthTab(tab) {
  document.getElementById('login-form').style.display = tab === 'login' ? 'block' : 'none';
  document.getElementById('register-form').style.display = tab === 'register' ? 'block' : 'none';
  document.getElementById('tab-login').classList.toggle('active', tab === 'login');
  document.getElementById('tab-register').classList.toggle('active', tab === 'register');
  document.getElementById('login-error').textContent = '';
  document.getElementById('reg-error').textContent = '';
}

async function doLogin() {
  const username = document.getElementById('login-user').value.trim();
  const password = document.getElementById('login-pass').value;
  const errEl = document.getElementById('login-error');
  errEl.textContent = '';
  if (!username || !password) { errEl.textContent = 'Please fill all fields'; return; }

  try {
    const res = await apiFetch('/api/login', 'POST', { username, password });
    if (res.error) { errEl.textContent = res.error; return; }
    onLogin(res.user, res.token);
    toast('info', '👋', `Welcome back, ${res.user.username}!`);
  } catch (e) {
    errEl.textContent = 'Connection error';
  }
}

async function doRegister() {
  const username = document.getElementById('reg-user').value.trim();
  const password = document.getElementById('reg-pass').value;
  const errEl = document.getElementById('reg-error');
  errEl.textContent = '';
  if (!username || !password) { errEl.textContent = 'Please fill all fields'; return; }

  try {
    const res = await apiFetch('/api/register', 'POST', { username, password });
    if (res.error) { errEl.textContent = res.error; return; }
    onLogin(res.user, res.token);
    toast('win', '🎁', `Welcome! ₹1,000 chips added!`);
  } catch (e) {
    errEl.textContent = 'Connection error';
  }
}

function onLogin(u, t, connect = true) {
  user = u; token = t;
  localStorage.setItem('casino_token', t);
  localStorage.setItem('casino_user', JSON.stringify(u));

  document.getElementById('header-username').textContent = u.username;
  document.getElementById('user-avatar').textContent = u.username[0].toUpperCase();
  document.getElementById('user-pill').style.display = 'flex';
  document.getElementById('balance-badge').style.display = 'flex';
  document.getElementById('logout-btn').style.display = 'block';
  document.getElementById('auth-nav').style.display = 'none';
  updateBalanceDisplay(u.balance);

  if (connect) connectWS();
  showPage('home');
}

function logout() {
  token = null; user = null;
  localStorage.removeItem('casino_token');
  localStorage.removeItem('casino_user');
  if (ws) { ws.close(); ws = null; }

  document.getElementById('user-pill').style.display = 'none';
  document.getElementById('balance-badge').style.display = 'none';
  document.getElementById('logout-btn').style.display = 'none';
  document.getElementById('auth-nav').style.display = 'block';
  showPage('auth');
}

// ── WebSocket ─────────────────────────────────────────────────
function connectWS() {
  if (ws && ws.readyState === WebSocket.OPEN) return;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${location.host}`);

  ws.onopen = () => {
    ws.send(JSON.stringify({ type: 'auth', token }));
  };

  ws.onmessage = (e) => {
    try { handleWS(JSON.parse(e.data)); } catch {}
  };

  ws.onclose = () => {
    setTimeout(connectWS, 3000);
  };
}

function wsSend(data) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}

function handleWS(msg) {
  switch (msg.type) {
    case 'auth_ok': break;

    case 'aviator_state':
    case 'aviator_waiting':
      aviHandleWaiting(msg);
      break;

    case 'aviator_countdown':
      aviHandleCountdown(msg.countdown);
      break;

    case 'game_start':
      if (msg.game === 'aviator') aviHandleStart();
      break;

    case 'game_update':
      if (msg.game === 'aviator') aviHandleUpdate(msg.multiplier);
      break;

    case 'game_result':
      if (msg.game === 'aviator') aviHandleCrash(msg);
      break;

    case 'bet_placed':
      if (msg.game === 'aviator') {
        avi.betPlaced = true;
        avi.betAmount = msg.amount;
        updateBalanceDisplay(msg.balance);
        toggleAviButtons(true);
      }
      break;

    case 'cashout_success':
      avi.cashedOut = true;
      updateBalanceDisplay(msg.balance);
      toast('win', '💸', `Cashed out at ${msg.multiplier}× — Won ₹${fmt(msg.winAmount)}!`);
      toggleAviButtons(false);
      break;

    case 'error':
      toast('lose', '❌', msg.message);
      break;
  }
}

// ── Balance helpers ───────────────────────────────────────────
function updateBalanceDisplay(bal) {
  if (user) user.balance = bal;
  localStorage.setItem('casino_user', JSON.stringify(user));
  const s = parseFloat(bal).toFixed(2);
  document.getElementById('header-balance').textContent = '₹' + s;
  const wb = document.getElementById('wallet-balance');
  if (wb) wb.textContent = s;
}

async function refreshBalance() {
  if (!token) return;
  const res = await apiFetch('/api/balance', 'GET');
  if (res.balance !== undefined) updateBalanceDisplay(res.balance);
}

async function refreshWalletBalance() {
  await refreshBalance();
  document.getElementById('wallet-balance').textContent = parseFloat(user?.balance || 0).toFixed(2);
}

// ── Bet helpers ───────────────────────────────────────────────
function setBet(id, val) { document.getElementById(id).value = val; }
function halveBet(id) {
  const el = document.getElementById(id);
  el.value = Math.max(1, Math.floor(parseFloat(el.value || 2) / 2));
}
function doubleBet(id) {
  const el = document.getElementById(id);
  el.value = Math.min(parseFloat(el.value || 1) * 2, 100000);
}
function fmt(n) { return parseFloat(n).toFixed(2); }

function requireLogin() {
  if (!token) { toast('info', '🔐', 'Please login first'); showPage('auth'); return false; }
  return true;
}

// ── AVIATOR ──────────────────────────────────────────────────
function initAviatorCanvas() {
  avi.canvas = document.getElementById('avi-canvas');
  avi.ctx    = avi.canvas.getContext('2d');
  resizeAviCanvas();
  window.addEventListener('resize', resizeAviCanvas);
}

function resizeAviCanvas() {
  const wrap = document.getElementById('aviator-canvas-wrap');
  avi.canvas.width  = wrap.offsetWidth;
  avi.canvas.height = wrap.offsetHeight;
}

function aviHandleWaiting(msg) {
  avi.state = 'waiting';
  avi.betPlaced = false;
  avi.cashedOut = false;
  avi.points = [];

  const multEl = document.getElementById('avi-mult');
  multEl.textContent = '1.00×';
  multEl.style.color = 'var(--green)';
  document.getElementById('avi-state-label').textContent = 'WAITING FOR PLAYERS';
  document.getElementById('avi-bet-btn').style.display = '';
  document.getElementById('avi-cashout-btn').style.display = 'none';
  document.getElementById('avi-bet-btn').disabled = false;

  const plane = document.getElementById('avi-plane');
  plane.style.bottom = '30px';
  plane.style.left   = '30px';
  drawAviGraph();
}

function aviHandleCountdown(n) {
  const cdEl = document.getElementById('avi-countdown');
  const cdNum = document.getElementById('avi-cd-num');
  cdEl.style.display = n > 0 ? 'block' : 'none';
  cdNum.textContent = n;
  // Restart animation
  cdNum.style.animation = 'none';
  cdNum.offsetHeight; // reflow
  cdNum.style.animation = 'countdown-pop 1s ease-in-out forwards';
}

function aviHandleStart() {
  avi.state = 'flying';
  avi.points = [];
  document.getElementById('avi-countdown').style.display = 'none';
  document.getElementById('avi-state-label').textContent = 'FLYING';
  if (cancelAnimationFrame) cancelAnimationFrame(avi.animFrame);
  drawAviLoop();

  // Auto cashout
  const autoEl = document.getElementById('avi-auto-cashout');
  if (autoEl.value) avi.autoCashout = parseFloat(autoEl.value);
  else avi.autoCashout = null;
}

function aviHandleUpdate(mult) {
  avi.multiplier = mult;
  const multEl = document.getElementById('avi-mult');
  multEl.textContent = mult.toFixed(2) + '×';

  // Colour from green → yellow → red
  if (mult < 2) multEl.style.color = 'var(--green)';
  else if (mult < 5) multEl.style.color = 'var(--gold)';
  else multEl.style.color = '#ff6b6b';

  // Move plane
  const wrap = document.getElementById('aviator-canvas-wrap');
  const maxX = wrap.offsetWidth - 60;
  const maxY = wrap.offsetHeight - 60;
  const prog = Math.min((mult - 1) / 9, 1);
  const plane = document.getElementById('avi-plane');
  plane.style.left   = Math.min(30 + prog * maxX * 0.7, maxX - 40) + 'px';
  plane.style.bottom = Math.min(30 + prog * maxY * 0.7, maxY - 40) + 'px';

  // Add point for graph
  avi.points.push({ x: prog, y: prog });

  // Auto cashout
  if (avi.autoCashout && mult >= avi.autoCashout && avi.betPlaced && !avi.cashedOut) {
    aviCashout();
  }
}

function aviHandleCrash(msg) {
  avi.state = 'crashed';
  avi.multiplier = msg.crashPoint;

  const multEl = document.getElementById('avi-mult');
  multEl.textContent = msg.crashPoint.toFixed(2) + '×';
  multEl.style.color = 'var(--red)';
  document.getElementById('avi-state-label').textContent = '💥 CRASHED';

  if (avi.betPlaced && !avi.cashedOut) {
    toast('lose', '💥', `Crashed at ${msg.crashPoint.toFixed(2)}× — Bet lost`);
  }

  // Update history
  updateAviHistory(msg.history || [msg.crashPoint]);

  document.getElementById('avi-last-crash').textContent = msg.crashPoint.toFixed(2) + '×';
  document.getElementById('avi-last-crash').style.color = msg.crashPoint < 2 ? 'var(--red)' : 'var(--green)';

  toggleAviButtons(false);
  document.getElementById('avi-bet-btn').disabled = false;
}

function updateAviHistory(hist) {
  const el = document.getElementById('avi-history');
  el.innerHTML = hist.map(cp => {
    const cls = cp < 2 ? 'low' : cp < 5 ? 'mid' : 'high';
    return `<div class="avi-hist-item ${cls}">${parseFloat(cp).toFixed(2)}×</div>`;
  }).join('');
}

function toggleAviButtons(betActive) {
  document.getElementById('avi-bet-btn').style.display = betActive ? 'none' : '';
  document.getElementById('avi-cashout-btn').style.display = betActive ? '' : 'none';
  if (betActive) {
    document.getElementById('avi-cashout-btn').textContent = `💸 Cash Out (${fmt(avi.betAmount)} bet)`;
  }
}

function aviBet() {
  if (!requireLogin()) return;
  const amount = parseFloat(document.getElementById('avi-bet').value);
  if (!amount || amount < 1) { toast('lose', '❌', 'Minimum bet is ₹1'); return; }
  if (avi.state !== 'waiting') { toast('info', 'ℹ️', 'Wait for next round'); return; }
  wsSend({ type: 'aviator_bet', amount });
}

function aviCashout() {
  if (!requireLogin()) return;
  wsSend({ type: 'aviator_cashout' });
}

function drawAviLoop() {
  drawAviGraph();
  if (avi.state === 'flying') avi.animFrame = requestAnimationFrame(drawAviLoop);
}

function drawAviGraph() {
  const canvas = avi.canvas;
  if (!canvas) return;
  const ctx = avi.ctx;
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  if (avi.points.length < 2) return;

  const pad = 20;
  ctx.beginPath();
  ctx.moveTo(pad, H - pad);

  avi.points.forEach((pt, i) => {
    const x = pad + pt.x * (W - pad * 2);
    const y = H - pad - pt.y * (H - pad * 2);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });

  const last = avi.points[avi.points.length - 1];
  const lx = pad + last.x * (W - pad * 2);
  const ly = H - pad - last.y * (H - pad * 2);

  // Fill gradient
  ctx.lineTo(lx, H - pad);
  ctx.lineTo(pad, H - pad);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  const color = avi.state === 'crashed' ? 'rgba(255,61,87,' : 'rgba(0,230,118,';
  grad.addColorStop(0, color + '0.3)');
  grad.addColorStop(1, color + '0)');
  ctx.fillStyle = grad;
  ctx.fill();

  // Line
  ctx.beginPath();
  avi.points.forEach((pt, i) => {
    const x = pad + pt.x * (W - pad * 2);
    const y = H - pad - pt.y * (H - pad * 2);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = avi.state === 'crashed' ? '#ff3d57' : '#00e676';
  ctx.lineWidth = 2;
  ctx.stroke();
}

// ── TEEN PATTI ─────────────────────────────────────────────────
async function playTeenPatti() {
  if (!requireLogin()) return;
  const amount = parseFloat(document.getElementById('tp-bet').value);
  if (!amount || amount < 1) { toast('lose', '❌', 'Minimum bet is ₹1'); return; }

  const btn = document.getElementById('tp-play-btn');
  btn.disabled = true;
  btn.textContent = 'Dealing...';

  // Reset cards to hidden
  setTPCards('tp-dealer-cards', [null, null, null]);
  setTPCards('tp-player-cards', [null, null, null]);
  document.getElementById('tp-result-msg').textContent = 'vs';
  document.getElementById('tp-player-rank').textContent = '';
  document.getElementById('tp-dealer-rank').textContent = '';

  const res = await apiFetch('/api/games/teenpatti', 'POST', { amount });
  btn.disabled = false;
  btn.textContent = 'Deal Cards';

  if (res.error) { toast('lose', '❌', res.error); return; }

  updateBalanceDisplay(res.balance);

  // Animate card reveal
  setTimeout(() => setTPCards('tp-player-cards', res.playerHand), 300);
  setTimeout(() => setTPCards('tp-dealer-cards', res.dealerHand), 700);
  setTimeout(() => {
    document.getElementById('tp-player-rank').textContent = res.playerRankName;
    document.getElementById('tp-dealer-rank').textContent = res.dealerRankName;

    const msgs = { player: '🏆 Player Wins!', dealer: '❌ Dealer Wins', tie: '🤝 Tie!' };
    document.getElementById('tp-result-msg').textContent = msgs[res.winner] || 'vs';

    const resEl = document.getElementById('tp-result-val');
    if (res.winner === 'player') {
      resEl.textContent = `+₹${fmt(res.winAmount)}`;
      resEl.className = 'result-value result-win';
      toast('win', '🏆', `Teen Patti Win! +₹${fmt(res.winAmount)}`);
    } else if (res.winner === 'tie') {
      resEl.textContent = `Tie — ₹${fmt(amount)} returned`;
      resEl.className = 'result-value';
      toast('info', '🤝', 'Tie game — bet returned');
    } else {
      resEl.textContent = `-₹${fmt(amount)}`;
      resEl.className = 'result-value result-lose';
      toast('lose', '😔', `Dealer wins — lost ₹${fmt(amount)}`);
    }
    document.getElementById('tp-result-sub').textContent =
      `${res.playerRankName} vs ${res.dealerRankName}`;
  }, 1000);
}

function setTPCards(containerId, cards) {
  const container = document.getElementById(containerId);
  container.innerHTML = '';
  for (let i = 0; i < 3; i++) {
    const card = cards[i];
    const el = document.createElement('div');
    if (!card) {
      el.className = 'card-3d hidden';
    } else {
      const isRed = card.suit === '♥' || card.suit === '♦';
      el.className = 'card-3d' + (isRed ? ' red' : '');
      el.innerHTML = `<div class="card-rank">${card.rank}</div><div class="card-suit">${card.suit}</div>`;
    }
    container.appendChild(el);
  }
}

// ── ROULETTE ───────────────────────────────────────────────────
function buildRouletteGrid() {
  const grid = document.getElementById('rou-num-grid');
  if (!grid) return;
  grid.innerHTML = '';
  const RED = [1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36];
  for (let i = 1; i <= 36; i++) {
    const el = document.createElement('div');
    const isRed = RED.includes(i);
    el.className = 'bet-cell num' + (isRed ? ' red-num' : '');
    el.style.background = isRed ? 'rgba(255,61,87,0.15)' : 'rgba(30,33,48,0.8)';
    el.style.color = isRed ? 'var(--red)' : 'var(--text)';
    el.style.borderColor = 'var(--border)';
    el.textContent = i;
    el.onclick = () => selectRouletteBet('number', String(i));
    grid.appendChild(el);
  }
  drawRouletteWheel(null);
}

function selectRouletteBet(type, value) {
  rouState.betType = type;
  rouState.betValue = value;

  // Clear all selected
  document.querySelectorAll('#rou-num-grid .bet-cell, [id^="rb-"]').forEach(el => el.classList.remove('selected'));

  const labels = { red:'🔴 Red 2×', black:'⚫ Black 2×', even:'Even 2×', odd:'Odd 2×',
                   low:'1-18 (2×)', high:'19-36 (2×)', dozen1:'1st Dozen (3×)', dozen2:'2nd Dozen (3×)',
                   dozen3:'3rd Dozen (3×)', number:`Number ${value} (36×)` };
  document.getElementById('rou-bet-label').textContent = labels[type] || type;

  // Highlight selected cell
  const idMap = { red:'rb-red', black:'rb-black', even:'rb-even', odd:'rb-odd',
                  low:'rb-low', high:'rb-high', dozen1:'rb-d1', dozen2:'rb-d2', dozen3:'rb-d3' };
  if (type === 'number') {
    const cells = document.querySelectorAll('#rou-num-grid .bet-cell');
    cells.forEach(c => { if (c.textContent === value) c.classList.add('selected'); });
  } else if (idMap[type]) {
    document.getElementById(idMap[type])?.classList.add('selected');
  }
}

function drawRouletteWheel(winNumber) {
  const canvas = document.getElementById('roulette-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const cx = W/2, cy = H/2, R = W/2 - 4;

  const nums = [0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26];
  const RED = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
  const slice = (2 * Math.PI) / nums.length;

  ctx.clearRect(0, 0, W, H);

  // Outer ring
  ctx.beginPath();
  ctx.arc(cx, cy, R + 2, 0, 2*Math.PI);
  ctx.fillStyle = '#8B6914';
  ctx.fill();

  nums.forEach((num, i) => {
    const start = i * slice - Math.PI/2;
    const end   = start + slice;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, R, start, end);
    ctx.closePath();
    const isWin = winNumber !== null && num === winNumber;
    if (num === 0) ctx.fillStyle = isWin ? '#00c853' : '#1b5e20';
    else if (RED.has(num)) ctx.fillStyle = isWin ? '#ff6b6b' : '#b71c1c';
    else ctx.fillStyle = isWin ? '#555' : '#1a1a1a';
    ctx.fill();
    ctx.strokeStyle = '#555';
    ctx.lineWidth = 0.5;
    ctx.stroke();

    // Number text
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(start + slice / 2);
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${R > 100 ? 10 : 8}px Exo 2`;
    ctx.textAlign = 'right';
    ctx.fillText(num, R - 6, 4);
    ctx.restore();
  });

  // Centre circle
  ctx.beginPath();
  ctx.arc(cx, cy, 18, 0, 2*Math.PI);
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, 18);
  grad.addColorStop(0, '#8B6914');
  grad.addColorStop(1, '#5D4400');
  ctx.fillStyle = grad;
  ctx.fill();

  if (winNumber !== null) {
    // Highlight marker
    const idx = nums.indexOf(winNumber);
    if (idx >= 0) {
      const angle = idx * slice - Math.PI/2 + slice/2;
      const mx = cx + (R - 16) * Math.cos(angle);
      const my = cy + (R - 16) * Math.sin(angle);
      ctx.beginPath();
      ctx.arc(mx, my, 8, 0, 2*Math.PI);
      ctx.fillStyle = '#fff';
      ctx.fill();
    }
  }
}

async function spinRoulette() {
  if (!requireLogin()) return;
  if (!rouState.betType) { toast('info', 'ℹ️', 'Select a bet type first'); return; }
  const amount = parseFloat(document.getElementById('rou-bet').value);
  if (!amount || amount < 1) { toast('lose', '❌', 'Minimum bet is ₹1'); return; }

  const btn = document.getElementById('rou-spin-btn');
  btn.disabled = true;
  btn.textContent = '🎡 Spinning...';

  const res = await apiFetch('/api/games/roulette', 'POST', {
    amount, betType: rouState.betType, betValue: rouState.betValue
  });

  setTimeout(() => {
    btn.disabled = false;
    btn.textContent = '🎡 Spin';

    if (res.error) { toast('lose', '❌', res.error); return; }

    updateBalanceDisplay(res.balance);
    drawRouletteWheel(res.number);

    const numEl = document.getElementById('rou-result-num');
    numEl.textContent = res.number;
    numEl.style.color = res.color === 'red' ? 'var(--red)' : res.color === 'green' ? 'var(--green)' : 'var(--text)';
    document.getElementById('rou-result-sub').textContent = res.color.toUpperCase();

    if (res.win) {
      document.getElementById('rou-win-val').textContent = `+₹${fmt(res.winAmount)}`;
      document.getElementById('rou-win-val').className = 'result-value result-win';
      toast('win', '🎡', `Roulette win! +₹${fmt(res.winAmount)} (${res.multiplier}×)`);
    } else {
      document.getElementById('rou-win-val').textContent = `-₹${fmt(amount)}`;
      document.getElementById('rou-win-val').className = 'result-value result-lose';
      toast('lose', '😔', `No win — ball landed on ${res.number}`);
    }
  }, 800);
}

// ── DICE ───────────────────────────────────────────────────────
function setDiceDir(dir) {
  diceState.direction = dir;
  document.getElementById('dir-under').className = 'dice-dir-btn under' + (dir === 'under' ? ' active' : '');
  document.getElementById('dir-over').className  = 'dice-dir-btn over'  + (dir === 'over'  ? ' active' : '');
  updateDiceUI();
}

function updateDiceUI() {
  const target = parseInt(document.getElementById('dice-target')?.value || 50);
  const dir    = diceState.direction;

  document.getElementById('dice-target-label').textContent = target;

  const winChance = dir === 'under' ? target : 100 - target;
  const mult = (0.99 / (winChance / 100)).toFixed(4);

  document.getElementById('dice-win-chance').textContent = winChance + '%';
  document.getElementById('dice-multiplier').textContent = parseFloat(mult).toFixed(2) + '×';

  // Update bar
  const pct = target + '%';
  document.getElementById('dice-target-line').style.left = pct;

  if (dir === 'under') {
    document.getElementById('dice-bar-fill').style.width = target + '%';
    document.getElementById('dice-bar-fill').style.background = 'linear-gradient(90deg,var(--green),var(--gold))';
  } else {
    document.getElementById('dice-bar-fill').style.width = (100 - target) + '%';
    document.getElementById('dice-bar-fill').style.marginLeft = target + '%';
    document.getElementById('dice-bar-fill').style.background = 'linear-gradient(90deg,var(--gold),var(--red))';
  }
}

async function rollDice() {
  if (!requireLogin()) return;
  const amount = parseFloat(document.getElementById('dice-bet').value);
  const target = parseInt(document.getElementById('dice-target').value);
  if (!amount || amount < 1) { toast('lose', '❌', 'Minimum bet is ₹1'); return; }

  const btn = document.getElementById('dice-roll-btn');
  btn.disabled = true;
  btn.textContent = '🎲 Rolling...';

  // Quick animate
  const numEl = document.getElementById('dice-num');
  let ticks = 0;
  const anim = setInterval(() => {
    numEl.textContent = (Math.random() * 100).toFixed(2);
    numEl.style.color = 'var(--text2)';
    if (++ticks > 8) clearInterval(anim);
  }, 60);

  const res = await apiFetch('/api/games/dice', 'POST', {
    amount, target, direction: diceState.direction
  });

  clearInterval(anim);
  btn.disabled = false;
  btn.textContent = '🎲 Roll Dice';

  if (res.error) { toast('lose', '❌', res.error); return; }

  updateBalanceDisplay(res.balance);

  numEl.textContent = res.result.toFixed(2);
  numEl.style.color = res.win ? 'var(--green)' : 'var(--red)';

  // Move bar fill to show result
  document.getElementById('dice-bar-fill').style.width = res.result + '%';

  const resVal = document.getElementById('dice-result-val');
  const resSub = document.getElementById('dice-result-sub');
  if (res.win) {
    resVal.textContent = `+₹${fmt(res.winAmount)}`;
    resVal.className = 'result-value result-win';
    resSub.textContent = `${res.result.toFixed(2)} ${diceState.direction} ${target} ✓`;
    toast('win', '🎲', `Dice win! +₹${fmt(res.winAmount)} (${res.multiplier}×)`);
  } else {
    resVal.textContent = `-₹${fmt(amount)}`;
    resVal.className = 'result-value result-lose';
    resSub.textContent = `${res.result.toFixed(2)} — ${diceState.direction} ${target} ✗`;
    toast('lose', '😔', `Dice lost — rolled ${res.result.toFixed(2)}`);
  }
}

// ── SLOTS ──────────────────────────────────────────────────────
async function spinSlots() {
  if (!requireLogin()) return;
  const amount = parseFloat(document.getElementById('slots-bet').value);
  if (!amount || amount < 1) { toast('lose', '❌', 'Minimum bet is ₹1'); return; }

  const btn = document.getElementById('slots-spin-btn');
  btn.disabled = true;
  btn.textContent = '⏳ Spinning...';

  const SYMBOLS = ['🍒','🍋','🍊','🍇','🔔','⭐','💎','7️⃣'];

  // Spin animation
  [0, 1, 2].forEach(i => {
    const reel = document.getElementById('reel-' + i);
    reel.classList.add('spinning');
    reel.classList.remove('win');
  });

  let ticks = 0;
  const spin = setInterval(() => {
    [0,1,2].forEach(i => {
      document.getElementById('reel-' + i).textContent =
        SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];
    });
    if (++ticks > 15) clearInterval(spin);
  }, 80);

  const res = await apiFetch('/api/games/slots', 'POST', { amount });

  setTimeout(() => {
    btn.disabled = false;
    btn.textContent = '🎰 Spin!';

    if (res.error) { toast('lose', '❌', res.error); return; }

    updateBalanceDisplay(res.balance);

    // Show real reels
    [0,1,2].forEach(i => {
      const reel = document.getElementById('reel-' + i);
      reel.classList.remove('spinning');
      reel.textContent = res.reels[i].icon;
      if (res.win) reel.classList.add('win');
    });

    const winVal = document.getElementById('slots-win-val');
    const resVal = document.getElementById('slots-result-val');
    const resSub = document.getElementById('slots-result-sub');

    if (res.win) {
      winVal.textContent  = `+₹${fmt(res.winAmount)}`;
      winVal.className    = 'result-value result-win';
      resVal.textContent  = res.description;
      resVal.className    = 'result-value result-win';
      resSub.textContent  = `${res.multiplier}× multiplier`;
      toast('win', '🎰', `Slots win! ${res.description} — +₹${fmt(res.winAmount)}`);
    } else {
      winVal.textContent  = `-₹${fmt(amount)}`;
      winVal.className    = 'result-value result-lose';
      resVal.textContent  = 'No match';
      resVal.className    = 'result-value result-lose';
      resSub.textContent  = 'Try again!';
      toast('lose', '🎰', `No match — spin again!`);
    }
  }, 1200);
}

// ── WALLET ─────────────────────────────────────────────────────
async function doDeposit() {
  if (!requireLogin()) return;
  const amount = parseFloat(document.getElementById('dep-amount').value);
  if (!amount || amount < 10) { toast('lose', '❌', 'Minimum deposit is ₹10'); return; }

  const res = await apiFetch('/api/wallet/deposit', 'POST', { amount });
  if (res.error) { toast('lose', '❌', res.error); return; }
  updateBalanceDisplay(res.balance);
  document.getElementById('wallet-balance').textContent = parseFloat(res.balance).toFixed(2);
  toast('win', '💰', `Deposited ₹${fmt(amount)} — Balance: ₹${fmt(res.balance)}`);
  document.getElementById('dep-amount').value = '';
}

async function doWithdraw() {
  if (!requireLogin()) return;
  const amount = parseFloat(document.getElementById('wdw-amount').value);
  if (!amount || amount < 10) { toast('lose', '❌', 'Minimum withdrawal is ₹10'); return; }

  const res = await apiFetch('/api/wallet/withdraw', 'POST', { amount });
  if (res.error) { toast('lose', '❌', res.error); return; }
  updateBalanceDisplay(res.balance);
  document.getElementById('wallet-balance').textContent = parseFloat(res.balance).toFixed(2);
  toast('info', '💸', `Withdrawn ₹${fmt(amount)}`);
  document.getElementById('wdw-amount').value = '';
}

// ── API helper ─────────────────────────────────────────────────
async function apiFetch(path, method = 'GET', body = null) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (token) opts.headers['Authorization'] = 'Bearer ' + token;
  if (body)  opts.body = JSON.stringify(body);

  try {
    const res = await fetch(path, opts);
    const data = await res.json();
    return data;
  } catch (e) {
    return { error: 'Network error' };
  }
}

// ── Toast ──────────────────────────────────────────────────────
function toast(type, icon, msg) {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.innerHTML = `<span class="toast-icon">${icon}</span><span class="toast-msg">${msg}</span>`;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}
