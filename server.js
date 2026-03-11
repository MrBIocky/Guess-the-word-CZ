const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(express.static(path.join(__dirname, 'public')));

// rooms: { roomCode: { players: [socket, socket], roles: {}, word: '' } }
const rooms = {};

function generateCode() {
  return Math.random().toString(36).substring(2, 7).toUpperCase();
}

io.on('connection', socket => {

  // CREATE ROOM
  socket.on('create-room', ({ name }) => {
    let code;
    do { code = generateCode(); } while (rooms[code]);
    rooms[code] = { players: [socket], names: { [socket.id]: name }, roles: {}, word: '' };
    socket.join(code);
    socket.roomCode = code;
    socket.playerName = name;
    socket.emit('room-created', { code });
  });

  // JOIN ROOM
  socket.on('join-room', ({ code, name }) => {
    const room = rooms[code];
    if (!room) { socket.emit('error-msg', 'Místnost nenalezena.'); return; }
    if (room.players.length >= 2) { socket.emit('error-msg', 'Místnost je plná.'); return; }

    room.players.push(socket);
    room.names[socket.id] = name;
    socket.join(code);
    socket.roomCode = code;
    socket.playerName = name;

    // Notify both
    const hostName = room.names[room.players[0].id];
    socket.emit('joined-room', { code, partnerName: hostName });
    room.players[0].emit('partner-joined', { partnerName: name });
  });

  // SELECT ROLE
  socket.on('select-role', ({ role }) => {
    const code = socket.roomCode;
    const room = rooms[code];
    if (!room) return;
    room.roles[socket.id] = role;
    // Inform partner
    socket.to(code).emit('partner-role', { role });
  });

  // START GAME (setter sends word)
  socket.on('start-game', ({ word }) => {
    const code = socket.roomCode;
    const room = rooms[code];
    if (!room) return;
    room.word = word;
    socket.to(code).emit('game-started');
    socket.emit('game-started-setter');
  });

  // QUESTION
  socket.on('question', ({ text }) => {
    const code = socket.roomCode;
    socket.to(code).emit('question', { text, from: socket.playerName });
  });

  // ANSWER
  socket.on('answer', ({ text }) => {
    const code = socket.roomCode;
    socket.to(code).emit('answer', { text, from: socket.playerName });
  });

  // GUESS
  socket.on('guess', ({ text }) => {
    const code = socket.roomCode;
    const room = rooms[code];
    if (!room) return;
    const correct = text.toLowerCase().trim() === room.word.toLowerCase().trim();
    if (correct) {
      io.to(code).emit('game-won', { guesser: socket.playerName, word: room.word });
    } else {
      socket.to(code).emit('wrong-guess', { guess: text, from: socket.playerName });
      socket.emit('guess-wrong', { guess: text });
    }
  });

  // PLAY AGAIN
  socket.on('play-again', () => {
    const code = socket.roomCode;
    const room = rooms[code];
    if (!room) return;
    room.roles = {};
    room.word = '';
    socket.to(code).emit('partner-play-again', { name: socket.playerName });
  });

  // DISCONNECT
  socket.on('disconnect', () => {
    const code = socket.roomCode;
    if (!code || !rooms[code]) return;
    socket.to(code).emit('partner-disconnected');
    delete rooms[code];
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Server běží na portu', PORT));
