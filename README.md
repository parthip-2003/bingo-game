# 🎮 BINGO — Real-time Multiplayer Game

A neon-themed mobile Bingo game for 2 players on the same WiFi/LAN network.

---

## 📁 Folder Structure

```
bingo-game/
├── server/
│   ├── server.js        ← Node.js + Socket.io backend
│   └── package.json
├── public/
│   ├── index.html       ← Game UI (all screens)
│   ├── style.css        ← Neon dark theme
│   └── app.js           ← Game logic + socket client
└── README.md
```

---

## ⚙️ Setup & Run

### 1. Install dependencies

```bash
cd bingo-game/server
npm install
```

### 2. Start the server

```bash
node server.js
```

You'll see output like:
```
🎮 BINGO Server running!
   Local:    http://localhost:3000
   LAN/WiFi: http://192.168.1.X:3000
```

### 3. Open on devices

- **Player 1** — Open the LAN URL on your phone/PC
- **Player 2** — Open the **same LAN URL** on another phone/PC (same WiFi!)

---

## 🎮 How to Play

1. **Player 1** → Multiplayer → New Game → share Room ID
2. **Player 2** → Multiplayer → Join Game → enter Room ID
3. Both players **fill their 5×5 board** with unique numbers
4. Click **START GAME** when ready
5. Take **turns selecting numbers** — they sync instantly!
6. Complete rows/cols/diagonals → BINGO letters get cut automatically
7. **First to cut all 5 letters WINS!** 🏆

---

## 📡 LAN / WiFi Requirements

- Both devices must be on the **same WiFi network**
- Use the **LAN IP address** shown in the server terminal (not localhost)
- Works on **mobile browsers** (Chrome, Safari, Firefox)

---

## 🛠 Tech Stack

| Layer    | Tech                |
|----------|---------------------|
| Frontend | HTML + CSS + JS     |
| Backend  | Node.js + Express   |
| Realtime | Socket.io           |
| Audio    | Web Audio API       |
| Fonts    | Google Fonts        |
