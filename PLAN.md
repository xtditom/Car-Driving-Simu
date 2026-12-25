# PLAN: Merrow Run

An open-road driving game set in the fictional Merrow County: one coast, one mountain, one desert, one city, one circuit.

## 1. Identity and art direction

- **Look:** low-sun stylized realism. Clean shapes, strong key light, coloured haze that separates near, middle and far. The default time is late afternoon because long shadows and warm rim light flatter procedural geometry most.
- **UI identity: the county's own road-sign system.** Enamel panels with an inset white keyline, route shields, chevrons, marker posts. Fonts: Overpass (drawn from highway signage) for text and Barlow Condensed (drawn from plates and signs) for numerals. Colours: sign teal `#0f4c4a`, marking white `#f3f1e7`, marking yellow `#f7b500`, cat's-eye red `#e2412e`, asphalt `#15191c`.
- **World names:** Port Merrow (downtown), Kettle Dock (harbor), Shoreline Road with Gannet Bridge and Blackstone Tunnel (coast), Harrow Pass (mountain), Dunmere Woods (forest), Ember Flats and the Salt Mile (desert), Merrow Ring (circuit).
- **Cars:** 9 invented makes. Every body is defined by our own numeric profiles, never by tracing a production car.

## 2. Tech choices

| Choice | Why | Trade-off |
|---|---|---|
| TypeScript strict, Vite, Three.js r188, WebGL2 | Brief; mature | WebGL2 has no compute shaders, so effects stay simple |
| Rapier for car, building, barrier and traffic contacts, with CCD | Brief; robust solver | The wasm is embedded in the game's script, which makes that one file about 2 MB compressed. It loads behind the loading screen |
| **The ground is a function, not a collider.** Wheels and chassis corners query the drive mesh (roads) and the heightfield directly | No snagging on triangle edges, no tunnelling through terrain at 420 km/h, very cheap, identical in Node tests | Loose props need their own small bounce simulation |
| Own vehicle model (tyres, drivetrain, assists) applied as force and torque on a Rapier body | Full control of feel | Needs calibration, so there is a solver script and tests |
| World data built by pure TypeScript from a seed at load | Tiny download, same code in tests and browser | 1 to 3 s of load time |
| Road markings drawn in the road shader from UVs | Z-fighting cannot happen | Special markings need shader branches |
| Shadow cascades as N directional lights, selected in one patched shader chunk | Stable texel snapping, one code path, per-cascade update rate | Relies on r188 chunk text, so the patch asserts its anchors |
| Own HDR pipeline (MSAA target, AO, bloom, speed blur, grade) | Small, and each effect maps to a quality preset | More code than a library |
| Engine sound: per-car loops synthesized at several rpm anchors, crossfaded | Works on every browser, no worklet loading problems | Less continuous than a sample-accurate model |
| DOM and CSS for UI | Sharp text, accessible, easy to scale | HUD updates must be throttled |

## 3. Architecture

```
src/
  core/      math, rng, noise, spline, events. No dependencies
  app/       start-up, main loop, dynamic resolution, applying settings
  data/      cars, garage options, events, road network, signs, weather, quality presets. Data only
  physics/   vehicle, tyre, drivetrain, assists, Rapier world. No DOM or rendering, runs in Node
  world/     road builder, junctions, heightmap, placement, ground query. No DOM, runs in Node
  carmodel/  parametric body, wheels, interior, liveries. Three geometry only
  render/    renderer, post, shadows, sky, materials, textures, effects, world meshes
  game/      session, modes, AI, traffic, progression, save, ghosts, input and bindings
  view/      cameras, replay cuts, particles, skid marks, photo camera
  audio/     engine synth, effects, music, mixer
  ui/        design system, screens, HUD, map, touch
tests/       physics spec, route autopilot, save, data
tools/       calibration, screenshots
```

Rules: `physics`, `world` and `data` never import from `render`, `ui` or `audio`. `game` drives the simulation. `render` and `ui` read state from it. This is what lets the same code run headless.

**Loop:** fixed 120 Hz step, accumulator, max 8 steps per frame (slow motion rather than a death spiral). Every vehicle keeps previous and current pose. Rendering and the camera use only the interpolated pose.

## 4. Data formats

**Car** (`data/cars.ts`): `id, make, name, class, drive, price, engine {kW, idle, redline, torque curve, turbo, layout}, gears, mass, dims {length, width, height, wheelbase, track, wheel radius}, cg, tyre {grip, slip peaks}, suspension {frequency, damping, travel, anti-roll}, steer, aero, body {profile parameters}, sound, spec {topKmh, zeroTo100}`. Calibrated values (drag area, launch scale) are generated into `data/calibration.json`.

**Roads** (`data/roads.ts`): `nodes {id: [x, z, y?]}` and `roads {id, class, from, to, points [[x, z, y?]...], flags: bridge/tunnel/rail ranges}`. The builder adds spacing, height profile, banking, junction pads and lanes.

**Events** (`data/events.ts`): `id, mode, name, route (list of road ids or waypoints), laps, rivals, time, weather, car class limits, medal targets, reward`.

**Garage options and upgrades** (`data/setup.ts`): per-part stages with multipliers applied to a copy of the car spec.

**Save** (`game/profile.ts`, `game/settings.ts`, on top of `game/store.ts`): versioned JSON, validated field by field, old versions migrated, a corrupt save falls back to defaults without a crash.

## 5. World layout (3 × 3 km, x east, z south)

Sea on the west. Downtown at (-650, 250). Harbor at (-800, 900). The Shoreline Road runs north from the harbor past downtown, over an inlet by bridge and through a headland by tunnel. Forest in the north. Harrow Pass climbs to 300 m in the north-east and drops to the desert. The Salt Mile runs 2 km north to south on the east side. Merrow Ring sits in the south. Country roads cross the middle.

## 6. Milestones and acceptance checks

1. **Vertical slice:** car, test area, chase camera, HUD, engine sound, deploy workflow. *Check:* physics tests pass for the first car, the production build runs from a sub-path without console errors, screenshots reviewed.
2. **World:** *Check:* at least 20 km of road, no height step over 5 cm on any road seam, autopilot drives every road, screenshots of every zone, time and weather.
3. **Cars and garage:** *Check:* 12 cars inside spec tolerances, every option changes the model or the spec, no GPU memory growth when cycling cars.
4. **Game:** *Check:* autopilot completes all events, saves survive reload and corruption.
5. **Polish:** *Check:* every screen reviewed on desktop and phone sizes, touch and gamepad paths tested with synthetic input.
6. **QA and release:** full suite, independent review, fixes, honest report.

## 7. Performance budget

| | Low (phone) | Medium (laptop) | High | Ultra |
|---|---|---|---|---|
| Draw calls | 200 | 350 | 500 | 700 |
| Triangles | 0.4 M | 1.0 M | 1.8 M | 3 M |
| Shadow cascades | 1 × 1024 | 2 × 1536 | 3 × 2048 | 3 × 2048 |
| Post | grade, FXAA | + bloom, MSAA 2 | + AO, speed blur, MSAA 4 | + higher sample counts |

Dynamic resolution holds the frame time. Physics budget is under 3 ms per frame with 8 racers. The page shows its loading screen after about 10 kB, then fetches the game (about 2 MB compressed, physics engine included).

Highest count seen so far on Medium: 371 draw calls, in the city at night in rain, slightly over budget.

## 8. Biggest risks

| Risk | Reduction |
|---|---|
| Handling cannot be felt by hand in this environment | Scripted keyboard-style drivers measure step steer, skidpad, drift hold, recovery and braking. Feel still needs a human, which is said openly |
| Junctions and road-terrain seams | One drive mesh used for both rendering and physics, and a seam test that walks every road |
| Procedural cars look like toys | Implicit body function plus details projected onto the surface, reviewed by screenshot for every car |
| Software rendering hides real GPU cost | Budgets by draw call and triangle counts, dynamic resolution, F3 overlay for real numbers |
| Session cut off | Commit and push at every working state, `PROGRESS.md` kept current |
| Three internals change | Version pinned, shader patches assert their anchors |

## 9. Decision log

- Ground as a function instead of Rapier heightfield and trimesh (see section 2).
- Knock-over props (cones, signs, fences, lamps) use a small custom simulation. They are cosmetic and must never destabilize the car.
- Traffic follows lanes kinematically and turns into a full dynamic vehicle when hit.
- No service worker or PWA install: extra failure modes for little value.
- Own tent filter for shadows. Three's noisy filter left a halftone on car paint.
- Event routes are built from road ids and traffic is kept off closed race roads.
- Restarting with new texture, tree or car detail settings needs a reload. The settings page says so and offers it. Everything else applies live.
- Drift assist: in a held slide, easing the steering widens the line. Without it a slide only fits one radius per speed.
- Drift goals lowered (Hairpin 2,000 / 4,500 / 8,000, Dock 4,000 / 8,000 / 14,000) after scripted runs.
- Leaving the road by up to 3 m does not drop a drift chain.
- Traffic further than 42 m away uses a coarse copy of each car (about a quarter of the triangles on High).
- Lit pixels are clamped before the half-float target. Infinite sun highlights turned into black dots after bloom.
- Steep ground, which no road has, takes speed off a car that hits it fast, and climbing through the air is damped above 9 m/s. Before, a hillside at 420 km/h threw cars 150 m up.
- An error inside a frame is logged and skipped. After 30 in a row the game stops and offers a reload.
- The page itself is a tiny script and a loading screen. The game is a second download with its own "Try again" if it fails.
- Dynamic resolution stops lowering when that does not help (the processor is the limit) and gives the sharpness back.
- Split times: every third of a lap on circuits, every quarter of the way on other routes, compared with the splits of your best run.
- Unlit roads are lit more than headlights really would, so that the road edge can be read. Checked at 22:00 on the pass and at 23:00 in rain in the woods.
- Rivals dissolve when they come within 1.5 m of the chase camera.
- On touch the standings show only the leader, you and your neighbours, and the map button is hidden during an event.
- Ctrl, Alt and the system key cannot be bound, because the browser uses them (Ctrl+W closes the tab).
- Switching "unlock everything" off again takes out parts that were never bought.
- Left out on purpose: working mirrors (they would need the scene drawn twice) and a different plate for each car of the same model.
- Rivals lift only close to their planned speed and use only the grip a bend leaves over. An earlier rule made whole grids crawl off the line.
- Easy is tuned so that a scripted driver of normal skill in the starter car finishes first to third, on Normal in the middle of the field. Rivals whose cars are better than the field asks for are held back a little.
