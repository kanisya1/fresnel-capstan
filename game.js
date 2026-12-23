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
    SETTINGS: "settings",
    PLAYING: "playing",
    PAUSED: "paused",
    GAMEOVER: "gameover",
    VICTORY: "victory",
  };

  const LEVELS = [
    { wave: 1, name: "Sky Harbor Training Station", desc: "Guided tutorial • Mag-lock, lift & gentle wind", speedMult: 1.0, timer: 105 },
    { wave: 3, name: "Storm Cloud Cargo Route", desc: "Energy barriers, checkpoints & storm gusts", speedMult: 1.18, timer: 120 },
    { wave: 5, name: "Sky Harbor Emergency Rescue", desc: "2 rescue haulers • Interconnected winches & storm", speedMult: 1.35, timer: 145 },
    { wave: 7, name: "Final Sky Harbor Crisis", desc: "3-stage crisis • Triple barriers & core extraction", speedMult: 1.52, timer: 180 },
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
  let energyBarriers = [];
  let checkpointReached = false;
  let checkpointX = 760;
  let interconnectActive = false;
  let lightningBoltX = 640;
  let collectibles = [];
  let lives = 3;
  let wave = 1;
  let currentLevel = 1;
  let level3BargesRemaining = 2;
  let level4BargesRemaining = 3;
  let shipsGuided = 0;
  let combo = 0;
  let screenShake = 0;
  let muted = localStorage.getItem("g1167_audio") === "off";
  let shakeEnabled = localStorage.getItem("g1167_shake") !== "off";
  let stormFxEnabled = localStorage.getItem("g1167_stormfx") !== "off";
  let settingsReturnState = STATE.MENU;

  const capstan = {
    angle: 0.12,
    angularVel: 0,
    wheelRotation: 0,
    focus: 100,
    focusing: false,
    beamSpread: 0.22,
    beamLength: 1180,
    winchEnergy: 100,
    energyDraw: 0,
    rechargeRate: 12,
  };

  // Movable Mag-Lift Platform connecting Capstan Deck (540) and Cargo Dock (665)
  const magLift = {
    x1: 238,
    x2: 282,
    y: 665,
    topY: 540,
    bottomY: 665,
    dir: -1, // -1 = up, 1 = down
    speed: 68,
    pauseTimer: 0.8,
    dy: 0,
  };

  function resetMagLift() {
    magLift.y = 665;
    magLift.dir = -1;
    magLift.pauseTimer = 0.8;
    magLift.dy = 0;
  }

  function updateMagLift(dt) {
    const stepDt = Math.min(0.033, Math.max(0, dt));
    const prevY = magLift.y;
    if (magLift.pauseTimer > 0) {
      magLift.pauseTimer = Math.max(0, magLift.pauseTimer - stepDt);
      magLift.dy = 0;
      return;
    }
    magLift.y += magLift.dir * magLift.speed * stepDt;
    if (magLift.y <= magLift.topY) {
      magLift.y = magLift.topY;
      magLift.dir = 1;
      magLift.pauseTimer = 1.1;
    } else if (magLift.y >= magLift.bottomY) {
      magLift.y = magLift.bottomY;
      magLift.dir = -1;
      magLift.pauseTimer = 1.1;
    }
    magLift.dy = magLift.y - prevY;
  }

  const keys = Object.create(null);
  const mouse = {
    x: WIDTH * 0.65,
    y: HEIGHT * 0.55,
    active: false,
    down: false,
  };

  let stars = [];
  let clouds = [];
  let lowerClouds = [];
  let skyTraffic = [];
  let cityTowers = [];
  let floatFragments = [];
  let envParticles = [];
  let rainDrops = [];
  let lightningAlpha = 0;
  let lightningTimer = 7;
  let ships = [];
  let barge = null;
  let particles = [];
  let floatingTexts = [];
  let spawnTimer = 1.5;

  // Walkable Sky Harbor platforms aligned to rendered deck surfaces
  const ENGINEER_PLATFORMS = [
    { x1: 18, x2: 112, y: 492, name: "Power Core" },
    { x1: 112, x2: 266, y: 540, name: "Capstan Deck" },
    { x1: 248, x2: 458, y: 665, name: "Cargo Dock" },
  ];

  const engineer = {
    x: 146,
    y: 540,
    vx: 0,
    vy: 0,
    facing: 1,
    facingScale: 1,
    grounded: true,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    dropThroughTimer: 0,
    stridePhase: 0,
    state: "idle",
    animTime: 0,
    interactTimer: 0,
    carryTimer: 0,
    celebrateTimer: 0,
    carrying: false,
    shadowY: 540,
    landRecovery: 0,
    pose: {
      bobY: 0,
      lean: 0,
      lLeg: 0,
      rLeg: 0,
      lArm: 0.2,
      rArm: -0.35,
      deviceGlow: 0.6,
      antSway: 0,
      squashX: 1,
      squashY: 1,
    },
  };

  function clearInputKeys() {
    for (const k in keys) delete keys[k];
    mouse.down = false;
  }

  function resetEngineer() {
    engineer.x = 146;
    engineer.y = 540;
    engineer.vx = 0;
    engineer.vy = 0;
    engineer.facing = 1;
    engineer.facingScale = 1;
    engineer.grounded = true;
    engineer.coyoteTimer = 0;
    engineer.jumpBufferTimer = 0;
    engineer.dropThroughTimer = 0;
    engineer.stridePhase = 0;
    engineer.state = "idle";
    engineer.animTime = 0;
    engineer.interactTimer = 0;
    engineer.carryTimer = 0;
    engineer.celebrateTimer = 0;
    engineer.carrying = false;
    engineer.shadowY = 540;
    engineer.landRecovery = 0;
    engineer.pose.bobY = 0;
    engineer.pose.lean = 0;
    engineer.pose.lLeg = 0;
    engineer.pose.rLeg = 0;
    engineer.pose.lArm = 0.2;
    engineer.pose.rArm = -0.35;
    engineer.pose.deviceGlow = 0.6;
    engineer.pose.antSway = 0;
    engineer.pose.squashX = 1;
    engineer.pose.squashY = 1;
  }

  function updateEngineer(dt, allowInput = true) {
    // Clamp step for ultra-stable physics even on frame hiccups
    const stepDt = Math.min(0.033, Math.max(0, dt));
    engineer.animTime += stepDt;

    if (engineer.interactTimer > 0) engineer.interactTimer = Math.max(0, engineer.interactTimer - stepDt);
    if (engineer.carryTimer > 0) {
      engineer.carryTimer = Math.max(0, engineer.carryTimer - stepDt);
      if (engineer.carryTimer <= 0) engineer.carrying = false;
    }
    if (engineer.celebrateTimer > 0) engineer.celebrateTimer = Math.max(0, engineer.celebrateTimer - stepDt);
    if (engineer.jumpBufferTimer > 0) engineer.jumpBufferTimer = Math.max(0, engineer.jumpBufferTimer - stepDt);
    if (engineer.dropThroughTimer > 0) engineer.dropThroughTimer = Math.max(0, engineer.dropThroughTimer - stepDt);
    if (engineer.landRecovery > 0) engineer.landRecovery = Math.max(0, engineer.landRecovery - stepDt);

    const prevY = engineer.y;
    const wasGrounded = engineer.grounded;
    let moveInput = 0;
    const sprinting = allowInput && Boolean(keys["ShiftLeft"] || keys["ShiftRight"]);

    if (allowInput) {
      if (keys["ArrowLeft"] || keys["KeyA"]) moveInput -= 1;
      if (keys["ArrowRight"] || keys["KeyD"]) moveInput += 1;
      if ((keys["KeyS"] || keys["ArrowDown"]) && engineer.grounded && engineer.y < 660) {
        engineer.dropThroughTimer = 0.22;
        engineer.grounded = false;
        engineer.vy = 95;
      }
    }

    const maxSpeed = sprinting ? 205 : 132;
    const accel = engineer.grounded ? (sprinting ? 1050 : 740) : 520;
    const decel = engineer.grounded ? 920 : 280;

    if (moveInput !== 0) {
      engineer.facing = moveInput;
      // Smooth turnaround braking when reversing direction
      const reversing = engineer.vx !== 0 && Math.sign(engineer.vx) !== moveInput;
      const rate = reversing ? accel * 1.45 : accel;
      engineer.vx += moveInput * rate * stepDt;
      engineer.vx = Math.max(-maxSpeed, Math.min(maxSpeed, engineer.vx));
    } else {
      const decelStep = decel * stepDt;
      if (Math.abs(engineer.vx) <= decelStep) engineer.vx = 0;
      else engineer.vx -= Math.sign(engineer.vx) * decelStep;
    }

    // Smooth visual facing flip (eliminates sudden teleport flip)
    const faceLerp = Math.min(1, stepDt * 18);
    engineer.facingScale += (engineer.facing - engineer.facingScale) * faceLerp;
    if (Math.abs(engineer.facingScale) < 0.08) {
      engineer.facingScale = engineer.facing * 0.08;
    }

    // Coyote time & jump buffering for crisp, responsive jumps
    if (engineer.grounded) engineer.coyoteTimer = 0.12;
    else engineer.coyoteTimer = Math.max(0, engineer.coyoteTimer - stepDt);

    if (allowInput && engineer.jumpBufferTimer > 0 && engineer.coyoteTimer > 0) {
      engineer.vy = -425;
      engineer.grounded = false;
      engineer.coyoteTimer = 0;
      engineer.jumpBufferTimer = 0;
      engineer.pose.squashX = 0.86;
      engineer.pose.squashY = 1.15;
      spawnParticles(engineer.x, engineer.y - 2, "#48e5ff", 6);
      playTone(360, 0.08, "sine", 0.04);
    }

    // Realistic gravity with smooth vertical terminal velocity
    const gravity = 1160;
    engineer.vy = Math.min(660, engineer.vy + gravity * stepDt);

    engineer.x = Math.max(30, Math.min(448, engineer.x + engineer.vx * stepDt));
    if (engineer.x <= 30 && engineer.vx < 0) engineer.vx = 0;
    if (engineer.x >= 448 && engineer.vx > 0) engineer.vx = 0;

    engineer.y += engineer.vy * stepDt;

    // Stable one-way platform collision detection (fixed decks + movable Mag-Lift)
    const footPad = 8;
    let landed = false;
    let bestShadowY = 665;
    const allPlatforms = [
      ...ENGINEER_PLATFORMS,
      { x1: magLift.x1, x2: magLift.x2, y: magLift.y, isLift: true },
    ];
    for (const plat of allPlatforms) {
      if (engineer.x >= plat.x1 - footPad && engineer.x <= plat.x2 + footPad) {
        if (plat.y >= engineer.y - 4 && plat.y < bestShadowY) bestShadowY = plat.y;
        const canLandOnThis = engineer.dropThroughTimer <= 0 || plat.y >= 664;
        const snapTolerance = plat.isLift ? Math.max(8, Math.abs(magLift.dy) + 6) : 6;
        if (canLandOnThis && engineer.vy >= 0 && prevY <= plat.y + snapTolerance && engineer.y >= plat.y - (plat.isLift ? Math.abs(magLift.dy) + 1 : 0)) {
          engineer.y = plat.y;
          if (!wasGrounded && engineer.vy > 180) {
            engineer.pose.squashX = 1.14;
            engineer.pose.squashY = 0.88;
            engineer.landRecovery = 0.14;
          }
          engineer.vy = 0;
          engineer.grounded = true;
          bestShadowY = plat.y;
          landed = true;
          break;
        }
      }
    }

    if (!landed) {
      if (engineer.y >= 665) {
        if (!wasGrounded && engineer.vy > 180) {
          engineer.pose.squashX = 1.14;
          engineer.pose.squashY = 0.88;
          engineer.landRecovery = 0.14;
        }
        engineer.y = 665;
        engineer.vy = 0;
        engineer.grounded = true;
        bestShadowY = 665;
      } else {
        engineer.grounded = false;
      }
    }
    engineer.shadowY = bestShadowY;

    // Continuous velocity-driven stride phase (zero phase jumps between walk/run)
    const speedAbs = Math.abs(engineer.vx);
    if (engineer.grounded && speedAbs > 8) {
      engineer.stridePhase += stepDt * (3.6 + speedAbs * 0.056);
    }

    // Hysteresis-stabilized animation state machine (eliminates flickering)
    const isInteracting = allowInput && (capstan.focusing || engineer.interactTimer > 0);
    const prevState = engineer.state;
    if (engineer.celebrateTimer > 0) {
      engineer.state = "celebrating";
    } else if (!engineer.grounded) {
      engineer.state = "jumping";
    } else if (engineer.carrying && speedAbs <= 155) {
      engineer.state = "carrying";
    } else if (isInteracting && speedAbs < (prevState === "interacting" ? 36 : 18)) {
      engineer.state = "interacting";
    } else if (speedAbs > (prevState === "running" ? 132 : 148)) {
      engineer.state = "running";
    } else if (speedAbs > (prevState === "walking" ? 8 : 16)) {
      engineer.state = "walking";
    } else {
      engineer.state = "idle";
    }

    // Compute target pose angles for the current state
    const t = engineer.animTime;
    const sp = engineer.stridePhase;
    let tBob = 0;
    let tLean = 0;
    let tLLeg = 0;
    let tRLeg = 0;
    let tLArm = 0.2;
    let tRArm = -0.35;
    let tGlow = 0.58 + 0.2 * Math.sin(t * 3.6);

    if (engineer.state === "idle") {
      tBob = Math.sin(t * 2.5) * 1.25;
      tLArm = 0.18 + Math.sin(t * 2.5) * 0.05;
      tRArm = -0.34 - Math.sin(t * 2.5) * 0.05;
    } else if (engineer.state === "walking") {
      const amp = Math.min(1, speedAbs / 120);
      tBob = Math.abs(Math.sin(sp)) * -2.6 * amp;
      tLean = 0.055 * amp;
      tLLeg = Math.sin(sp) * 0.44 * amp;
      tRLeg = -Math.sin(sp) * 0.44 * amp;
      tLArm = -Math.sin(sp) * 0.34 * amp;
      tRArm = Math.sin(sp) * 0.22 * amp - 0.32;
    } else if (engineer.state === "running") {
      const amp = Math.min(1, speedAbs / 195);
      tBob = Math.abs(Math.sin(sp)) * -3.8 * amp;
      tLean = 0.17 * amp;
      tLLeg = Math.sin(sp) * 0.68 * amp;
      tRLeg = -Math.sin(sp) * 0.68 * amp;
      tLArm = -Math.sin(sp) * 0.6 * amp;
      tRArm = Math.sin(sp) * 0.28 * amp - 0.44;
      tGlow = 0.88;
    } else if (engineer.state === "jumping") {
      const rising = engineer.vy < 0;
      tBob = rising ? -1.5 : 0.8;
      tLean = rising ? 0.1 : -0.04;
      tLLeg = rising ? -0.36 : -0.18;
      tRLeg = rising ? 0.42 : 0.24;
      tLArm = rising ? -0.68 : -0.42;
      tRArm = rising ? -0.58 : -0.35;
      tGlow = 0.86;
    } else if (engineer.state === "interacting") {
      tBob = Math.sin(t * 3.8) * 0.9;
      tLean = 0.08;
      tLArm = -0.32;
      tRArm = -1.24 + Math.sin(t * 5) * 0.04;
      tGlow = 1.0;
    } else if (engineer.state === "carrying") {
      const moveFactor = Math.min(1, speedAbs / 100);
      tBob = Math.abs(Math.sin(sp)) * -1.8 * moveFactor;
      tLean = -0.04;
      tLLeg = Math.sin(sp) * 0.36 * moveFactor;
      tRLeg = -Math.sin(sp) * 0.36 * moveFactor;
      tLArm = -2.2;
      tRArm = -2.2;
      tGlow = 0.82;
    } else if (engineer.state === "celebrating") {
      tBob = -Math.abs(Math.sin(t * 7.5)) * 4.5;
      tLean = -0.04;
      tLArm = -2.45;
      tRArm = -2.55;
      tGlow = 1.0;
    }

    // Exponentially damp every limb & body parameter for silky-smooth blending
    const p = engineer.pose;
    const blend = Math.min(1, stepDt * 14);
    const softBlend = Math.min(1, stepDt * 9);
    p.bobY += (tBob - p.bobY) * blend;
    p.lean += (tLean - p.lean) * blend;
    p.lLeg += (tLLeg - p.lLeg) * blend;
    p.rLeg += (tRLeg - p.rLeg) * blend;
    p.lArm += (tLArm - p.lArm) * blend;
    p.rArm += (tRArm - p.rArm) * blend;
    p.deviceGlow += (tGlow - p.deviceGlow) * blend;
    const targetAnt = Math.max(-5.5, Math.min(5.5, -engineer.vx * 0.022)) + Math.sin(t * 3.2) * 0.9;
    p.antSway += (targetAnt - p.antSway) * softBlend;
    p.squashX += (1 - p.squashX) * Math.min(1, stepDt * 12);
    p.squashY += (1 - p.squashY) * Math.min(1, stepDt * 12);
  }

  // Smooth atmospheric transition state between sectors
  const SECTOR_MOODS = [
    { top: [6, 13, 31], mid: [16, 40, 74], hor: [38, 102, 134], glow: [255, 200, 120], glowA: 0.28 }, // Sector 1: Golden Dusk
    { top: [5, 14, 34], mid: [12, 44, 72], hor: [30, 96, 124], glow: [130, 220, 255], glowA: 0.22 }, // Sector 2: Ion Mist
    { top: [4, 10, 28], mid: [10, 32, 62], hor: [22, 68, 104], glow: [110, 185, 255], glowA: 0.20 }, // Sector 3: Electric Storm
    { top: [3, 7, 22], mid: [10, 22, 50], hor: [24, 56, 92], glow: [255, 140, 110], glowA: 0.20 },   // Sector 4: Tempest Gate
  ];
  const currentMood = {
    top: [...SECTOR_MOODS[0].top],
    mid: [...SECTOR_MOODS[0].mid],
    hor: [...SECTOR_MOODS[0].hor],
    glow: [...SECTOR_MOODS[0].glow],
    glowA: SECTOR_MOODS[0].glowA,
  };
  function lerpColorArray(cur, target, t) {
    for (let i = 0; i < 3; i++) cur[i] += (target[i] - cur[i]) * t;
  }
  function rgbStr(arr, a = 1) {
    const r = Math.round(arr[0]);
    const g = Math.round(arr[1]);
    const b = Math.round(arr[2]);
    return a < 1 ? `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})` : `rgb(${r}, ${g}, ${b})`;
  }

  // Structured Distant Floating Islands (fixed silhouettes, never random blobs)
  const DISTANT_ISLANDS = [
    { x: 515, y: 386, w: 162, h: 46, deckH: 7, rim: "#48e5ff", hasTurbine: true, hasSpire: true, hasPad: false, depth: 0.45 },
    { x: 865, y: 368, w: 218, h: 58, deckH: 8, rim: "#ffd166", hasTurbine: false, hasSpire: true, hasPad: true, depth: 0.32 },
    { x: 1158, y: 394, w: 146, h: 42, deckH: 7, rim: "#48e5ff", hasTurbine: true, hasSpire: false, hasPad: true, depth: 0.52 },
  ];

  // Magnetic Rail Stanchion positions spanning the haul corridor
  const RAIL_STANCHIONS = [460, 610, 760, 910, 1060, 1210];

  const REEFS = [
    { x: 255, y: 560, r: 34 },
    { x: 325, y: 615, r: 28 },
    { x: 220, y: 650, r: 38 },
  ];

  const DEFAULT_ANCHORS = [
    { id: 1, name: "North Pylon", x: 385, y: 485, stability: 0.85 },
    { id: 2, name: "Station Dock", x: 445, y: 660, stability: 1.0 },
    { id: 3, name: "Outer Relay", x: 580, y: 560, stability: 0.72 },
    { id: 4, name: "Deep Drift", x: 690, y: 645, stability: 0.65 },
  ];
  const ANCHORS = DEFAULT_ANCHORS.map((a) => ({ ...a }));
  function resetAnchors() {
    for (let i = 0; i < DEFAULT_ANCHORS.length; i++) {
      ANCHORS[i].x = DEFAULT_ANCHORS[i].x;
      ANCHORS[i].y = DEFAULT_ANCHORS[i].y;
      ANCHORS[i].stability = DEFAULT_ANCHORS[i].stability;
    }
  }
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
    stars = Array.from({ length: 110 }, () => ({
      x: Math.random() * WIDTH,
      y: Math.random() * 340,
      r: Math.random() * 1.6 + 0.4,
      twinkle: Math.random() * Math.PI * 2,
      hue: Math.random() < 0.25 ? "160, 232, 255" : Math.random() < 0.15 ? "255, 224, 150" : "235, 245, 255",
    }));

    clouds = Array.from({ length: 8 }, (_, i) => ({
      x: i * 190 + Math.random() * 70,
      y: 55 + Math.random() * 165,
      w: 170 + Math.random() * 160,
      h: 22 + Math.random() * 20,
      speed: 5 + Math.random() * 7,
      alpha: 0.22 + Math.random() * 0.2,
    }));

    lowerClouds = Array.from({ length: 16 }, (_, i) => ({
      x: (i * 98) % (WIDTH + 220) - 110,
      y: 445 + (i % 4) * 62 + Math.random() * 20,
      w: 170 + Math.random() * 150,
      h: 44 + Math.random() * 36,
      speed: 8 + (i % 4) * 4.5,
      layer: i % 4,
    }));

    // Distant futuristic megacity skyline across the horizon
    cityTowers = [];
    let cx = 310;
    while (cx < WIDTH + 30) {
      const w = 16 + Math.random() * 30;
      const h = 42 + Math.random() * 118;
      const hasSpire = Math.random() < 0.45;
      const hasDeck = Math.random() < 0.35;
      const winCols = Math.max(1, Math.floor((w - 6) / 6));
      const winRows = Math.max(2, Math.floor((h - 14) / 9));
      const litColor = Math.random() < 0.55 ? "#48e5ff" : "#ffd166";
      cityTowers.push({ x: cx, w, h, hasSpire, hasDeck, winCols, winRows, litColor, layer: h > 105 ? 0 : 1 });
      cx += w + 4 + Math.random() * 14;
    }

    // Distant flying traffic streaks moving between city towers
    skyTraffic = Array.from({ length: 14 }, () => ({
      x: Math.random() * WIDTH,
      y: 300 + Math.random() * 120,
      speed: (Math.random() < 0.5 ? 1 : -1) * (24 + Math.random() * 44),
      len: 10 + Math.random() * 18,
      color: Math.random() < 0.5 ? "rgba(72, 229, 255, 0.55)" : "rgba(255, 209, 102, 0.5)",
    }));

    // Small anti-grav rock fragments beneath main platform (structured cluster)
    floatFragments = [
      { x: 46, y: 694, w: 14, h: 8, phase: 0.2 },
      { x: 96, y: 706, w: 10, h: 6, phase: 1.5 },
      { x: 194, y: 700, w: 12, h: 7, phase: 2.8 },
      { x: 248, y: 692, w: 9, h: 5, phase: 4.1 },
    ];

    // Environmental ambient particles: sunlit sky motes, generator sparks, thruster mist
    envParticles = Array.from({ length: 46 }, (_, i) => {
      const kind = i < 24 ? "mote" : i < 36 ? "spark" : "mist";
      return {
        kind,
        x: kind === "spark" ? 56 + (Math.random() - 0.5) * 44 : kind === "mist" ? 40 + Math.random() * 210 : Math.random() * WIDTH,
        y: kind === "spark" ? 468 + Math.random() * 26 : kind === "mist" ? 688 + Math.random() * 26 : 120 + Math.random() * 520,
        vx: kind === "mote" ? 8 + Math.random() * 14 : (Math.random() - 0.5) * 14,
        vy: kind === "spark" ? -(18 + Math.random() * 24) : kind === "mist" ? 8 + Math.random() * 14 : (Math.random() - 0.5) * 6,
        r: kind === "mist" ? 6 + Math.random() * 10 : kind === "spark" ? 1.4 + Math.random() * 1.4 : 1.1 + Math.random() * 1.5,
        phase: Math.random() * Math.PI * 2,
      };
    });

    rainDrops = Array.from({ length: 80 }, () => ({
      x: Math.random() * WIDTH,
      y: Math.random() * HEIGHT,
      len: 14 + Math.random() * 16,
      speed: 440 + Math.random() * 190,
    }));
  }

  function setupSectorPuzzles(lvlNum, stage = 1) {
    checkpointReached = false;
    checkpointX = lvlNum === 1 ? 762 : 790;
    if (lvlNum === 1) {
      energyBarriers = [];
    } else if (lvlNum === 2) {
      energyBarriers = [
        { x: 690, yTop: 552, yBot: 642, active: true, cycle: 0, period: 7.5, disabledTimer: 0, hitCooldown: 0 },
      ];
    } else if (lvlNum === 4 && stage >= 3) {
      // Final Sky Harbor Crisis climax: triple staggered energy barriers
      energyBarriers = [
        { x: 560, yTop: 552, yBot: 642, active: true, cycle: 0, period: 6.2, disabledTimer: 0, hitCooldown: 0 },
        { x: 785, yTop: 552, yBot: 642, active: true, cycle: 2.1, period: 6.2, disabledTimer: 0, hitCooldown: 0 },
        { x: 1005, yTop: 552, yBot: 642, active: true, cycle: 4.1, period: 6.2, disabledTimer: 0, hitCooldown: 0 },
      ];
    } else {
      energyBarriers = [
        { x: 610, yTop: 552, yBot: 642, active: true, cycle: 0, period: 6.5, disabledTimer: 0, hitCooldown: 0 },
        { x: 900, yTop: 552, yBot: 642, active: true, cycle: 3.1, period: 6.5, disabledTimer: 0, hitCooldown: 0 },
      ];
    }
  }

  function respawnCollectibles() {
    collectibles = [
      { x: 640, y: 495, collected: false, phase: 0 },
      { x: 880, y: 575, collected: false, phase: 1.5 },
    ];
  }

  function startNewGame(levelIdx = selectedLevelIdx) {
    if (bargeSpawnTimeout) {
      clearTimeout(bargeSpawnTimeout);
      bargeSpawnTimeout = null;
    }
    const clampedIdx = Math.max(0, Math.min(LEVELS.length - 1, levelIdx));
    selectedLevelIdx = clampedIdx;
    const lvl = LEVELS[clampedIdx];
    score = 0;
    lives = 3;
    wave = lvl.wave;
    currentLevel = clampedIdx + 1;
    level3BargesRemaining = 2;
    level4BargesRemaining = 3;
    shipsGuided = 0;
    combo = 0;
    screenShake = 0;
    lastWarningTime = 0;
    levelTimer = lvl.timer;
    calmTideTimer = 0;
    tensionOverloadTimer = 0;
    resetAnchors();
    respawnCollectibles();
    setupSectorPuzzles(currentLevel);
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
    capstan.winchEnergy = 100;
    capstan.energyDraw = 0;
    capstan.rechargeRate = 12;
    clearInputKeys();
    resetMagLift();
    resetEngineer();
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
      ax: 0,
      momentum: 0,
      pullForce: 0,
      weight: w,
      bobPhase: 0,
      tilt: 0,
      docked: false,
      startX,
      dockX,
      tension: 0,
      coupling: 1.0,
    };
  }

  function spawnShip() {
    const types = [
      { name: "Skiff", speed: 46, guideNeed: 2.2, color: "#72b6c9", size: 1.0, pts: 100 },
      { name: "Courier", speed: 68, guideNeed: 1.8, color: "#ffd166", size: 0.92, pts: 150 },
      { name: "Hauler", speed: 34, guideNeed: 3.0, color: "#f07b6d", size: 1.25, pts: 200 },
    ];
    const lvlMult = (LEVELS[currentLevel - 1] || LEVELS[0]).speedMult;
    const waveBoost = lvlMult * (1 + (wave - 1) * 0.035);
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
      state === STATE.SETTINGS ||
      state === STATE.PAUSED ||
      state === STATE.GAMEOVER ||
      state === STATE.VICTORY
    );
  }

  function getButtonsForState() {
    if (gameState === STATE.MENU) {
      const bw = 390;
      const bx = WIDTH / 2 - bw / 2;
      const shortLvl = ["Training Station", "Storm Route", "Emergency Rescue", "Final Crisis"][selectedLevelIdx] || LEVELS[0].name;
      const btns = [
        { id: "play", label: "PLAY", x: bx, y: 262, w: bw, h: 48, action: () => startNewGame(selectedLevelIdx) },
        { id: "level", label: `LEVEL SELECT  •  ${shortLvl}`, x: bx, y: 322, w: bw, h: 48, action: () => { gameState = STATE.LEVEL_SELECT; menuFocusIdx = selectedLevelIdx; } },
        { id: "instructions", label: "INSTRUCTIONS", x: bx, y: 382, w: bw, h: 48, action: () => { gameState = STATE.INSTRUCTIONS; menuFocusIdx = 0; } },
        { id: "settings", label: "SETTINGS", x: bx, y: 442, w: bw, h: 48, action: () => { settingsReturnState = STATE.MENU; gameState = STATE.SETTINGS; menuFocusIdx = 0; } },
        {
          id: "daily",
          label: dailyClaimed ? "DAILY REWARD: CLAIMED ✓" : "CLAIM DAILY REWARD (+500)",
          x: bx,
          y: 502,
          w: bw,
          h: 48,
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
        { id: "restart", label: "NEW CAMPAIGN (SECTOR 1)", x: bx, y: 562, w: bw, h: 46, action: () => startNewGame(0) },
      ];
      return btns;
    }
    if (gameState === STATE.SETTINGS) {
      const bw = 360;
      const bx = WIDTH / 2 - bw / 2;
      return [
        {
          id: "set_audio",
          label: `AUDIO: ${muted ? "OFF (MUTED)" : "ON"}`,
          x: bx,
          y: 255,
          w: bw,
          h: 50,
          action: () => {
            muted = !muted;
            localStorage.setItem("g1167_audio", muted ? "off" : "on");
            if (!muted) playTone(520, 0.1, "sine", 0.07);
          },
        },
        {
          id: "set_shake",
          label: `CAMERA SHAKE: ${shakeEnabled ? "ON" : "OFF"}`,
          x: bx,
          y: 318,
          w: bw,
          h: 50,
          action: () => {
            shakeEnabled = !shakeEnabled;
            localStorage.setItem("g1167_shake", shakeEnabled ? "on" : "off");
            playTone(460, 0.08, "triangle", 0.06);
          },
        },
        {
          id: "set_storm",
          label: `STORM FX & LIGHTNING: ${stormFxEnabled ? "ON" : "OFF"}`,
          x: bx,
          y: 381,
          w: bw,
          h: 50,
          action: () => {
            stormFxEnabled = !stormFxEnabled;
            localStorage.setItem("g1167_stormfx", stormFxEnabled ? "on" : "off");
            playTone(460, 0.08, "triangle", 0.06);
          },
        },
        {
          id: "set_reset",
          label: "RESET SAVED PROGRESS",
          x: bx,
          y: 444,
          w: bw,
          h: 50,
          action: () => {
            highScore = 0;
            unlockedLevel = 1;
            totalCollectibles = 0;
            bonusPoints = 0;
            dailyClaimed = false;
            selectedLevelIdx = 0;
            localStorage.removeItem("g1167_highscore");
            localStorage.removeItem("g1167_unlocked");
            localStorage.removeItem("g1167_collectibles");
            localStorage.removeItem("g1167_bonus");
            localStorage.removeItem("g1167_daily");
            playTone(220, 0.18, "sawtooth", 0.07);
          },
        },
        {
          id: "back",
          label: settingsReturnState === STATE.PAUSED ? "BACK TO PAUSE" : "BACK TO MENU",
          x: bx,
          y: 520,
          w: bw,
          h: 48,
          action: () => {
            gameState = settingsReturnState;
            menuFocusIdx = 0;
          },
        },
      ];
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
        { id: "resume", label: "RESUME", x: bx, y: 286, w: 280, h: 50, action: () => { gameState = STATE.PLAYING; } },
        { id: "settings", label: "SETTINGS", x: bx, y: 348, w: 280, h: 50, action: () => { settingsReturnState = STATE.PAUSED; gameState = STATE.SETTINGS; menuFocusIdx = 0; } },
        { id: "restart", label: "RESTART LEVEL", x: bx, y: 410, w: 280, h: 50, action: () => startNewGame(Math.min(LEVELS.length - 1, currentLevel - 1)) },
        { id: "menu", label: "MAIN MENU", x: bx, y: 472, w: 280, h: 50, action: () => { gameState = STATE.MENU; menuFocusIdx = 0; } },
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

    for (const lc of lowerClouds) {
      lc.x += lc.speed * dt;
      if (lc.x - lc.w > WIDTH + 80) lc.x = -lc.w - 40;
    }

    for (const tr of skyTraffic) {
      tr.x += tr.speed * dt;
      if (tr.speed > 0 && tr.x > WIDTH + 40) tr.x = -40;
      if (tr.speed < 0 && tr.x < -40) tr.x = WIDTH + 40;
    }

    // Smooth atmospheric lighting mood transition toward active sector
    const targetMood = SECTOR_MOODS[Math.min(SECTOR_MOODS.length - 1, Math.max(0, currentLevel - 1))];
    const moodRate = Math.min(1, dt * 1.4);
    lerpColorArray(currentMood.top, targetMood.top, moodRate);
    lerpColorArray(currentMood.mid, targetMood.mid, moodRate);
    lerpColorArray(currentMood.hor, targetMood.hor, moodRate);
    lerpColorArray(currentMood.glow, targetMood.glow, moodRate);
    currentMood.glowA += (targetMood.glowA - currentMood.glowA) * moodRate;

    // Update ambient environmental particles (sky motes, generator sparks, thruster mist)
    for (const ep of envParticles) {
      ep.phase += dt * 2.2;
      ep.x += ep.vx * dt;
      ep.y += ep.vy * dt;
      if (ep.kind === "mote") {
        if (ep.x > WIDTH + 10) ep.x = -10;
        if (ep.y < 80) ep.y = 640;
        if (ep.y > 660) ep.y = 90;
      } else if (ep.kind === "spark") {
        if (ep.y < 410 || Math.abs(ep.x - 58) > 48) {
          ep.x = 58 + (Math.random() - 0.5) * 38;
          ep.y = 482 + Math.random() * 14;
        }
      } else if (ep.kind === "mist") {
        if (ep.y > HEIGHT + 24) {
          ep.x = 40 + Math.random() * 210;
          ep.y = 678;
        }
      }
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
        lightningAlpha = currentLevel === 4 ? 0.36 : 0.28;
        lightningBoltX = 320 + Math.random() * 760;
        lightningTimer = (currentLevel === 4 ? 4.8 : 7) + Math.random() * 6;
        playTone(72, 0.28, "sawtooth", 0.05);
      }
    }

    // Animate lighthouse beam gently on menu screens
    if (
      gameState === STATE.MENU ||
      gameState === STATE.LEVEL_SELECT ||
      gameState === STATE.INSTRUCTIONS ||
      gameState === STATE.SETTINGS
    ) {
      capstan.angle = 0.22 + Math.sin(elapsed * 0.65) * 0.45;
      capstan.wheelRotation += dt * 0.8;
      capstan.beamSpread = 0.21;
      capstan.focusing = false;
      updateEngineer(dt, false);
      activeButtons = getButtonsForState();
      return;
    }

    if (gameState === STATE.PAUSED || gameState === STATE.GAMEOVER || gameState === STATE.VICTORY) {
      if (gameState === STATE.VICTORY) updateEngineer(dt, false);
      activeButtons = getButtonsForState();
      return;
    }

    activeButtons = [];

    // Level countdown timer
    levelTimer = Math.max(0, levelTimer - dt);
    if (levelTimer <= 0) {
      gameState = STATE.GAMEOVER;
      clearInputKeys();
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
        addFloatingText(col.x, col.y - 16, "+75 ★ ENERGY CORE!", "#48e5ff");
        spawnParticles(col.x, col.y, "#48e5ff", 14);
        engineer.carrying = true;
        engineer.carryTimer = 3.2;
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
        `SLIPSTREAM SHIFT: ${pick.label} ${oceanCurrent.dir > 0 ? "OUTWARD →" : "← INWARD"}`,
        "#48e5ff"
      );
    }
    const targetCurrentForce = oceanCurrent.dir * oceanCurrent.strength * (calmTideTimer > 0 ? 0.45 : 1.0);
    oceanCurrent.force += (targetCurrentForce - oceanCurrent.force) * Math.min(1, dt * 2.5);

    // Update Heavy Cargo Hauler, Magnetic Winch Energy & Realistic Physics
    if (barge) {
      barge.bobPhase += dt * 2.2;

      const haulingActive = Math.abs(capstan.angularVel) > 0.2 || capstan.focusing;
      const mass = barge.weight / 100;
      const anc = ANCHORS[selectedAnchorIdx];
      const stability = anc.stability;

      // Magnetic coupling bonus + Interconnected Winch Synergy in Levels 3 & 4
      const verticalAlign = Math.abs(anc.y - barge.y);
      const nextAnc = ANCHORS[(selectedAnchorIdx + 1) % ANCHORS.length];
      interconnectActive = currentLevel >= 3 && Math.abs(nextAnc.y - barge.y) < 135;
      const synergyMult = interconnectActive ? 1.12 : 1.0;
      const coupling = Math.max(0.82, Math.min(1.32, (1.24 - verticalAlign / 420) * synergyMult));
      barge.coupling = coupling;

      // Engineer platform synergy: standing on Power Core supercharges the winch energy core
      const onPowerCore = engineer.grounded && engineer.y <= 496 && engineer.x <= 116;
      const onCapstanDeck = engineer.grounded && Math.abs(engineer.y - 540) <= 4 && engineer.x >= 110 && engineer.x <= 268;
      const rechargeRate = onPowerCore ? 28 : onCapstanDeck ? 16 : 12;
      capstan.rechargeRate = rechargeRate;

      let pullForce = 0;
      let energyDraw = 0;

      if (haulingActive && !barge.docked) {
        if (ratchetEngaged) {
          energyDraw = ((capstan.focusing ? 20 : 8.5) * mass) / (stability * coupling);
          const energyFactor = capstan.winchEnergy > 14 ? 1.0 : Math.max(0.35, capstan.winchEnergy / 14);

          const basePull = capstan.focusing ? 175 : 112;
          pullForce = -basePull * stability * coupling * energyFactor;

          const tensionLoad = ((capstan.focusing ? 0.52 : 0.28) * (mass / (stability * coupling))) * (energyFactor < 0.7 ? 0.75 : 1);
          barge.tension = Math.min(1, barge.tension + dt * tensionLoad);
          chainStatusText =
            capstan.winchEnergy <= 12
              ? "LOW POWER"
              : barge.tension > 0.85
              ? "OVERLOAD!"
              : capstan.focusing
              ? "MAG-BOOST"
              : "HAULING";

          if (currentLevel >= 2 && barge.tension >= 0.98) {
            tensionOverloadTimer += dt;
            if (tensionOverloadTimer > 1.1) {
              ratchetEngaged = false;
              tensionOverloadTimer = 0;
              barge.vx += 45;
              barge.tension = 0.2;
              screenShake = 6;
              addFloatingText(barge.x, barge.y - 45, "MAG-TETHER SLIPPED! RE-ENGAGE (R)", "#ff5c77");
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
            addFloatingText(LIGHTHOUSE.x + 60, LIGHTHOUSE.baseY - 60, "ENGAGE MAG-LOCK (R)!", "#ff5c77");
            playTone(160, 0.14, "sawtooth", 0.06);
          }
        }
      } else {
        barge.tension = Math.max(0, barge.tension - dt * 1.8);
        tensionOverloadTimer = Math.max(0, tensionOverloadTimer - dt * 2.0);
        chainStatusText = ratchetEngaged ? "ENGAGED" : "RELEASED";
      }

      // Update winch energy reserve smoothly
      capstan.energyDraw = energyDraw;
      capstan.winchEnergy = Math.max(0, Math.min(100, capstan.winchEnergy + (rechargeRate - energyDraw) * dt));

      // Net force: magnetic pull + slipstream wind + aerodynamic drag + rail friction
      const currentForce = oceanCurrent.force * 1.25;
      const airDrag = -barge.vx * (1.55 + 0.012 * Math.abs(barge.vx));
      const railFriction = Math.abs(barge.vx) > 0.6 ? -Math.sign(barge.vx) * 6.5 * mass : 0;
      const ax = (pullForce + currentForce + airDrag + railFriction) / mass;

      barge.vx += ax * dt;
      if (Math.abs(pullForce + currentForce) < 4 && Math.abs(barge.vx) < 0.8) barge.vx = 0;
      barge.ax = ax;
      barge.pullForce = Math.abs(pullForce);
      barge.momentum = mass * barge.vx;

      // Subtle inertial pitch blended with gentle hover bob
      const targetTilt = Math.sin(barge.bobPhase * 0.7) * 0.028 + Math.max(-0.07, Math.min(0.07, ax * 0.00055));
      barge.tilt += (targetTilt - barge.tilt) * Math.min(1, dt * 6);

      // Update Energy Barriers (cycle ON/OFF & disable when swept by Fresnel Beam!)
      for (const eb of energyBarriers) {
        if (eb.hitCooldown > 0) eb.hitCooldown = Math.max(0, eb.hitCooldown - dt);
        if (eb.disabledTimer > 0) {
          eb.disabledTimer = Math.max(0, eb.disabledTimer - dt);
          eb.active = false;
        } else {
          eb.cycle += dt;
          const phase = (eb.cycle % eb.period) / eb.period;
          eb.active = phase < 0.62;
        }

        // Beam puzzle interaction: sweeping the Fresnel beam across a barrier discharges it for 4.5s
        const bx = eb.x - LIGHTHOUSE.beamOriginX;
        const by = (eb.yTop + eb.yBot) * 0.5 - LIGHTHOUSE.beamOriginY;
        const bDist = Math.hypot(bx, by);
        const bDiff = Math.abs(normalizeAngle(Math.atan2(by, bx) - capstan.angle));
        if (capstan.focusing && bDist < capstan.beamLength && bDiff <= capstan.beamSpread * 1.15 && eb.disabledTimer <= 0.2) {
          eb.disabledTimer = 4.5;
          eb.active = false;
          spawnParticles(eb.x, (eb.yTop + eb.yBot) * 0.5, "#48e5ff", 12);
          addFloatingText(eb.x, eb.yTop - 16, "BARRIER DISCHARGED (4.5s)", "#48e5ff");
          playTone(690, 0.14, "sine", 0.08);
        }

        // Physical collision check against Cargo Hauler
        if (eb.active && !barge.docked && barge.x - 52 <= eb.x + 8 && barge.x + 52 >= eb.x - 8) {
          if (barge.vx < 0) barge.x = eb.x + 60;
          barge.vx = Math.max(38, -barge.vx * 0.45);
          barge.tension = Math.min(1, barge.tension + 0.22);
          if (eb.hitCooldown <= 0) {
            eb.hitCooldown = 0.7;
            screenShake = 7;
            spawnParticles(eb.x + 8, barge.y, "#ff5c77", 14);
            addFloatingText(eb.x, eb.yTop - 16, "FOCUS BEAM ON BARRIER TO OPEN!", "#ff5c77");
            playTone(150, 0.2, "sawtooth", 0.09);
          }
        }
      }

      // Mid-route Checkpoint verification
      if (!checkpointReached && !barge.docked && barge.x <= checkpointX) {
        checkpointReached = true;
        score += 100;
        if (score > highScore) {
          highScore = score;
          localStorage.setItem("g1167_highscore", String(highScore));
        }
        spawnParticles(checkpointX, barge.y - 18, "#4ade80", 16);
        addFloatingText(checkpointX, barge.y - 52, "CHECKPOINT REACHED! +100", "#4ade80");
        playTone(660, 0.18, "triangle", 0.09);
      }

      const maxBoundX = checkpointReached ? Math.max(barge.dockX + 80, checkpointX + 24) : Math.max(barge.startX, 1120);
      barge.x = Math.max(barge.dockX, Math.min(maxBoundX, barge.x + barge.vx * dt));

      if (barge.x <= barge.dockX + 4 && !barge.docked) {
        barge.docked = true;
        const bonus = barge.weight * 2;
        score += bonus;
        if (score > highScore) {
          highScore = score;
          localStorage.setItem("g1167_highscore", String(highScore));
        }
        if (currentLevel === 1) {
          addFloatingText(WIDTH / 2, 180, "SECTOR 1 SECURED! ADVANCING TO SECTOR 2", "#4ade80");
          currentLevel = 2;
          selectedLevelIdx = 1;
          wave = LEVELS[1].wave;
          levelTimer = LEVELS[1].timer;
          respawnCollectibles();
          unlockedLevel = Math.max(unlockedLevel, 2);
          localStorage.setItem("g1167_unlocked", String(unlockedLevel));
          setupSectorPuzzles(2);
          oceanCurrent.timer = 8;
        } else if (currentLevel === 2) {
          addFloatingText(WIDTH / 2, 180, "SECTOR 2 SECURED! ADVANCING TO SECTOR 3", "#4ade80");
          currentLevel = 3;
          selectedLevelIdx = 2;
          wave = LEVELS[2].wave;
          levelTimer = LEVELS[2].timer;
          respawnCollectibles();
          setupSectorPuzzles(3);
          unlockedLevel = Math.max(unlockedLevel, 3);
          localStorage.setItem("g1167_unlocked", String(unlockedLevel));
          oceanCurrent.timer = 7;
        } else if (currentLevel === 3) {
          level3BargesRemaining -= 1;
          if (level3BargesRemaining > 0) {
            checkpointReached = false;
            addFloatingText(barge.x, barge.y - 45, `HAULER DOCKED! ${level3BargesRemaining} LEFT`, "#4ade80");
          } else {
            addFloatingText(WIDTH / 2, 180, "SECTOR 3 COMPLETE! FINAL STAGE: SECTOR 4", "#ffd166");
            currentLevel = 4;
            selectedLevelIdx = 3;
            wave = LEVELS[3].wave;
            levelTimer = LEVELS[3].timer;
            respawnCollectibles();
            setupSectorPuzzles(4);
            unlockedLevel = Math.max(unlockedLevel, 4);
            localStorage.setItem("g1167_unlocked", String(unlockedLevel));
            level4BargesRemaining = 3;
            oceanCurrent.timer = 6;
          }
        } else if (currentLevel === 4) {
          level4BargesRemaining -= 1;
          if (level4BargesRemaining <= 0) {
            gameState = STATE.VICTORY;
            clearInputKeys();
            menuFocusIdx = 0;
            playTone(783.99, 0.35, "triangle", 0.12);
            return;
          }
          const nextStage = 4 - level4BargesRemaining;
          setupSectorPuzzles(4, nextStage);
          addFloatingText(
            WIDTH / 2,
            175,
            nextStage === 3
              ? "FINAL STAGE 3/3: CORE EXTRACTION — TRIPLE BARRIERS!"
              : `CRISIS STAGE ${nextStage}/3: ${level4BargesRemaining} Hauler(s) Left`,
            nextStage === 3 ? "#ffd166" : "#4ade80"
          );
        } else {
          addFloatingText(barge.x, barge.y - 45, `+${bonus} HAULER DOCKED!`, "#4ade80");
        }
        spawnParticles(barge.x, barge.y - 10, "#4ade80", 16);
        engineer.celebrateTimer = 1.6;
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
        spawnParticles(s.x, s.y, "#ff5c77", 20);
        addFloatingText(s.x + 20, s.y - 30, "SPIRE IMPACT!", "#ff5c77");
        playTone(130, 0.35, "sawtooth", 0.11);
        ships.splice(i, 1);

        if (lives <= 0) {
          gameState = STATE.GAMEOVER;
          clearInputKeys();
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

    updateMagLift(dt);
    updateEngineer(dt, true);
  }

  function drawCloudBank(x, y, w, h, topColor, bottomColor) {
    // Structured multi-lobe volumetric cloud (3 overlapping puffs)
    const lobes = [
      { ox: -w * 0.28, oy: h * 0.08, rx: w * 0.28, ry: h * 0.36 },
      { ox: 0, oy: -h * 0.08, rx: w * 0.36, ry: h * 0.48 },
      { ox: w * 0.28, oy: h * 0.1, rx: w * 0.26, ry: h * 0.34 },
    ];
    for (const lb of lobes) {
      const gx = x + lb.ox;
      const gy = y + lb.oy;
      const cg = ctx.createLinearGradient(gx, gy - lb.ry, gx, gy + lb.ry);
      cg.addColorStop(0, topColor);
      cg.addColorStop(1, bottomColor);
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(gx, gy, lb.rx, lb.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawEnvParticles() {
    for (const ep of envParticles) {
      const pulse = 0.5 + 0.5 * Math.sin(ep.phase);
      if (ep.kind === "mote") {
        ctx.fillStyle = `rgba(215, 240, 255, ${(0.12 + pulse * 0.18).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(ep.x, ep.y, ep.r, 0, Math.PI * 2);
        ctx.fill();
      } else if (ep.kind === "spark") {
        ctx.fillStyle = `rgba(72, 229, 255, ${(0.35 + pulse * 0.5).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(ep.x, ep.y, ep.r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(140, 215, 248, ${(0.08 + pulse * 0.08).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(ep.x, ep.y, ep.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawSkyAndSea() {
    // Subtle camera parallax offset synced with capstan look direction
    const parallaxShift = (capstan.angle - 0.15) * 26;

    // 1. Atmospheric Sky Harbor dome with smooth sector mood transitions
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 460);
    skyGrad.addColorStop(0, rgbStr(currentMood.top));
    skyGrad.addColorStop(0.45, rgbStr(currentMood.mid));
    skyGrad.addColorStop(0.88, rgbStr(currentMood.hor));
    skyGrad.addColorStop(1, "#356e87");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, WIDTH, 460);

    // Warm / cyan horizon solar glow
    const solarRim = ctx.createRadialGradient(960 - parallaxShift * 0.25, 420, 40, 960 - parallaxShift * 0.25, 420, 620);
    solarRim.addColorStop(0, rgbStr(currentMood.glow, currentMood.glowA));
    solarRim.addColorStop(0.48, rgbStr(currentMood.glow, currentMood.glowA * 0.35));
    solarRim.addColorStop(1, rgbStr(currentMood.glow, 0));
    ctx.fillStyle = solarRim;
    ctx.fillRect(0, 0, WIDTH, 480);

    // Subtle diagonal atmospheric sun-shafts from upper right
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const rx = 740 + i * 190 - parallaxShift * 0.2;
      const shaftGrad = ctx.createLinearGradient(rx + 180, 0, rx - 80, 460);
      shaftGrad.addColorStop(0, rgbStr(currentMood.glow, 0.06));
      shaftGrad.addColorStop(0.65, rgbStr(currentMood.glow, 0.025));
      shaftGrad.addColorStop(1, rgbStr(currentMood.glow, 0));
      ctx.fillStyle = shaftGrad;
      ctx.beginPath();
      ctx.moveTo(rx + 110, 0);
      ctx.lineTo(rx + 230, 0);
      ctx.lineTo(rx + 30, 460);
      ctx.lineTo(rx - 95, 460);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Cool cyan energy aura behind main Fresnel Energy Pylon
    const towerAura = ctx.createRadialGradient(LIGHTHOUSE.x, 300, 12, LIGHTHOUSE.x, 300, 300);
    towerAura.addColorStop(0, "rgba(72, 229, 255, 0.16)");
    towerAura.addColorStop(1, "rgba(72, 229, 255, 0)");
    ctx.fillStyle = towerAura;
    ctx.fillRect(0, 0, 520, 560);

    // Layer 0: Stars with gentle twinkling
    for (const st of stars) {
      const alpha = 0.35 + 0.55 * Math.sin(elapsed * 2 + st.twinkle);
      ctx.fillStyle = `rgba(${st.hue}, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(st.x - parallaxShift * 0.1, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // High-altitude orbital ring arc
    ctx.save();
    ctx.strokeStyle = "rgba(125, 215, 255, 0.14)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(1090 - parallaxShift * 0.15, 620, 560, Math.PI * 1.14, Math.PI * 1.56);
    ctx.stroke();
    ctx.restore();

    // Luminous Sky Moon with atmospheric halo
    const moonX = 1065 - parallaxShift * 0.12;
    const moonHalo = ctx.createRadialGradient(moonX, 108, 22, moonX, 108, 128);
    moonHalo.addColorStop(0, "rgba(255, 244, 214, 0.34)");
    moonHalo.addColorStop(0.5, "rgba(120, 215, 255, 0.08)");
    moonHalo.addColorStop(1, "rgba(120, 215, 255, 0)");
    ctx.fillStyle = moonHalo;
    ctx.beginPath();
    ctx.arc(moonX, 108, 128, 0, Math.PI * 2);
    ctx.fill();

    const moonGrad = ctx.createRadialGradient(moonX - 10, 98, 6, moonX, 108, 34);
    moonGrad.addColorStop(0, "#fff9e6");
    moonGrad.addColorStop(0.75, "#f0dfb6");
    moonGrad.addColorStop(1, "#a7c8dc");
    ctx.fillStyle = moonGrad;
    ctx.beginPath();
    ctx.arc(moonX, 108, 34, 0, Math.PI * 2);
    ctx.fill();

    // Layer 1: Upper multi-lobe volumetric cirrus clouds
    for (const c of clouds) {
      drawCloudBank(
        c.x - parallaxShift * 0.25,
        c.y,
        c.w,
        c.h * 1.45,
        `rgba(195, 228, 248, ${(c.alpha * 0.52).toFixed(2)})`,
        `rgba(255, 200, 145, ${(c.alpha * 0.18).toFixed(2)})`
      );
    }

    // Layer 2: Distant Futuristic Arcology Megacity Skyline (parallax)
    for (let layer = 0; layer <= 1; layer++) {
      const pOff = parallaxShift * (layer === 0 ? 0.22 : 0.36);
      for (const tw of cityTowers) {
        if (tw.layer !== layer) continue;
        const tx = tw.x - pOff;
        const baseY = 442;
        const topY = baseY - tw.h;
        ctx.fillStyle = layer === 0 ? "rgba(10, 26, 48, 0.7)" : "rgba(15, 36, 64, 0.86)";
        ctx.fillRect(tx, topY, tw.w, tw.h);

        // Rim highlight edge
        ctx.fillStyle = layer === 0 ? "rgba(72, 229, 255, 0.14)" : "rgba(255, 209, 102, 0.16)";
        ctx.fillRect(tx + tw.w - 2, topY, 2, tw.h);

        if (tw.hasDeck) {
          ctx.fillRect(tx - 4, topY + tw.h * 0.3, tw.w + 8, 3);
        }
        if (tw.hasSpire) {
          ctx.strokeStyle = layer === 0 ? "rgba(110, 195, 230, 0.35)" : "rgba(180, 225, 245, 0.42)";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(tx + tw.w * 0.5, topY);
          ctx.lineTo(tx + tw.w * 0.5, topY - 16);
          ctx.stroke();

          const blink = 0.35 + 0.65 * Math.max(0, Math.sin(elapsed * 2.4 + tw.x * 0.1));
          ctx.fillStyle = tw.litColor;
          ctx.globalAlpha = blink * 0.7;
          ctx.beginPath();
          ctx.arc(tx + tw.w * 0.5, topY - 17, 1.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }

        ctx.fillStyle = tw.litColor;
        for (let r = 0; r < tw.winRows; r++) {
          for (let c = 0; c < tw.winCols; c++) {
            const hash = Math.sin(tw.x * 13.7 + r * 7.3 + c * 3.1);
            if (hash > 0.38) {
              ctx.globalAlpha = layer === 0 ? 0.18 : 0.32;
              ctx.fillRect(tx + 3 + c * 6, topY + 6 + r * 9, 3, 2);
            }
          }
        }
        ctx.globalAlpha = 1;
      }
    }

    // Atmospheric horizon haze blending city base cleanly into cloud deck
    const cityHaze = ctx.createLinearGradient(0, 385, 0, 448);
    cityHaze.addColorStop(0, "rgba(38, 102, 134, 0)");
    cityHaze.addColorStop(1, "rgba(38, 102, 134, 0.48)");
    ctx.fillStyle = cityHaze;
    ctx.fillRect(0, 385, WIDTH, 63);

    // Distant sky-traffic shuttles gliding between city towers
    ctx.lineWidth = 1.4;
    for (const tr of skyTraffic) {
      const sx = tr.x - parallaxShift * 0.3;
      ctx.strokeStyle = tr.color;
      ctx.beginPath();
      ctx.moveTo(sx, tr.y);
      ctx.lineTo(sx - Math.sign(tr.speed) * tr.len, tr.y);
      ctx.stroke();
    }

    // Layer 3: Structured Distant Floating Islands & Industrial Bridges
    const islCoords = DISTANT_ISLANDS.map((isl, i) => ({
      ...isl,
      px: isl.x - parallaxShift * isl.depth,
      py: isl.y + Math.sin(elapsed * 0.65 + i * 1.9) * 2.5,
    }));

    // Catenary suspension sky-bridges connecting distant floating islands
    ctx.save();
    for (let i = 0; i < islCoords.length - 1; i++) {
      const a = islCoords[i];
      const b = islCoords[i + 1];
      const x1 = a.px + a.w * 0.46;
      const y1 = a.py - 2;
      const x2 = b.px - b.w * 0.46;
      const y2 = b.py - 2;
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2 + 16;

      // Main catenary deck cable
      ctx.strokeStyle = "rgba(120, 210, 245, 0.4)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(mx, my, x2, y2);
      ctx.stroke();

      // Secondary upper hanger cable & evenly spaced deck lights
      ctx.strokeStyle = "rgba(180, 228, 250, 0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x1, y1 - 8);
      ctx.quadraticCurveTo(mx, my - 2, x2, y2 - 8);
      ctx.stroke();

      for (let t = 0.15; t <= 0.85; t += 0.175) {
        const bx = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * mx + t * t * x2;
        const by = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * my + t * t * y2;
        ctx.fillStyle = "rgba(255, 209, 102, 0.72)";
        ctx.beginPath();
        ctx.arc(bx, by, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    for (const isl of islCoords) {
      // Mist plume trailing beneath floating island
      const mistGrad = ctx.createLinearGradient(isl.px, isl.py + 8, isl.px, isl.py + isl.h + 48);
      mistGrad.addColorStop(0, "rgba(135, 220, 255, 0.18)");
      mistGrad.addColorStop(1, "rgba(135, 220, 255, 0)");
      ctx.fillStyle = mistGrad;
      ctx.fillRect(isl.px - 14, isl.py + 8, 28, isl.h + 40);

      // Tapered basalt rock hull
      const rockGrad = ctx.createLinearGradient(isl.px, isl.py, isl.px, isl.py + isl.h);
      rockGrad.addColorStop(0, "#1c3858");
      rockGrad.addColorStop(1, "#0b1a30");
      ctx.fillStyle = rockGrad;
      ctx.beginPath();
      ctx.moveTo(isl.px - isl.w * 0.5, isl.py);
      ctx.lineTo(isl.px + isl.w * 0.5, isl.py);
      ctx.lineTo(isl.px + isl.w * 0.32, isl.py + isl.h * 0.65);
      ctx.lineTo(isl.px, isl.py + isl.h);
      ctx.lineTo(isl.px - isl.w * 0.3, isl.py + isl.h * 0.62);
      ctx.closePath();
      ctx.fill();

      // Anti-grav stabilizer ring glowing beneath island
      ctx.strokeStyle = isl.rim;
      ctx.globalAlpha = 0.32;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(isl.px, isl.py + isl.h * 0.85, isl.w * 0.18, 4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Engineered steel deck & truss strip
      ctx.fillStyle = "#26486b";
      ctx.fillRect(isl.px - isl.w * 0.5, isl.py - isl.deckH, isl.w, isl.deckH);
      ctx.fillStyle = isl.rim;
      ctx.globalAlpha = 0.5;
      ctx.fillRect(isl.px - isl.w * 0.48, isl.py - isl.deckH, isl.w * 0.96, 2);
      ctx.globalAlpha = 1;

      // Industrial structures on distant island
      if (isl.hasSpire) {
        ctx.fillStyle = "#1a3656";
        ctx.fillRect(isl.px - 16, isl.py - 34, 12, 27);
        ctx.fillRect(isl.px + 2, isl.py - 22, 20, 15);
        ctx.fillStyle = isl.rim;
        ctx.beginPath();
        ctx.arc(isl.px - 10, isl.py - 36, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      if (isl.hasTurbine) {
        const tx = isl.px + isl.w * 0.28;
        const ty = isl.py - 30;
        ctx.strokeStyle = "#8cb2d1";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(tx, isl.py - isl.deckH);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(elapsed * 1.9);
        for (let b = 0; b < 3; b++) {
          ctx.rotate((Math.PI * 2) / 3);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, -11);
          ctx.stroke();
        }
        ctx.restore();
      }
      if (isl.hasPad) {
        ctx.fillStyle = "#ffd166";
        ctx.fillRect(isl.px - isl.w * 0.34, isl.py - isl.deckH - 2, 18, 2);
      }
    }

    // 4. Lower Atmospheric Cloud Sea & Abyss Plane
    const abyssGrad = ctx.createLinearGradient(0, 430, 0, HEIGHT);
    abyssGrad.addColorStop(0, "#1c4a6e");
    abyssGrad.addColorStop(0.28, "#102d4f");
    abyssGrad.addColorStop(0.68, "#091b35");
    abyssGrad.addColorStop(1, "#040c1e");
    ctx.fillStyle = abyssGrad;
    ctx.fillRect(0, 430, WIDTH, HEIGHT - 430);

    // Multi-layer billowing volumetric cloud banks beneath cargo lanes
    for (const lc of lowerClouds) {
      const a = 0.14 + lc.layer * 0.055;
      drawCloudBank(
        lc.x - parallaxShift * (0.1 + lc.layer * 0.06),
        lc.y,
        lc.w,
        lc.h,
        `rgba(175, 224, 248, ${(a * 0.72).toFixed(2)})`,
        `rgba(20, 48, 82, ${(a * 0.45).toFixed(2)})`
      );
    }

    // Faint aerial navigation lane guides
    ctx.strokeStyle = "rgba(72, 229, 255, 0.065)";
    ctx.lineWidth = 1;
    for (let row = 0; row < 5; row++) {
      const gy = 455 + row * 54;
      ctx.beginPath();
      ctx.moveTo(270, gy);
      ctx.lineTo(WIDTH, gy);
      ctx.stroke();
    }

    // 5. Animated High-Altitude Magnetic Rail System beneath the Cargo Hauler Lane
    ctx.save();
    for (const sx of RAIL_STANCHIONS) {
      // Steel stanchion pillar descending into the cloud sea
      const sg = ctx.createLinearGradient(sx - 6, 636, sx + 6, 636);
      sg.addColorStop(0, "#1a3048");
      sg.addColorStop(0.5, "#315375");
      sg.addColorStop(1, "#122336");
      ctx.fillStyle = sg;
      ctx.fillRect(sx - 5, 640, 10, 80);

      // Rail bracket collar & indicator LED
      ctx.fillStyle = "#48e5ff";
      ctx.globalAlpha = 0.55 + 0.3 * Math.sin(elapsed * 3 + sx * 0.04);
      ctx.fillRect(sx - 7, 638, 14, 3);
      ctx.globalAlpha = 1;
    }

    // Dual horizontal mag-lev guide rails spanning x=395..1280
    ctx.fillStyle = "#1d354f";
    ctx.fillRect(392, 636, WIDTH - 392, 10);
    ctx.fillStyle = "rgba(72, 229, 255, 0.45)";
    ctx.fillRect(392, 637, WIDTH - 392, 2);
    ctx.fillStyle = "rgba(255, 209, 102, 0.35)";
    ctx.fillRect(392, 643, WIDTH - 392, 2);

    // Animated traveling energy pulses along the magnetic rail
    const pulseDir = barge && !barge.docked && ratchetEngaged ? -1 : oceanCurrent.dir;
    const pulseSpeed = 95 * pulseDir;
    for (let i = 0; i < 10; i++) {
      const px = 396 + (((i * 96 + elapsed * pulseSpeed) % (WIDTH - 396)) + (WIDTH - 396)) % (WIDTH - 396);
      ctx.fillStyle = pulseDir < 0 ? "rgba(74, 222, 128, 0.78)" : "rgba(72, 229, 255, 0.75)";
      ctx.fillRect(px, 637, 22, 2);
    }
    ctx.restore();

    // 6. Animated High-Altitude Jet Stream (Slipstream) ribbons
    const streamColor = oceanCurrent.dir > 0 ? "rgba(255, 190, 92, 0.34)" : "rgba(72, 229, 255, 0.34)";
    ctx.strokeStyle = streamColor;
    ctx.lineWidth = 2.1;
    for (let i = 0; i < 12; i++) {
      const speed = oceanCurrent.force * 2.8;
      const sx = ((i * 135 + elapsed * speed) % (WIDTH + 140) + (WIDTH + 140)) % (WIDTH + 140) - 70;
      const sy = 462 + (i % 5) * 44;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 44 * oceanCurrent.dir, sy);
      ctx.stroke();

      const tipX = sx + 44 * oceanCurrent.dir;
      ctx.beginPath();
      ctx.moveTo(tipX - 6 * oceanCurrent.dir, sy - 3.5);
      ctx.lineTo(tipX, sy);
      ctx.lineTo(tipX - 6 * oceanCurrent.dir, sy + 3.5);
      ctx.stroke();
    }

    if (calmTideTimer > 0) {
      ctx.fillStyle = "rgba(72, 229, 255, 0.06)";
      ctx.fillRect(0, 430, WIDTH, HEIGHT - 430);
    }
  }

  function drawCoastAndLighthouse() {
    // 1. Contact shadow beneath main Harbor Island on lower cloud deck
    ctx.save();
    const shGrad = ctx.createRadialGradient(145, 712, 18, 145, 712, 165);
    shGrad.addColorStop(0, "rgba(2, 8, 20, 0.65)");
    shGrad.addColorStop(1, "rgba(2, 8, 20, 0)");
    ctx.fillStyle = shGrad;
    ctx.beginPath();
    ctx.ellipse(145, 712, 165, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Small stabilized rock fragments beneath main platform
    for (const f of floatFragments) {
      const fy = f.y + Math.sin(elapsed * 1.4 + f.phase) * 3;
      ctx.fillStyle = "#16263a";
      ctx.beginPath();
      ctx.moveTo(f.x - f.w, fy);
      ctx.lineTo(f.x + f.w, fy - 1);
      ctx.lineTo(f.x + f.w * 0.4, fy + f.h);
      ctx.lineTo(f.x - f.w * 0.5, fy + f.h * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(72, 229, 255, 0.45)";
      ctx.fillRect(f.x - f.w * 0.4, fy + f.h * 0.4, f.w * 0.8, 1.5);
    }

    // 2. Hero Floating Harbor Command Platform (engineered armored underside)
    const islandGrad = ctx.createLinearGradient(0, 430, 290, 720);
    islandGrad.addColorStop(0, "#29425d");
    islandGrad.addColorStop(0.45, "#16283d");
    islandGrad.addColorStop(1, "#0a1626");
    ctx.fillStyle = islandGrad;
    ctx.beginPath();
    ctx.moveTo(0, 705);
    ctx.lineTo(0, 432);
    ctx.lineTo(132, 444);
    ctx.lineTo(248, 514);
    ctx.lineTo(286, 610);
    ctx.lineTo(234, 705);
    ctx.closePath();
    ctx.fill();

    // Armored steel containment girdle & glowing cyan power conduit
    ctx.save();
    ctx.strokeStyle = "#486b8d";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 618);
    ctx.lineTo(122, 600);
    ctx.lineTo(266, 612);
    ctx.stroke();

    ctx.strokeStyle = "rgba(72, 229, 255, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 622);
    ctx.lineTo(122, 604);
    ctx.lineTo(266, 616);
    ctx.stroke();

    // Twin Anti-Grav Thruster Housings under main platform
    const ringPulse = 0.5 + 0.35 * Math.sin(elapsed * 3.4);
    for (const tx of [74, 198]) {
      ctx.fillStyle = "#122133";
      ctx.fillRect(tx - 24, 682, 48, 12);
      ctx.strokeStyle = "#48e5ff";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(tx - 24, 682, 48, 12);

      const agGrad = ctx.createRadialGradient(tx, 698, 4, tx, 706, 52);
      agGrad.addColorStop(0, `rgba(72, 229, 255, ${(0.58 * ringPulse).toFixed(2)})`);
      agGrad.addColorStop(1, "rgba(72, 229, 255, 0)");
      ctx.fillStyle = agGrad;
      ctx.beginPath();
      ctx.ellipse(tx, 704, 52, 16, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Top deck metallic trim
    ctx.strokeStyle = "#6c97ba";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 434);
    ctx.lineTo(132, 446);
    ctx.lineTo(248, 516);
    ctx.stroke();

    // 3. Auxiliary Energy Generator Core Platform (left side, wired to Fresnel Pylon)
    ctx.save();
    ctx.fillStyle = "#1b3048";
    ctx.fillRect(16, 492, 92, 28);
    ctx.strokeStyle = "#48e5ff";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(16, 492, 92, 28);

    // Insulated power conduit bridge running into tower base
    ctx.strokeStyle = "#335473";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(106, 504);
    ctx.lineTo(162, 504);
    ctx.stroke();
    ctx.strokeStyle = capstan.focusing ? "#ffffff" : "#48e5ff";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([8, 6]);
    ctx.lineDashOffset = -elapsed * 32;
    ctx.beginPath();
    ctx.moveTo(106, 504);
    ctx.lineTo(162, 504);
    ctx.stroke();
    ctx.setLineDash([]);

    // Twin spinning plasma energy turbines
    for (const gx of [40, 82]) {
      ctx.fillStyle = "#0e1d30";
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(gx, 488, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.save();
      ctx.translate(gx, 488);
      ctx.rotate(elapsed * (capstan.focusing ? 5.5 : 2.8));
      ctx.strokeStyle = "#48e5ff";
      ctx.lineWidth = 2;
      for (let b = 0; b < 3; b++) {
        ctx.rotate((Math.PI * 2) / 3);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -9);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();

    // 4. Structured Defense / Hazard Spires (exact match to REEFS collision circles)
    for (const r of REEFS) {
      const spBob = Math.sin(elapsed * 1.2 + r.x * 0.05) * 2;
      const sy = r.y + spBob;

      // Exact collision-radius plasma warning field
      const pulse = 0.25 + 0.25 * Math.sin(elapsed * 3.5 + r.y);
      ctx.strokeStyle = `rgba(255, 92, 119, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(r.x, sy, r.r + 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Faceted basalt-titanium breaker spire
      const rg = ctx.createLinearGradient(r.x - r.r, sy - r.r, r.x + r.r, sy + r.r);
      rg.addColorStop(0, "#3b526b");
      rg.addColorStop(0.55, "#1f3247");
      rg.addColorStop(1, "#101c2c");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(r.x - r.r, sy + 6);
      ctx.lineTo(r.x - r.r * 0.45, sy - r.r * 0.85);
      ctx.lineTo(r.x + r.r * 0.1, sy - r.r * 0.52);
      ctx.lineTo(r.x + r.r * 0.52, sy - r.r * 0.72);
      ctx.lineTo(r.x + r.r, sy + 8);
      ctx.lineTo(r.x, sy + r.r * 0.65);
      ctx.closePath();
      ctx.fill();

      // Hazard beacon light at peak
      ctx.fillStyle = "#ff5c77";
      ctx.beginPath();
      ctx.arc(r.x - r.r * 0.45, sy - r.r * 0.85, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Advanced Cargo Transfer Station Deck & Gantry Crane
    const deckGrad = ctx.createLinearGradient(250, 660, 474, 692);
    deckGrad.addColorStop(0, "#1c334c");
    deckGrad.addColorStop(1, "#335475");
    ctx.fillStyle = deckGrad;
    ctx.fillRect(250, 665, 224, 16);
    ctx.fillStyle = "#122133";
    ctx.fillRect(250, 681, 198, 12);

    // Support struts & glowing amber runway chevrons
    ctx.fillStyle = "#263e57";
    for (let px = 266; px <= 452; px += 37) {
      ctx.fillRect(px, 681, 6, 36);
    }
    for (let lx = 268; lx <= 445; lx += 28) {
      ctx.fillStyle = "#ffd166";
      ctx.fillRect(lx, 670, 12, 3);
    }

    // Stacked cargo containers waiting on station deck
    ctx.fillStyle = "#243b55";
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 1;
    ctx.fillRect(258, 650, 22, 15);
    ctx.strokeRect(258, 650, 22, 15);
    ctx.fillStyle = "#1f4e68";
    ctx.strokeStyle = "#48e5ff";
    ctx.fillRect(284, 652, 20, 13);
    ctx.strokeRect(284, 652, 20, 13);

    // Docking Beacon Mast at end of cargo deck
    ctx.fillStyle = "#486581";
    ctx.fillRect(458, 632, 5, 35);
    ctx.fillStyle = "#48e5ff";
    ctx.beginPath();
    ctx.arc(460.5, 630, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Overhead sliding gantry crane on Cargo Station
    ctx.strokeStyle = "#537494";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(312, 665);
    ctx.lineTo(312, 606);
    ctx.lineTo(372, 606);
    ctx.stroke();
    ctx.strokeStyle = "rgba(72, 229, 255, 0.65)";
    ctx.lineWidth = 1.5;
    const craneX = 345 + Math.sin(elapsed * 0.8) * 14;
    ctx.beginPath();
    ctx.moveTo(craneX, 606);
    ctx.lineTo(craneX, 632);
    ctx.stroke();

    // Channel Navigation Sky-Buoys
    const buoys = [
      { x: 355, y: 470 },
      { x: 355, y: 635 },
    ];
    for (const b of buoys) {
      const bob = Math.sin(elapsed * 2.2 + b.y) * 2.5;
      ctx.strokeStyle = "rgba(72, 229, 255, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(b.x, b.y + bob + 6, 12, 4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#1c334a";
      ctx.strokeStyle = "#48e5ff";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(b.x, b.y + bob, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffd166";
      ctx.beginPath();
      ctx.arc(b.x, b.y + bob - 6, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. Upper Maintenance Sky-Bridge (Command Hub → North Relay Anchor #1)
    ctx.save();
    ctx.strokeStyle = "rgba(130, 206, 240, 0.45)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(LIGHTHOUSE.x + 26, 488);
    ctx.quadraticCurveTo(298, 506, ANCHORS[0].x, ANCHORS[0].y);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255, 209, 102, 0.25)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(LIGHTHOUSE.x + 26, 481);
    ctx.quadraticCurveTo(298, 498, ANCHORS[0].x, ANCHORS[0].y - 7);
    ctx.stroke();
    ctx.restore();

    // 7. Fresnel Energy Pylon (Futuristic Mag-Tower)
    const lx = LIGHTHOUSE.x;
    const by = LIGHTHOUSE.baseY;
    const ty = LIGHTHOUSE.y;

    // Ground contact shadow on platform deck
    ctx.fillStyle = "rgba(4, 12, 24, 0.48)";
    ctx.beginPath();
    ctx.ellipse(lx, by + 2, 48, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tapered titanium tower body with diagonal structural shading
    const towerGrad = ctx.createLinearGradient(lx - 40, ty, lx + 40, by);
    towerGrad.addColorStop(0, "#5a7c9c");
    towerGrad.addColorStop(0.38, "#29415a");
    towerGrad.addColorStop(1, "#122133");
    ctx.fillStyle = towerGrad;
    ctx.beginPath();
    ctx.moveTo(lx - 38, by);
    ctx.lineTo(lx - 22, ty + 24);
    ctx.lineTo(lx + 22, ty + 24);
    ctx.lineTo(lx + 38, by);
    ctx.closePath();
    ctx.fill();

    // Armored midsection band & cross-bracing
    ctx.fillStyle = "#182b40";
    ctx.beginPath();
    ctx.moveTo(lx - 33, by - 72);
    ctx.lineTo(lx - 27, by - 142);
    ctx.lineTo(lx + 27, by - 142);
    ctx.lineTo(lx + 33, by - 72);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "rgba(120, 170, 210, 0.25)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(lx - 30, by - 74);
    ctx.lineTo(lx + 26, by - 140);
    ctx.moveTo(lx + 30, by - 74);
    ctx.lineTo(lx - 26, by - 140);
    ctx.stroke();

    // Glowing vertical cyan energy conduit spine
    ctx.strokeStyle = capstan.focusing ? "#ffffff" : "#48e5ff";
    ctx.lineWidth = capstan.focusing ? 4 : 2.6;
    ctx.beginPath();
    ctx.moveTo(lx, by - 64);
    ctx.lineTo(lx, ty + 24);
    ctx.stroke();

    // Structural cooling collar rings
    ctx.fillStyle = "#6c95b8";
    ctx.fillRect(lx - 31, by - 145, 62, 5);
    ctx.fillRect(lx - 34, by - 75, 68, 5);

    // Upper emitter control deck
    ctx.fillStyle = "#223b54";
    ctx.fillRect(lx - 32, ty + 14, 64, 12);
    ctx.fillStyle = "#48e5ff";
    ctx.fillRect(lx - 28, ty + 23, 56, 2);

    // Lantern chamber & rotating Fresnel prism dome
    ctx.fillStyle = capstan.focusing ? "rgba(255, 244, 190, 0.44)" : "rgba(72, 229, 255, 0.22)";
    ctx.fillRect(lx - 22, ty - 20, 44, 34);

    ctx.save();
    ctx.translate(lx, ty - 3);
    ctx.rotate(capstan.wheelRotation * 0.45);
    ctx.strokeStyle = "rgba(72, 229, 255, 0.72)";
    ctx.lineWidth = 1.6;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 15, Math.sin(a) * 11);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 2;
    ctx.strokeRect(lx - 22, ty - 20, 44, 34);

    // Sleek dome cap & top comms antenna
    ctx.fillStyle = "#1a2d42";
    ctx.beginPath();
    ctx.arc(lx, ty - 20, 24, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = "#48e5ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(lx, ty - 44);
    ctx.lineTo(lx, ty - 64);
    ctx.stroke();
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.arc(lx, ty - 66, 3, 0, Math.PI * 2);
    ctx.fill();

    // 8. Magnetic Capstan Winch Turbine at tower base
    const wx = lx;
    const wy = by - 36;
    ctx.save();
    ctx.translate(wx, wy);

    ctx.strokeStyle = ratchetEngaged ? "rgba(74, 222, 128, 0.78)" : "rgba(255, 92, 119, 0.78)";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.stroke();

    ctx.rotate(capstan.wheelRotation);
    ctx.strokeStyle = "#ffd166";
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
    ctx.fillStyle = "#48e5ff";
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 9. Connected Mag-Tether Cables & Octagonal Anchor Relay Platforms
    const activeAnchorCount = currentLevel === 1 ? 2 : ANCHORS.length;
    // Interconnected Dual-Winch Energy Link (Sectors 3 & 4 synergy visual)
    if (currentLevel >= 3) {
      const a1 = ANCHORS[selectedAnchorIdx];
      const a2 = ANCHORS[(selectedAnchorIdx + 1) % activeAnchorCount];
      ctx.save();
      ctx.strokeStyle = interconnectActive ? "rgba(74, 222, 128, 0.72)" : "rgba(72, 229, 255, 0.32)";
      ctx.lineWidth = interconnectActive ? 2.6 : 1.6;
      ctx.setLineDash([6, 5]);
      ctx.lineDashOffset = -elapsed * 32;
      ctx.beginPath();
      ctx.moveTo(a1.x, a1.y);
      ctx.lineTo(a2.x, a2.y);
      ctx.stroke();
      ctx.restore();
    }
    for (let i = 0; i < activeAnchorCount; i++) {
      const anc = ANCHORS[i];
      const isSelected = i === selectedAnchorIdx;

      ctx.save();
      ctx.strokeStyle = isSelected
        ? ratchetEngaged ? "#ffd166" : "#ff5c77"
        : "rgba(72, 229, 255, 0.35)";
      ctx.lineWidth = isSelected ? 3 : 1.6;
      ctx.setLineDash([9, 5]);
      ctx.lineDashOffset = isSelected ? -capstan.wheelRotation * 10 : 0;
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(anc.x, anc.y);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      // Subtle floating contact shadow ring beneath anchor pad
      ctx.fillStyle = "rgba(4, 12, 24, 0.42)";
      ctx.beginPath();
      ctx.ellipse(anc.x, anc.y + 16, 14, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      if (isSelected) {
        const ringR = 19 + Math.sin(elapsed * 4.5) * 2.5;
        ctx.strokeStyle = ratchetEngaged ? "rgba(74, 222, 128, 0.65)" : "rgba(255, 92, 119, 0.65)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(anc.x, anc.y, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Radial stability gauge arc
      ctx.strokeStyle = "rgba(72, 229, 255, 0.55)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(anc.x, anc.y, isSelected ? 15 : 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * anc.stability);
      ctx.stroke();

      ctx.fillStyle = isSelected ? "#ffd166" : "#152b44";
      ctx.strokeStyle = isSelected ? "#fff3b0" : "#48e5ff";
      ctx.lineWidth = isSelected ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(anc.x, anc.y, isSelected ? 11.5 : 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isSelected ? "#06101e" : "#eaf4ff";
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

    ctx.save();
    // Wide outer atmospheric scatter cone
    const outerGrad = ctx.createRadialGradient(ox, oy, 10, ox, oy, len);
    if (capstan.focusing) {
      outerGrad.addColorStop(0, "rgba(180, 248, 255, 0.45)");
      outerGrad.addColorStop(0.35, "rgba(72, 229, 255, 0.24)");
      outerGrad.addColorStop(0.75, "rgba(255, 220, 120, 0.08)");
      outerGrad.addColorStop(1, "rgba(72, 229, 255, 0)");
    } else {
      outerGrad.addColorStop(0, "rgba(255, 232, 145, 0.34)");
      outerGrad.addColorStop(0.45, "rgba(255, 210, 105, 0.14)");
      outerGrad.addColorStop(0.8, "rgba(72, 229, 255, 0.05)");
      outerGrad.addColorStop(1, "rgba(255, 210, 100, 0)");
    }
    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + Math.cos(a1) * len, oy + Math.sin(a1) * len);
    ctx.lineTo(ox + Math.cos(a2) * len, oy + Math.sin(a2) * len);
    ctx.closePath();
    ctx.fill();

    // Tight bright inner core beam
    const innerSpread = capstan.beamSpread * 0.48;
    const ia1 = capstan.angle - innerSpread;
    const ia2 = capstan.angle + innerSpread;
    const coreGrad = ctx.createRadialGradient(ox, oy, 8, ox, oy, len * 0.9);
    coreGrad.addColorStop(0, capstan.focusing ? "rgba(255, 255, 255, 0.6)" : "rgba(255, 246, 198, 0.36)");
    coreGrad.addColorStop(0.5, capstan.focusing ? "rgba(120, 242, 255, 0.18)" : "rgba(255, 220, 130, 0.12)");
    coreGrad.addColorStop(1, "rgba(255, 220, 130, 0)");
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + Math.cos(ia1) * len * 0.9, oy + Math.sin(ia1) * len * 0.9);
    ctx.lineTo(ox + Math.cos(ia2) * len * 0.9, oy + Math.sin(ia2) * len * 0.9);
    ctx.closePath();
    ctx.fill();

    // Emitter lens flare core
    const flare = ctx.createRadialGradient(ox, oy, 2, ox, oy, capstan.focusing ? 34 : 24);
    flare.addColorStop(0, "#ffffff");
    flare.addColorStop(0.35, capstan.focusing ? "#8bf3ff" : "#ffd166");
    flare.addColorStop(1, "rgba(255, 209, 102, 0)");
    ctx.fillStyle = flare;
    ctx.beginPath();
    ctx.arc(ox, oy, capstan.focusing ? 34 : 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBarge() {
    if (!barge) return;
    const bobY = barge.y + Math.sin(barge.bobPhase) * 3.5;

    // Holographic Cargo Station Dock Zone bracket
    if (!barge.docked) {
      const pulse = 0.45 + 0.35 * Math.sin(elapsed * 3.5);
      ctx.save();
      ctx.fillStyle = `rgba(74, 222, 128, ${(pulse * 0.12).toFixed(2)})`;
      ctx.fillRect(barge.dockX - 50, barge.y - 28, 100, 56);
      ctx.strokeStyle = `rgba(74, 222, 128, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 4]);
      ctx.strokeRect(barge.dockX - 50, barge.y - 28, 100, 56);
      ctx.fillStyle = "rgba(74, 222, 128, 0.92)";
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("MAG-DOCK ZONE", barge.dockX, barge.y + 42);
      ctx.restore();
    }

    // Capstan-to-Hauler Magnetic Tether Cable with traveling flux rings
    const capX = LIGHTHOUSE.x + 16;
    const capY = LIGHTHOUSE.baseY - 36;
    const bowX = barge.x - 50;
    const bowY = bobY - 3;
    const midX = (capX + bowX) / 2;
    const sag = (1 - barge.tension) * 26;
    const midY = (capY + bowY) / 2 + sag;
    ctx.save();
    ctx.strokeStyle = barge.tension > 0.78 ? "#ff5c77" : barge.tension > 0.3 ? "#ffd166" : "rgba(72, 229, 255, 0.65)";
    ctx.lineWidth = barge.tension > 0.3 ? 2.6 : 1.8;
    ctx.beginPath();
    ctx.moveTo(capX, capY);
    ctx.quadraticCurveTo(midX, midY, bowX, bowY);
    ctx.stroke();

    // Animated magnetic flux rings sliding along the tether when hauling
    if (ratchetEngaged && barge.pullForce > 5 && !barge.docked) {
      for (let i = 0; i < 4; i++) {
        const u = 1 - ((elapsed * 0.9 + i * 0.25) % 1);
        const rx = (1 - u) * (1 - u) * capX + 2 * (1 - u) * u * midX + u * u * bowX;
        const ry = (1 - u) * (1 - u) * capY + 2 * (1 - u) * u * midY + u * u * bowY;
        ctx.strokeStyle = capstan.focusing ? "rgba(140, 245, 255, 0.85)" : "rgba(72, 229, 255, 0.65)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(rx, ry, 5 + (1 - u) * 3, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Anti-Grav Cargo Hauler hull & illuminated pods
    ctx.save();
    ctx.translate(barge.x, bobY);
    ctx.rotate(barge.tilt);

    // Underside anti-grav thruster glow cones
    const thrustPulse = 0.6 + 0.35 * Math.sin(elapsed * 9);
    for (const tx of [-30, 0, 30]) {
      const tg = ctx.createRadialGradient(tx, 17, 2, tx, 22, 18);
      tg.addColorStop(0, `rgba(72, 229, 255, ${(0.75 * thrustPulse).toFixed(2)})`);
      tg.addColorStop(1, "rgba(72, 229, 255, 0)");
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.ellipse(tx, 21, 14, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sleek armored hauler chassis
    const hullGrad = ctx.createLinearGradient(0, -8, 0, 18);
    hullGrad.addColorStop(0, "#415a77");
    hullGrad.addColorStop(1, "#1b2a3d");
    ctx.fillStyle = hullGrad;
    ctx.beginPath();
    ctx.moveTo(-54, -4);
    ctx.lineTo(54, -4);
    ctx.lineTo(44, 16);
    ctx.lineTo(-46, 16);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#48e5ff";
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Illuminated cargo containers based on weight
    const crateCount = barge.weight >= 240 ? 3 : barge.weight >= 180 ? 2 : 1;
    for (let i = 0; i < crateCount; i++) {
      const cx = -34 + i * 24;
      ctx.fillStyle = "#243b55";
      ctx.fillRect(cx, -20, 20, 16);
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(cx, -20, 20, 16);
      ctx.fillStyle = "#48e5ff";
      ctx.fillRect(cx + 3, -14, 14, 3);
    }

    // Weight indicator badge
    ctx.fillStyle = "rgba(6, 16, 32, 0.9)";
    ctx.fillRect(-26, -45, 52, 18);
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-26, -45, 52, 18);
    ctx.fillStyle = "#ffd166";
    ctx.font = "bold 11px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`${barge.weight}T`, 0, -32);

    // Haul progress bar & compact physics telemetry (speed / energy coupling)
    const startX = barge.startX || 1060;
    const progress = Math.max(0, Math.min(1, (startX - barge.x) / (startX - barge.dockX)));
    ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
    ctx.fillRect(-40, 26, 80, 6);
    ctx.fillStyle = "#4ade80";
    ctx.fillRect(-40, 26, 80 * progress, 6);

    const spdLabel = `${Math.abs(barge.vx * 0.25).toFixed(1)} m/s • ${Math.round((barge.coupling || 1) * 100)}%`;
    ctx.fillStyle = "rgba(180, 232, 255, 0.85)";
    ctx.font = "10px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(spdLabel, 0, 44);

    ctx.restore();
  }

  function drawMagLiftAndWinchEnergy() {
    // 1. Vertical Mag-Lift guide rails & movable platform (connects Capstan Deck 540 <-> Cargo Dock 665)
    const cx = (magLift.x1 + magLift.x2) / 2;
    ctx.save();
    ctx.strokeStyle = "rgba(72, 229, 255, 0.28)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(magLift.x1 + 4, magLift.topY);
    ctx.lineTo(magLift.x1 + 4, magLift.bottomY);
    ctx.moveTo(magLift.x2 - 4, magLift.topY);
    ctx.lineTo(magLift.x2 - 4, magLift.bottomY);
    ctx.stroke();

    // Subtle lift glow beneath shuttle deck
    const lg = ctx.createRadialGradient(cx, magLift.y + 8, 4, cx, magLift.y + 12, 26);
    lg.addColorStop(0, "rgba(72, 229, 255, 0.55)");
    lg.addColorStop(1, "rgba(72, 229, 255, 0)");
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.ellipse(cx, magLift.y + 11, 26, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Shuttle platform deck
    ctx.fillStyle = "#243e5a";
    ctx.strokeStyle = "#48e5ff";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(magLift.x1, magLift.y, magLift.x2 - magLift.x1, 7, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffd166";
    ctx.fillRect(cx - 10, magLift.y + 2, 20, 2);

    // 2. Diegetic Winch Energy Arc around the Capstan Winch base
    const wx = LIGHTHOUSE.x;
    const wy = LIGHTHOUSE.baseY - 36;
    const energyPct = capstan.winchEnergy / 100;
    ctx.strokeStyle = "rgba(6, 16, 32, 0.7)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(wx, wy, 33, Math.PI * 0.75, Math.PI * 2.25);
    ctx.stroke();

    ctx.strokeStyle = energyPct < 0.2 ? "#ff5c77" : energyPct < 0.5 ? "#ffd166" : "#48e5ff";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(wx, wy, 33, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5 * energyPct);
    ctx.stroke();

    // Diegetic supercharge beam when Engineer stands on the Power Core
    const onPowerCore = engineer.grounded && engineer.y <= 496 && engineer.x <= 116;
    if (onPowerCore) {
      ctx.strokeStyle = "rgba(72, 229, 255, 0.65)";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.lineDashOffset = -elapsed * 38;
      ctx.beginPath();
      ctx.moveTo(62, 486);
      ctx.lineTo(wx, wy);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawShips() {
    for (const s of ships) {
      const bobY = s.y + Math.sin(s.bobPhase) * 3;
      ctx.save();
      ctx.translate(s.x, bobY);
      ctx.scale(s.size, s.size);

      // Tail thruster plume (points right while moving left, reverses when guided)
      const plumeDir = s.guided ? -1 : 1;
      const plumeGrad = ctx.createRadialGradient(plumeDir * 30, 5, 2, plumeDir * 34, 5, 16);
      plumeGrad.addColorStop(0, s.guided ? "rgba(74, 222, 128, 0.9)" : s.lit ? "rgba(255, 209, 102, 0.9)" : "rgba(72, 229, 255, 0.7)");
      plumeGrad.addColorStop(1, "rgba(72, 229, 255, 0)");
      ctx.fillStyle = plumeGrad;
      ctx.beginPath();
      ctx.ellipse(plumeDir * 33, 5, 14, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Sleek flying hull
      ctx.fillStyle = s.guided ? "#4ade80" : s.color;
      ctx.beginPath();
      ctx.moveTo(-30, 1);
      ctx.lineTo(28, -2);
      ctx.lineTo(22, 12);
      ctx.lineTo(-22, 12);
      ctx.closePath();
      ctx.fill();

      // Glass cockpit canopy
      ctx.fillStyle = "#b8f2ff";
      ctx.beginPath();
      ctx.moveTo(-14, -1);
      ctx.lineTo(-4, -11);
      ctx.lineTo(12, -11);
      ctx.lineTo(16, -1);
      ctx.closePath();
      ctx.fill();

      // Dorsal stabilizer fin
      ctx.strokeStyle = "#d9f0ff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(4, -11);
      ctx.lineTo(8, -24);
      ctx.stroke();

      // Pulsing nav beacon
      ctx.fillStyle = s.guided ? "#4ade80" : s.lit ? "#ffd166" : "#ff5c77";
      ctx.beginPath();
      ctx.arc(8, -25, 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      if (!s.guided && s.guideProgress > 0) {
        const pct = Math.min(1, s.guideProgress / s.guideNeed);
        ctx.fillStyle = "rgba(4, 12, 26, 0.72)";
        ctx.fillRect(s.x - 24, bobY - 38, 48, 6);
        ctx.fillStyle = "#ffd166";
        ctx.fillRect(s.x - 24, bobY - 38, 48 * pct, 6);
      }
    }
  }

  function drawSeaFog() {
    if (currentLevel < 2) return;

    const fogScale = currentLevel >= 3 ? 1.35 : 0.95;
    const fogBands = [
      { y: 455, h: 75, speed: 18, alpha: 0.2 * fogScale },
      { y: 525, h: 90, speed: -14, alpha: 0.25 * fogScale },
      { y: 605, h: 85, speed: 24, alpha: 0.22 * fogScale },
    ];

    for (let i = 0; i < fogBands.length; i++) {
      const b = fogBands[i];
      const offset = ((elapsed * b.speed + i * 260) % 420) - 210;
      const grad = ctx.createLinearGradient(420, b.y, WIDTH, b.y);
      grad.addColorStop(0, "rgba(130, 210, 240, 0)");
      grad.addColorStop(0.3, `rgba(130, 210, 240, ${b.alpha * 0.55})`);
      grad.addColorStop(0.65, `rgba(185, 232, 250, ${b.alpha})`);
      grad.addColorStop(1, `rgba(130, 210, 240, ${b.alpha * 0.8})`);

      ctx.save();
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(860 + offset * 0.35, b.y + b.h * 0.5, 480, b.h * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawEngineer() {
    const t = engineer.animTime;
    const st = engineer.state;
    const p = engineer.pose;
    const bobY = p.bobY;
    const lean = p.lean;
    const lLeg = p.lLeg;
    const rLeg = p.rLeg;
    const lArm = p.lArm;
    const rArm = p.rArm;
    const deviceGlow = p.deviceGlow;
    const f = engineer.facing;

    // Grounded contact shadow scaled & faded by height above platform
    const heightAbove = Math.max(0, engineer.shadowY - engineer.y);
    const shScale = Math.max(0.35, 1 - heightAbove / 140);
    ctx.save();
    ctx.fillStyle = `rgba(2, 10, 22, ${(0.52 * shScale).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(engineer.x, engineer.shadowY + 2, 15 * shScale, 4 * shScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Subtle emerald celebration ring when docking cargo
    if (st === "celebrating") {
      ctx.save();
      const pulseR = 26 + ((t * 40) % 24);
      ctx.strokeStyle = `rgba(74, 222, 128, ${(1 - (pulseR - 26) / 24).toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(engineer.x, engineer.y - 24, pulseR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Draw tether energy arc from magnetic control device when interacting
    if (st === "interacting") {
      const devX = engineer.x + f * 22;
      const devY = engineer.y - 31 + bobY;
      const targetX = LIGHTHOUSE.x;
      const targetY = LIGHTHOUSE.baseY - 36;
      ctx.save();
      ctx.strokeStyle = "rgba(72, 229, 255, 0.72)";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.lineDashOffset = -t * 42;
      ctx.beginPath();
      ctx.moveTo(devX, devY);
      ctx.quadraticCurveTo((devX + targetX) * 0.5, Math.min(devY, targetY) - 18, targetX, targetY);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(engineer.x, engineer.y + bobY);
    ctx.scale(engineer.facingScale * p.squashX, p.squashY);
    ctx.rotate(lean);

    // 1. Energy Backpack (behind torso)
    ctx.fillStyle = "#16263a";
    ctx.strokeStyle = "#5c85a6";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-14, -36, 9, 20, 2);
    ctx.fill();
    ctx.stroke();
    // Twin cyan power cells on backpack
    ctx.fillStyle = st === "running" || st === "jumping" ? "#8bf3ff" : "#48e5ff";
    ctx.fillRect(-12, -33, 2.5, 11);
    ctx.fillRect(-8.5, -33, 2.5, 11);
    // Backpack thruster glow when jumping or running
    if (st === "jumping" || st === "running") {
      const bg = ctx.createRadialGradient(-10, -14, 1, -10, -10, 10);
      bg.addColorStop(0, "rgba(72, 229, 255, 0.85)");
      bg.addColorStop(1, "rgba(72, 229, 255, 0)");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(-10, -12, 10, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Back Leg & Mag-Boot
    ctx.save();
    ctx.translate(-3, -17);
    ctx.rotate(lLeg);
    ctx.fillStyle = "#1b2e45";
    ctx.fillRect(-3, 0, 6, 12);
    // Armored mag-boot
    ctx.fillStyle = "#344e69";
    ctx.fillRect(-3.5, 11, 9, 6);
    ctx.fillStyle = "#ffd166";
    ctx.fillRect(-3.5, 14, 9, 1.5);
    if (st === "jumping") {
      ctx.fillStyle = "rgba(72, 229, 255, 0.85)";
      ctx.beginPath();
      ctx.ellipse(1, 19, 4, 3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 3. Back Arm & Insulated Glove
    ctx.save();
    ctx.translate(-2, -32);
    ctx.rotate(lArm);
    ctx.fillStyle = "#223954";
    ctx.fillRect(-2.5, 0, 5, 12);
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.arc(0, 13, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 4. Front Leg & Mag-Boot
    ctx.save();
    ctx.translate(3, -17);
    ctx.rotate(rLeg);
    ctx.fillStyle = "#294563";
    ctx.fillRect(-3, 0, 6.5, 12);
    ctx.fillStyle = "#486b8d";
    ctx.fillRect(-3.5, 11, 9.5, 6);
    ctx.fillStyle = "#48e5ff";
    ctx.fillRect(-3.5, 14, 9.5, 1.5);
    if (st === "jumping") {
      ctx.fillStyle = "rgba(72, 229, 255, 0.85)";
      ctx.beginPath();
      ctx.ellipse(1, 19, 4, 3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 5. Engineered Sci-Fi Torso Suit & Chest Armor
    ctx.fillStyle = "#2c4969";
    ctx.strokeStyle = "#8cb2d1";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-7, -36, 15, 20, 4);
    ctx.fill();
    ctx.stroke();

    // High-visibility chest carapace & glowing cyan core emblem
    ctx.fillStyle = "#d9e8f5";
    ctx.beginPath();
    ctx.roundRect(-4.5, -34, 10, 10, 2);
    ctx.fill();
    ctx.fillStyle = "#48e5ff";
    ctx.beginPath();
    ctx.arc(1.5, -29, 2.4, 0, Math.PI * 2);
    ctx.fill();

    // Utility belt with amber magnetic clamp
    ctx.fillStyle = "#16263a";
    ctx.fillRect(-7.5, -19, 16, 3.5);
    ctx.fillStyle = "#ffd166";
    ctx.fillRect(0, -19, 4, 3.5);

    // Amber shoulder pauldron
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.arc(3, -33, 4.5, Math.PI, 0);
    ctx.fill();

    // 6. Sci-Fi Helmet, Reflective Visor & Smoothly Damped Comms Antenna
    const antSway = p.antSway;
    ctx.strokeStyle = "#8cb2d1";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-5, -42);
    ctx.lineTo(-7 + antSway, -54);
    ctx.stroke();
    ctx.fillStyle = st === "celebrating" ? "#4ade80" : "#ffd166";
    ctx.beginPath();
    ctx.arc(-7 + antSway, -55, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Helmet shell
    ctx.fillStyle = "#e6f0f8";
    ctx.strokeStyle = "#5c85a6";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0.5, -43, 8.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Curved reflective sci-fi visor
    const visorGrad = ctx.createLinearGradient(-2, -47, 9, -40);
    visorGrad.addColorStop(0, "#0b2440");
    visorGrad.addColorStop(0.55, "#48e5ff");
    visorGrad.addColorStop(1, "#ffd166");
    ctx.fillStyle = visorGrad;
    ctx.beginPath();
    ctx.roundRect(0.5, -46.5, 8.2, 6.2, 2.5);
    ctx.fill();

    // 7. Front Arm, Glove & Glowing Magnetic Control Device
    ctx.save();
    ctx.translate(3, -32);
    ctx.rotate(rArm);
    ctx.fillStyle = "#3a5c80";
    ctx.fillRect(-2.5, 0, 5.2, 12);
    // Insulated glove
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.arc(0, 13, 3.2, 0, Math.PI * 2);
    ctx.fill();

    if (!engineer.carrying) {
      // Magnetic control device held in front glove
      ctx.fillStyle = "#16263a";
      ctx.strokeStyle = "#48e5ff";
      ctx.lineWidth = 1.2;
      ctx.fillRect(1.5, 10, 9, 5.5);
      ctx.strokeRect(1.5, 10, 9, 5.5);

      const dg = ctx.createRadialGradient(11, 12.8, 1, 11, 12.8, 9);
      dg.addColorStop(0, `rgba(140, 244, 255, ${deviceGlow.toFixed(2)})`);
      dg.addColorStop(1, "rgba(72, 229, 255, 0)");
      ctx.fillStyle = dg;
      ctx.beginPath();
      ctx.arc(11, 12.8, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 8. Carried Illuminated Energy Cell (only during `carrying` state)
    if (engineer.carrying) {
      ctx.save();
      const cg = ctx.createRadialGradient(0, -56, 2, 0, -56, 16);
      cg.addColorStop(0, "rgba(72, 229, 255, 0.75)");
      cg.addColorStop(1, "rgba(72, 229, 255, 0)");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(0, -56, 16, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#1a3552";
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-7, -63, 14, 14, 3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#48e5ff";
      ctx.fillRect(-3, -59, 6, 6);
      ctx.restore();
    }

    ctx.restore();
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
    // Top-left Score & Sector glass card
    ctx.fillStyle = "rgba(8, 18, 36, 0.78)";
    ctx.strokeStyle = "rgba(72, 229, 255, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(18, 16, 405, 56, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ffd166";
    ctx.font = "bold 18px Segoe UI, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`SCORE: ${score}`, 32, 42);

    ctx.fillStyle = "#8cb2d1";
    ctx.font = "13px Segoe UI, sans-serif";
    ctx.fillText(`SECTOR ${currentLevel}  •  WAVE ${wave}  •  GUIDED ${shipsGuided}  •  BEST ${highScore}`, 32, 62);

    // Top-right Hull Integrity, Timer, Focus & Winch Energy card
    ctx.fillStyle = "rgba(8, 18, 36, 0.78)";
    ctx.strokeStyle = "rgba(72, 229, 255, 0.45)";
    ctx.beginPath();
    ctx.roundRect(WIDTH - 348, 16, 330, 56, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#eaf4ff";
    ctx.font = "bold 14px Segoe UI, sans-serif";
    const mins = Math.floor(levelTimer / 60);
    const secs = String(Math.floor(levelTimer % 60)).padStart(2, "0");
    ctx.textAlign = "left";
    ctx.fillText(`❤️ ${lives}   TIME ${mins}:${secs}   ${muted ? "MUTED" : "AUDIO"} [M]`, WIDTH - 332, 37);

    // Beam Focus meter (left half)
    ctx.fillStyle = "#8cb2d1";
    ctx.font = "11px Segoe UI, sans-serif";
    ctx.fillText("FOCUS", WIDTH - 332, 60);
    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.fillRect(WIDTH - 288, 51, 90, 9);
    ctx.fillStyle = capstan.focusing ? "#8bf3ff" : "#ffd166";
    ctx.fillRect(WIDTH - 288, 51, 90 * (capstan.focus / 100), 9);

    // Winch Energy meter (right half)
    ctx.fillStyle = "#8cb2d1";
    ctx.fillText("WINCH", WIDTH - 186, 60);
    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.fillRect(WIDTH - 140, 51, 102, 9);
    ctx.fillStyle = capstan.winchEnergy < 20 ? "#ff5c77" : capstan.winchEnergy < 50 ? "#ffd166" : "#48e5ff";
    ctx.fillRect(WIDTH - 140, 51, 102 * (capstan.winchEnergy / 100), 9);

    // Mag-Lock & Tether Status pill
    const anc = ANCHORS[selectedAnchorIdx];
    const tensionPct = barge ? Math.round(barge.tension * 100) : 0;
    ctx.fillStyle = "rgba(8, 18, 36, 0.8)";
    ctx.strokeStyle = ratchetEngaged ? "rgba(74, 222, 128, 0.52)" : "rgba(255, 92, 119, 0.55)";
    ctx.beginPath();
    ctx.roundRect(18, 79, 405, 30, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = ratchetEngaged ? "#4ade80" : "#ff5c77";
    ctx.font = "bold 12px Segoe UI, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(
      `MAG #${anc.id} (${anc.name}) • ${chainStatusText} • TENSION ${tensionPct}% [R]`,
      30,
      99
    );

    // Slipstream & Mist indicator pill
    ctx.fillStyle = "rgba(8, 18, 36, 0.8)";
    ctx.strokeStyle = "rgba(72, 229, 255, 0.42)";
    ctx.beginPath();
    ctx.roundRect(WIDTH - 348, 79, 330, 30, 7);
    ctx.fill();
    ctx.stroke();
    const arrow = oceanCurrent.dir > 0 ? "→ OUT" : "← IN";
    const mistLabel = currentLevel === 1 ? "CLEAR" : currentLevel === 2 ? "MIST" : "STORM";
    ctx.fillStyle = oceanCurrent.dir > 0 ? "#ffd166" : "#48e5ff";
    ctx.font = "bold 12px Segoe UI, sans-serif";
    const calmTag = calmTideTimer > 0 ? ` • CALM ${Math.ceil(calmTideTimer)}s` : "";
    ctx.fillText(`WIND: ${oceanCurrent.label} ${arrow} • ${mistLabel}${calmTag}`, WIDTH - 332, 99);

    // Energy Cores & Power-Ups bar
    ctx.fillStyle = "rgba(8, 18, 36, 0.78)";
    ctx.strokeStyle = "rgba(255, 209, 102, 0.38)";
    ctx.beginPath();
    ctx.roundRect(18, 115, 405, 26, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffd166";
    ctx.font = "bold 12px Segoe UI, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(
      `★ ${totalCollectibles} CORES • BONUS: ${bonusPoints} • [B] SURGE • [N] CALM WIND`,
      30,
      132
    );

    // Non-overlapping Center Objective Banner (sits cleanly between left & right cards: x=437..918)
    let objText = "";
    let objColor = "#ffd166";
    if (currentLevel === 1) {
      objText = !ratchetEngaged
        ? "TRAINING 1/3: Press [R] to Engage Mag-Lock"
        : !checkpointReached
        ? "TRAINING 2/3: Rotate Winch (A/D or Mouse) past Checkpoint"
        : "TRAINING 3/3: Hold [Space/Click] to Boost into MAG-DOCK ZONE";
    } else if (currentLevel === 2) {
      objText = "STORM ROUTE: Focus Beam on Energy Barrier to Open • Dock Hauler";
      objColor = "#48e5ff";
    } else if (currentLevel === 3) {
      objText = `EMERGENCY RESCUE: ${level3BargesRemaining} Left • Linked Winches ${interconnectActive ? "ON" : "ALIGN"}`;
      objColor = interconnectActive ? "#4ade80" : "#48e5ff";
    } else if (currentLevel === 4) {
      const stageNum = 4 - level4BargesRemaining;
      objText = `FINAL CRISIS ${stageNum}/3: ${level4BargesRemaining} Left • Linked ${interconnectActive ? "ON" : "ALIGN"}`;
      objColor = stageNum === 3 ? "#ff9bb0" : "#ffd166";
    }
    if (objText) {
      ctx.fillStyle = "rgba(8, 18, 36, 0.86)";
      ctx.strokeStyle = objColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(438, 16, 478, 38, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = objColor;
      ctx.font = "bold 13px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(objText, 438 + 239, 40);
    }
  }

  function drawButtons() {
    activeButtons.forEach((btn, idx) => {
      const focused = idx === menuFocusIdx;
      ctx.save();
      ctx.fillStyle = focused ? "rgba(72, 229, 255, 0.2)" : "rgba(8, 20, 40, 0.86)";
      ctx.strokeStyle = focused ? "#ffd166" : "rgba(72, 229, 255, 0.48)";
      ctx.lineWidth = focused ? 2.5 : 1.5;

      ctx.beginPath();
      ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 10);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = focused ? "#ffd166" : "#eaf4ff";
      ctx.font = "bold 18px Segoe UI, sans-serif";
      ctx.fillText(btn.label, btn.x + btn.w / 2, btn.y + (btn.sub ? 27 : btn.h / 2 + 6));

      if (btn.sub) {
        ctx.fillStyle = "#8cb2d1";
        ctx.font = "13px Segoe UI, sans-serif";
        ctx.fillText(btn.sub, btn.x + btn.w / 2, btn.y + 48);
      }
      ctx.restore();
    });
  }

  function drawMenuOverlays() {
    ctx.fillStyle = "rgba(4, 10, 22, 0.48)";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.textAlign = "center";

    if (gameState === STATE.MENU) {
      ctx.fillStyle = "#ffd166";
      ctx.font = "bold 52px Segoe UI, sans-serif";
      ctx.fillText("G1167 FRESNEL CAPSTAN", WIDTH / 2, 168);

      ctx.fillStyle = "#48e5ff";
      ctx.font = "bold 16px Segoe UI, sans-serif";
      ctx.fillText("SKY HARBOR COMMAND", WIDTH / 2, 198);

      ctx.fillStyle = "#8cb2d1";
      ctx.font = "17px Segoe UI, sans-serif";
      ctx.fillText("Use ↑/↓ + Enter or Mouse to Launch", WIDTH / 2, 228);

      drawButtons();
    } else if (gameState === STATE.LEVEL_SELECT) {
      ctx.fillStyle = "#ffd166";
      ctx.font = "bold 40px Segoe UI, sans-serif";
      ctx.fillText("SELECT SKY HARBOR SECTOR", WIDTH / 2, 165);
      drawButtons();
    } else if (gameState === STATE.INSTRUCTIONS) {
      ctx.fillStyle = "rgba(7, 18, 36, 0.92)";
      ctx.strokeStyle = "rgba(72, 229, 255, 0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(WIDTH / 2 - 360, 112, 720, 434, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#ffd166";
      ctx.font = "bold 34px Segoe UI, sans-serif";
      ctx.fillText("SKY HARBOR OPERATIONS", WIDTH / 2, 166);

      const lines = [
        "• Rotate the Mag-Capstan with A/D, ←/→, or Mouse to haul cargo & aim the beam.",
        "• Press R / F to engage or release the Mag-Lock ratchet chain.",
        "• Switch Anchor Pylons with 1–4, Tab, Q/E, or Click; Shift+Click to reposition.",
        "• Hold SPACE / Left Click to focus the Fresnel Beam for 2× traffic guidance.",
        "• Sweep glowing ★ Energy Cores for [B] Surge Focus and [N] Calm Wind.",
        "• Press P to Pause, M to Mute Audio, and ESC to pause or return.",
      ];
      ctx.textAlign = "left";
      ctx.fillStyle = "#eaf4ff";
      ctx.font = "16.5px Segoe UI, sans-serif";
      lines.forEach((line, i) => {
        ctx.fillText(line, WIDTH / 2 - 325, 228 + i * 48);
      });
      drawButtons();
    } else if (gameState === STATE.SETTINGS) {
      ctx.fillStyle = "#ffd166";
      ctx.font = "bold 42px Segoe UI, sans-serif";
      ctx.fillText("SYSTEM SETTINGS", WIDTH / 2, 185);
      ctx.fillStyle = "#8cb2d1";
      ctx.font = "16px Segoe UI, sans-serif";
      ctx.fillText(`Saved Best: ${highScore}  •  Unlocked: Sector ${unlockedLevel}/4  •  Cores: ${totalCollectibles}`, WIDTH / 2, 218);
      drawButtons();
    } else if (gameState === STATE.PAUSED) {
      ctx.fillStyle = "#ffd166";
      ctx.font = "bold 46px Segoe UI, sans-serif";
      ctx.fillText("HARBOR PAUSED", WIDTH / 2, 235);
      drawButtons();
    } else if (gameState === STATE.GAMEOVER) {
      ctx.fillStyle = "#ff5c77";
      ctx.font = "bold 48px Segoe UI, sans-serif";
      ctx.fillText("AIRSPACE BREACHED", WIDTH / 2, 230);
      ctx.fillStyle = "#eaf4ff";
      ctx.font = "20px Segoe UI, sans-serif";
      ctx.fillText(`Sector ${currentLevel} Failed  •  Score: ${score}  •  Bonus: ${bonusPoints}  •  Best: ${highScore}`, WIDTH / 2, 282);
      ctx.fillStyle = "#8cb2d1";
      ctx.font = "16px Segoe UI, sans-serif";
      ctx.fillText(`Traffic Guided: ${shipsGuided}  •  Energy Cores: ${totalCollectibles}`, WIDTH / 2, 314);
      drawButtons();
    } else if (gameState === STATE.VICTORY) {
      ctx.fillStyle = "#4ade80";
      ctx.font = "bold 46px Segoe UI, sans-serif";
      ctx.fillText("SKY HARBOR SECURED — VICTORY!", WIDTH / 2, 230);
      ctx.fillStyle = "#eaf4ff";
      ctx.font = "20px Segoe UI, sans-serif";
      ctx.fillText(`Total Score: ${score + bonusPoints} (Score ${score} + Bonus ${bonusPoints})  •  Best: ${highScore}`, WIDTH / 2, 282);
      ctx.fillStyle = "#8cb2d1";
      ctx.font = "16px Segoe UI, sans-serif";
      ctx.fillText(`All 4 Sectors Cleared  •  Guided: ${shipsGuided}  •  Cores: ${totalCollectibles}`, WIDTH / 2, 314);
      drawButtons();
    }
  }

  function drawCheckpointsAndBarriers() {
    // 1. Mid-route Checkpoint Gate Beacon
    if (barge && !barge.docked) {
      const cpColor = checkpointReached ? "#4ade80" : "#ffd166";
      ctx.save();
      ctx.strokeStyle = checkpointReached ? "rgba(74, 222, 128, 0.55)" : "rgba(255, 209, 102, 0.42)";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(checkpointX, 558);
      ctx.lineTo(checkpointX, 646);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = "#162a42";
      ctx.strokeStyle = cpColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(checkpointX, 552, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = cpColor;
      ctx.font = "bold 10px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(checkpointReached ? "CP LOCKED" : "CHECKPOINT", checkpointX, 540);
      ctx.restore();
    }

    // 2. Futuristic Magnetic Energy Barriers (Sectors 2–4)
    for (const eb of energyBarriers) {
      ctx.save();
      // Emitter pylons top & bottom
      ctx.fillStyle = "#1e344d";
      ctx.strokeStyle = eb.active ? "#ff5c77" : "#48e5ff";
      ctx.lineWidth = 1.6;
      ctx.fillRect(eb.x - 9, eb.yTop - 8, 18, 10);
      ctx.strokeRect(eb.x - 9, eb.yTop - 8, 18, 10);
      ctx.fillRect(eb.x - 9, eb.yBot - 2, 18, 10);
      ctx.strokeRect(eb.x - 9, eb.yBot - 2, 18, 10);

      if (eb.active) {
        const pulse = 0.65 + 0.3 * Math.sin(elapsed * 10 + eb.x);
        const bg = ctx.createLinearGradient(eb.x - 10, 0, eb.x + 10, 0);
        bg.addColorStop(0, "rgba(255, 92, 119, 0)");
        bg.addColorStop(0.5, `rgba(255, 92, 119, ${(0.75 * pulse).toFixed(2)})`);
        bg.addColorStop(1, "rgba(255, 92, 119, 0)");
        ctx.fillStyle = bg;
        ctx.fillRect(eb.x - 10, eb.yTop + 2, 20, eb.yBot - eb.yTop - 4);

        ctx.strokeStyle = "#ffd1dc";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(eb.x, eb.yTop + 2);
        ctx.lineTo(eb.x, eb.yBot - 2);
        ctx.stroke();

        ctx.fillStyle = "#ff9bb0";
        ctx.font = "bold 9.5px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("BEAM OPEN", eb.x, eb.yTop - 13);
      } else {
        ctx.strokeStyle = "rgba(72, 229, 255, 0.32)";
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(eb.x, eb.yTop + 2);
        ctx.lineTo(eb.x, eb.yBot - 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = "#48e5ff";
        ctx.font = "bold 9.5px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(eb.disabledTimer > 0 ? `OPEN ${eb.disabledTimer.toFixed(1)}s` : "OPEN", eb.x, eb.yTop - 13);
      }
      ctx.restore();
    }
  }

  function render() {
    ctx.save();

    // Apply subtle screen shake ONLY to the world layer so HUD, buttons & UI stay rock-steady
    ctx.save();
    if (shakeEnabled && screenShake > 0.1) {
      const sx = (Math.random() - 0.5) * screenShake;
      const sy = (Math.random() - 0.5) * screenShake;
      ctx.translate(sx, sy);
    }

    drawSkyAndSea();
    drawEnvParticles();
    drawFresnelBeam();
    drawCoastAndLighthouse();
    drawMagLiftAndWinchEnergy();
    drawEngineer();

    if (
      gameState === STATE.PLAYING ||
      gameState === STATE.PAUSED ||
      gameState === STATE.GAMEOVER ||
      gameState === STATE.VICTORY
    ) {
      drawCheckpointsAndBarriers();
      drawBarge();
      for (const col of collectibles) {
        if (col.collected) continue;
        const cy = col.y + Math.sin(col.phase) * 4;
        const cg = ctx.createRadialGradient(col.x, cy, 2, col.x, cy, 20);
        cg.addColorStop(0, "rgba(72, 229, 255, 0.7)");
        cg.addColorStop(1, "rgba(72, 229, 255, 0)");
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(col.x, cy, 20, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#ffd166";
        ctx.font = "bold 20px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("★", col.x, cy + 7);
      }
      drawShips();
      drawSeaFog();
      if (currentLevel >= 2 && stormFxEnabled) {
        ctx.save();
        ctx.strokeStyle = "rgba(150, 220, 255, 0.28)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (const r of rainDrops) {
          ctx.moveTo(r.x, r.y);
          ctx.lineTo(r.x - r.len * 0.22, r.y + r.len);
        }
        ctx.stroke();
        if (lightningAlpha > 0) {
          ctx.fillStyle = `rgba(210, 240, 255, ${lightningAlpha.toFixed(2)})`;
          ctx.fillRect(0, 0, WIDTH, HEIGHT);

          // Crackling sky lightning bolt arc during storm flash
          ctx.strokeStyle = `rgba(235, 248, 255, ${Math.min(1, lightningAlpha * 3).toFixed(2)})`;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          let bx = lightningBoltX;
          let by = 0;
          ctx.moveTo(bx, by);
          for (let s = 1; s <= 6; s++) {
            bx += (Math.sin(elapsed * 40 + s * 2.1) * 28);
            by = s * 72;
            ctx.lineTo(bx, by);
          }
          ctx.stroke();
        }
        ctx.restore();
      }
      drawParticlesAndText();
    }
    ctx.restore(); // End world camera shake transform

    // HUD & UI Overlays always render unshaken and crisp
    if (
      gameState === STATE.PLAYING ||
      gameState === STATE.PAUSED ||
      gameState === STATE.GAMEOVER ||
      gameState === STATE.VICTORY
    ) {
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
      if (gameState === STATE.SETTINGS) {
        gameState = settingsReturnState;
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
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "Tab"].includes(e.code)) {
      e.preventDefault();
    }
    const isFreshPress = !e.repeat;
    keys[e.code] = true;

    if (isMenuScreen(gameState)) {
      if (handleMenuKey(e)) return;
    }

    if (!isFreshPress) return;

    if (e.code === "KeyP" || (e.code === "Escape" && gameState === STATE.PLAYING)) {
      if (gameState === STATE.PLAYING) {
        gameState = STATE.PAUSED;
        clearInputKeys();
        menuFocusIdx = 0;
      } else if (gameState === STATE.PAUSED) {
        gameState = STATE.PLAYING;
        clearInputKeys();
      }
    } else if (e.code === "KeyM") {
      muted = !muted;
      localStorage.setItem("g1167_audio", muted ? "off" : "on");
    } else if (gameState === STATE.PLAYING) {
      if (e.code === "KeyW" || e.code === "ArrowUp") {
        engineer.jumpBufferTimer = 0.12;
      } else if (e.code === "Digit1") {
        selectedAnchorIdx = 0;
        engineer.interactTimer = 0.35;
      } else if (e.code === "Digit2") {
        selectedAnchorIdx = 1;
        engineer.interactTimer = 0.35;
      } else if (e.code === "Digit3" && currentLevel >= 2) {
        selectedAnchorIdx = 2;
        engineer.interactTimer = 0.35;
      } else if (e.code === "Digit4" && currentLevel >= 2) {
        selectedAnchorIdx = 3;
        engineer.interactTimer = 0.35;
      } else if (e.code === "Tab" || e.code === "KeyE") {
        const count = currentLevel === 1 ? 2 : ANCHORS.length;
        selectedAnchorIdx = (selectedAnchorIdx + 1) % count;
        engineer.interactTimer = 0.35;
      } else if (e.code === "KeyQ") {
        const count = currentLevel === 1 ? 2 : ANCHORS.length;
        selectedAnchorIdx = (selectedAnchorIdx - 1 + count) % count;
        engineer.interactTimer = 0.35;
      } else if (e.code === "KeyB" && totalCollectibles >= 1) {
        totalCollectibles -= 1;
        capstan.focus = 100;
        engineer.interactTimer = 0.5;
        localStorage.setItem("g1167_collectibles", String(totalCollectibles));
        addFloatingText(LIGHTHOUSE.x, LIGHTHOUSE.y - 30, "SURGE FOCUS!", "#ffd166");
        playTone(620, 0.12, "triangle", 0.08);
      } else if (e.code === "KeyN" && totalCollectibles >= 1) {
        totalCollectibles -= 1;
        calmTideTimer = 8;
        engineer.interactTimer = 0.5;
        localStorage.setItem("g1167_collectibles", String(totalCollectibles));
        addFloatingText(WIDTH / 2, 160, "CALM SLIPSTREAM ACTIVE (8s)!", "#48e5ff");
        playTone(540, 0.14, "sine", 0.08);
      } else if (e.code === "KeyR" || e.code === "KeyF") {
        ratchetEngaged = !ratchetEngaged;
        engineer.interactTimer = 0.55;
        const anc = ANCHORS[selectedAnchorIdx];
        addFloatingText(
          anc.x,
          anc.y - 20,
          ratchetEngaged ? `MAG-LOCK ENGAGED (#${anc.id})` : `MAG-TETHER RELEASED (#${anc.id})`,
          ratchetEngaged ? "#4ade80" : "#48e5ff"
        );
        playTone(ratchetEngaged ? 520 : 280, 0.1, "triangle", 0.08);
      } else if (e.code === "KeyG") {
        magLift.pauseTimer = 0;
        magLift.dir = magLift.y > (magLift.topY + magLift.bottomY) * 0.5 ? -1 : 1;
        engineer.interactTimer = 0.35;
        addFloatingText((magLift.x1 + magLift.x2) / 2, magLift.y - 14, magLift.dir < 0 ? "LIFT ↑" : "LIFT ↓", "#48e5ff");
        playTone(460, 0.07, "sine", 0.06);
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
  });

  window.addEventListener("blur", clearInputKeys);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearInputKeys();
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
      return;
    }

    if (gameState === STATE.PLAYING) {
      if (e.shiftKey && mx >= 340 && mx <= 780 && my >= 450 && my <= 695) {
        const anc = ANCHORS[selectedAnchorIdx];
        anc.x = mx;
        anc.y = my;
        const dist = Math.hypot(anc.x - LIGHTHOUSE.x, anc.y - (LIGHTHOUSE.baseY - 36));
        anc.stability = Math.max(0.55, Math.min(1.0, 1.15 - dist / 900));
        engineer.interactTimer = 0.45;
        addFloatingText(anc.x, anc.y - 18, `ANCHOR #${anc.id} REPOSITIONED`, "#48e5ff");
        playTone(400, 0.08, "sine", 0.07);
        return;
      }
      const count = currentLevel === 1 ? 2 : ANCHORS.length;
      for (let i = 0; i < count; i++) {
        if (Math.hypot(mx - ANCHORS[i].x, my - ANCHORS[i].y) <= 22) {
          selectedAnchorIdx = i;
          engineer.interactTimer = 0.45;
          addFloatingText(ANCHORS[i].x, ANCHORS[i].y - 18, `ANCHOR ${ANCHORS[i].id} LOCKED`, "#ffd166");
          playTone(480, 0.08, "triangle", 0.07);
          return;
        }
      }
      mouse.down = true;
    }
  });

  window.addEventListener("mouseup", () => {
    mouse.down = false;
  });

  initBackdrop();
  requestAnimationFrame(loop);
})();
