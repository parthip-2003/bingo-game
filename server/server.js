const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

// Serve static frontend files
app.use(express.static(path.join(__dirname, '../public')));

// Room state storage
// rooms[roomId] = {
//   players: [{ id, name, board }],
//   currentTurn: socketId,
//   started: bool,
//   selectedNumbers: Set,
//   bingoProgress: { p1: 0, p2: 0 }
// }
const rooms = {};

function generateRoomId() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

function getRoom(roomId) {
  return rooms[roomId];
}

io.on('connection', (socket) => {
  console.log(`[CONNECT] ${socket.id}`);

  // ── Create Room ──────────────────────────────────────────
  socket.on('create-room', ({ playerName }) => {
    const roomId = generateRoomId();
    rooms[roomId] = {
      players: [{ id: socket.id, name: playerName || 'Player 1', board: null, ready: false }],
      currentTurn: null,
      started: false,
      selectedNumbers: new Set(),
      bingoProgress: {}
    };
    socket.join(roomId);
    socket.roomId = roomId;
    socket.playerName = playerName || 'Player 1';
    socket.playerIndex = 0;

    socket.emit('room-created', { roomId, playerIndex: 0, playerName: socket.playerName });
    console.log(`[CREATE] Room ${roomId} by ${socket.id}`);
  });

  // ── Join Room ─────────────────────────────────────────────
  socket.on('join-room', ({ roomId, playerName }) => {
    const room = getRoom(roomId);

    if (!room) {
      socket.emit('room-error', { message: 'Room not found. Check the Room ID.' });
      return;
    }
    if (room.players.length >= 2) {
      socket.emit('room-error', { message: 'Room is full!' });
      return;
    }
    if (room.started) {
      socket.emit('room-error', { message: 'Game already started!' });
      return;
    }

    const pName = playerName || 'Player 2';
    room.players.push({ id: socket.id, name: pName, board: null, ready: false });
    socket.join(roomId);
    socket.roomId = roomId;
    socket.playerName = pName;
    socket.playerIndex = 1;

    // Notify joining player
    socket.emit('room-joined', {
      roomId,
      playerIndex: 1,
      playerName: pName,
      opponentName: room.players[0].name
    });

    // Notify host
    io.to(room.players[0].id).emit('opponent-joined', { opponentName: pName });

    console.log(`[JOIN] ${socket.id} joined room ${roomId}`);
  });

  // ── Player Ready (board submitted) ────────────────────────
  socket.on('player-ready', ({ board }) => {
    const roomId = socket.roomId;
    const room = getRoom(roomId);
    if (!room) return;

    const player = room.players.find(p => p.id === socket.id);
    if (player) {
      player.board = board;
      player.ready = true;
    }

    const allReady = room.players.length === 2 && room.players.every(p => p.ready);
    if (allReady) {
      // Randomly pick who goes first
      const firstIndex = Math.floor(Math.random() * 2);
      room.currentTurn = room.players[firstIndex].id;
      room.started = true;

      const boardsMap = {};
      room.players.forEach(p => { boardsMap[p.id] = p.board; });
      io.to(roomId).emit('game-start', {
        firstTurn: room.currentTurn,
        players: room.players.map(p => ({ id: p.id, name: p.name })),
        boards: boardsMap
      });
      console.log(`[START] Room ${roomId} — first turn: ${room.currentTurn}`);
    } else {
      // Notify the other player that this one is ready
      socket.to(roomId).emit('opponent-ready');
      socket.emit('waiting-for-opponent');
    }
  });

  // ── Select Number ─────────────────────────────────────────
  socket.on('select-number', ({ number }) => {
    const roomId = socket.roomId;
    const room = getRoom(roomId);
    if (!room || !room.started) return;

    // Validate turn
    if (room.currentTurn !== socket.id) {
      socket.emit('not-your-turn');
      return;
    }

    // Mark number as globally selected
    if (room.selectedNumbers.has(number)) return;
    room.selectedNumbers.add(number);

    // Switch turn
    const nextPlayer = room.players.find(p => p.id !== socket.id);
    room.currentTurn = nextPlayer ? nextPlayer.id : socket.id;

    // Broadcast to both players
    io.to(roomId).emit('number-selected', {
      number,
      selectedBy: socket.id,
      nextTurn: room.currentTurn
    });

    console.log(`[SELECT] ${number} in room ${roomId}`);
  });

  // ── Bingo Letter Cut ──────────────────────────────────────
  socket.on('bingo-letter', ({ playerIndex, letterIndex, completions }) => {
    const roomId = socket.roomId;
    io.to(roomId).emit('bingo-update', { playerIndex, letterIndex, completions });
  });

  // ── Game Over ─────────────────────────────────────────────
  socket.on('game-over', ({ winnerIndex, winnerName }) => {
    const roomId = socket.roomId;
    io.to(roomId).emit('game-over', { winnerIndex, winnerName });
    const room = getRoom(roomId);
    if (room) room.started = false;
    console.log(`[WIN] ${winnerName} in room ${roomId}`);
  });

  // ── Restart Game ──────────────────────────────────────────
  socket.on('restart-game', () => {
    const roomId = socket.roomId;
    const room = getRoom(roomId);
    if (!room) return;

    // Reset room state
    room.players.forEach(p => { p.board = null; p.ready = false; });
    room.started = false;
    room.selectedNumbers = new Set();
    room.currentTurn = null;
    room.bingoProgress = {};

    io.to(roomId).emit('game-restarted');
    console.log(`[RESTART] Room ${roomId}`);
  });

  // ── Disconnect ────────────────────────────────────────────
  socket.on('disconnect', () => {
    const roomId = socket.roomId;
    if (roomId && rooms[roomId]) {
      socket.to(roomId).emit('opponent-disconnected');
      // Clean up room after delay
      setTimeout(() => {
        if (rooms[roomId]) {
          const room = rooms[roomId];
          room.players = room.players.filter(p => p.id !== socket.id);
          if (room.players.length === 0) {
            delete rooms[roomId];
            console.log(`[CLEANUP] Room ${roomId} deleted`);
          }
        }
      }, 5000);
    }
    console.log(`[DISCONNECT] ${socket.id}`);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  const { networkInterfaces } = require('os');
  const nets = networkInterfaces();
  let lanIP = 'localhost';
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        lanIP = net.address;
      }
    }
  }
  console.log(`\n🎮 BINGO Server running!`);
  console.log(`   Local:   http://localhost:${PORT}`);
  console.log(`   LAN/WiFi: http://${lanIP}:${PORT}`);
  console.log(`\nShare the LAN URL with friends on the same WiFi!\n`);
});
