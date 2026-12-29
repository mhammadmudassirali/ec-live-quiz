const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.static(__dirname));

const ANSWER_PHASE_MS = 25000;
let gameState = {
  status: 'lobby',
  currentQuestionIndex: 0,
  questionStartTime: null,
  forcedEndAt: null,
  questions: []
};
let playersMap = {};

io.on('connection', (socket) => {
  socket.emit('sync_state', { gameState, playersMap });

  socket.on('host_update_state', (newState) => {
    if (newState) {
      gameState = newState;
      io.emit('sync_state', { gameState, playersMap });
    }
  });

  socket.on('host_reset', (freshState) => {
    playersMap = {};
    if (freshState) gameState = freshState;
    io.emit('sync_state', { gameState, playersMap });
  });

  socket.on('join_player', (player) => {
    if (!player || !player.id || !player.name) return;
    const existing = playersMap[player.id];
    playersMap[player.id] = {
      id: player.id,
      name: player.name,
      roll: player.roll || '',
      score: existing ? existing.score : (player.score || 0),
      answers: existing ? existing.answers : (player.answers || {})
    };
    io.emit('sync_state', { gameState, playersMap });
  });

  socket.on('leave_player', (playerId) => {
    if (playerId && playersMap[playerId]) {
      delete playersMap[playerId];
      io.emit('sync_state', { gameState, playersMap });
    }
  });

  socket.on('submit_answer', ({ playerId, qIdx, choice, reactionMs }) => {
    const player = playersMap[playerId];
    const question = gameState.questions[qIdx];
    if (!player || !question) return;
    if (!player.answers) player.answers = {};
    if (player.answers[qIdx]) return;

    const isCorrect = Number(choice) === Number(question.correctIndex);
    const clampedMs = Math.max(0, Math.min(ANSWER_PHASE_MS, Number(reactionMs) || ANSWER_PHASE_MS));
    const points = isCorrect
      ? Math.round(1000 * (1 - clampedMs / (2 * ANSWER_PHASE_MS)))
      : 0;

    player.answers[qIdx] = { choice: Number(choice), reactionMs: clampedMs, points, isCorrect };
    player.score = Object.values(player.answers).reduce((sum, a) => sum + (a.points || 0), 0);
    io.emit('sync_state', { gameState, playersMap });
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Electronics Club Quiz live on port ${PORT}`));
