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

## Next

3. Garage, visual and performance upgrades, tuning.
4. Races, AI, traffic, drift, time trial with ghost, speed traps, progression, saves.
5. Menus, settings, touch, map, photo mode, replay, music, performance overlay.
6. Full QA, independent review, fixes.

## Known issues

- The cockpit is plain.

## Notes for the next session

- `Drive.step()` is one physics step with everything attached to it.
- Dev server for the tools: `npx vite --port 5179 --strictPort`. `?manual` stops the frame loop so that tests can call `__mr.tick(dt)`.
- The browser here renders in software, so frame rates measured here mean nothing.
