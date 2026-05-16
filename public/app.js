// ═══════════════════════════════ APP.JS ══════════════════════════════
'use strict';

// ── Socket connection ─────────────────────────────────────────────────
const socket = io();

// ── State ─────────────────────────────────────────────────────────────
const state = {
  playerIndex: -1,       // 0 or 1
  playerName: '',
  opponentName: '',
  roomId: '',
  myBoard: [],           // 5x5 numbers
  oppBoard: [],          // 5x5 (mirrored from opponent's perspective)
  selectedNumbers: new Set(),
  myCompletions: 0,      // lines completed
  oppCompletions: 0,
  myLettersCut: 0,
  oppLettersCut: 0,
  isMyTurn: false,
  gameActive: false
};

const LETTERS = ['B', 'I', 'N', 'G', 'O'];

// ── Audio (Web Audio API) ─────────────────────────────────────────────
const AudioCtx = window.AudioContext || window.webkitAudioContext;
let audioCtx;
function getAudioCtx() {
  if (!audioCtx) audioCtx = new AudioCtx();
  return audioCtx;
}
function playTone(freq, type = 'sine', duration = 0.12, vol = 0.18) {
  try {
    const ctx = getAudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.start(); osc.stop(ctx.currentTime + duration);
  } catch (_) {}
}
function sfxClick()  { playTone(440, 'sine', 0.1, 0.15); }
function sfxSelect() { playTone(660, 'triangle', 0.18, 0.2); playTone(880, 'triangle', 0.18, 0.1); }
function sfxBingo()  {
  [523, 659, 784, 1047].forEach((f, i) =>
    setTimeout(() => playTone(f, 'square', 0.22, 0.25), i * 120));
}
function sfxWin()    {
  [523, 659, 784, 1047, 1319].forEach((f, i) =>
    setTimeout(() => playTone(f, 'triangle', 0.3, 0.3), i * 100));
}
function sfxError()  { playTone(200, 'sawtooth', 0.18, 0.2); }

// ── Screen manager ─────────────────────────────────────────────────────
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

// ── Toast ──────────────────────────────────────────────────────────────
let toastTimer;
function showToast(msg, duration = 2500) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), duration);
}

// ── Particles (home screen) ────────────────────────────────────────────
function initParticles() {
  const canvas = document.getElementById('particles-canvas');
  const ctx = canvas.getContext('2d');
  let W, H, particles;

  function resize() {
    W = canvas.width  = window.innerWidth;
    H = canvas.height = window.innerHeight;
  }

  function makeParticles() {
    particles = Array.from({ length: 55 }, () => ({
      x: Math.random() * W, y: Math.random() * H,
      r: Math.random() * 2 + 0.5,
      dx: (Math.random() - .5) * .4,
      dy: -(Math.random() * .6 + .2),
      alpha: Math.random() * .5 + .2
    }));
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    particles.forEach(p => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(168,85,247,${p.alpha})`;
      ctx.fill();
      p.x += p.dx; p.y += p.dy;
      if (p.y < -5) { p.y = H + 5; p.x = Math.random() * W; }
    });
    requestAnimationFrame(draw);
  }

  resize();
  makeParticles();
  draw();
  window.addEventListener('resize', () => { resize(); makeParticles(); });
}

// ── Confetti ───────────────────────────────────────────────────────────
function launchConfetti() {
  const canvas = document.getElementById('confetti-canvas');
  const ctx = canvas.getContext('2d');
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;

  const colors = ['#7c3aed','#3b82f6','#00ff88','#fbbf24','#f87171','#06b6d4'];
  const confetti = Array.from({ length: 120 }, () => ({
    x: Math.random() * canvas.width,
    y: -20 - Math.random() * 100,
    w: Math.random() * 10 + 5,
    h: Math.random() * 6 + 3,
    color: colors[Math.floor(Math.random() * colors.length)],
    angle: Math.random() * Math.PI * 2,
    spin: (Math.random() - .5) * .15,
    dy: Math.random() * 3 + 2,
    dx: (Math.random() - .5) * 2
  }));

  let frame;
  function drawConfetti() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    confetti.forEach(c => {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.angle);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
      c.y += c.dy; c.x += c.dx; c.angle += c.spin;
    });
    if (confetti.some(c => c.y < canvas.height + 20)) {
      frame = requestAnimationFrame(drawConfetti);
    }
  }
  cancelAnimationFrame(frame);
  drawConfetti();
}

// ── Build Setup Grid ───────────────────────────────────────────────────
function buildSetupGrid() {
  const grid = document.getElementById('setup-grid');
  grid.innerHTML = '';
  state.myBoard = Array.from({ length: 5 }, () => Array(5).fill(null));

  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.inputMode = 'numeric';
      inp.pattern = '[0-9]*';
      inp.maxLength = 2;
      inp.dataset.r = r;
      inp.dataset.c = c;
      inp.id = `setup-${r}-${c}`;

      inp.addEventListener('input', () => {
        const val = inp.value.replace(/\D/g, '');
        inp.value = val;
        const num = val === '' ? null : parseInt(val, 10);
        state.myBoard[r][c] = num;
        validateBoard();
        if (val.length >= 2) {
          // Auto-focus next
          const next = document.querySelector(`#setup-${r}-${c + 1} input`) ||
                       document.querySelector(`#setup-${r + 1}-0 input`);
          if (next) next.focus();
        }
      });

      inp.addEventListener('keydown', e => {
        if (e.key === 'Backspace' && inp.value === '') {
          const prev = document.querySelector(`#setup-${r}-${c - 1} input`) ||
                       document.querySelector(`#setup-${r - 1}-4 input`);
          if (prev) { prev.focus(); prev.select(); }
        }
        if (e.key === 'Enter') {
          const next = document.querySelector(`#setup-${r}-${c + 1} input`) ||
                       document.querySelector(`#setup-${r + 1}-0 input`);
          if (next) next.focus();
        }
      });

      cell.id = `setup-${r}-${c}`;
      cell.appendChild(inp);
      grid.appendChild(cell);
    }
  }
}

function validateBoard() {
  const flat = state.myBoard.flat().filter(v => v !== null);
  const dupes = new Set();
  const seen = new Set();
  flat.forEach(n => { if (seen.has(n)) dupes.add(n); else seen.add(n); });

  let filled = 0;
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const cell = document.getElementById(`setup-${r}-${c}`);
      const val = state.myBoard[r][c];
      if (val !== null) {
        filled++;
        cell.classList.toggle('duplicate', dupes.has(val));
        cell.classList.toggle('filled', !dupes.has(val));
      } else {
        cell.classList.remove('duplicate', 'filled');
      }
    }
  }

  document.getElementById('setup-filled-count').textContent = filled;
  const errEl = document.getElementById('setup-error');
  const startBtn = document.getElementById('btn-start-game');

  if (filled === 25 && dupes.size === 0) {
    errEl.textContent = '';
    startBtn.disabled = false;
  } else if (dupes.size > 0) {
    errEl.textContent = '⚠ Duplicate numbers found!';
    startBtn.disabled = true;
  } else {
    errEl.textContent = '';
    startBtn.disabled = true;
  }
}

// ── Build Game Grid ────────────────────────────────────────────────────
function buildGameGrid(board, containerId, isMyBoard) {
  const container = document.getElementById(containerId);
  container.innerHTML = '';
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.textContent = board[r][c];
      cell.dataset.r = r;
      cell.dataset.c = c;
      cell.dataset.num = board[r][c];
      cell.id = `${containerId}-${r}-${c}`;

      if (isMyBoard) {
        cell.addEventListener('click', () => onCellClick(cell, board[r][c]));
      } else {
        cell.classList.add('disabled');
      }

      container.appendChild(cell);
    }
  }
}

function onCellClick(cell, num) {
  if (!state.isMyTurn || !state.gameActive) return;
  if (state.selectedNumbers.has(num)) return;
  sfxClick();
  socket.emit('select-number', { number: num });
}

// ── Mark number on both boards ─────────────────────────────────────────
function markNumber(num, selectedByMe) {
  state.selectedNumbers.add(num);

  // Mark on MY board
  markOnBoard('my-board', state.myBoard, num, selectedByMe);
  // Mark on OPP board
  markOnBoard('opp-board', state.oppBoard, num, selectedByMe);

  checkCompletions();
}

function markOnBoard(containerId, board, num, selectedByMe) {
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      if (board[r][c] === num) {
        const cell = document.getElementById(`${containerId}-${r}-${c}`);
        if (cell) {
          cell.classList.remove('selected-mine', 'selected-opp');
          cell.classList.add(selectedByMe ? 'selected-mine' : 'selected-opp');
          cell.style.animation = 'none';
          requestAnimationFrame(() => {
            cell.style.animation = '';
          });
        }
      }
    }
  }
}

// ── Check completions ──────────────────────────────────────────────────
function isSelected(board, r, c) {
  return state.selectedNumbers.has(board[r][c]);
}

function getCompletedLines(board) {
  const lines = [];
  // Rows
  for (let r = 0; r < 5; r++) {
    if ([0,1,2,3,4].every(c => isSelected(board, r, c)))
      lines.push([r*5, r*5+1, r*5+2, r*5+3, r*5+4]);
  }
  // Cols
  for (let c = 0; c < 5; c++) {
    if ([0,1,2,3,4].every(r => isSelected(board, r, c)))
      lines.push([c, 5+c, 10+c, 15+c, 20+c]);
  }
  // Diagonals
  if ([0,1,2,3,4].every(i => isSelected(board, i, i)))
    lines.push([0,6,12,18,24]);
  if ([0,1,2,3,4].every(i => isSelected(board, i, 4-i)))
    lines.push([4,8,12,16,20]);
  return lines;
}

let prevMyLines = 0;
let prevOppLines = 0;

function checkCompletions() {
  const myLines = getCompletedLines(state.myBoard).length;
  const oppLines = getCompletedLines(state.oppBoard).length;

  if (myLines > prevMyLines) {
    const newLetters = myLines - prevMyLines;
    for (let i = 0; i < newLetters; i++) {
      const idx = prevMyLines + i;
      if (idx < 5) cutLetter('my', idx);
    }
    prevMyLines = myLines;
    sfxBingo();
    socket.emit('bingo-letter', {
      playerIndex: state.playerIndex,
      letterIndex: myLines - 1,
      completions: myLines
    });
    if (myLines >= 5) {
      setTimeout(() => {
        socket.emit('game-over', { winnerIndex: state.playerIndex, winnerName: state.playerName });
        showWinner(state.playerName, true);
      }, 400);
    }
  }

  if (oppLines > prevOppLines) {
    const newLetters = oppLines - prevOppLines;
    for (let i = 0; i < newLetters; i++) {
      const idx = prevOppLines + i;
      if (idx < 5) cutLetter('opp', idx);
    }
    prevOppLines = oppLines;
  }

  // Highlight completed lines on my board
  highlightLines('my-board', state.myBoard);
  highlightLines('opp-board', state.oppBoard);
}

function highlightLines(containerId, board) {
  const lines = getCompletedLines(board);
  const completeCells = new Set(lines.flat());
  for (let i = 0; i < 25; i++) {
    const cell = document.getElementById(`${containerId}-${Math.floor(i/5)}-${i%5}`);
    if (cell) cell.classList.toggle('complete-line', completeCells.has(i));
  }
}

function cutLetter(who, idx) {
  const id = `${who}-${LETTERS[idx]}`;
  const el = document.getElementById(id);
  if (el && !el.classList.contains('cut')) {
    el.classList.add('cut');
  }
}

// ── Turn indicator ─────────────────────────────────────────────────────
function updateTurnUI() {
  const bar = document.getElementById('turn-bar');
  const text = document.getElementById('turn-text');
  if (state.isMyTurn) {
    bar.className = 'turn-bar your-turn';
    text.textContent = '⚡ YOUR TURN — Pick a number!';
  } else {
    bar.className = 'turn-bar opp-turn';
    text.textContent = `⏳ ${state.opponentName || 'Opponent'}'s turn…`;
  }
}

// ── Winner screen ──────────────────────────────────────────────────────
function showWinner(name, isMine) {
  state.gameActive = false;
  document.getElementById('winner-name').textContent = `${name} Wins! ${isMine ? '🎉' : ''}`;
  sfxWin();
  showScreen('screen-winner');
  setTimeout(launchConfetti, 200);
}

// ════════════════════════ SOCKET EVENTS ════════════════════════════════

socket.on('connect', () => {
  document.getElementById('connection-status').className = 'connection-status connected';
  document.getElementById('connection-status').textContent = '🟢 Connected';
});

socket.on('disconnect', () => {
  document.getElementById('connection-status').className = 'connection-status disconnected';
  document.getElementById('connection-status').textContent = '🔴 Disconnected';
});

socket.on('room-created', ({ roomId, playerIndex, playerName }) => {
  state.roomId = roomId;
  state.playerIndex = playerIndex;
  state.playerName = playerName;
  document.getElementById('display-room-id').textContent = roomId;
  showScreen('screen-lobby');
});

socket.on('room-joined', ({ roomId, playerIndex, playerName, opponentName }) => {
  state.roomId = roomId;
  state.playerIndex = playerIndex;
  state.playerName = playerName;
  state.opponentName = opponentName;
  showToast(`Connected! Room: ${roomId}`);
  buildSetupGrid();
  document.getElementById('setup-opponent-status').textContent = `vs ${opponentName}`;
  showScreen('screen-setup');
});

socket.on('room-error', ({ message }) => {
  sfxError();
  document.getElementById('join-error').textContent = '❌ ' + message;
  showToast(message);
});

socket.on('opponent-joined', ({ opponentName }) => {
  state.opponentName = opponentName;
  document.getElementById('lobby-status').textContent = `${opponentName} joined! Setting up board…`;
  setTimeout(() => {
    buildSetupGrid();
    document.getElementById('setup-opponent-status').textContent = `vs ${opponentName}`;
    showScreen('screen-setup');
  }, 800);
});

socket.on('opponent-ready', () => {
  document.getElementById('setup-opponent-status').textContent = `✅ ${state.opponentName} is ready!`;
});

socket.on('waiting-for-opponent', () => {
  document.getElementById('btn-start-game').textContent = '⏳ Waiting for opponent…';
  document.getElementById('btn-start-game').disabled = true;
});

socket.on('game-start', ({ firstTurn, players }) => {
  state.isMyTurn = (firstTurn === socket.id);
  state.gameActive = true;
  prevMyLines = 0;
  prevOppLines = 0;
  state.selectedNumbers = new Set();

  // Labels
  document.getElementById('my-board-label').textContent = `${state.playerName} (YOU)`;
  document.getElementById('opp-board-label').textContent = state.opponentName;

  buildGameGrid(state.myBoard, 'my-board', true);
  buildGameGrid(state.oppBoard, 'opp-board', false);

  // Reset BINGO letters
  LETTERS.forEach(l => {
    document.getElementById(`my-${l}`).classList.remove('cut');
    document.getElementById(`opp-${l}`).classList.remove('cut');
  });

  updateTurnUI();
  showScreen('screen-game');

  if (state.isMyTurn) showToast('You go first! 🎮');
  else showToast(`${state.opponentName} goes first!`);
});

socket.on('number-selected', ({ number, selectedBy, nextTurn }) => {
  const selectedByMe = (selectedBy === socket.id);
  sfxSelect();
  markNumber(number, selectedByMe);
  state.isMyTurn = (nextTurn === socket.id);
  updateTurnUI();
  if (state.isMyTurn) showToast('Your turn!');
});

socket.on('not-your-turn', () => {
  sfxError();
  showToast("Not your turn yet!");
});

socket.on('bingo-update', ({ playerIndex, letterIndex, completions }) => {
  // Handled locally — bingo-update confirms opponent's progress
  // Cut on the opponent's display panel accordingly
  // (We track this via local checkCompletions already, this is a fallback)
});

socket.on('game-over', ({ winnerIndex, winnerName }) => {
  state.gameActive = false;
  showWinner(winnerName, winnerIndex === state.playerIndex);
});

socket.on('opponent-disconnected', () => {
  sfxError();
  state.gameActive = false;
  showToast('⚠ Opponent disconnected!', 4000);
  document.getElementById('connection-status').className = 'connection-status disconnected';
  document.getElementById('connection-status').textContent = '🔴 Opponent disconnected';
});

socket.on('game-restarted', () => {
  resetLocalState();
  buildSetupGrid();
  document.getElementById('btn-start-game').textContent = '✅ START GAME';
  document.getElementById('setup-opponent-status').textContent = `vs ${state.opponentName}`;
  showScreen('screen-setup');
});

// ══════════════════════ UI EVENT LISTENERS ════════════════════════════

// Home
document.getElementById('btn-multiplayer').addEventListener('click', () => {
  sfxClick(); showScreen('screen-menu');
});
document.getElementById('btn-how-to-play').addEventListener('click', () => {
  sfxClick(); showScreen('screen-howto');
});

// Back buttons
document.getElementById('btn-back-howto').addEventListener('click', () => {
  sfxClick(); showScreen('screen-home');
});
document.getElementById('btn-back-menu').addEventListener('click', () => {
  sfxClick(); showScreen('screen-home');
});
document.getElementById('btn-back-join').addEventListener('click', () => {
  sfxClick(); showScreen('screen-menu');
});

// Menu → New Game
document.getElementById('btn-new-game').addEventListener('click', () => {
  sfxClick();
  const name = document.getElementById('input-player-name').value.trim() || 'Player 1';
  state.playerName = name;
  socket.emit('create-room', { playerName: name });
});

// Menu → Join Game
document.getElementById('btn-join-game').addEventListener('click', () => {
  sfxClick(); showScreen('screen-join');
});

// Copy Room ID
document.getElementById('btn-copy-room').addEventListener('click', () => {
  const id = document.getElementById('display-room-id').textContent;
  navigator.clipboard.writeText(id).then(() => showToast('Room ID copied! 📋'));
});

// Join → Connect
document.getElementById('btn-connect').addEventListener('click', () => {
  sfxClick();
  const roomId = document.getElementById('input-room-id').value.trim().toUpperCase();
  const name   = document.getElementById('input-join-name').value.trim() || 'Player 2';
  document.getElementById('join-error').textContent = '';
  if (!name) {
    sfxError();
    document.getElementById('join-error').textContent = 'Please enter your name!';
    return;
  }
  if (!roomId || roomId.length < 4) {
    sfxError();
    document.getElementById('join-error').textContent = 'Please enter a valid Room ID';
    return;
  }
  state.playerName = name;
  socket.emit('join-room', { roomId, playerName: name });
});

// Room ID input auto-uppercase
document.getElementById('input-room-id').addEventListener('input', function() {
  this.value = this.value.toUpperCase();
});

// Setup → Start Game
document.getElementById('btn-start-game').addEventListener('click', () => {
  sfxClick();
  // Flatten board before sending
  const flat = state.myBoard.flat();
  if (flat.some(v => v === null)) {
    sfxError();
    document.getElementById('setup-error').textContent = 'Fill all 25 cells first!';
    return;
  }
  socket.emit('player-ready', { board: state.myBoard });
  document.getElementById('btn-start-game').textContent = '⏳ Waiting for opponent…';
  document.getElementById('btn-start-game').disabled = true;
});

// Winner → Play Again
document.getElementById('btn-play-again').addEventListener('click', () => {
  sfxClick();
  socket.emit('restart-game');
});

// Winner → Home
document.getElementById('btn-home').addEventListener('click', () => {
  sfxClick();
  resetLocalState();
  showScreen('screen-home');
});

// ── Helpers ────────────────────────────────────────────────────────────
function resetLocalState() {
  state.myBoard = [];
  state.oppBoard = [];
  state.selectedNumbers = new Set();
  state.isMyTurn = false;
  state.gameActive = false;
  prevMyLines = 0;
  prevOppLines = 0;
  document.getElementById('setup-filled-count').textContent = '0';
  document.getElementById('setup-error').textContent = '';
  document.getElementById('join-error').textContent = '';
}

// ── Intercept opponent board from game-start players list ──────────────
// The server sends boards via game-start; we need the opponent's flat board.
// We capture it differently: opponent sends their board to server, server echoes to both.
// Override game-start to extract oppBoard.
const _origGameStart = socket.listeners('game-start')[0];
socket.off('game-start');
socket.on('game-start', ({ firstTurn, players, boards }) => {
  state.isMyTurn = (firstTurn === socket.id);
  state.gameActive = true;
  prevMyLines = 0;
  prevOppLines = 0;
  state.selectedNumbers = new Set();

  // boards = { [socketId]: [[...]] }
  if (boards) {
    const mySocketId = socket.id;
    state.oppBoard = boards[Object.keys(boards).find(id => id !== mySocketId)] || state.oppBoard;
  }

  document.getElementById('my-board-label').textContent = `${state.playerName} (YOU)`;
  document.getElementById('opp-board-label').textContent = state.opponentName;

  buildGameGrid(state.myBoard, 'my-board', true);
  buildGameGrid(state.oppBoard, 'opp-board', false);

  LETTERS.forEach(l => {
    document.getElementById(`my-${l}`).classList.remove('cut');
    document.getElementById(`opp-${l}`).classList.remove('cut');
  });

  updateTurnUI();
  showScreen('screen-game');

  if (state.isMyTurn) showToast('You go first! 🎮');
  else showToast(`${state.opponentName} goes first!`);
});

// ── Init ───────────────────────────────────────────────────────────────
initParticles();
showScreen('screen-home');
