# G1167 Fresnel Capstan — Sky Harbor

A futuristic **Sky Harbor** cargo-hauling, traffic guidance, and engineering puzzle game built with pure **HTML5, CSS3, and JavaScript** on a responsive `1280×720` `<canvas>` with **zero external dependencies**.

## Key Features
- **Layered Futuristic Sky Harbor World**:
  - Twilight-to-cyan atmospheric sky with smooth sector mood transitions, diagonal sun-shafts, twinkling stars, luminous moon halo, and camera parallax synced to the capstan beam.
  - Multi-lobe volumetric upper cirrus clouds and billowing lower cloud sea banks.
  - Distant futuristic megacity skyline with blinking aviation beacons and gliding sky-traffic shuttles.
  - Distant floating islands linked by catenary suspension sky-bridges, wind turbines, landing pads, and mist plumes.
  - Dual-rail **Magnetic Rail System** spanning the cargo lane with animated energy pulses, **Auxiliary Energy Generator** turbines, overhead sliding gantry crane, and glowing breaker spires.
- **Futuristic Sky Harbor Engineer**:
  - Detailed sci-fi suit, glowing energy backpack, insulated gloves, mag-boots, reflective visor, swaying comms antenna, and glowing magnetic control device.
  - Smoothly blended animations for `idle`, `walking`, `running`, `jumping`, `interacting`, `carrying`, and `celebrating`, with jump buffering, coyote time, drop-through, and a movable **Mag-Lift Platform** (`G`).
- **4 Progressive Sectors**:
  1. **Sky Harbor Training Station** (`105s`): Guided 3-step tutorial, gentle slipstream, Mag-Lift practice, mid-route checkpoint, and `120T` cargo hauler.
  2. **Storm Cloud Cargo Route** (`120s`): Shifting storm gusts, ion mist, rain, mid-route checkpoint, and a cycling **Magnetic Energy Barrier** that discharges for `4.5s` when swept with the focused Fresnel Beam.
  3. **Sky Harbor Emergency Rescue** (`145s`): 2 rescue haulers, dual staggered energy barriers, storm lightning, and **Interconnected Dual-Winch Synergy** (`+12%` pull bonus when adjacent anchors align with the cargo lane).
  4. **Final Sky Harbor Crisis** (`180s`): 3-stage climax culminating in **triple staggered energy barriers** (`x: 560, 785, 1005`), heavy haulers, lightning bolts, and final core extraction.
- **Magnetic Physics & Energy System**:
  - Realistic hauling physics combining magnetic pull force, slipstream wind, aerodynamic drag, rail friction, mass, momentum, and tether tension.
  - **Winch Energy** drains during hauling and recharges faster when the Engineer stands on the **Power Core** (`+28/s`) or **Capstan Deck** (`+16/s`).
  - **Anchor Alignment Coupling**: Repositioning anchors vertically closer to the cargo lane boosts efficiency (`82%–132%`).
- **Futuristic UI, Settings & Persistence**:
  - Main Menu, Level Select, Instructions, **Settings** (Audio, Camera Shake, Storm FX, Reset Progress), Pause, Victory, and Game Over screens.
  - Non-shaking glassmorphic HUD with lives, timer, score, bonus points, `FOCUS` and `WINCH` meters, mag-lock tension pill, wind/mist pill, collectibles, and power-ups.
  - Automatic `localStorage` saving for high score, unlocked sectors, energy cores, bonus points, daily rewards (`+500`), and preferences.

## Controls
- **Move Engineer / Rotate Capstan**: `A` / `D` or `←` / `→` (hold `Shift` to Run)
- **Jump / Drop Through Platform**: `W` / `↑` to Jump, `S` / `↓` to drop from upper decks
- **Toggle Movable Mag-Lift**: `G`
- **Aim Fresnel Beam**: **Mouse**
- **Focus Beam / Boost Haul / Open Barriers**: Hold `Space` or **Left Click**
- **Engage / Release Mag-Lock**: `R` or `F`
- **Select Anchor Pylon**: `1`–`4`, `Tab`, `Q` / `E`, or **Click** on an anchor
- **Reposition Active Anchor**: `Shift + Click` inside the harbor approach zone
- **Power-Ups** (uses `1` ★ Energy Core): `B` (Surge Focus) • `N` (Calm Slipstream `8s`)
- **Pause / Resume**: `P` or `Esc`
- **Mute / Unmute Audio**: `M`

## How to Run
1. Open [index.html](index.html) directly in any modern web browser (Chrome, Edge, Firefox, Safari).
2. No build step, server, or external libraries are required.
