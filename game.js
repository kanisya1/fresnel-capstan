(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const WIDTH = 1280;
  const HEIGHT = 720;

  const LIGHTHOUSE = {
    x: 190,
    y: 235,
    baseY: 540,
    beamOriginX: 190,
    beamOriginY: 222,
  };

  const STATE = {
    MENU: "menu",
    LEVEL_SELECT: "level_select",
    INSTRUCTIONS: "instructions",
    PLAYING: "playing",
    PAUSED: "paused",
    GAMEOVER: "gameover",
    VICTORY: "victory",
  };

  const LEVELS = [
    { wave: 1, name: "Calm Cove", desc: "Gentle tides & steady trawlers", speedMult: 1.0 },
    { wave: 3, name: "Foggy Shoals", desc: "Faster clippers & tighter intervals", speedMult: 1.18 },
    { wave: 5, name: "Gale Force", desc: "Heavy freighters & brisk winds", speedMult: 1.35 },
    { wave: 7, name: "Tempest Reef", desc: "Relentless night traffic", speedMult: 1.55 },
  ];

  let gameState = STATE.MENU;
  let selectedLevelIdx = 0;
  let menuFocusIdx = 0;
  let activeButtons = [];

  let lastTime = 0;
  let elapsed = 0;
  let score = 0;
  let highScore = Number(localStorage.getItem("g1167_highscore") || 0);
  let unlockedLevel = Number(localStorage.getItem("g1167_unlocked") || 1);
  let totalCollectibles = Number(localStorage.getItem("g1167_collectibles") || 0);
  let bonusPoints = Number(localStorage.getItem("g1167_bonus") || 0);
  const todayStr = new Date().toISOString().slice(0, 10);
  let dailyClaimed = localStorage.getItem("g1167_daily") === todayStr;
  let bargeSpawnTimeout = null;
  let levelTimer = 90;
  let calmTideTimer = 0;
  let tensionOverloadTimer = 0;
  let collectibles = [];
  let lives = 3;
  let wave = 1;
  let currentLevel = 1;
  let level3BargesRemaining = 2;
  let level4BargesRemaining = 3;
  let shipsGuided = 0;
  let combo = 0;
  let screenShake = 0;
  let muted = false;

  const capstan = {
    angle: 0.12,
    angularVel: 0,
    wheelRotation: 0,
    focus: 100,
    focusing: false,
    beamSpread: 0.22,
    beamLength: 1180,
  };

  const keys = Object.create(null);
  const mouse = {
    x: WIDTH * 0.65,
    y: HEIGHT * 0.55,
    active: false,
    down: false,
  };

  let stars = [];
  let clouds = [];
  let rainDrops = [];
  let lightningAlpha = 0;
  let lightningTimer = 7;
  let ships = [];
  let barge = null;
  let particles = [];
  let floatingTexts = [];
  let spawnTimer = 1.5;

  const REEFS = [
    { x: 255, y: 560, r: 34 },
    { x: 325, y: 615, r: 28 },
    { x: 220, y: 650, r: 38 },
  ];

  const ANCHORS = [
    { id: 1, name: "North Shoal", x: 385, y: 485, stability: 0.85 },
    { id: 2, name: "Harbor Pier", x: 445, y: 660, stability: 1.0 },
    { id: 3, name: "Outer Reef", x: 580, y: 560, stability: 0.72 },
    { id: 4, name: "Deep Channel", x: 690, y: 645, stability: 0.65 },
  ];
  let selectedAnchorIdx = 1;
  let ratchetEngaged = true;
  let chainStatusText = "ENGAGED";
  let lastWarningTime = 0;

  const oceanCurrent = {
    dir: 1, // 1 = seaward (right), -1 = harborward (left)
    strength: 18,
    force: 18,
    timer: 11,
    label: "MODERATE",
  };

  // Web Audio synthesizer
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
    stars = Array.from({ length: 95 }, () => ({
      x: Math.random() * WIDTH,
      y: Math.random() * 340,
      r: Math.random() * 1.6 + 0.5,
      twinkle: Math.random() * Math.PI * 2,
    }));

    clouds = Array.from({ length: 6 }, (_, i) => ({
      x: i * 240 + Math.random() * 80,
      y: 65 + Math.random() * 130,
      w: 160 + Math.random() * 120,
      h: 28 + Math.random() * 18,
      speed: 6 + Math.random() * 8,
    }));

    rainDrops = Array.from({ length: 75 }, () => ({
      x: Math.random() * WIDTH,
      y: Math.random() * HEIGHT,
      len: 12 + Math.random() * 14,
      speed: 420 + Math.random() * 180,
    }));
  }

  function startNewGame(levelIdx = selectedLevelIdx) {
    if (bargeSpawnTimeout) {
      clearTimeout(bargeSpawnTimeout);
      bargeSpawnTimeout = null;
    }
    const lvl = LEVELS[levelIdx] || LEVELS[0];
    score = 0;
    lives = 3;
    wave = lvl.wave;
    currentLevel = levelIdx + 1;
    level3BargesRemaining = 2;
    level4BargesRemaining = 3;
    shipsGuided = 0;
    combo = 0;
    screenShake = 0;
    lastWarningTime = 0;
    levelTimer = currentLevel === 1 ? 90 : currentLevel === 2 ? 110 : currentLevel === 3 ? 125 : 150;
    calmTideTimer = 0;
    tensionOverloadTimer = 0;
    collectibles = [
      { x: 640, y: 495, collected: false, phase: 0 },
      { x: 880, y: 575, collected: false, phase: 1.5 },
    ];
    ships = [];
    particles = [];
    floatingTexts = [];
    spawnTimer = 0.9;

    if (currentLevel === 1) {
      oceanCurrent.dir = 1;
      oceanCurrent.strength = 12;
      oceanCurrent.force = 12;
      oceanCurrent.label = "MILD";
      oceanCurrent.timer = 999;
      selectedAnchorIdx = 0;
      ratchetEngaged = false;
    } else {
      oceanCurrent.timer = 10;
      ratchetEngaged = true;
    }

    capstan.angle = 0.15;
    capstan.angularVel = 0;
    capstan.focus = 100;
    capstan.focusing = false;
    spawnBarge();
    gameState = STATE.PLAYING;
    playTone(440, 0.12, "triangle", 0.08);
  }

  function spawnBarge() {
    const weights = [120, 180, 240];
    const w = currentLevel === 1 ? 120 : weights[Math.min(weights.length - 1, Math.floor((wave - 1) / 2))];
    const startX = currentLevel >= 2 ? 1180 : 1060;
    const dockX = currentLevel >= 2 ? 395 : 465;
    barge = {
      x: startX,
      y: 615,
      vx: 0,
      vy: 0,
      weight: w,
      bobPhase: 0,
      tilt: 0,
      docked: false,
      startX,
      dockX,
      tension: 0,
    };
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

  function isMenuScreen(state) {
    return (
      state === STATE.MENU ||
      state === STATE.LEVEL_SELECT ||
      state === STATE.INSTRUCTIONS ||
      state === STATE.PAUSED ||
      state === STATE.GAMEOVER ||
      state === STATE.VICTORY
    );
  }

  function getButtonsForState() {
    if (gameState === STATE.MENU) {
      const bx = WIDTH / 2 - 150;
      const btns = [
        { id: "play", label: "PLAY", x: bx, y: 270, w: 300, h: 50, action: () => startNewGame(selectedLevelIdx) },
        { id: "level", label: `LEVEL SELECT  (${LEVELS[selectedLevelIdx].name})`, x: bx, y: 334, w: 300, h: 50, action: () => { gameState = STATE.LEVEL_SELECT; menuFocusIdx = selectedLevelIdx; } },
        { id: "instructions", label: "INSTRUCTIONS", x: bx, y: 398, w: 300, h: 50, action: () => { gameState = STATE.INSTRUCTIONS; menuFocusIdx = 0; } },
        {
          id: "daily",
          label: dailyClaimed ? "DAILY REWARD: CLAIMED ✓" : "CLAIM DAILY REWARD (+500)",
          x: bx,
          y: 462,
          w: 300,
          h: 50,
          action: () => {
            if (!dailyClaimed) {
              dailyClaimed = true;
              localStorage.setItem("g1167_daily", todayStr);
              bonusPoints += 500;
              localStorage.setItem("g1167_bonus", String(bonusPoints));
              playTone(659.25, 0.2, "triangle", 0.1);
            }
          },
        },
        { id: "restart", label: "RESTART", x: bx, y: 526, w: 300, h: 50, action: () => startNewGame(0) },
      ];
      return btns;
    }
    if (gameState === STATE.LEVEL_SELECT) {
      const btns = LEVELS.map((lvl, idx) => {
        const locked = idx + 1 > unlockedLevel;
        return {
          id: `lvl_${idx}`,
          label: locked ? `SECTOR ${idx + 1}: LOCKED` : `SECTOR ${idx + 1}: ${lvl.name.toUpperCase()}`,
          sub: locked ? "Complete previous sector to unlock" : lvl.desc,
          x: WIDTH / 2 - 220,
          y: 235 + idx * 78,
          w: 440,
          h: 64,
          action: () => {
            if (locked) {
              playTone(150, 0.12, "sawtooth", 0.06);
              return;
            }
            selectedLevelIdx = idx;
            startNewGame(idx);
          },
        };
      });
      btns.push({
        id: "back",
        label: "BACK TO MENU",
        x: WIDTH / 2 - 130,
        y: 565,
        w: 260,
        h: 48,
        action: () => {
          gameState = STATE.MENU;
          menuFocusIdx = 1;
        },
      });
      return btns;
    }
    if (gameState === STATE.INSTRUCTIONS) {
      return [
        {
          id: "back",
          label: "BACK TO MENU",
          x: WIDTH / 2 - 140,
          y: 570,
          w: 280,
          h: 50,
          action: () => {
            gameState = STATE.MENU;
            menuFocusIdx = 2;
          },
        },
      ];
    }
    if (gameState === STATE.PAUSED) {
      const bx = WIDTH / 2 - 140;
      return [
        { id: "resume", label: "RESUME", x: bx, y: 310, w: 280, h: 52, action: () => { gameState = STATE.PLAYING; } },
        { id: "restart", label: "RESTART", x: bx, y: 378, w: 280, h: 52, action: () => startNewGame(selectedLevelIdx) },
        { id: "menu", label: "MAIN MENU", x: bx, y: 446, w: 280, h: 52, action: () => { gameState = STATE.MENU; menuFocusIdx = 0; } },
      ];
    }
    if (gameState === STATE.GAMEOVER || gameState === STATE.VICTORY) {
      const bx = WIDTH / 2 - 140;
      return [
        { id: "retry", label: "RETRY LEVEL", x: bx, y: 390, w: 280, h: 54, action: () => startNewGame(Math.min(LEVELS.length - 1, currentLevel - 1)) },
        { id: "menu", label: "MAIN MENU", x: bx, y: 460, w: 280, h: 54, action: () => { gameState = STATE.MENU; menuFocusIdx = 0; } },
      ];
    }
    return [];
  }

  function update(dt) {
    elapsed += dt;

    for (const c of clouds) {
      c.x += c.speed * dt;
      if (c.x - c.w > WIDTH) c.x = -c.w;
    }

    if (currentLevel >= 2) {
      for (const r of rainDrops) {
        r.x -= r.speed * 0.22 * dt;
        r.y += r.speed * dt;
        if (r.y > HEIGHT) {
          r.y = -20;
          r.x = Math.random() * (WIDTH + 120);
        }
      }
    }
    if (lightningAlpha > 0) lightningAlpha = Math.max(0, lightningAlpha - dt * 2.5);
    if (currentLevel >= 3 && gameState === STATE.PLAYING) {
      lightningTimer -= dt;
      if (lightningTimer <= 0) {
        lightningAlpha = 0.28;
        lightningTimer = 7 + Math.random() * 8;
      }
    }

    // Animate lighthouse beam gently on menu screens
    if (gameState === STATE.MENU || gameState === STATE.LEVEL_SELECT || gameState === STATE.INSTRUCTIONS) {
      capstan.angle = 0.22 + Math.sin(elapsed * 0.65) * 0.45;
      capstan.wheelRotation += dt * 0.8;
      capstan.beamSpread = 0.21;
      capstan.focusing = false;
      activeButtons = getButtonsForState();
      return;
    }

    if (gameState === STATE.PAUSED || gameState === STATE.GAMEOVER || gameState === STATE.VICTORY) {
      activeButtons = getButtonsForState();
      return;
    }

    activeButtons = [];

    // Level countdown timer
    levelTimer = Math.max(0, levelTimer - dt);
    if (levelTimer <= 0) {
      gameState = STATE.GAMEOVER;
      menuFocusIdx = 0;
      return;
    }
    if (calmTideTimer > 0) calmTideTimer = Math.max(0, calmTideTimer - dt);

    // Collectibles swept by Fresnel beam
    for (const col of collectibles) {
      if (col.collected) continue;
      col.phase += dt * 3;
      const dx = col.x - LIGHTHOUSE.beamOriginX;
      const dy = col.y - LIGHTHOUSE.beamOriginY;
      const dist = Math.hypot(dx, dy);
      const angleDiff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - capstan.angle));
      if (dist < capstan.beamLength && angleDiff <= capstan.beamSpread) {
        col.collected = true;
        totalCollectibles += 1;
        bonusPoints += 75;
        score += 75;
        localStorage.setItem("g1167_collectibles", String(totalCollectibles));
        localStorage.setItem("g1167_bonus", String(bonusPoints));
        addFloatingText(col.x, col.y - 16, "+75 ★ SEA STAR!", "#ffd166");
        playTone(740, 0.14, "sine", 0.09);
      }
    }

    if (screenShake > 0) screenShake = Math.max(0, screenShake - dt * 25);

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

    capstan.angle = Math.max(-0.35, Math.min(0.85, capstan.angle));
    capstan.wheelRotation += capstan.angularVel * dt * 3.5;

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

    // Update shifting ocean currents
    oceanCurrent.timer -= dt;
    if (oceanCurrent.timer <= 0) {
      oceanCurrent.dir = Math.random() < 0.65 ? 1 : -1;
      const levels = currentLevel >= 2
        ? [
            { s: 22, label: "MODERATE" },
            { s: 32, label: "STRONG" },
            { s: 42, label: "GALE" },
          ]
        : [
            { s: 10, label: "LIGHT" },
            { s: 20, label: "MODERATE" },
            { s: 32, label: "STRONG" },
          ];
      const pick = levels[Math.floor(Math.random() * levels.length)];
      oceanCurrent.strength = pick.s;
      oceanCurrent.label = pick.label;
      oceanCurrent.timer = (currentLevel >= 2 ? 7 : 10) + Math.random() * 4;
      addFloatingText(
        WIDTH / 2,
        125,
        `CURRENT SHIFT: ${pick.label} ${oceanCurrent.dir > 0 ? "SEAWARD →" : "← HARBORWARD"}`,
        "#8ecae6"
      );
    }
    const targetCurrentForce = oceanCurrent.dir * oceanCurrent.strength * (calmTideTimer > 0 ? 0.45 : 1.0);
    oceanCurrent.force += (targetCurrentForce - oceanCurrent.force) * Math.min(1, dt * 2.5);

    // Update Heavy Barge & Capstan Hauling Mechanics
    if (barge) {
      barge.bobPhase += dt * 2.2;
      barge.tilt = Math.sin(barge.bobPhase * 0.7) * 0.035;

      // Realistic force, momentum, water drag & chain tension physics
      const haulingActive = Math.abs(capstan.angularVel) > 0.2 || capstan.focusing;
      const mass = barge.weight / 100;
      const stability = ANCHORS[selectedAnchorIdx].stability;
      let pullForce = 0;

      if (haulingActive && !barge.docked) {
        if (ratchetEngaged) {
          const basePull = capstan.focusing ? 165 : 105;
          pullForce = -basePull * stability;
          const tensionLoad = (capstan.focusing ? 0.55 : 0.3) * (mass / stability);
          barge.tension = Math.min(1, barge.tension + dt * tensionLoad);
          chainStatusText = barge.tension > 0.85 ? "OVERLOAD!" : capstan.focusing ? "HAULING (BOOST)" : "HAULING";

          if (currentLevel >= 2 && barge.tension >= 0.98) {
            tensionOverloadTimer += dt;
            if (tensionOverloadTimer > 1.1) {
              ratchetEngaged = false;
              tensionOverloadTimer = 0;
              barge.vx += 45;
              barge.tension = 0.2;
              screenShake = 6;
              addFloatingText(barge.x, barge.y - 45, "CHAIN SLIPPED! RE-ENGAGE (R)", "#ff6b6b");
              playTone(140, 0.22, "sawtooth", 0.09);
            }
          } else {
            tensionOverloadTimer = Math.max(0, tensionOverloadTimer - dt * 1.5);
          }
        } else {
          barge.tension = Math.max(0, barge.tension - dt * 2.5);
          chainStatusText = "DISENGAGED";
          if (elapsed - lastWarningTime > 1.8) {
            lastWarningTime = elapsed;
            addFloatingText(LIGHTHOUSE.x + 60, LIGHTHOUSE.baseY - 60, "ENGAGE RATCHET (R)!", "#ff6b6b");
            playTone(160, 0.14, "sawtooth", 0.06);
          }
        }
      } else {
        barge.tension = Math.max(0, barge.tension - dt * 1.8);
        tensionOverloadTimer = Math.max(0, tensionOverloadTimer - dt * 2.0);
        chainStatusText = ratchetEngaged ? "ENGAGED" : "RELEASED";
      }

      const currentForce = oceanCurrent.force * 1.25;
      const waterDrag = -barge.vx * 1.85;
      const ax = (pullForce + currentForce + waterDrag) / mass;
      barge.vx += ax * dt;

      barge.x = Math.max(barge.dockX, Math.min(1120, barge.x + barge.vx * dt));

      if (barge.x <= barge.dockX + 4 && !barge.docked) {
        barge.docked = true;
        const bonus = barge.weight * 2;
        score += bonus;
        if (score > highScore) {
          highScore = score;
          localStorage.setItem("g1167_highscore", String(highScore));
        }
        if (currentLevel === 1) {
          addFloatingText(WIDTH / 2, 180, "LEVEL 1 COMPLETE! ADVANCING TO LEVEL 2", "#70e000");
          currentLevel = 2;
          wave = 2;
          unlockedLevel = Math.max(unlockedLevel, 2);
          localStorage.setItem("g1167_unlocked", String(unlockedLevel));
          oceanCurrent.timer = 8;
        } else if (currentLevel === 2) {
          addFloatingText(WIDTH / 2, 180, "LEVEL 2 COMPLETE! ADVANCING TO LEVEL 3", "#70e000");
          currentLevel = 3;
          wave = 3;
          unlockedLevel = Math.max(unlockedLevel, 3);
          localStorage.setItem("g1167_unlocked", String(unlockedLevel));
          oceanCurrent.timer = 7;
        } else if (currentLevel === 3) {
          level3BargesRemaining -= 1;
          if (level3BargesRemaining > 0) {
            addFloatingText(barge.x, barge.y - 45, `BARGE DOCKED! ${level3BargesRemaining} LEFT`, "#70e000");
          } else {
            addFloatingText(WIDTH / 2, 180, "LEVEL 3 COMPLETE! FINAL STAGE: LEVEL 4", "#ffd166");
            currentLevel = 4;
            wave = 4;
            unlockedLevel = Math.max(unlockedLevel, 4);
            localStorage.setItem("g1167_unlocked", String(unlockedLevel));
            level4BargesRemaining = 3;
            oceanCurrent.timer = 6;
          }
        } else if (currentLevel === 4) {
          level4BargesRemaining -= 1;
          if (level4BargesRemaining <= 0) {
            gameState = STATE.VICTORY;
            menuFocusIdx = 0;
            playTone(783.99, 0.35, "triangle", 0.12);
            return;
          }
          addFloatingText(barge.x, barge.y - 45, `BARGE DOCKED! ${level4BargesRemaining} LEFT`, "#70e000");
        } else {
          addFloatingText(barge.x, barge.y - 45, `+${bonus} BARGE DOCKED!`, "#70e000");
        }
        spawnParticles(barge.x, barge.y - 10, "#70e000", 16);
        playTone(659.25, 0.2, "triangle", 0.1);
        bargeSpawnTimeout = setTimeout(() => {
          bargeSpawnTimeout = null;
          if (gameState === STATE.PLAYING) spawnBarge();
        }, 900);
      }
    }

    if (currentLevel > 1) {
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnShip();
        const baseInterval = Math.max(1.3, 3.4 - wave * 0.22);
        spawnTimer = baseInterval + Math.random() * 1.1;
      }
    }

    for (let i = ships.length - 1; i >= 0; i--) {
      const s = ships[i];
      s.x += s.vx * dt;
      s.bobPhase += dt * 2.5;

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

      if (s.guided) {
        s.vx = Math.abs(s.vx) * 0.6 + 80;
        if (s.x > WIDTH + 90) {
          ships.splice(i, 1);
          continue;
        }
      } else if (s.x < 335) {
        lives -= 1;
        combo = 0;
        screenShake = 10;
        spawnParticles(s.x, s.y, "#ff6b6b", 20);
        addFloatingText(s.x + 20, s.y - 30, "REEF IMPACT!", "#ff6b6b");
        playTone(130, 0.35, "sawtooth", 0.11);
        ships.splice(i, 1);

        if (lives <= 0) {
          gameState = STATE.GAMEOVER;
          menuFocusIdx = 0;
        }
        continue;
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y -= 28 * dt;
      ft.life -= dt;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }
  }

  function drawSkyAndSea() {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 440);
    skyGrad.addColorStop(0, "#050d17");
    skyGrad.addColorStop(0.55, "#0d253d");
    skyGrad.addColorStop(0.85, "#1b4363");
    skyGrad.addColorStop(1, "#2a5675");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, WIDTH, 440);

    // Subtle coastal horizon glow
    const horizonGlow = ctx.createLinearGradient(0, 350, 0, 440);
    horizonGlow.addColorStop(0, "rgba(255, 180, 100, 0)");
    horizonGlow.addColorStop(1, "rgba(255, 180, 100, 0.14)");
    ctx.fillStyle = horizonGlow;
    ctx.fillRect(0, 350, WIDTH, 90);

    for (const st of stars) {
      const alpha = 0.45 + 0.45 * Math.sin(elapsed * 2 + st.twinkle);
      ctx.fillStyle = `rgba(235, 245, 255, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Moon & reflection
    ctx.fillStyle = "rgba(255, 244, 214, 0.9)";
    ctx.beginPath();
    ctx.arc(1060, 105, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 244, 214, 0.14)";
    ctx.beginPath();
    ctx.arc(1060, 105, 58, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(18, 44, 68, 0.55)";
    for (const c of clouds) {
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.w * 0.5, c.h * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Distant islands on the horizon for layered depth
    const islands = [
      { x: 520, y: 432, w: 190, h: 38, color: "#0d2438" },
      { x: 860, y: 434, w: 250, h: 48, color: "#0a1d2e" },
      { x: 1150, y: 432, w: 170, h: 32, color: "#0e273d" },
    ];
    for (const isl of islands) {
      ctx.fillStyle = isl.color;
      ctx.beginPath();
      ctx.moveTo(isl.x - isl.w / 2, isl.y);
      ctx.quadraticCurveTo(isl.x - isl.w * 0.15, isl.y - isl.h, isl.x + isl.w * 0.1, isl.y - isl.h * 0.7);
      ctx.quadraticCurveTo(isl.x + isl.w * 0.35, isl.y - isl.h * 0.4, isl.x + isl.w / 2, isl.y);
      ctx.closePath();
      ctx.fill();
    }

    const seaGrad = ctx.createLinearGradient(0, 430, 0, HEIGHT);
    seaGrad.addColorStop(0, "#0b2b42");
    seaGrad.addColorStop(0.4, "#082032");
    seaGrad.addColorStop(1, "#04111c");
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, 430, WIDTH, HEIGHT - 430);

    // Moonlit shimmer on water
    for (let i = 0; i < 7; i++) {
      const ry = 450 + i * 32;
      const rw = 44 - i * 4 + Math.sin(elapsed * 2 + i) * 6;
      ctx.fillStyle = `rgba(255, 244, 214, ${0.14 - i * 0.015})`;
      ctx.fillRect(1060 - rw / 2, ry, rw, 3);
    }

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

    // Animated ocean current flow streaks
    ctx.strokeStyle = oceanCurrent.dir > 0 ? "rgba(255, 180, 120, 0.22)" : "rgba(112, 224, 0, 0.22)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      const speed = oceanCurrent.force * 2.4;
      const sx = ((i * 150 + elapsed * speed) % (WIDTH + 120) + (WIDTH + 120)) % (WIDTH + 120) - 60;
      const sy = 465 + (i % 5) * 46;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 36 * oceanCurrent.dir, sy);
      ctx.stroke();
    }
  }

  function drawCoastAndLighthouse() {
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

    // Harbor & wooden docks along the lower-left cove
    ctx.fillStyle = "#3b2c20";
    ctx.fillRect(250, 668, 220, 14);
    ctx.fillRect(250, 696, 175, 12);
    // Dock pilings
    ctx.fillStyle = "#261b12";
    for (let px = 265; px <= 455; px += 38) {
      ctx.fillRect(px, 664, 7, 56);
    }
    // Harbor lantern post
    ctx.fillStyle = "#4a5568";
    ctx.fillRect(458, 636, 4, 34);
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.arc(460, 634, 4, 0, Math.PI * 2);
    ctx.fill();

    // Channel boundary buoys
    const buoys = [
      { x: 355, y: 470 },
      { x: 355, y: 635 },
    ];
    for (const b of buoys) {
      const bob = Math.sin(elapsed * 2.2 + b.y) * 2.5;
      ctx.fillStyle = "#e76f51";
      ctx.beginPath();
      ctx.arc(b.x, b.y + bob, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffd166";
      ctx.beginPath();
      ctx.arc(b.x, b.y + bob - 5, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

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

    ctx.fillStyle = "#c94a4a";
    ctx.beginPath();
    ctx.moveTo(lx - 31, by - 75);
    ctx.lineTo(lx - 27, by - 145);
    ctx.lineTo(lx + 27, by - 145);
    ctx.lineTo(lx + 31, by - 75);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#243b53";
    ctx.fillRect(lx - 28, ty + 14, 56, 10);

    ctx.fillStyle = "rgba(255, 225, 130, 0.28)";
    ctx.fillRect(lx - 20, ty - 18, 40, 32);
    // Rotating Fresnel prism facets inside lantern room
    ctx.save();
    ctx.translate(lx, ty - 2);
    ctx.rotate(capstan.wheelRotation * 0.6);
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 14, Math.sin(a) * 10);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = "#c99a49";
    ctx.lineWidth = 2;
    ctx.strokeRect(lx - 20, ty - 18, 40, 32);

    ctx.fillStyle = "#1f2933";
    ctx.beginPath();
    ctx.arc(lx, ty - 18, 22, Math.PI, 0);
    ctx.fill();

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

    // Connected chains from capstan to anchor nodes (2 nodes in Level 1, 3 in Level 2+)
    const activeAnchorCount = currentLevel === 1 ? 2 : ANCHORS.length;
    for (let i = 0; i < activeAnchorCount; i++) {
      const anc = ANCHORS[i];
      const isSelected = i === selectedAnchorIdx;
      ctx.save();
      ctx.strokeStyle = isSelected ? "#ffd166" : "rgba(147, 176, 196, 0.4)";
      ctx.lineWidth = isSelected ? 3 : 1.8;
      ctx.setLineDash([8, 5]);
      ctx.lineDashOffset = isSelected ? -capstan.wheelRotation * 8 : 0;
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(anc.x, anc.y);
      ctx.stroke();
      ctx.restore();

      // Anchor node
      ctx.save();
      ctx.fillStyle = isSelected ? "#ffd166" : "#1f3a52";
      ctx.strokeStyle = isSelected ? "#fff3b0" : "#93b0c4";
      ctx.lineWidth = isSelected ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(anc.x, anc.y, isSelected ? 12 : 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isSelected ? "#07131e" : "#e8f1f5";
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(String(anc.id), anc.x, anc.y + 4);
      ctx.restore();
    }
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

    ctx.fillStyle = capstan.focusing ? "#fff3b0" : "#ffd166";
    ctx.beginPath();
    ctx.arc(ox, oy, capstan.focusing ? 11 : 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBarge() {
    if (!barge) return;
    const bobY = barge.y + Math.sin(barge.bobPhase) * 3.5;

    // Harbor Dock Target Zone marker on water
    if (!barge.docked) {
      const pulse = 0.45 + 0.35 * Math.sin(elapsed * 3.5);
      ctx.save();
      ctx.strokeStyle = `rgba(112, 224, 0, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(barge.dockX - 48, barge.y - 26, 96, 52);
      ctx.fillStyle = "rgba(112, 224, 0, 0.85)";
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("DOCK ZONE", barge.dockX, barge.y + 40);
      ctx.restore();
    }

    // Capstan-to-Barge hauling cable
    const capX = LIGHTHOUSE.x + 16;
    const capY = LIGHTHOUSE.baseY - 36;
    const bowX = barge.x - 48;
    const bowY = bobY - 4;
    ctx.save();
    ctx.strokeStyle = barge.tension > 0.3 ? "#ffd166" : "rgba(201, 154, 73, 0.65)";
    ctx.lineWidth = barge.tension > 0.3 ? 2.5 : 1.8;
    ctx.beginPath();
    ctx.moveTo(capX, capY);
    const sag = (1 - barge.tension) * 26;
    ctx.quadraticCurveTo((capX + bowX) / 2, (capY + bowY) / 2 + sag, bowX, bowY);
    ctx.stroke();
    ctx.restore();

    // Barge hull & cargo
    ctx.save();
    ctx.translate(barge.x, bobY);
    ctx.rotate(barge.tilt);

    // Hull
    ctx.fillStyle = "#3d405b";
    ctx.beginPath();
    ctx.moveTo(-52, -4);
    ctx.lineTo(52, -4);
    ctx.lineTo(42, 16);
    ctx.lineTo(-44, 16);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#e07a5f";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Cargo crates based on weight
    const crateCount = barge.weight >= 240 ? 3 : barge.weight >= 180 ? 2 : 1;
    ctx.fillStyle = "#c99a49";
    for (let i = 0; i < crateCount; i++) {
      ctx.fillRect(-34 + i * 24, -20, 20, 16);
      ctx.strokeStyle = "#5c3d1e";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-34 + i * 24, -20, 20, 16);
    }

    // Weight indicator badge
    ctx.fillStyle = "rgba(7, 19, 30, 0.85)";
    ctx.fillRect(-26, -44, 52, 18);
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 1;
    ctx.strokeRect(-26, -44, 52, 18);
    ctx.fillStyle = "#ffd166";
    ctx.font = "bold 11px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`${barge.weight}T`, 0, -31);

    // Haul movement progress bar
    const startX = barge.startX || 1060;
    const progress = Math.max(0, Math.min(1, (startX - barge.x) / (startX - barge.dockX)));
    ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
    ctx.fillRect(-40, 22, 80, 6);
    ctx.fillStyle = "#70e000";
    ctx.fillRect(-40, 22, 80 * progress, 6);

    ctx.restore();
  }

  function drawShips() {
    for (const s of ships) {
      const bobY = s.y + Math.sin(s.bobPhase) * 3;
      ctx.save();
      ctx.translate(s.x, bobY);
      ctx.scale(s.size, s.size);

      ctx.fillStyle = s.guided ? "#70e000" : s.color;
      ctx.beginPath();
      ctx.moveTo(-28, 0);
      ctx.lineTo(28, 0);
      ctx.lineTo(20, 13);
      ctx.lineTo(-22, 13);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#f1faee";
      ctx.fillRect(-10, -12, 18, 12);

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

      if (!s.guided && s.guideProgress > 0) {
        const pct = Math.min(1, s.guideProgress / s.guideNeed);
        ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
        ctx.fillRect(s.x - 24, bobY - 38, 48, 6);
        ctx.fillStyle = "#ffd166";
        ctx.fillRect(s.x - 24, bobY - 38, 48 * pct, 6);
      }
    }
  }

  function drawSeaFog() {
    if (currentLevel < 2) return;

    const fogScale = currentLevel >= 3 ? 1.45 : 1.0;
    const fogBands = [
      { y: 455, h: 75, speed: 18, alpha: 0.22 * fogScale },
      { y: 525, h: 90, speed: -14, alpha: 0.28 * fogScale },
      { y: 605, h: 85, speed: 24, alpha: 0.24 * fogScale },
    ];

    for (let i = 0; i < fogBands.length; i++) {
      const b = fogBands[i];
      const offset = ((elapsed * b.speed + i * 260) % 420) - 210;
      const grad = ctx.createLinearGradient(420, b.y, WIDTH, b.y);
      grad.addColorStop(0, "rgba(180, 212, 232, 0)");
      grad.addColorStop(0.25, `rgba(180, 212, 232, ${b.alpha * 0.6})`);
      grad.addColorStop(0.65, `rgba(195, 224, 240, ${b.alpha})`);
      grad.addColorStop(1, `rgba(180, 212, 232, ${b.alpha * 0.85})`);

      ctx.save();
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(860 + offset * 0.35, b.y + b.h * 0.5, 480, b.h * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawParticlesAndText() {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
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
    ctx.fillText(`LVL ${currentLevel}  •  WAVE ${wave}  •  GUIDED ${shipsGuided}  •  BEST ${highScore}`, 36, 63);

    ctx.fillStyle = "rgba(7, 19, 30, 0.72)";
    ctx.fillRect(WIDTH - 320, 18, 300, 54);
    ctx.strokeRect(WIDTH - 320, 18, 300, 54);

    ctx.fillStyle = "#e8f1f5";
    ctx.font = "bold 14px Segoe UI, sans-serif";
    const mins = Math.floor(levelTimer / 60);
    const secs = String(Math.floor(levelTimer % 60)).padStart(2, "0");
    ctx.fillText(`❤️ ${lives}   TIME ${mins}:${secs}`, WIDTH - 304, 40);

    ctx.fillStyle = "#93b0c4";
    ctx.font = "12px Segoe UI, sans-serif";
    ctx.fillText(`LENS FOCUS  •  ${muted ? "MUTED [M]" : "SOUND ON [M]"}`, WIDTH - 304, 62);
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.fillRect(WIDTH - 135, 52, 95, 10);
    ctx.fillStyle = capstan.focusing ? "#fff3b0" : "#ffd166";
    ctx.fillRect(WIDTH - 135, 52, 95 * (capstan.focus / 100), 10);

    // Chain & Ratchet Status pill
    const anc = ANCHORS[selectedAnchorIdx];
    const tensionPct = barge ? Math.round(barge.tension * 100) : 0;
    ctx.fillStyle = "rgba(7, 19, 30, 0.78)";
    ctx.fillRect(20, 80, 420, 30);
    ctx.strokeStyle = ratchetEngaged ? "rgba(112, 224, 0, 0.5)" : "rgba(255, 107, 107, 0.5)";
    ctx.strokeRect(20, 80, 420, 30);
    ctx.fillStyle = ratchetEngaged ? "#70e000" : "#ff6b6b";
    ctx.font = "bold 13px Segoe UI, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(
      `CHAIN #${anc.id} (${anc.name})  •  ${chainStatusText}  •  TENSION ${tensionPct}%  [R: Toggle]`,
      32,
      100
    );

    // Ocean Current HUD indicator
    ctx.fillStyle = "rgba(7, 19, 30, 0.78)";
    ctx.fillRect(WIDTH - 320, 80, 300, 30);
    ctx.strokeStyle = "rgba(142, 202, 230, 0.45)";
    ctx.strokeRect(WIDTH - 320, 80, 300, 30);
    const arrow = oceanCurrent.dir > 0 ? "→ SEAWARD" : "← HARBORWARD";
    const fogLabel = currentLevel === 1 ? "CLEAR" : currentLevel === 2 ? "MODERATE" : "LOW";
    ctx.fillStyle = oceanCurrent.dir > 0 ? "#ffb703" : "#8ecae6";
    ctx.font = "bold 12px Segoe UI, sans-serif";
    ctx.fillText(`CURRENT: ${oceanCurrent.label} ${arrow}  •  FOG: ${fogLabel}`, WIDTH - 308, 100);

    // Power-Ups & Collectibles bar
    ctx.fillStyle = "rgba(7, 19, 30, 0.78)";
    ctx.fillRect(20, 116, 420, 26);
    ctx.strokeStyle = "rgba(201, 154, 73, 0.4)";
    ctx.strokeRect(20, 116, 420, 26);
    ctx.fillStyle = "#ffd166";
    ctx.font = "bold 12px Segoe UI, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(
      `★ ${totalCollectibles}  •  BONUS: ${bonusPoints}  •  [B] SURGE FOCUS  •  [N] CALM TIDE`,
      32,
      133
    );
    if (currentLevel === 1) {
      const objText = !ratchetEngaged
        ? "LEVEL 1 OBJECTIVE: Press [R] to Engage Ratchet Chain"
        : "LEVEL 1 OBJECTIVE: Rotate Capstan (A/D or Mouse) to Haul Barge to Harbor";
      ctx.fillStyle = "rgba(7, 19, 30, 0.85)";
      ctx.fillRect(WIDTH / 2 - 260, 18, 520, 34);
      ctx.strokeStyle = "#ffd166";
      ctx.strokeRect(WIDTH / 2 - 260, 18, 520, 34);
      ctx.fillStyle = "#ffd166";
      ctx.font = "bold 14px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(objText, WIDTH / 2, 40);
    } else if (currentLevel >= 3) {
      ctx.fillStyle = "rgba(7, 19, 30, 0.85)";
      ctx.fillRect(WIDTH / 2 - 270, 18, 540, 34);
      ctx.strokeStyle = "#8ecae6";
      ctx.strokeRect(WIDTH / 2 - 270, 18, 540, 34);
      ctx.fillStyle = "#8ecae6";
      ctx.font = "bold 13px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        currentLevel === 3
          ? `LEVEL 3 RESCUE: ${level3BargesRemaining} Barge(s) Left • Dense Fog & Gale Currents • Shift+Click Anchors`
          : `LEVEL 4 FINAL: ${level4BargesRemaining} Barge(s) Left • Dense Fog & Gale Currents • Shift+Click Anchors`,
        WIDTH / 2,
        40
      );
    }
  }

  function drawButtons() {
    activeButtons.forEach((btn, idx) => {
      const focused = idx === menuFocusIdx;
      ctx.save();
      ctx.fillStyle = focused ? "rgba(201, 154, 73, 0.28)" : "rgba(10, 26, 42, 0.86)";
      ctx.strokeStyle = focused ? "#ffd166" : "rgba(201, 154, 73, 0.5)";
      ctx.lineWidth = focused ? 2.5 : 1.5;

      ctx.beginPath();
      ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 8);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = focused ? "#ffd166" : "#e8f1f5";
      ctx.font = "bold 18px Segoe UI, sans-serif";
      ctx.fillText(btn.label, btn.x + btn.w / 2, btn.y + (btn.sub ? 27 : btn.h / 2 + 6));

      if (btn.sub) {
        ctx.fillStyle = "#93b0c4";
        ctx.font = "13px Segoe UI, sans-serif";
        ctx.fillText(btn.sub, btn.x + btn.w / 2, btn.y + 48);
      }
      ctx.restore();
    });
  }

  function drawMenuOverlays() {
    ctx.fillStyle = "rgba(4, 11, 18, 0.52)";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.textAlign = "center";

    if (gameState === STATE.MENU) {
      ctx.fillStyle = "#ffd166";
      ctx.font = "bold 52px Segoe UI, sans-serif";
      ctx.fillText("G1167 FRESNEL CAPSTAN", WIDTH / 2, 175);

      ctx.fillStyle = "#93b0c4";
      ctx.font = "19px Segoe UI, sans-serif";
      ctx.fillText("Coastal Lighthouse Command  •  Use ↑/↓ + Enter or Mouse", WIDTH / 2, 220);

      drawButtons();
    } else if (gameState === STATE.LEVEL_SELECT) {
      ctx.fillStyle = "#ffd166";
      ctx.font = "bold 40px Segoe UI, sans-serif";
      ctx.fillText("SELECT COASTAL SECTOR", WIDTH / 2, 165);
      drawButtons();
    } else if (gameState === STATE.INSTRUCTIONS) {
      ctx.fillStyle = "rgba(9, 23, 36, 0.9)";
      ctx.strokeStyle = "rgba(201, 154, 73, 0.6)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(WIDTH / 2 - 340, 120, 680, 420, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#ffd166";
      ctx.font = "bold 36px Segoe UI, sans-serif";
      ctx.fillText("LIGHTHOUSE INSTRUCTIONS", WIDTH / 2, 175);

      const lines = [
        "• Rotate the Fresnel Capstan with A/D, ←/→, or by aiming with the Mouse.",
        "• Hold SPACE or Left Click to focus the beam for 2× guidance speed.",
        "• Keep the golden beam on incoming vessels until their bar fills.",
        "• Guided ships turn safely seaward; unguided ships crash on the reefs.",
        "• Press P to Pause, M to Mute Audio, and ESC to return to Menu.",
      ];
      ctx.textAlign = "left";
      ctx.fillStyle = "#e8f1f5";
      ctx.font = "18px Segoe UI, sans-serif";
      lines.forEach((line, i) => {
        ctx.fillText(line, WIDTH / 2 - 295, 245 + i * 52);
      });
      drawButtons();
    } else if (gameState === STATE.PAUSED) {
      ctx.fillStyle = "#ffd166";
      ctx.font = "bold 46px Segoe UI, sans-serif";
      ctx.fillText("CAPSTAN PAUSED", WIDTH / 2, 235);
      drawButtons();
    } else if (gameState === STATE.GAMEOVER) {
      ctx.fillStyle = "#ff6b6b";
      ctx.font = "bold 48px Segoe UI, sans-serif";
      ctx.fillText("COASTLINE BREACHED", WIDTH / 2, 235);
      ctx.fillStyle = "#e8f1f5";
      ctx.font = "22px Segoe UI, sans-serif";
      ctx.fillText(`Level ${currentLevel} Failed  •  Score: ${score}  •  Guided: ${shipsGuided}`, WIDTH / 2, 290);
      drawButtons();
    } else if (gameState === STATE.VICTORY) {
      ctx.fillStyle = "#70e000";
      ctx.font = "bold 50px Segoe UI, sans-serif";
      ctx.fillText("HARBOR SECURED — VICTORY!", WIDTH / 2, 235);
      ctx.fillStyle = "#e8f1f5";
      ctx.font = "22px Segoe UI, sans-serif";
      ctx.fillText(`All 4 Levels Complete  •  Final Score: ${score}  •  Guided: ${shipsGuided}`, WIDTH / 2, 290);
      drawButtons();
    }
  }

  function render() {
    ctx.save();

    drawSkyAndSea();
    drawFresnelBeam();
    drawCoastAndLighthouse();

    if (gameState === STATE.PLAYING || gameState === STATE.PAUSED || gameState === STATE.GAMEOVER) {
      drawBarge();
      for (const col of collectibles) {
        if (col.collected) continue;
        ctx.fillStyle = "#ffd166";
        ctx.font = "bold 20px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("★", col.x, col.y + Math.sin(col.phase) * 4);
      }
      drawShips();
      drawSeaFog();
      if (currentLevel >= 2) {
        ctx.save();
        ctx.strokeStyle = "rgba(180, 215, 240, 0.25)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (const r of rainDrops) {
          ctx.moveTo(r.x, r.y);
          ctx.lineTo(r.x - r.len * 0.22, r.y + r.len);
        }
        ctx.stroke();
        if (lightningAlpha > 0) {
          ctx.fillStyle = `rgba(220, 238, 255, ${lightningAlpha.toFixed(2)})`;
          ctx.fillRect(0, 0, WIDTH, HEIGHT);
        }
        ctx.restore();
      }
      drawParticlesAndText();
      drawHUD();
    }

    if (isMenuScreen(gameState)) {
      drawMenuOverlays();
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

  function handleMenuKey(e) {
    if (!activeButtons.length) return false;
    if (e.code === "ArrowDown" || e.code === "KeyS") {
      e.preventDefault();
      menuFocusIdx = (menuFocusIdx + 1) % activeButtons.length;
      playTone(320, 0.05, "sine", 0.04);
      return true;
    }
    if (e.code === "ArrowUp" || e.code === "KeyW") {
      e.preventDefault();
      menuFocusIdx = (menuFocusIdx - 1 + activeButtons.length) % activeButtons.length;
      playTone(320, 0.05, "sine", 0.04);
      return true;
    }
    if (e.code === "Enter" || e.code === "Space") {
      e.preventDefault();
      ensureAudio();
      activeButtons[menuFocusIdx]?.action();
      return true;
    }
    if (e.code === "Escape" || e.code === "Backspace") {
      e.preventDefault();
      if (gameState === STATE.LEVEL_SELECT || gameState === STATE.INSTRUCTIONS) {
        gameState = STATE.MENU;
        menuFocusIdx = 0;
        return true;
      }
      if (gameState === STATE.PAUSED) {
        gameState = STATE.PLAYING;
        return true;
      }
    }
    return false;
  }

  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    keys[e.code] = true;

    if (isMenuScreen(gameState)) {
      if (handleMenuKey(e)) return;
    }

    if (e.code === "KeyP" || (e.code === "Escape" && gameState === STATE.PLAYING)) {
      if (gameState === STATE.PLAYING) {
        gameState = STATE.PAUSED;
        menuFocusIdx = 0;
      } else if (gameState === STATE.PAUSED) {
        gameState = STATE.PLAYING;
      }
    } else if (e.code === "KeyM") {
      muted = !muted;
    } else if (gameState === STATE.PLAYING) {
      if (e.code === "Digit1") selectedAnchorIdx = 0;
      else if (e.code === "Digit2") selectedAnchorIdx = 1;
      else if (e.code === "Digit3" && currentLevel >= 2) selectedAnchorIdx = 2;
      else if (e.code === "Digit4" && currentLevel >= 2) selectedAnchorIdx = 3;
      else if (e.code === "Tab" || e.code === "KeyE") {
        e.preventDefault();
        const count = currentLevel === 1 ? 2 : ANCHORS.length;
        selectedAnchorIdx = (selectedAnchorIdx + 1) % count;
      } else if (e.code === "KeyQ") {
        const count = currentLevel === 1 ? 2 : ANCHORS.length;
        selectedAnchorIdx = (selectedAnchorIdx - 1 + count) % count;
      } else if (e.code === "KeyB" && totalCollectibles >= 1) {
        totalCollectibles -= 1;
        capstan.focus = 100;
        localStorage.setItem("g1167_collectibles", String(totalCollectibles));
        addFloatingText(LIGHTHOUSE.x, LIGHTHOUSE.y - 30, "SURGE FOCUS!", "#ffd166");
        playTone(620, 0.12, "triangle", 0.08);
      } else if (e.code === "KeyN" && totalCollectibles >= 1) {
        totalCollectibles -= 1;
        calmTideTimer = 8;
        localStorage.setItem("g1167_collectibles", String(totalCollectibles));
        addFloatingText(WIDTH / 2, 160, "CALM TIDE ACTIVE (8s)!", "#8ecae6");
        playTone(540, 0.14, "sine", 0.08);
      } else if (e.code === "KeyR" || e.code === "KeyF") {
        ratchetEngaged = !ratchetEngaged;
        const anc = ANCHORS[selectedAnchorIdx];
        addFloatingText(
          anc.x,
          anc.y - 20,
          ratchetEngaged ? `RATCHET ENGAGED (#${anc.id})` : `CHAIN RELEASED (#${anc.id})`,
          ratchetEngaged ? "#70e000" : "#8ecae6"
        );
        playTone(ratchetEngaged ? 520 : 280, 0.1, "triangle", 0.08);
      }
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

    if (isMenuScreen(gameState)) {
      let hovering = false;
      activeButtons.forEach((btn, idx) => {
        if (
          mouse.x >= btn.x &&
          mouse.x <= btn.x + btn.w &&
          mouse.y >= btn.y &&
          mouse.y <= btn.y + btn.h
        ) {
          menuFocusIdx = idx;
          hovering = true;
        }
      });
      canvas.style.cursor = hovering ? "pointer" : "default";
    } else {
      canvas.style.cursor = "crosshair";
    }
  });

  canvas.addEventListener("mousedown", (e) => {
    ensureAudio();
    mouse.down = true;
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * WIDTH;
    const my = ((e.clientY - rect.top) / rect.height) * HEIGHT;

    if (isMenuScreen(gameState)) {
      for (const btn of activeButtons) {
        if (mx >= btn.x && mx <= btn.x + btn.w && my >= btn.y && my <= btn.y + btn.h) {
          btn.action();
          break;
        }
      }
    } else if (gameState === STATE.PLAYING) {
      if (e.shiftKey && mx >= 340 && mx <= 780 && my >= 450 && my <= 695) {
        const anc = ANCHORS[selectedAnchorIdx];
        anc.x = mx;
        anc.y = my;
        const dist = Math.hypot(anc.x - LIGHTHOUSE.x, anc.y - (LIGHTHOUSE.baseY - 36));
        anc.stability = Math.max(0.55, Math.min(1.0, 1.15 - dist / 900));
        addFloatingText(anc.x, anc.y - 18, `ANCHOR #${anc.id} REPOSITIONED`, "#8ecae6");
        playTone(400, 0.08, "sine", 0.07);
        return;
      }
      const count = currentLevel === 1 ? 2 : ANCHORS.length;
      for (let i = 0; i < count; i++) {
        if (Math.hypot(mx - ANCHORS[i].x, my - ANCHORS[i].y) <= 22) {
          selectedAnchorIdx = i;
          addFloatingText(ANCHORS[i].x, ANCHORS[i].y - 18, `ANCHOR ${ANCHORS[i].id} LOCKED`, "#ffd166");
          playTone(480, 0.08, "triangle", 0.07);
          break;
        }
      }
    }
  });

  window.addEventListener("mouseup", () => {
    mouse.down = false;
  });

  initBackdrop();
  requestAnimationFrame(loop);
})();
