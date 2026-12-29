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

function broadcastSync(target = io) {
  target.emit('sync_state', { gameState, playersMap, serverNow: Date.now() });
}

io.on('connection', (socket) => {
  broadcastSync(socket);

  socket.on('host_update_state', (newState) => {
    if (newState) {
      const prevStart = gameState.questionStartTime;
      gameState = newState;
      if (gameState.status === 'question' && gameState.questionStartTime && gameState.questionStartTime !== prevStart) {
        gameState.questionStartTime = Date.now();
      }
      broadcastSync();
    }
  });

  socket.on('host_reset', (freshState) => {
    playersMap = {};
    if (freshState) gameState = freshState;
    broadcastSync();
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
    broadcastSync();
  });

  socket.on('leave_player', (playerId) => {
    if (playerId && playersMap[playerId]) {
      delete playersMap[playerId];
      broadcastSync();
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
    broadcastSync();
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Electronics Club Quiz live on port ${PORT}`));
