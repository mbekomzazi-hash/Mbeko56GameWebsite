// ---------- Setup ----------
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const W = canvas.width;
const H = canvas.height;

const scoreEl = document.getElementById('score');
const bestEl = document.getElementById('best');
const speedLabelEl = document.getElementById('speedLabel');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlayTitle');
const overlayText = document.getElementById('overlayText');
const startBtn = document.getElementById('startBtn');

let best = Number(localStorage.getItem('catMouseBest') || 0);
bestEl.textContent = best;

// ---------- Game state ----------
const mouse = { x: 60, y: H / 2, r: 14, speed: 3.6 };
const cat = { x: W - 60, y: H / 2, r: 20, baseSpeed: 2.2, speed: 2.2 };

let cheeses = [];
let obstacles = [];
let keys = {};
let score = 0;
let running = false;
let paused = false;
let elapsed = 0; // seconds survived
let lastTime = null;
let animId = null;

// ---------- Sound Engine (Web Audio API, no files needed) ----------
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function playTone({ freq = 440, duration = 0.15, type = 'sine', volume = 0.2, glideTo = null }) {
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
  if (glideTo) {
    osc.frequency.exponentialRampToValueAtTime(glideTo, audioCtx.currentTime + duration);
  }

  gain.gain.setValueAtTime(volume, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);

  osc.connect(gain);
  gain.connect(audioCtx.destination);

  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}

function sfxCheese() {
  // quick cheerful upward blip
  playTone({ freq: 660, glideTo: 990, duration: 0.12, type: 'square', volume: 0.15 });
}

function sfxCaught() {
  // low descending "womp"
  playTone({ freq: 300, glideTo: 60, duration: 0.5, type: 'sawtooth', volume: 0.25 });
}

function sfxSpeedUp() {
  // subtle rising alert, used when cat crosses a speed tier
  playTone({ freq: 220, glideTo: 440, duration: 0.3, type: 'triangle', volume: 0.1 });
}

// Browsers block audio until the first user gesture — resume on start
function unlockAudio() {
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
}

// ---------- Helpers ----------
function rand(min, max) {
  return Math.random() * (max - min) + min;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function makeObstacles(count) {
  const list = [];
  for (let i = 0; i < count; i++) {
    const w = rand(40, 90);
    const h = rand(20, 40);
    list.push({
      x: rand(120, W - 160),
      y: rand(80, H - 80),
      w, h
    });
  }
  return list;
}

function spawnCheese() {
  let pos;
  let tries = 0;
  do {
    pos = { x: rand(30, W - 30), y: rand(30, H - 30) };
    tries++;
  } while (tries < 20 && (
    dist(pos.x, pos.y, cat.x, cat.y) < 120 ||
    obstacles.some(o => pos.x > o.x - 20 && pos.x < o.x + o.w + 20 && pos.y > o.y - 20 && pos.y < o.y + o.h + 20)
  ));
  cheeses.push({ x: pos.x, y: pos.y, r: 9 });
}

function resetGame() {
  mouse.x = 60; mouse.y = H / 2;
  cat.x = W - 60; cat.y = H / 2;
  cat.speed = cat.baseSpeed;
  score = 0;
  elapsed = 0;
  cheeses = [];
  obstacles = makeObstacles(4);
  for (let i = 0; i < 3; i++) spawnCheese();
  scoreEl.textContent = score;
  speedLabelEl.textContent = 'Normal';
}

// ---------- Input ----------
window.addEventListener('keydown', (e) => {
  keys[e.key.toLowerCase()] = true;

  if (e.key.toLowerCase() === 'p' && running) {
    togglePause();
  }
  if (e.key.toLowerCase() === 'r') {
    startGame();
  }
});

window.addEventListener('keyup', (e) => {
  keys[e.key.toLowerCase()] = false;
});

startBtn.addEventListener('click', startGame);

function togglePause() {
  paused = !paused;
  if (paused) {
    overlayTitle.textContent = 'Paused';
    overlayText.innerHTML = 'Press <b>P</b> to resume.';
    overlay.classList.remove('hidden');
  } else {
    overlay.classList.add('hidden');
    lastTime = null;
    animId = requestAnimationFrame(loop);
  }
}

// ---------- Movement ----------
function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function rectBlocks(x, y, r) {
  return obstacles.some(o =>
    x + r > o.x && x - r < o.x + o.w &&
    y + r > o.y && y - r < o.y + o.h
  );
}

function moveMouse(dt) {
  let dx = 0, dy = 0;
  if (keys['arrowup'] || keys['w']) dy -= 1;
  if (keys['arrowdown'] || keys['s']) dy += 1;
  if (keys['arrowleft'] || keys['a']) dx -= 1;
  if (keys['arrowright'] || keys['d']) dx += 1;

  if (dx !== 0 && dy !== 0) {
    dx *= 0.7071; dy *= 0.7071;
  }

  const nx = mouse.x + dx * mouse.speed * dt * 60;
  const ny = mouse.y + dy * mouse.speed * dt * 60;

  if (!rectBlocks(nx, mouse.y, mouse.r)) mouse.x = clamp(nx, mouse.r, W - mouse.r);
  if (!rectBlocks(mouse.x, ny, mouse.r)) mouse.y = clamp(ny, mouse.r, H - mouse.r);
}

function moveCat(dt) {
  const dx = mouse.x - cat.x;
  const dy = mouse.y - cat.y;
  const d = Math.hypot(dx, dy) || 1;

  const nx = cat.x + (dx / d) * cat.speed * dt * 60;
  const ny = cat.y + (dy / d) * cat.speed * dt * 60;

  if (!rectBlocks(nx, cat.y, cat.r)) cat.x = clamp(nx, cat.r, W - cat.r);
  if (!rectBlocks(cat.x, ny, cat.r)) cat.y = clamp(ny, cat.r, H - cat.r);
}

// ---------- Drawing ----------
function drawBackground() {
  ctx.fillStyle = '#dff2c2';
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(0,0,0,0.05)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 40) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let y = 0; y < H; y += 40) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
}

function drawObstacles() {
  ctx.fillStyle = '#8d6e4a';
  obstacles.forEach(o => {
    ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.strokeStyle = '#5c4531';
    ctx.lineWidth = 2;
    ctx.strokeRect(o.x, o.y, o.w, o.h);
  });
}

function drawCheese() {
  cheeses.forEach(c => {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(0, -c.r);
    for (let i = 1; i <= 6; i++) {
      const ang = (Math.PI * 2 / 6) * i - Math.PI / 2;
      ctx.lineTo(Math.cos(ang) * c.r, Math.sin(ang) * c.r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e0a83a';
    ctx.beginPath(); ctx.arc(-3, -2, 2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(3, 3, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  });
}

function drawMouse() {
  ctx.save();
  ctx.translate(mouse.x, mouse.y);
  // body
  ctx.fillStyle = '#9a9a9a';
  ctx.beginPath();
  ctx.ellipse(0, 0, mouse.r, mouse.r * 0.8, 0, 0, Math.PI * 2);
  ctx.fill();
  // ears
  ctx.beginPath(); ctx.arc(-8, -10, 6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(8, -10, 6, 0, Math.PI * 2); ctx.fill();
  // eyes
  ctx.fillStyle = '#222';
  ctx.beginPath(); ctx.arc(-4, -2, 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(4, -2, 1.6, 0, Math.PI * 2); ctx.fill();
  // nose
  ctx.fillStyle = '#e88fa0';
  ctx.beginPath(); ctx.arc(0, 3, 2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawCat() {
  ctx.save();
  ctx.translate(cat.x, cat.y);
  ctx.fillStyle = '#e8743b';
  ctx.beginPath();
  ctx.ellipse(0, 0, cat.r, cat.r * 0.85, 0, 0, Math.PI * 2);
  ctx.fill();
  // ears
  ctx.beginPath();
  ctx.moveTo(-14, -14); ctx.lineTo(-6, -26); ctx.lineTo(-2, -12); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(14, -14); ctx.lineTo(6, -26); ctx.lineTo(2, -12); ctx.closePath(); ctx.fill();
  // eyes
  ctx.fillStyle = '#222';
  ctx.beginPath(); ctx.arc(-6, -3, 2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(6, -3, 2, 0, Math.PI * 2); ctx.fill();
  // nose
  ctx.fillStyle = '#7a3b1e';
  ctx.beginPath(); ctx.moveTo(-2, 4); ctx.lineTo(2, 4); ctx.lineTo(0, 7); ctx.closePath(); ctx.fill();
  ctx.restore();
}

// ---------- Game loop ----------
function update(dt) {
  moveMouse(dt);
  moveCat(dt);

  elapsed += dt;
  cat.speed = cat.baseSpeed + Math.min(elapsed * 0.03, 2.2);

  let tier = 'Normal';
  if (cat.speed >= cat.baseSpeed + 1.5) tier = 'Relentless';
  else if (cat.speed >= cat.baseSpeed + 0.7) tier = 'Fast';

  if (tier !== speedLabelEl.textContent) {
    speedLabelEl.textContent = tier;
    if (tier !== 'Normal') sfxSpeedUp();
  }

  // cheese collection
  for (let i = cheeses.length - 1; i >= 0; i--) {
    if (dist(mouse.x, mouse.y, cheeses[i].x, cheeses[i].y) < mouse.r + cheeses[i].r) {
      cheeses.splice(i, 1);
      score += 10;
      scoreEl.textContent = score;
      spawnCheese();
      sfxCheese();
    }
  }

  // catch check
  if (dist(mouse.x, mouse.y, cat.x, cat.y) < mouse.r + cat.r - 6) {
    endGame();
  }
}

function render() {
  drawBackground();
  drawObstacles();
  drawCheese();
  drawCat();
  drawMouse();
}

function loop(ts) {
  if (!running || paused) return;
  if (lastTime === null) lastTime = ts;
  const dt = Math.min((ts - lastTime) / 1000, 0.05);
  lastTime = ts;

  update(dt);
  render();

  animId = requestAnimationFrame(loop);
}

// ---------- Start / End ----------
function startGame() {
  unlockAudio();
  cancelAnimationFrame(animId);
  resetGame();
  running = true;
  paused = false;
  lastTime = null;
  overlay.classList.add('hidden');
  animId = requestAnimationFrame(loop);
}

function endGame() {
  running = false;
  cancelAnimationFrame(animId);
  sfxCaught();

  if (score > best) {
    best = score;
    localStorage.setItem('catMouseBest', String(best));
    bestEl.textContent = best;
  }

  overlayTitle.textContent = 'Caught! 🐾';
  overlayText.innerHTML = `The cat got you! Final score: <b>${score}</b><br>Press <b>R</b> or the button to try again.`;
  startBtn.textContent = 'Play Again';
  overlay.classList.remove('hidden');
}

// ---------- Initial render ----------
resetGame();
render();