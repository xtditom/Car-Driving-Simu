# Progress

Read `BRIEF.md` first, then `PLAN.md`, then this file.

## Done

**Milestone 1, vertical slice**
- Vehicle physics at 120 Hz: tyre model, drivetrain, automatic and manual gearbox, ABS, traction and stability control, steering assist. All 12 cars calibrated to their figures.
- County terrain and 20+ km of road with junctions, bridge, tunnel and markings, used for both picture and physics.
- Renderer: procedural sky, day and night, clear/overcast/rain/fog, stable cascaded shadows, bloom, AO, speed blur, grade.
- 12 parametric cars with interior, lights and detailed wheels.
- Chase (near and far), bonnet and cockpit cameras, HUD with minimap, engine and tyre sound, smoke, dust, spray, sparks, skid marks.
- Tests: figures and handling for each car, world seams. Smoke test of the production build.

**Milestone 2, the county**
- `src/world/scenery/` places everything as plain data that also runs in Node: Port Merrow (16 blocks, towers, shops, square, car park), Kettle Dock (containers, cranes, ship, tanks, sheds), Merrow Ring (stands, pits, gantry, tyre walls, brake boards), lighthouse, pier with big wheel, wind farm, radio mast, observatory, Ember Stop, farms, fire lookout, water towers, hoardings.
- About 38,000 trees, bushes, cacti and rocks by biome, 2,900 pieces of street furniture, 458 lamps, working traffic lights.
- `render/buildmat.ts` draws all buildings with one shader (rooms behind windows, lit at night). `render/field.ts` streams instances near the camera. `render/foliage.ts` makes plants and their far-away pictures. `render/lampmap.ts` bakes lamp light into one texture.
- `game/breakables.ts`: signs, lamps, fences, cones and so on give way, cost speed and tumble. `physics/statics.ts` keeps trunk colliders only near cars.
- Tests: nothing solid or breakable stands on a carriageway.

**Milestone 3, cars and garage**
- Garage with showroom floor reflections, paint, body kits, wheels, decals, plates, upgrades and tuning. Every option changes the model or the spec. Ratings come from simulated figures.
- Shells follow an analytic surface: exact normals, arc-length spaced panels, tent-filtered shadows.
- Cockpits are lined on all sides, with live dials and a screen map. The mirrors are plain reflective glass.

**Milestone 4, the game**
- 18 events: 4 circuits, 5 sprints, 4 time trials with ghost, 2 drift events, 3 speed traps. Medals, credits, rewards, results.
- Rivals (`game/rivals`, racing line, braking, overtaking, recovery, three levels), civilian traffic with lanes and lights, versioned saves with safe fallbacks.
- Tests: autopilot finishes every route with a front-, rear- and all-wheel-drive car; full grids finish every race; awards, ghosts, navigator, saves.

**Milestone 5, app and polish**
- Title, menu, county map with event markers and guidance, pause, settings (picture, sound, driving, controls, county, saved game), results over a replay with camera cuts, photo mode with PNG export.
- Rebindable keys, gamepad, touch (arrows, slider or tilt), portrait prompt.
- Dynamic resolution, F3 overlay, menu and race music.

**Milestone 6, QA**
- An independent review against the brief found one crash and about two dozen smaller faults. All are fixed except the ones under "Known issues".
- Crash when a wrecked traffic car was removed in the middle of a frame: reproduced, fixed, covered by `tests/crash.test.ts`.
- Loading screen appears before the game is downloaded. Split times, touch shift buttons, readable night roads, tabs that fit phones, reset for settings.

## Next

Nothing is half finished. The best next steps are listed at the end of this file.

## Known issues

- Frame rate on real hardware is unmeasured: this environment only has a software renderer.
- Handling, sound and music have been judged by numbers and scripts, never by hand or ear.
- Drift medals are set from a scripted driver. It links the hairpins without dropping the chain and reaches silver to gold in the drift cars.
- Mirrors do not show what is behind you, and cars of the same model carry the same number plate.
- Never run on a real phone, in Safari or in Firefox. Touch and gamepad were tested with synthetic input only.
- A car that leaves the road above 400 km/h and hits a steep hillside still flies some 25 m high before it is reset or lands.

## Notes for the next session

- `Drive.step()` is one physics step with everything attached to it.
- Dev server for the tools: `npx vite --port 5179 --strictPort`. `?manual` stops the frame loop so that tests can call `__mr.tick(dt)`.
- The browser here renders in software, so frame rates measured here mean nothing.

## Best next steps

1. Play it on a real laptop and a real phone, read `F3`, and tune the presets and the handling from that.
2. Listen to the engine, tyre and music levels and rebalance them.
3. More to do per car: class championships over the existing routes, and events that need a certain car.
