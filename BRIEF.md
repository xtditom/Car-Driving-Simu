# MASTER BRIEF: Browser Driving Game

First, save this whole brief unchanged as `BRIEF.md` in the repository. It is the source of truth for this and every later session.

## 1. The job

Build an original 3D open-world driving game that runs in a desktop and mobile browser. You own it end to end: design, plan, code, art, audio, testing and deployment. The repository is new.

The quality bar: a stranger opens the link and believes a small, talented studio made it. It should feel like a finished game, not a tech demo. Give it an original name and identity.

## 2. How to work

1. **Plan first.** Write `PLAN.md`: art direction, tech choices, architecture and module boundaries, data formats for cars and tracks, milestones with acceptance checks, performance budget, and the biggest technical risks with how you will reduce each. Record key decisions and their trade-offs briefly.
2. **Then build it without waiting for my approval.** Make reasonable decisions yourself and note them in `PLAN.md`. Stop only for something destructive or irreversible.
3. **Assume the session can be cut off at any moment** by usage limits (my window is about 5 hours). Every milestone must end with a playable build, committed and pushed. Keep `PROGRESS.md` current: done, next, known bugs, how to run.
4. **Priority order when trading off:** (1) driving feel, (2) visual quality, (3) stability and performance, (4) amount of content, (5) extras. Cut breadth before quality. A feature that does not work well is removed and listed as not done. No dead buttons, stubs or "coming soon".
5. After interfaces are fixed, you may use subagents for truly independent modules. Integration stays your responsibility.

## 3. Tech

- TypeScript (strict), Vite, Three.js on WebGL2. Rapier for rigid bodies and collision, with your own vehicle model on top. Change this only if you have a concrete reason, and record it.
- Check the APIs of the versions you actually install instead of relying on memory.
- Modular code, data-driven cars, tracks, upgrades and events. No giant files.
- Static site only: no backend, no accounts, no keys, no hotlinked assets.

## 4. Art direction and rendering

Make visuals look better. Aim for cohesive stylized realism with strong lighting, not a weak attempt at photorealism.

- PBR materials, clearcoat car paint, environment reflections from a procedural sky.
- Cascaded or otherwise stable soft shadows, filmic tone mapping, bloom, ambient occlusion on higher presets, atmospheric fog, color grading per time of day.
- Sense of speed: FOV change, subtle camera shake, speed streaks or motion blur.
- Effects: tire smoke, skid marks, dust, gravel spray, rain and wet-road sheen, sparks on impact, working headlights, brake and reverse lights.
- Nothing may look like an untextured primitive. Generate textures (asphalt, concrete, grass, rock, building facades) procedurally.

Assets are procedural by default. If CC0 assets are reachable and clearly better, you may use them and record each source and license in `CREDITS.md`. Never block progress on downloads.

**Originality:** all car makes, names, badges, designs, locations, music and UI are your own. No real brands, logos, look-alikes of specific production cars, or material from existing games.

## 5. Cars

Build a **parametric car generator**: lofted bodies from side, top and cross-section profiles, real wheel arches, glass, mirrors, grille, lights, a simple interior, detailed rims and tires. Wheels spin and steer; suspension and body roll are visible. Stacked boxes are not acceptable.

12 cars with clearly different silhouettes and handling (targets, stock):

| Class | Drive | Top speed km/h | 0–100 s |
|---|---|---|---|
| City hatchback | FWD | 180 | 9.0 |
| Family sedan | FWD | 210 | 8.0 |
| Classic coupe | RWD | 200 | 8.5 |
| Pickup | 4WD | 180 | 8.5 |
| Off-road SUV | AWD | 200 | 7.0 |
| Drift coupe | RWD | 250 | 5.0 |
| Muscle car | RWD | 270 | 4.5 |
| Rally car | AWD | 240 | 3.8 |
| Sports car | RWD | 300 | 3.8 |
| Grand tourer | AWD | 320 | 3.4 |
| Supercar | RWD | 350 | 2.9 |
| Electric hypercar | AWD | 420 | 2.2 |

## 6. Driving physics (the most important part)

- Fixed 120 Hz physics with render interpolation.
- Raycast suspension, tire forces from longitudinal and lateral slip with combined grip limits, weight transfer.
- Engine torque curve, clutch behavior, gearbox (auto and manual), differential, drag, rolling resistance, downforce.
- Surfaces change grip and sound: dry and wet asphalt, dirt, gravel, sand, grass.
- Speed-sensitive steering, handbrake drifting that can be held and controlled, air control that stays stable.
- Toggleable ABS, traction control, stability and steering assist. Defaults must be fun on a keyboard.
- Collisions feel solid, cosmetic damage is optional, and a reset key always recovers the car.

## 7. World

One seamless map of roughly 3 × 3 km with at least 20 km of drivable road. Dense and composed beats huge and empty.

- Zones: downtown, harbor/industrial, coastal highway with a bridge and a tunnel, mountain pass with hairpins, forest countryside, desert flats with a long top-speed straight, and a proper race circuit.
- Spline-based roads with junctions, banking, markings, curbs, guardrails and signs. Terrain blends into roads; no floating, gaps or seams.
- Landmarks for orientation, street furniture, vegetation, buildings with lit windows at night.
- Day/night cycle and weather (clear, overcast, rain, fog), selectable or dynamic.
- Instancing, LOD and chunked culling.

## 8. Gameplay

- Modes: free roam, circuit race, sprint, time trial with saved ghost, drift challenge, speed trap. At least 12 events spread across the map.
- Up to 7 AI rivals that follow racing lines, brake correctly, overtake and recover, with 3 difficulty levels.
- Civilian traffic that keeps lanes and obeys lights. AI is hand-written rule-based logic.
- Progression: credits, medals, buying cars and upgrades. Include an "unlock everything" toggle.

## 9. Garage and customization

- A lit showroom with orbit camera and live preview.
- Visual: paint color (picker), gloss/metallic/matte/pearl, stripes and decals, rims and rim color, spoilers, bumpers and hood options, window tint, underglow, ride height.
- Performance: engine, turbo, gearbox, tires, brakes, suspension, weight, with before/after stat bars.
- Tuning: final drive, downforce, brake bias, spring and damper stiffness.
- Every change affects the visuals or the physics for real.

## 10. UI, cameras, audio, controls

- Screens: title, main menu, garage, full map with event markers, pause, settings, results, loading. One consistent design system with bundled fonts and smooth transitions.
- HUD: speedometer and tachometer, gear, minimap, position, lap and split times, drift score.
- Cameras: chase near/far, hood, cockpit, cinematic replay angles, photo mode with screenshot export.
- Audio with Web Audio synthesis (or CC0): layered engine sound by RPM and load that differs per car class, turbo, shifts, tire squeal, surface noise, wind, impacts, rain, UI sounds, optional original music, volume sliders.
- Controls: rebindable keyboard, gamepad with analog triggers, and touch controls for phones in landscape.
- Settings: Low/Medium/High/Ultra with auto-detect, render scale, shadows, view distance, km/h or mph, assists. Versioned saves in localStorage with safe fallbacks.

## 11. Performance targets

60 fps at Medium on a mid-range laptop, at least 30 fps at Low on a mid-range Android phone, and a small initial download with a real loading screen. Add dynamic resolution and an F3 overlay (fps, frame time, draw calls, triangles) so I can report numbers from my device.

## 12. Known traps to design against

- Tunneling at 400+ km/h through thin colliders (use CCD and thick colliders).
- Camera jitter from mismatched physics and render steps.
- Z-fighting on road markings and decals; shadow acne and shimmering.
- Wheels or car sinking into terrain, snagging on road triangle edges.
- Audio that never starts because there was no user gesture.
- Blank page on GitHub Pages because of the asset base path (use a relative base).
- GPU memory leaks when switching cars or scenes.
- Touch controls that scroll or zoom the page.

## 13. Milestones

1. **Vertical slice:** one car that is genuinely fun to drive, a test area, chase camera, HUD, engine sound, deploy pipeline. Push and tell me how to try it.
2. **World:** full map, zones, day/night, weather.
3. **Cars and garage:** all 12 cars, customization, upgrades, tuning.
4. **Game:** modes, AI rivals, traffic, progression, saves.
5. **Polish:** UI, audio, touch and gamepad, performance.
6. **QA and release.**

## 14. Verification

- Automated physics tests: each car's top speed within 5% and 0–100 within 0.4 s of spec.
- An autopilot completes every event route in a headless run without falling through or getting stuck.
- Run the game in a headless browser, take screenshots of each zone, time of day, weather, the garage and every menu, look at them, and fix what looks wrong. If you cannot run a browser here, say so clearly.
- Zero console errors in a production build served from a sub-path.
- Run targeted checks while developing and the full suite once per milestone.
- Headless software rendering does not measure real frame rate. Do not claim fps numbers from it.
- Before the final report, have a fresh subagent review the running game against this brief, then fix the important findings.

## 15. Delivery

- GitHub Actions workflow that builds and deploys to GitHub Pages from `main`. If you can only push to a branch, open a pull request after milestone 1 and after later milestones, and tell me to merge it. Give me the exact clicks to enable Pages.
- `README.md` with controls and how to run.
- Final report, short and honest: what works, what is partial, what is not done, what you could not verify, the known bugs, and the three improvements that would matter most next.
