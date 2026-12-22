(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const WIDTH = 1280;
  const HEIGHT = 720;

  // Lighthouse & Capstan position on the coastal cliff
  const LIGHTHOUSE = {
    x: 190,
    y: 235,
    baseY: 540,
    beamOriginX: 190,
    beamOriginY: 222,
  };

  // Game state
  const STATE = {
    MENU: "menu",
    PLAYING: "playing",
    PAUSED: "paused",
    GAMEOVER: "gameover",
  };

  let gameState = STATE.MENU;
  let lastTime = 0;
  let elapsed = 0;
  let score = 0;
  let highScore = Number(localStorage.getItem("g1167_highscore") || 0);
  let lives = 3;
  let wave = 1;
  let shipsGuided = 0;
  let combo = 0;
  let screenShake = 0;
  let muted = false;

  // Capstan & Fresnel lens mechanics
  const capstan = {
    angle: 0.12, // radians, 0 = right, positive = down-right
    targetAngle: 0.12,
    angularVel: 0,
    wheelRotation: 0,
    focus: 100, // 0..100
    focusing: false,
    beamSpread: 0.22, // radians half-angle
    beamLength: 1180,
  };

  // Input state
  const keys = Object.create(null);
  const mouse = {
    x: WIDTH * 0.65,
    y: HEIGHT * 0.55,
    active: false,
    down: false,
  };

  // World entities
  let stars = [];
  let clouds = [];
  let ships = [];
  let particles = [];
  let floatingTexts = [];
  let spawnTimer = 1.5;

  // Reefs / rocks along the coast
  const REEFS = [
    { x: 255, y: 560, r: 34 },
    { x: 325, y: 615, r: 28 },
    { x: 220, y: 650, r: 38 },
  ];

  // Lightweight Web Audio synthesizer (no external assets)
  let audioCtx = null;
  function ensureAudio() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
  }

  function playTone(freq, duration, type = "sine", gainVal = 0.08) {
    if (muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  function initBackdrop() {
    stars = Array.from({ length: 85 }, () => ({
      x: Math.random() * WIDTH,
      y: Math.random() * 340,
      r: Math.random() * 1.6 + 0.5,
      twinkle: Math.random() * Math.PI * 2,
    }));

    clouds = Array.from({ length: 6 }, (_, i) => ({
      x: i * 240 + Math.random() * 80,
      y: 65 + Math.random() * 130,
      w: 150 + Math.random() * 120,
      h: 28 + Math.random() * 18,
      speed: 6 + Math.random() * 8,
    }));
  }

  function resetGame() {
    score = 0;
    lives = 3;
    wave = 1;
    shipsGuided = 0;
    combo = 0;
    screenShake = 0;
    ships = [];
    particles = [];
    floatingTexts = [];
    spawnTimer = 1.0;

    capstan.angle = 0.15;
    capstan.angularVel = 0;
    capstan.focus = 100;
    capstan.focusing = false;
  }

  function spawnShip() {
    const types = [
      { name: "Trawler", speed: 46, guideNeed: 2.2, color: "#9ec5ab", size: 1.0, pts: 100 },
      { name: "Clipper", speed: 68, guideNeed: 1.8, color: "#e9c46a", size: 0.9, pts: 150 },
      { name: "Freighter", speed: 34, guideNeed: 3.0, color: "#e76f51", size: 1.25, pts: 200 },
    ];
    const waveBoost = 1 + (wave - 1) * 0.08;
    const t = types[Math.floor(Math.random() * types.length)];
    const y = 455 + Math.random() * 215;

    ships.push({
      x: WIDTH + 70,
      y,
      vx: -t.speed * waveBoost,
      type: t.name,
      color: t.color,
      size: t.size,
      pts: t.pts,
      guideProgress: 0,
      guideNeed: t.guideNeed,
      guided: false,
      lit: false,
      bobPhase: Math.random() * Math.PI * 2,
      warned: false,
    });
  }

  function addFloatingText(x, y, text, color = "#ffd166") {
    floatingTexts.push({ x, y, text, color, life: 1.2, maxLife: 1.2 });
  }

  function spawnParticles(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 30 + Math.random() * 90;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 20,
        r: 2 + Math.random() * 3,
        color,
        life: 0.6 + Math.random() * 0.5,
        maxLife: 1.1,
      });
    }
  }

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function update(dt) {
    elapsed += dt;

    for (const c of clouds) {
      c.x += c.speed * dt;
      if (c.x - c.w > WIDTH) c.x = -c.w;
    }

    if (gameState !== STATE.PLAYING) return;

    if (screenShake > 0) screenShake = Math.max(0, screenShake - dt * 25);

    // Capstan rotation control
    const turnSpeed = 1.65;
    let manualTurn = 0;
    if (keys["ArrowLeft"] || keys["KeyA"]) manualTurn -= 1;
    if (keys["ArrowRight"] || keys["KeyD"]) manualTurn += 1;

    if (manualTurn !== 0) {
      mouse.active = false;
      capstan.angularVel = manualTurn * turnSpeed;
      capstan.angle += capstan.angularVel * dt;
    } else if (mouse.active) {
      const desired = Math.atan2(
        mouse.y - LIGHTHOUSE.beamOriginY,
        mouse.x - LIGHTHOUSE.beamOriginX
      );
      const diff = normalizeAngle(desired - capstan.angle);
      capstan.angularVel = Math.max(-2.6, Math.min(2.6, diff * 6));
      capstan.angle += capstan.angularVel * dt;
    } else {
      capstan.angularVel *= Math.pow(0.02, dt);
    }

    // Clamp beam to seaward arc
    capstan.angle = Math.max(-0.35, Math.min(0.85, capstan.angle));
    capstan.wheelRotation += capstan.angularVel * dt * 3.5;

    // Focus / boost Fresnel beam
    const wantsFocus = Boolean(keys["Space"] || mouse.down);
    if (wantsFocus && capstan.focus > 2) {
      capstan.focusing = true;
      capstan.focus = Math.max(0, capstan.focus - dt * 32);
    } else {
      capstan.focusing = false;
      capstan.focus = Math.min(100, capstan.focus + dt * 16);
    }

    capstan.beamSpread = capstan.focusing ? 0.13 : 0.22;
    const guideMultiplier = capstan.focusing ? 2.1 : 1.0;

    // Spawn ships
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnShip();
      const baseInterval = Math.max(1.3, 3.4 - wave * 0.22);
      spawnTimer = baseInterval + Math.random() * 1.1;
    }

    // Update ships
    for (let i = ships.length - 1; i >= 0; i--) {
      const s = ships[i];
      s.x += s.vx * dt;
      s.bobPhase += dt * 2.5;

      // Check if ship is inside Fresnel beam
      const dx = s.x - LIGHTHOUSE.beamOriginX;
      const dy = s.y - LIGHTHOUSE.beamOriginY;
      const dist = Math.hypot(dx, dy);
      const angleToShip = Math.atan2(dy, dx);
      const angleDiff = Math.abs(normalizeAngle(angleToShip - capstan.angle));

      s.lit = !s.guided && dist < capstan.beamLength && angleDiff <= capstan.beamSpread;

      if (s.lit) {
        s.guideProgress += dt * guideMultiplier;
        if (s.guideProgress >= s.guideNeed) {
          s.guided = true;
          combo += 1;
          const gained = s.pts + Math.min(combo - 1, 5) * 25;
          score += gained;
          shipsGuided += 1;
          if (shipsGuided % 6 === 0) {
            wave += 1;
            addFloatingText(WIDTH / 2, 160, `WAVE ${wave}`, "#8ecae6");
          }
          if (score > highScore) {
            highScore = score;
            localStorage.setItem("g1167_highscore", String(highScore));
          }
          addFloatingText(s.x, s.y - 32, `+${gained} GUIDED!`, "#ffd166");
          spawnParticles(s.x, s.y - 10, "#ffd166", 14);
          playTone(587.33, 0.16, "triangle", 0.09);
        }
      }

      // If guided, ship turns safely seaward (moves right/up-ish or fades out)
      if (s.guided) {
        s.vx = Math.abs(s.vx) * 0.6 + 80;
        if (s.x > WIDTH + 90) {
          ships.splice(i, 1);
          continue;
        }
      } else {
        // Check reef collision
        if (s.x < 335) {
          lives -= 1;
          combo = 0;
          screenShake = 10;
          spawnParticles(s.x, s.y, "#ff6b6b", 20);
          addFloatingText(s.x + 20, s.y - 30, "REEF IMPACT!", "#ff6b6b");
          playTone(130, 0.35, "sawtooth", 0.11);
          ships.splice(i, 1);

          if (lives <= 0) {
            gameState = STATE.GAMEOVER;
          }
          continue;
        }
      }
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    // Update floating texts
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y -= 28 * dt;
      ft.life -= dt;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }
  }

  function drawSkyAndSea() {
    // Night coastal sky
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 440);
    skyGrad.addColorStop(0, "#050d17");
    skyGrad.addColorStop(0.6, "#0c2238");
    skyGrad.addColorStop(1, "#163854");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, WIDTH, 440);

    // Stars
    for (const st of stars) {
      const alpha = 0.45 + 0.45 * Math.sin(elapsed * 2 + st.twinkle);
      ctx.fillStyle = `rgba(235, 245, 255, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Moon
    ctx.fillStyle = "rgba(255, 244, 214, 0.9)";
    ctx.beginPath();
    ctx.arc(1060, 105, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 244, 214, 0.14)";
    ctx.beginPath();
    ctx.arc(1060, 105, 58, 0, Math.PI * 2);
    ctx.fill();

    // Clouds
    ctx.fillStyle = "rgba(18, 44, 68, 0.55)";
    for (const c of clouds) {
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.w * 0.5, c.h * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ocean
    const seaGrad = ctx.createLinearGradient(0, 430, 0, HEIGHT);
    seaGrad.addColorStop(0, "#0b2b42");
    seaGrad.addColorStop(0.4, "#082032");
    seaGrad.addColorStop(1, "#04111c");
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, 430, WIDTH, HEIGHT - 430);

    // Animated wave crests
    ctx.strokeStyle = "rgba(142, 202, 230, 0.18)";
    ctx.lineWidth = 2;
    for (let row = 0; row < 6; row++) {
      const baseY = 455 + row * 44;
      ctx.beginPath();
      for (let x = 0; x <= WIDTH; x += 24) {
        const y = baseY + Math.sin(x * 0.02 + elapsed * (1.4 + row * 0.15) + row) * 4;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  function drawCoastAndLighthouse() {
    // Rocky cliff on left
    ctx.fillStyle = "#16202a";
    ctx.beginPath();
    ctx.moveTo(0, 720);
    ctx.lineTo(0, 430);
    ctx.lineTo(130, 445);
    ctx.lineTo(245, 520);
    ctx.lineTo(285, 620);
    ctx.lineTo(250, 720);
    ctx.closePath();
    ctx.fill();

    // Reefs
    for (const r of REEFS) {
      ctx.fillStyle = "#22303c";
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = "rgba(180, 220, 240, 0.25)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(r.x, r.y + 2, r.r + 5, Math.PI * 1.05, -0.05);
      ctx.stroke();
    }

    // Lighthouse tower
    const lx = LIGHTHOUSE.x;
    const by = LIGHTHOUSE.baseY;
    const ty = LIGHTHOUSE.y;

    ctx.fillStyle = "#d9e2ec";
    ctx.beginPath();
    ctx.moveTo(lx - 36, by);
    ctx.lineTo(lx - 22, ty + 20);
    ctx.lineTo(lx + 22, ty + 20);
    ctx.lineTo(lx + 36, by);
    ctx.closePath();
    ctx.fill();

    // Red coastal stripes
    ctx.fillStyle = "#c94a4a";
    ctx.beginPath();
    ctx.moveTo(lx - 31, by - 75);
    ctx.lineTo(lx - 27, by - 145);
    ctx.lineTo(lx + 27, by - 145);
    ctx.lineTo(lx + 31, by - 75);
    ctx.closePath();
    ctx.fill();

    // Lantern gallery
    ctx.fillStyle = "#243b53";
    ctx.fillRect(lx - 28, ty + 14, 56, 10);

    // Fresnel lantern room
    ctx.fillStyle = "rgba(255, 225, 130, 0.28)";
    ctx.fillRect(lx - 20, ty - 18, 40, 32);
    ctx.strokeStyle = "#c99a49";
    ctx.lineWidth = 2;
    ctx.strokeRect(lx - 20, ty - 18, 40, 32);

    // Roof dome
    ctx.fillStyle = "#1f2933";
    ctx.beginPath();
    ctx.arc(lx, ty - 18, 22, Math.PI, 0);
    ctx.fill();

    // Capstan wheel indicator on tower base
    const wx = lx;
    const wy = by - 36;
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(capstan.wheelRotation);
    ctx.strokeStyle = "#c99a49";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 23, Math.sin(a) * 23);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawFresnelBeam() {
    const ox = LIGHTHOUSE.beamOriginX;
    const oy = LIGHTHOUSE.beamOriginY;
    const a1 = capstan.angle - capstan.beamSpread;
    const a2 = capstan.angle + capstan.beamSpread;
    const len = capstan.beamLength;

    const grad = ctx.createRadialGradient(ox, oy, 10, ox, oy, len);
    const coreAlpha = capstan.focusing ? 0.44 : 0.28;
    grad.addColorStop(0, `rgba(255, 230, 140, ${coreAlpha})`);
    grad.addColorStop(0.55, "rgba(255, 210, 100, 0.12)");
    grad.addColorStop(1, "rgba(255, 210, 100, 0)");

    ctx.save();
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + Math.cos(a1) * len, oy + Math.sin(a1) * len);
    ctx.lineTo(ox + Math.cos(a2) * len, oy + Math.sin(a2) * len);
    ctx.closePath();
    ctx.fill();

    // Fresnel lens core glow
    ctx.fillStyle = capstan.focusing ? "#fff3b0" : "#ffd166";
    ctx.beginPath();
    ctx.arc(ox, oy, capstan.focusing ? 11 : 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawShips() {
    for (const s of ships) {
      const bobY = s.y + Math.sin(s.bobPhase) * 3;
      ctx.save();
      ctx.translate(s.x, bobY);
      ctx.scale(s.size, s.size);

      // Hull
      ctx.fillStyle = s.guided ? "#70e000" : s.color;
      ctx.beginPath();
      ctx.moveTo(-28, 0);
      ctx.lineTo(28, 0);
      ctx.lineTo(20, 13);
      ctx.lineTo(-22, 13);
      ctx.closePath();
      ctx.fill();

      // Cabin
      ctx.fillStyle = "#f1faee";
      ctx.fillRect(-10, -12, 18, 12);

      // Mast & navigation light
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(2, -12);
      ctx.lineTo(2, -26);
      ctx.stroke();

      ctx.fillStyle = s.lit ? "#ffd166" : "#ff595e";
      ctx.beginPath();
      ctx.arc(2, -27, 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Guidance progress bar when lit
      if (!s.guided && s.guideProgress > 0) {
        const pct = Math.min(1, s.guideProgress / s.guideNeed);
        ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
        ctx.fillRect(s.x - 24, bobY - 38, 48, 6);
        ctx.fillStyle = "#ffd166";
        ctx.fillRect(s.x - 24, bobY - 38, 48 * pct, 6);
      }
    }
  }

  function drawParticlesAndText() {
    for (const p of particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.font = "bold 16px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    for (const ft of floatingTexts) {
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawHUD() {
    // Top-left stats bar
    ctx.fillStyle = "rgba(7, 19, 30, 0.72)";
    ctx.fillRect(20, 18, 420, 54);
    ctx.strokeStyle = "rgba(201, 154, 73, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(20, 18, 420, 54);

    ctx.fillStyle = "#ffd166";
    ctx.font = "bold 18px Segoe UI, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`SCORE: ${score}`, 36, 44);

    ctx.fillStyle = "#93b0c4";
    ctx.font = "14px Segoe UI, sans-serif";
    ctx.fillText(`WAVE ${wave}  •  GUIDED ${shipsGuided}  •  BEST ${highScore}`, 36, 63);

    // Top-right lives & focus meter
    ctx.fillStyle = "rgba(7, 19, 30, 0.72)";
    ctx.fillRect(WIDTH - 320, 18, 300, 54);
    ctx.strokeRect(WIDTH - 320, 18, 300, 54);

    ctx.fillStyle = "#e8f1f5";
    ctx.font = "bold 14px Segoe UI, sans-serif";
    ctx.fillText(`COASTAL SAFETY:`, WIDTH - 304, 40);
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < lives ? "#ff6b6b" : "rgba(255,255,255,0.15)";
      ctx.beginPath();
      ctx.arc(WIDTH - 145 + i * 24, 35, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    // Focus bar
    ctx.fillStyle = "#93b0c4";
    ctx.font = "12px Segoe UI, sans-serif";
    ctx.fillText("LENS FOCUS", WIDTH - 304, 62);
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.fillRect(WIDTH - 215, 52, 175, 10);
    ctx.fillStyle = capstan.focusing ? "#fff3b0" : "#ffd166";
    ctx.fillRect(WIDTH - 215, 52, 175 * (capstan.focus / 100), 10);
  }

  function drawOverlay(title, subtitle, actionText) {
    ctx.fillStyle = "rgba(4, 11, 18, 0.72)";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.textAlign = "center";
    ctx.fillStyle = "#ffd166";
    ctx.font = "bold 52px Segoe UI, sans-serif";
    ctx.fillText(title, WIDTH / 2, HEIGHT / 2 - 55);

    ctx.fillStyle = "#e8f1f5";
    ctx.font = "20px Segoe UI, sans-serif";
    ctx.fillText(subtitle, WIDTH / 2, HEIGHT / 2);

    ctx.fillStyle = "#8ecae6";
    ctx.font = "bold 22px Segoe UI, sans-serif";
    ctx.fillText(actionText, WIDTH / 2, HEIGHT / 2 + 65);
  }

  function render() {
    ctx.save();
    if (screenShake > 0) {
      const sx = (Math.random() - 0.5) * screenShake;
      const sy = (Math.random() - 0.5) * screenShake;
      ctx.translate(sx, sy);
    }

    drawSkyAndSea();
    drawFresnelBeam();
    drawCoastAndLighthouse();
    drawShips();
    drawParticlesAndText();
    drawHUD();

    if (gameState === STATE.MENU) {
      drawOverlay(
        "G1167 FRESNEL CAPSTAN",
        "Rotate the lighthouse beam to guide vessels safely past the coastal reefs.",
        "Press SPACE or Click to Start"
      );
    } else if (gameState === STATE.PAUSED) {
      drawOverlay("PAUSED", "The capstan rests.", "Press P to Resume");
    } else if (gameState === STATE.GAMEOVER) {
      drawOverlay(
        "COASTLINE BREACHED",
        `Final Score: ${score}  •  Vessels Guided: ${shipsGuided}`,
        "Press SPACE or Click to Play Again"
      );
    }

    ctx.restore();
  }

  function loop(timestamp) {
    const dt = Math.min(0.05, (timestamp - lastTime) / 1000 || 0);
    lastTime = timestamp;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // Event listeners
  window.addEventListener("keydown", (e) => {
    keys[e.code] = true;
    if (e.code === "Space") {
      e.preventDefault();
      ensureAudio();
      if (gameState === STATE.MENU || gameState === STATE.GAMEOVER) {
        resetGame();
        gameState = STATE.PLAYING;
      }
    } else if (e.code === "KeyP" && (gameState === STATE.PLAYING || gameState === STATE.PAUSED)) {
      gameState = gameState === STATE.PLAYING ? STATE.PAUSED : STATE.PLAYING;
    } else if (e.code === "KeyM") {
      muted = !muted;
    }
  });

  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
  });

  canvas.addEventListener("mousemove", (e) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * WIDTH;
    mouse.y = ((e.clientY - rect.top) / rect.height) * HEIGHT;
    mouse.active = true;
  });

  canvas.addEventListener("mousedown", () => {
    ensureAudio();
    mouse.down = true;
    if (gameState === STATE.MENU || gameState === STATE.GAMEOVER) {
      resetGame();
      gameState = STATE.PLAYING;
    }
  });

  window.addEventListener("mouseup", () => {
    mouse.down = false;
  });

  initBackdrop();
  requestAnimationFrame(loop);
})();
