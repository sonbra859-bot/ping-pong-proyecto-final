  (function() {
            // ────────────────────────────────────
            // DOM ELEMENTS
            // ────────────────────────────────────
            const canvas = document.getElementById('gameCanvas');
            const ctx = canvas.getContext('2d');
            const overlay = document.getElementById('overlay');
            const overlayMessage = document.getElementById('overlayMessage');
            const overlaySub = document.getElementById('overlaySub');
            const overlayBtn = document.getElementById('overlayBtn');
            const playerScoreEl = document.getElementById('playerScore');
            const aiScoreEl = document.getElementById('aiScore');
            const playerPanel = document.getElementById('playerPanel');
            const aiPanel = document.getElementById('aiPanel');
            const gameContainer = document.getElementById('gameContainer');

            // ────────────────────────────────────
            // AUDIO (Web Audio API – simple synth)
            // ────────────────────────────────────
            let audioCtx = null;

            function getAudioCtx() {
                if (!audioCtx) {
                    audioCtx = new(window.AudioContext || window.webkitAudioContext)();
                }
                if (audioCtx.state === 'suspended') audioCtx.resume();
                return audioCtx;
            }

            function playBeep(freq, duration, type = 'square', vol = 0.06, glideTo = null) {
                try {
                    const ctx = getAudioCtx();
                    const t = ctx.currentTime;
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = type;
                    osc.frequency.setValueAtTime(freq, t);
                    if (glideTo) osc.frequency.linearRampToValueAtTime(glideTo, t + duration);
                    gain.gain.setValueAtTime(vol, t);
                    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(t);
                    osc.stop(t + duration + 0.01);
                } catch (e) {
                    // silent fail
                }
            }

            function sfxPaddleHit() { playBeep(520, 0.08, 'square', 0.07, 780); }

            function sfxWallHit() { playBeep(340, 0.06, 'triangle', 0.05, 260); }

            function sfxScore() { playBeep(180, 0.2, 'sawtooth', 0.08, 80);
                setTimeout(() => playBeep(120, 0.25, 'triangle', 0.06), 180); }

            function sfxGameOver() {
                playBeep(400, 0.15, 'square', 0.08, 200);
                setTimeout(() => playBeep(300, 0.15, 'square', 0.07, 150), 150);
                setTimeout(() => playBeep(200, 0.3, 'triangle', 0.09, 80), 300);
            }

            function sfxStart() { playBeep(660, 0.1, 'square', 0.06, 880);
                setTimeout(() => playBeep(880, 0.12, 'square', 0.07, 1100), 100); }

            // ────────────────────────────────────
            // GAME STATE
            // ────────────────────────────────────
            const WIN_SCORE = 11;
            const WIN_DIFF = 2;

            let gameState = 'start'; // 'start' | 'playing' | 'paused' | 'gameover'
            let playerScore = 0;
            let aiScore = 0;
            let winner = null;

            // ────────────────────────────────────
            // GAME OBJECTS
            // ────────────────────────────────────
            const CANVAS_W = 800;
            const CANVAS_H = 500;
            const PADDLE_W = 14;
            const PADDLE_H = 100;
            const PADDLE_CORNER = 8;
            const BALL_RADIUS = 8;
            const PADDLE_MARGIN = 35;
            const BASE_BALL_SPEED = 420;
            const MAX_BALL_SPEED = 700;
            const SPEED_INCREMENT = 18;

            let playerPaddle = {
                x: PADDLE_MARGIN,
                y: CANVAS_H / 2 - PADDLE_H / 2,
                w: PADDLE_W,
                h: PADDLE_H,
                targetY: CANVAS_H / 2 - PADDLE_H / 2,
                color: '#00e5ff',
                glowColor: 'rgba(0,229,255,0.7)',
            };

            let aiPaddle = {
                x: CANVAS_W - PADDLE_MARGIN - PADDLE_W,
                y: CANVAS_H / 2 - PADDLE_H / 2,
                w: PADDLE_W,
                h: PADDLE_H,
                targetY: CANVAS_H / 2 - PADDLE_H / 2,
                color: '#ff4081',
                glowColor: 'rgba(255,64,129,0.7)',
                aiSpeed: 340,
                aiReactionZone: 300,
                aiNoise: 0,
                aiNoiseTimer: 0,
            };

            let ball = {
                x: CANVAS_W / 2,
                y: CANVAS_H / 2,
                radius: BALL_RADIUS,
                vx: 0,
                vy: 0,
                speed: BASE_BALL_SPEED,
                color: '#ffffff',
                glowColor: 'rgba(255,255,255,0.8)',
                trail: [],
                maxTrail: 14,
            };

            let particles = [];
            let screenShake = 0;
            let shakeX = 0;
            let shakeY = 0;

            // ────────────────────────────────────
            // PARTICLE SYSTEM
            // ────────────────────────────────────
            function spawnParticles(x, y, count, color, spread = 3, life = 0.5) {
                for (let i = 0; i < count; i++) {
                    particles.push({
                        x: x,
                        y: y,
                        vx: (Math.random() - 0.5) * spread * 60,
                        vy: (Math.random() - 0.5) * spread * 60,
                        life: life + Math.random() * 0.3,
                        maxLife: life + 0.3,
                        radius: 1.5 + Math.random() * 3,
                        color: color,
                        decay: 0.96 + Math.random() * 0.03,
                    });
                }
                // Cap particles
                if (particles.length > 200) particles.splice(0, particles.length - 200);
            }

            function updateParticles(dt) {
                for (let i = particles.length - 1; i >= 0; i--) {
                    const p = particles[i];
                    p.x += p.vx * dt;
                    p.y += p.vy * dt;
                    p.life -= dt;
                    p.radius *= p.decay;
                    if (p.life <= 0 || p.radius < 0.2) {
                        particles.splice(i, 1);
                    }
                }
            }

            function drawParticles(ctx) {
                for (const p of particles) {
                    const alpha = Math.max(0, p.life / p.maxLife);
                    ctx.save();
                    ctx.globalAlpha = alpha;
                    ctx.shadowColor = p.color;
                    ctx.shadowBlur = 8 * alpha;
                    ctx.fillStyle = p.color;
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();
                }
            }

            // ────────────────────────────────────
            // BALL RESET & SERVE
            // ────────────────────────────────────
            function resetBall(serveDirection) {
                ball.x = CANVAS_W / 2;
                ball.y = CANVAS_H / 2;
                ball.speed = BASE_BALL_SPEED;
                ball.trail = [];
                const angle = (Math.random() - 0.5) * 0.8; // ±~23°
                const dir = serveDirection || (Math.random() < 0.5 ? 1 : -1);
                ball.vx = Math.cos(angle) * ball.speed * dir;
                ball.vy = Math.sin(angle) * ball.speed;
                // Ensure minimum horizontal component
                if (Math.abs(ball.vx) < ball.speed * 0.5) {
                    ball.vx = (ball.vx > 0 ? 1 : -1) * ball.speed * 0.5;
                    ball.vy = (Math.random() - 0.5) * ball.speed * 1.2;
                }
            }

            function resetPaddles() {
                playerPaddle.y = CANVAS_H / 2 - PADDLE_H / 2;
                playerPaddle.targetY = playerPaddle.y;
                aiPaddle.y = CANVAS_H / 2 - PADDLE_H / 2;
                aiPaddle.targetY = aiPaddle.y;
                aiPaddle.aiNoise = 0;
                aiPaddle.aiNoiseTimer = 0;
            }

            function fullReset() {
                playerScore = 0;
                aiScore = 0;
                winner = null;
                updateScoreDisplay();
                resetPaddles();
                resetBall(Math.random() < 0.5 ? 1 : -1);
                particles = [];
                screenShake = 0;
            }

            // ────────────────────────────────────
            // SCORE DISPLAY
            // ────────────────────────────────────
            function updateScoreDisplay() {
                playerScoreEl.textContent = playerScore;
                aiScoreEl.textContent = aiScore;
            }

            function pulseScorePanel(panel) {
                panel.classList.remove('score-pulse');
                void panel.offsetWidth;
                panel.classList.add('score-pulse');
            }

            // ────────────────────────────────────
            // COLLISION DETECTION
            // ────────────────────────────────────
            function ballPaddleCollision(ballObj, paddle) {
                const bx = ballObj.x;
                const by = ballObj.y;
                const br = ballObj.radius;
                const px = paddle.x;
                const py = paddle.y;
                const pw = paddle.w;
                const ph = paddle.h;

                // Closest point on paddle to ball center
                const closestX = Math.max(px, Math.min(bx, px + pw));
                const closestY = Math.max(py, Math.min(by, py + ph));
                const distX = bx - closestX;
                const distY = by - closestY;
                const dist = Math.sqrt(distX * distX + distY * distY);

                if (dist <= br) {
                    // Calculate relative hit position (-1 to 1)
                    const relativeHit = (by - (py + ph / 2)) / (ph / 2);
                    const clampedHit = Math.max(-1, Math.min(1, relativeHit));
                    const maxAngle = Math.PI / 3.2; // ~56°
                    const angle = clampedHit * maxAngle;

                    const direction = (bx < CANVAS_W / 2) ? 1 : -1;
                    ballObj.speed = Math.min(MAX_BALL_SPEED, ballObj.speed + SPEED_INCREMENT);
                    ballObj.vx = Math.cos(angle) * ballObj.speed * direction;
                    ballObj.vy = Math.sin(angle) * ballObj.speed;

                    // Push ball out of paddle
                    if (direction === 1) {
                        ballObj.x = px + pw + br + 1;
                    } else {
                        ballObj.x = px - br - 1;
                    }
                    ballObj.y = Math.max(br, Math.min(CANVAS_H - br, ballObj.y));

                    return true;
                }
                return false;
            }

            // ────────────────────────────────────
            // AI LOGIC
            // ────────────────────────────────────
            function updateAI(dt) {
                // AI reaction: only track when ball is moving toward AI
                const ballMovingTowardAI = ball.vx > 0;
                const ballInReactionZone = ball.x > CANVAS_W - aiPaddle.aiReactionZone;

                if (ballMovingTowardAI && ballInReactionZone) {
                    // Add noise periodically
                    aiPaddle.aiNoiseTimer -= dt;
                    if (aiPaddle.aiNoiseTimer <= 0) {
                        aiPaddle.aiNoise = (Math.random() - 0.5) * 55;
                        aiPaddle.aiNoiseTimer = 0.3 + Math.random() * 0.7;
                    }
                    aiPaddle.targetY = ball.y - PADDLE_H / 2 + aiPaddle.aiNoise;
                } else if (!ballMovingTowardAI) {
                    // Slowly return to center when ball is moving away
                    aiPaddle.targetY = CANVAS_H / 2 - PADDLE_H / 2;
                    aiPaddle.aiNoise *= 0.9;
                }

                // Clamp target
                aiPaddle.targetY = Math.max(0, Math.min(CANVAS_H - PADDLE_H, aiPaddle.targetY));

                // Move toward target
                const diff = aiPaddle.targetY - aiPaddle.y;
                const maxMove = aiPaddle.aiSpeed * dt;
                if (Math.abs(diff) < maxMove) {
                    aiPaddle.y = aiPaddle.targetY;
                } else {
                    aiPaddle.y += Math.sign(diff) * maxMove;
                }
                aiPaddle.y = Math.max(0, Math.min(CANVAS_H - PADDLE_H, aiPaddle.y));
            }

            // ────────────────────────────────────
            // GAME LOOP
            // ────────────────────────────────────
            let lastTime = 0;
            let animFrameId = null;

            function gameLoop(timestamp) {
                animFrameId = requestAnimationFrame(gameLoop);

                if (gameState !== 'playing') {
                    // Still render the scene
                    draw(timestamp);
                    lastTime = timestamp;
                    return;
                }

                let dt = (timestamp - lastTime) / 1000;
                if (dt <= 0) dt = 0.016;
                if (dt > 0.1) dt = 0.1; // Cap to avoid jumps
                lastTime = timestamp;

                update(dt);
                draw(timestamp);
            }

            function update(dt) {
                // Update player paddle (smooth toward target)
                const playerDiff = playerPaddle.targetY - playerPaddle.y;
                const playerSmoothSpeed = 1400; // px/s smoothing
                if (Math.abs(playerDiff) < playerSmoothSpeed * dt) {
                    playerPaddle.y = playerPaddle.targetY;
                } else {
                    playerPaddle.y += Math.sign(playerDiff) * playerSmoothSpeed * dt;
                }
                playerPaddle.y = Math.max(0, Math.min(CANVAS_H - PADDLE_H, playerPaddle.y));

                // Update AI
                updateAI(dt);

                // Update ball trail
                ball.trail.push({ x: ball.x, y: ball.y, life: 0.15 });
                if (ball.trail.length > ball.maxTrail) ball.trail.shift();
                for (let t of ball.trail) t.life -= dt;
                ball.trail = ball.trail.filter(t => t.life > 0);

                // Move ball
                ball.x += ball.vx * dt;
                ball.y += ball.vy * dt;

                // Top/bottom wall collision
                if (ball.y - ball.radius <= 0) {
                    ball.y = ball.radius;
                    ball.vy = Math.abs(ball.vy);
                    sfxWallHit();
                    spawnParticles(ball.x, ball.y, 8, '#ffffff', 2, 0.35);
                    screenShake = Math.max(screenShake, 2);
                }
                if (ball.y + ball.radius >= CANVAS_H) {
                    ball.y = CANVAS_H - ball.radius;
                    ball.vy = -Math.abs(ball.vy);
                    sfxWallHit();
                    spawnParticles(ball.x, ball.y, 8, '#ffffff', 2, 0.35);
                    screenShake = Math.max(screenShake, 2);
                }

                // Paddle collisions
                let hitPaddle = false;
                if (ball.vx < 0 && ballPaddleCollision(ball, playerPaddle)) {
                    hitPaddle = true;
                    sfxPaddleHit();
                    spawnParticles(ball.x, ball.y, 18, playerPaddle.glowColor, 4, 0.5);
                    screenShake = Math.max(screenShake, 3);
                }
                if (ball.vx > 0 && ballPaddleCollision(ball, aiPaddle)) {
                    hitPaddle = true;
                    sfxPaddleHit();
                    spawnParticles(ball.x, ball.y, 18, aiPaddle.glowColor, 4, 0.5);
                    screenShake = Math.max(screenShake, 3);
                }

                // Scoring
                if (ball.x - ball.radius <= 0) {
                    // AI scores
                    aiScore++;
                    updateScoreDisplay();
                    pulseScorePanel(aiPanel);
                    sfxScore();
                    spawnParticles(ball.x, ball.y, 30, '#ff4081', 6, 0.7);
                    screenShake = Math.max(screenShake, 6);
                    checkWinCondition();
                    if (gameState === 'playing') {
                        resetBall(-1); // Serve toward player
                        resetPaddles();
                    }
                }
                if (ball.x + ball.radius >= CANVAS_W) {
                    // Player scores
                    playerScore++;
                    updateScoreDisplay();
                    pulseScorePanel(playerPanel);
                    sfxScore();
                    spawnParticles(ball.x, ball.y, 30, '#00e5ff', 6, 0.7);
                    screenShake = Math.max(screenShake, 6);
                    checkWinCondition();
                    if (gameState === 'playing') {
                        resetBall(1); // Serve toward AI
                        resetPaddles();
                    }
                }

                // Update particles
                updateParticles(dt);

                // Screen shake decay
                if (screenShake > 0) {
                    shakeX = (Math.random() - 0.5) * screenShake * 2;
                    shakeY = (Math.random() - 0.5) * screenShake * 2;
                    screenShake *= Math.pow(0.05, dt); // decay
                    if (screenShake < 0.3) screenShake = 0;
                } else {
                    shakeX = 0;
                    shakeY = 0;
                }
            }

            function checkWinCondition() {
                if (playerScore >= WIN_SCORE && playerScore - aiScore >= WIN_DIFF) {
                    gameState = 'gameover';
                    winner = 'player';
                    sfxGameOver();
                    showOverlay('¡GANASTE! 🏆', 'Eres el campeón del pingpong futurista', 'Jugar de nuevo');
                } else if (aiScore >= WIN_SCORE && aiScore - playerScore >= WIN_DIFF) {
                    gameState = 'gameover';
                    winner = 'ai';
                    sfxGameOver();
                    showOverlay('DERROTA 🤖', 'La IA te ha vencido... ¿revancha?', 'Revancha');
                }
            }

            // ────────────────────────────────────
            // DRAWING
            // ────────────────────────────────────
            function draw(timestamp) {
                ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

                // Apply screen shake
                ctx.save();
                if (screenShake > 0) {
                    ctx.translate(shakeX, shakeY);
                }

                // Background
                ctx.fillStyle = '#08081a';
                ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

                // Subtle grid on canvas
                ctx.strokeStyle = 'rgba(255,255,255,0.015)';
                ctx.lineWidth = 0.5;
                const gridSpacing = 40;
                for (let x = gridSpacing; x < CANVAS_W; x += gridSpacing) {
                    ctx.beginPath();
                    ctx.moveTo(x, 0);
                    ctx.lineTo(x, CANVAS_H);
                    ctx.stroke();
                }
                for (let y = gridSpacing; y < CANVAS_H; y += gridSpacing) {
                    ctx.beginPath();
                    ctx.moveTo(0, y);
                    ctx.lineTo(CANVAS_W, y);
                    ctx.stroke();
                }

                // Center line (dashed with glow)
                ctx.save();
                ctx.strokeStyle = 'rgba(255,255,255,0.08)';
                ctx.lineWidth = 1.5;
                ctx.setLineDash([16, 20]);
                ctx.shadowColor = 'rgba(255,255,255,0.15)';
                ctx.shadowBlur = 10;
                ctx.beginPath();
                ctx.moveTo(CANVAS_W / 2, 0);
                ctx.lineTo(CANVAS_W / 2, CANVAS_H);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.restore();

                // Center circle
                ctx.save();
                ctx.strokeStyle = 'rgba(255,255,255,0.05)';
                ctx.lineWidth = 1;
                ctx.shadowColor = 'rgba(255,255,255,0.08)';
                ctx.shadowBlur = 15;
                ctx.beginPath();
                ctx.arc(CANVAS_W / 2, CANVAS_H / 2, 70, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();

                // Ball trail
                for (const t of ball.trail) {
                    const alpha = Math.max(0, t.life / 0.15) * 0.35;
                    ctx.save();
                    ctx.globalAlpha = alpha;
                    ctx.fillStyle = ball.glowColor;
                    ctx.shadowColor = ball.glowColor;
                    ctx.shadowBlur = 6;
                    ctx.beginPath();
                    ctx.arc(t.x, t.y, ball.radius * 0.7, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();
                }

                // Ball
                ctx.save();
                // Outer glow
                const glowGrad = ctx.createRadialGradient(ball.x, ball.y, ball.radius * 0.5, ball.x, ball.y, ball
                    .radius * 3.5);
                glowGrad.addColorStop(0, 'rgba(255,255,255,0.9)');
                glowGrad.addColorStop(0.3, 'rgba(255,255,255,0.4)');
                glowGrad.addColorStop(0.6, 'rgba(200,220,255,0.1)');
                glowGrad.addColorStop(1, 'rgba(100,150,255,0)');
                ctx.fillStyle = glowGrad;
                ctx.shadowColor = 'rgba(255,255,255,0.8)';
                ctx.shadowBlur = 22;
                ctx.beginPath();
                ctx.arc(ball.x, ball.y, ball.radius * 3.5, 0, Math.PI * 2);
                ctx.fill();
                // Core
                ctx.shadowColor = '#ffffff';
                ctx.shadowBlur = 16;
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
                ctx.fill();
                // Bright center
                ctx.shadowBlur = 8;
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(ball.x, ball.y, ball.radius * 0.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();

                // Player paddle
                drawPaddle(playerPaddle);
                // AI paddle
                drawPaddle(aiPaddle);

                // Particles
                drawParticles(ctx);

                // Pause indicator
                if (gameState === 'paused') {
                    ctx.save();
                    ctx.fillStyle = 'rgba(0,0,0,0.55)';
                    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
                    ctx.fillStyle = '#ffffff';
                    ctx.font = '900 42px "Segoe UI", "Inter", system-ui, sans-serif';
                    ctx.textAlign = 'center';
                    ctx.shadowColor = 'rgba(255,215,64,0.7)';
                    ctx.shadowBlur = 30;
                    ctx.fillText('PAUSA', CANVAS_W / 2, CANVAS_H / 2 + 14);
                    ctx.shadowBlur = 0;
                    ctx.font = '500 14px "Segoe UI", "Inter", system-ui, sans-serif';
                    ctx.fillStyle = 'rgba(255,255,255,0.6)';
                    ctx.fillText('Presiona ESPACIO para continuar', CANVAS_W / 2, CANVAS_H / 2 + 50);
                    ctx.restore();
                }

                ctx.restore(); // screen shake restore
            }

            function drawPaddle(paddle) {
                ctx.save();
                // Glow
                ctx.shadowColor = paddle.glowColor;
                ctx.shadowBlur = 18;
                // Gradient fill
                const grad = ctx.createLinearGradient(paddle.x, paddle.y, paddle.x + paddle.w, paddle.y);
                grad.addColorStop(0, paddle.color);
                grad.addColorStop(0.5, '#ffffff');
                grad.addColorStop(1, paddle.color);
                ctx.fillStyle = grad;
                // Rounded rect
                roundRect(ctx, paddle.x, paddle.y, paddle.w, paddle.h, PADDLE_CORNER);
                ctx.fill();
                // Inner bright line
                ctx.shadowBlur = 6;
                ctx.fillStyle = 'rgba(255,255,255,0.5)';
                roundRect(ctx, paddle.x + paddle.w * 0.25, paddle.y + 4, paddle.w * 0.5, paddle.h - 8, PADDLE_CORNER / 2);
                ctx.fill();
                ctx.restore();
            }

            function roundRect(ctx, x, y, w, h, r) {
                ctx.beginPath();
                ctx.moveTo(x + r, y);
                ctx.lineTo(x + w - r, y);
                ctx.quadraticCurveTo(x + w, y, x + w, y + r);
                ctx.lineTo(x + w, y + h - r);
                ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
                ctx.lineTo(x + r, y + h);
                ctx.quadraticCurveTo(x, y + h, x, y + h - r);
                ctx.lineTo(x, y + r);
                ctx.quadraticCurveTo(x, y, x + r, y);
                ctx.closePath();
            }

            // ────────────────────────────────────
            // OVERLAY MANAGEMENT
            // ────────────────────────────────────
            function showOverlay(message, sub, btnText) {
                overlayMessage.textContent = message;
                overlaySub.textContent = sub;
                overlayBtn.textContent = btnText || 'Iniciar';
                overlay.classList.remove('hidden');
                overlayBtn.style.display = 'inline-block';
            }

            function hideOverlay() {
                overlay.classList.add('hidden');
            }

            // ────────────────────────────────────
            // INPUT HANDLING
            // ────────────────────────────────────
            let mouseActive = false;
            let keysPressed = {};

            function getCanvasRelativeY(clientY) {
                const rect = canvas.getBoundingClientRect();
                const scaleY = CANVAS_H / rect.height;
                return (clientY - rect.top) * scaleY;
            }

            // Mouse
            canvas.addEventListener('mousemove', (e) => {
                if (gameState === 'playing') {
                    mouseActive = true;
                    const relY = getCanvasRelativeY(e.clientY);
                    playerPaddle.targetY = relY - PADDLE_H / 2;
                    playerPaddle.targetY = Math.max(0, Math.min(CANVAS_H - PADDLE_H, playerPaddle.targetY));
                }
            });

            canvas.addEventListener('mouseenter', () => {
                if (gameState === 'playing') mouseActive = true;
            });

            canvas.addEventListener('mouseleave', () => {
                mouseActive = false;
            });

            // Touch
            canvas.addEventListener('touchmove', (e) => {
                e.preventDefault();
                if (gameState === 'playing') {
                    mouseActive = true;
                    const relY = getCanvasRelativeY(e.touches[0].clientY);
                    playerPaddle.targetY = relY - PADDLE_H / 2;
                    playerPaddle.targetY = Math.max(0, Math.min(CANVAS_H - PADDLE_H, playerPaddle.targetY));
                }
            }, { passive: false });

            canvas.addEventListener('touchstart', (e) => {
                e.preventDefault();
                if (gameState === 'playing') {
                    mouseActive = true;
                    const relY = getCanvasRelativeY(e.touches[0].clientY);
                    playerPaddle.targetY = relY - PADDLE_H / 2;
                    playerPaddle.targetY = Math.max(0, Math.min(CANVAS_H - PADDLE_H, playerPaddle.targetY));
                }
            }, { passive: false });

            canvas.addEventListener('touchend', () => {
                mouseActive = false;
            });

            // Keyboard
            window.addEventListener('keydown', (e) => {
                keysPressed[e.key.toLowerCase()] = true;

                if (e.key === ' ' || e.code === 'Space') {
                    e.preventDefault();
                    if (gameState === 'playing') {
                        gameState = 'paused';
                        showOverlay('PAUSA', 'Presiona ESPACIO para continuar', 'Continuar');
                        overlayBtn.onclick = () => resumeGame();
                    } else if (gameState === 'paused') {
                        resumeGame();
                    } else if (gameState === 'start' || gameState === 'gameover') {
                        startGame();
                    }
                }

                if (e.key.toLowerCase() === 'r' && gameState === 'gameover') {
                    startGame();
                }
            });

            window.addEventListener('keyup', (e) => {
                keysPressed[e.key.toLowerCase()] = false;
            });

            // Overlay button
            overlayBtn.addEventListener('click', () => {
                if (gameState === 'paused') {
                    resumeGame();
                } else {
                    startGame();
                }
            });

            // Also allow clicking canvas to start/resume
            canvas.addEventListener('click', (e) => {
                if (gameState === 'start' || gameState === 'gameover') {
                    startGame();
                } else if (gameState === 'paused') {
                    resumeGame();
                }
            });

            function resumeGame() {
                if (gameState === 'paused') {
                    gameState = 'playing';
                    hideOverlay();
                    lastTime = performance.now();
                }
            }

            function startGame() {
                fullReset();
                gameState = 'playing';
                hideOverlay();
                lastTime = performance.now();
                sfxStart();
            }

            // Handle keyboard paddle movement (W/S or arrows)
            function handleKeyboardInput(dt) {
                if (!mouseActive && gameState === 'playing') {
                    const moveSpeed = 550;
                    if (keysPressed['w'] || keysPressed['arrowup']) {
                        playerPaddle.targetY -= moveSpeed * dt;
                    }
                    if (keysPressed['s'] || keysPressed['arrowdown']) {
                        playerPaddle.targetY += moveSpeed * dt;
                    }
                    playerPaddle.targetY = Math.max(0, Math.min(CANVAS_H - PADDLE_H, playerPaddle.targetY));
                }
            }

            // ────────────────────────────────────
            // ENHANCED GAME LOOP WITH KEYBOARD
            // ────────────────────────────────────
            const originalUpdate = update;
            update = function(dt) {
                handleKeyboardInput(dt);
                originalUpdate(dt);
            };

            // ────────────────────────────────────
            // RESIZE HANDLING
            // ────────────────────────────────────
            function handleResize() {
                const containerWidth = gameContainer.clientWidth - 32;
                const maxWidth = Math.min(containerWidth, 800);
                canvas.style.width = maxWidth + 'px';
                canvas.style.height = 'auto';
            }

            window.addEventListener('resize', handleResize);
            handleResize();

            // ────────────────────────────────────
            // VISIBILITY CHANGE (pause when tab hidden)
            // ────────────────────────────────────
            document.addEventListener('visibilitychange', () => {
                if (document.hidden && gameState === 'playing') {
                    gameState = 'paused';
                    showOverlay('PAUSA', 'Vuelve para continuar jugando', 'Continuar');
                    overlayBtn.onclick = () => resumeGame();
                }
            });

            // ────────────────────────────────────
            // INITIAL SETUP
            // ────────────────────────────────────
            function init() {
                resetBall(Math.random() < 0.5 ? 1 : -1);
                resetPaddles();
                updateScoreDisplay();
                gameState = 'start';
                showOverlay('PINGPONG 2026', 'Mueve el ratón o toca la pantalla para jugar', '▶ Iniciar');
                overlayBtn.onclick = () => startGame();
                lastTime = performance.now();
                animFrameId = requestAnimationFrame(gameLoop);
            }

            init();

            console.log('🏓 PINGPONG 2026 — Futuristic Arena listo');
            console.log('🖱  Controla con ratón/touch o teclas W/S');
            console.log('🛑  Espacio para pausar | R para reiniciar');
            console.log('🎯  Gana el primero en llegar a ' + WIN_SCORE + ' con ' + WIN_DIFF + ' de ventaja');
            console.log('🚀  Despliega en Vercel: solo sube este archivo como index.html');
        })();
   