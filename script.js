/* ============================================================
   TIC TAC TOE — NEXUS | script.js
   Full game logic: PvP, AI (Easy/Medium/Hard), Minimax, scoring
   ============================================================ */

// ---- Audio Context (Web Audio API for lightweight sound effects) ----
const AudioCtx = window.AudioContext || window.webkitAudioContext;
let audioCtx = null;

function getAudioCtx() {
  if (!audioCtx) audioCtx = new AudioCtx();
  return audioCtx;
}

/**
 * Play a simple synthesized tone.
 * @param {number} freq   Frequency in Hz
 * @param {string} type   Oscillator type ('sine'|'square'|'sawtooth')
 * @param {number} dur    Duration in seconds
 * @param {number} vol    Volume 0–1
 */
function playTone(freq, type = 'sine', dur = 0.12, vol = 0.18) {
  try {
    const ctx  = getAudioCtx();
    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type      = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  } catch (_) { /* silent fallback */ }
}

/** Sound presets */
const SFX = {
  place : () => playTone(440, 'sine',     0.1,  0.15),
  placeO: () => playTone(330, 'sine',     0.1,  0.15),
  win   : () => {
    setTimeout(() => playTone(523, 'sine', 0.18, 0.2),  0);
    setTimeout(() => playTone(659, 'sine', 0.18, 0.2), 120);
    setTimeout(() => playTone(784, 'sine', 0.25, 0.25), 240);
  },
  draw  : () => {
    setTimeout(() => playTone(350, 'sawtooth', 0.12, 0.1),   0);
    setTimeout(() => playTone(300, 'sawtooth', 0.18, 0.08), 130);
  },
  lose  : () => {
    setTimeout(() => playTone(400, 'sawtooth', 0.12, 0.15),  0);
    setTimeout(() => playTone(300, 'sawtooth', 0.2,  0.12), 140);
    setTimeout(() => playTone(220, 'sawtooth', 0.25, 0.1),  280);
  },
};

// ---- Win combinations ----
// All possible 3-in-a-row winning index triplets
const WIN_COMBOS = [
  [0,1,2], [3,4,5], [6,7,8], // rows
  [0,3,6], [1,4,7], [2,5,8], // cols
  [0,4,8], [2,4,6],           // diagonals
];

// ---- Game State ----
let state = {
  board     : Array(9).fill(null), // null | 'X' | 'O'
  current   : 'X',                 // current player
  mode      : 'pvp',               // 'pvp' | 'ai'
  difficulty: 'medium',            // 'easy' | 'medium' | 'hard'
  gameOver  : false,
  aiThinking: false,
  scores    : { X: 0, O: 0, draw: 0 },
};

// ---- DOM References ----
const boardEl        = document.getElementById('board');
const cells          = [...document.querySelectorAll('.cell')];
const statusText     = document.getElementById('statusText');
const statusDot      = document.getElementById('statusDot');
const statusBadge    = document.getElementById('statusBadge');
const scoreXEl       = document.getElementById('scoreX');
const scoreOEl       = document.getElementById('scoreO');
const scoreDrawEl    = document.getElementById('scoreDraw');
const labelXEl       = document.getElementById('labelX');
const labelOEl       = document.getElementById('labelO');
const restartBtn     = document.getElementById('restartBtn');
const resetBtn       = document.getElementById('resetBtn');
const overlay        = document.getElementById('overlay');
const overlayEmoji   = document.getElementById('overlayEmoji');
const overlayTitle   = document.getElementById('overlayTitle');
const overlaySub     = document.getElementById('overlaySub');
const playAgainBtn   = document.getElementById('playAgainBtn');
const themeToggle    = document.getElementById('themeToggle');
const themeIcon      = themeToggle.querySelector('.theme-icon');
const diffSection    = document.getElementById('difficultySection');
const modeTabs       = document.querySelectorAll('.mode-tab');
const diffBtns       = document.querySelectorAll('.diff-btn');

// ============================================================
// WIN DETECTION
// ============================================================

/**
 * Check if a given player has won on a board state.
 * @param {Array}  board   9-element array of null|'X'|'O'
 * @param {string} player  'X' or 'O'
 * @returns {number[]|null} Winning combo indices or null
 */
function checkWin(board, player) {
  for (const combo of WIN_COMBOS) {
    if (combo.every(i => board[i] === player)) return combo;
  }
  return null;
}

/**
 * Check if board is full (draw condition).
 * @param {Array} board
 * @returns {boolean}
 */
function isBoardFull(board) {
  return board.every(cell => cell !== null);
}

/**
 * Get all indices of empty cells.
 * @param {Array} board
 * @returns {number[]}
 */
function emptyCells(board) {
  return board.reduce((acc, v, i) => (v === null ? [...acc, i] : acc), []);
}

// ============================================================
// MINIMAX ALGORITHM (Hard AI)
// ============================================================

/**
 * Minimax with alpha-beta pruning.
 * Returns the best score for the current player.
 *
 * @param {Array}   board    Current board state
 * @param {string}  player   Whose turn it is: 'X' or 'O'
 * @param {string}  aiMark   Which mark belongs to AI ('O')
 * @param {string}  huMark   Which mark belongs to human ('X')
 * @param {boolean} isMax    True if maximising (AI turn)
 * @param {number}  alpha    Best already explored for maximiser
 * @param {number}  beta     Best already explored for minimiser
 * @param {number}  depth    Current recursion depth (for score weighting)
 * @returns {number}         Score: +10 AI wins, -10 human wins, 0 draw
 */
function minimax(board, player, aiMark, huMark, isMax, alpha, beta, depth) {
  // Terminal state checks
  if (checkWin(board, aiMark)) return 10 - depth;  // AI wins (sooner = higher score)
  if (checkWin(board, huMark)) return depth - 10;  // Human wins
  if (isBoardFull(board))      return 0;            // Draw

  const empty = emptyCells(board);
  let best = isMax ? -Infinity : Infinity;

  for (const idx of empty) {
    board[idx] = player;  // Try move

    const score = minimax(
      board,
      player === 'X' ? 'O' : 'X',
      aiMark, huMark,
      !isMax,
      alpha, beta,
      depth + 1
    );

    board[idx] = null;  // Undo move

    if (isMax) {
      best  = Math.max(best, score);
      alpha = Math.max(alpha, best);
    } else {
      best = Math.min(best, score);
      beta = Math.min(beta, best);
    }

    // Alpha-beta pruning: cut off remaining branches
    if (beta <= alpha) break;
  }

  return best;
}

/**
 * Find the optimal move for the AI using Minimax.
 * AI is always 'O', human is 'X'.
 * @param {Array} board
 * @returns {number} Best move index
 */
function getBestMove(board) {
  let best     = -Infinity;
  let bestIdx  = -1;
  const aiMark = 'O';
  const huMark = 'X';

  for (const idx of emptyCells(board)) {
    board[idx] = aiMark;
    const score = minimax(board, huMark, aiMark, huMark, false, -Infinity, Infinity, 0);
    board[idx] = null;

    if (score > best) {
      best    = score;
      bestIdx = idx;
    }
  }

  return bestIdx;
}

// ============================================================
// MEDIUM AI — Basic strategic moves
// ============================================================

/**
 * Find a winning or blocking move for a given player.
 * Scans WIN_COMBOS for any two-in-a-row with the third empty.
 * @param {Array}  board
 * @param {string} player  Player to win/block for
 * @returns {number|null}  Index to play, or null if none
 */
function findStrategicMove(board, player) {
  for (const combo of WIN_COMBOS) {
    const vals  = combo.map(i => board[i]);
    const count = vals.filter(v => v === player).length;
    const empty = vals.findIndex(v => v === null);
    if (count === 2 && empty !== -1) return combo[empty];
  }
  return null;
}

/**
 * Medium difficulty AI: 50% random, 50% strategic.
 * Strategic: first try to win, then try to block.
 * @param {Array} board
 * @returns {number} Move index
 */
function getMediumMove(board) {
  if (Math.random() < 0.5) {
    // Random move
    const empty = emptyCells(board);
    return empty[Math.floor(Math.random() * empty.length)];
  }

  // Try to win
  const winMove = findStrategicMove(board, 'O');
  if (winMove !== null) return winMove;

  // Try to block
  const blockMove = findStrategicMove(board, 'X');
  if (blockMove !== null) return blockMove;

  // Fallback to random
  const empty = emptyCells(board);
  return empty[Math.floor(Math.random() * empty.length)];
}

/**
 * Easy difficulty AI: purely random valid move.
 * @param {Array} board
 * @returns {number} Move index
 */
function getEasyMove(board) {
  const empty = emptyCells(board);
  return empty[Math.floor(Math.random() * empty.length)];
}

// ============================================================
// UI HELPERS
// ============================================================

/** Update the status indicator text and dot color */
function updateStatus(text, dotClass = '') {
  statusText.textContent = text;
  statusDot.className    = 'status-dot' + (dotClass ? ' ' + dotClass : '');
}

/** Show AI thinking animation in status */
function showThinkingStatus() {
  statusText.innerHTML = 'AI Thinking<span class="thinking-dots"><span></span><span></span><span></span></span>';
  statusDot.className  = 'status-dot o';
}

/** Animate score number bump */
function bumpScore(el) {
  el.classList.remove('bump');
  void el.offsetWidth; // reflow
  el.classList.add('bump');
}

/** Refresh displayed scores */
function renderScores() {
  scoreXEl.textContent    = state.scores.X;
  scoreOEl.textContent    = state.scores.O;
  scoreDrawEl.textContent = state.scores.draw;
}

/** Show result overlay */
function showOverlay(emoji, title, sub) {
  overlayEmoji.textContent = emoji;
  overlayTitle.textContent = title;
  overlaySub.textContent   = sub;
  overlay.classList.add('show');
}

/** Hide result overlay */
function hideOverlay() {
  overlay.classList.remove('show');
}

/** Highlight winning cells */
function highlightWinners(combo) {
  combo.forEach(i => cells[i].classList.add('winner'));
}

/** Render a mark on a cell with animation */
function renderMark(index, player) {
  const cell = cells[index];
  cell.classList.add(player.toLowerCase(), 'taken');
  cell.innerHTML = `<span class="cell-symbol">${player}</span>`;
}

/** Disable the entire board */
function disableBoard() {
  boardEl.classList.add('disabled');
}

/** Enable the board */
function enableBoard() {
  boardEl.classList.remove('disabled');
}

// ============================================================
// GAME FLOW
// ============================================================

/**
 * Handle the end of a game (win or draw).
 * @param {string|null} winner  'X', 'O', or null for draw
 * @param {number[]|null} combo  Winning indices or null
 */
function endGame(winner, combo) {
  state.gameOver = true;
  disableBoard();

  if (winner) {
    highlightWinners(combo);
    state.scores[winner]++;
    renderScores();
    bumpScore(winner === 'X' ? scoreXEl : scoreOEl);

    if (state.mode === 'pvp') {
      updateStatus(`Player ${winner} wins!`, winner.toLowerCase());
      setTimeout(() => showOverlay('🏆', `PLAYER ${winner} WINS!`, 'Well played!'), 600);
      SFX.win();
    } else {
      // AI mode
      if (winner === 'X') {
        updateStatus('You win! 🎉', 'x');
        setTimeout(() => showOverlay('🎉', 'YOU WIN!', "The AI couldn't stop you!"), 600);
        SFX.win();
      } else {
        updateStatus('AI wins!', 'o');
        setTimeout(() => showOverlay('🤖', 'AI WINS!', 'Better luck next time…'), 600);
        SFX.lose();
      }
    }
  } else {
    // Draw
    state.scores.draw++;
    renderScores();
    bumpScore(scoreDrawEl);
    updateStatus("It's a draw!", 'draw');
    setTimeout(() => showOverlay('🤝', "IT'S A DRAW!", 'Nobody wins this round.'), 400);
    SFX.draw();
  }
}

/**
 * Core move handler — places a mark, checks win/draw.
 * @param {number} index  Cell index 0–8
 * @param {string} player 'X' or 'O'
 */
function makeMove(index, player) {
  if (state.board[index] !== null || state.gameOver) return;

  state.board[index] = player;
  renderMark(index, player);

  // Play sound
  player === 'X' ? SFX.place() : SFX.placeO();

  // Check for win
  const winCombo = checkWin(state.board, player);
  if (winCombo) {
    endGame(player, winCombo);
    return;
  }

  // Check for draw
  if (isBoardFull(state.board)) {
    endGame(null, null);
    return;
  }

  // Switch turn
  state.current = player === 'X' ? 'O' : 'X';

  if (state.mode === 'pvp') {
    updateStatus(`Player ${state.current}'s turn`, state.current.toLowerCase());
  } else {
    // AI mode — after human move, trigger AI
    if (state.current === 'O') {
      triggerAI();
    } else {
      updateStatus("Your turn (X)", 'x');
    }
  }
}

/**
 * Trigger the AI to pick and play a move.
 * Uses setTimeout to give a brief "thinking" delay for UX.
 */
function triggerAI() {
  if (state.gameOver || state.aiThinking) return;

  state.aiThinking = true;
  disableBoard();
  showThinkingStatus();

  // Delay varies by difficulty for feel
  const delay = {
    easy  : 300,
    medium: 450,
    hard  : 650,
  }[state.difficulty];

  setTimeout(() => {
    if (state.gameOver) { state.aiThinking = false; return; }

    let move;
    const boardCopy = [...state.board]; // Minimax mutates — pass a copy

    // Select AI strategy based on difficulty
    switch (state.difficulty) {
      case 'easy'  : move = getEasyMove(boardCopy);   break;
      case 'medium': move = getMediumMove(boardCopy);  break;
      case 'hard'  : move = getBestMove(boardCopy);    break;
    }

    state.aiThinking = false;
    enableBoard();

    if (move !== undefined && move !== null) {
      makeMove(move, 'O');
    }
  }, delay);
}

/**
 * Start / restart the game (keeps scores intact).
 */
function restartGame() {
  state.board     = Array(9).fill(null);
  state.current   = 'X';
  state.gameOver  = false;
  state.aiThinking = false;

  // Clear board UI
  cells.forEach(cell => {
    cell.className    = 'cell';
    cell.innerHTML    = '';
  });

  enableBoard();
  hideOverlay();

  if (state.mode === 'pvp') {
    updateStatus("Player X's turn", 'x');
  } else {
    updateStatus("Your turn (X)", 'x');
  }
}

/**
 * Full reset: clear scores too.
 */
function resetAll() {
  state.scores = { X: 0, O: 0, draw: 0 };
  renderScores();
  restartGame();
}

// ============================================================
// EVENT LISTENERS
// ============================================================

// Cell clicks
cells.forEach(cell => {
  cell.addEventListener('click', () => {
    const idx = parseInt(cell.dataset.index);

    if (state.gameOver || state.aiThinking || state.board[idx] !== null) return;

    // In AI mode, human only plays X
    if (state.mode === 'ai' && state.current !== 'X') return;

    makeMove(idx, state.current);
  });
});

// Mode switch (PvP / AI)
modeTabs.forEach(tab => {
  tab.addEventListener('click', () => {
    const newMode = tab.dataset.mode;
    if (newMode === state.mode) return;

    modeTabs.forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    state.mode = newMode;

    // Show/hide difficulty section
    if (newMode === 'ai') {
      diffSection.classList.remove('hidden');
      labelXEl.textContent = 'YOU (X)';
      labelOEl.textContent = 'AI (O)';
    } else {
      diffSection.classList.add('hidden');
      labelXEl.textContent = 'PLAYER X';
      labelOEl.textContent = 'PLAYER O';
    }

    resetAll();
  });
});

// Difficulty switch
diffBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const diff = btn.dataset.diff;

    // Visual feedback: switch difficulty
    diffBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.difficulty = diff;

    restartGame(); // Reset current game when difficulty changes
  });
});

// Restart button
restartBtn.addEventListener('click', restartGame);

// Reset scores button
resetBtn.addEventListener('click', resetAll);

// Play Again (overlay button)
playAgainBtn.addEventListener('click', restartGame);

// Dark/Light theme toggle
themeToggle.addEventListener('click', () => {
  const html = document.documentElement;
  const isDark = html.dataset.theme === 'dark';
  html.dataset.theme = isDark ? 'light' : 'dark';
  themeIcon.textContent = isDark ? '🌙' : '☀';
});

// ============================================================
// INIT
// ============================================================

// Set initial state
diffSection.classList.add('hidden'); // PvP is default — no difficulty shown
renderScores();
updateStatus("Player X's turn", 'x');
