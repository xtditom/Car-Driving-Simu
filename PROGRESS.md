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

## Next

2. World: buildings, harbour, vegetation, street furniture, signs, lamps, knock-over props, colliders. Autopilot over all roads.
3. Garage, visual and performance upgrades, tuning.
4. Races, AI, traffic, drift, time trial with ghost, speed traps, progression, saves.
5. Menus, settings, touch, map, photo mode, replay, music, performance overlay.
6. Full QA, independent review, fixes.

## Known issues

- The cockpit is plain.
- The countryside is still empty, the city has only streets.

## Notes for the next session

- Dev server for the tools: `npx vite --port 5179 --strictPort`. `?manual` stops the frame loop so that tests can call `__mr.tick(dt)`.
- The browser here renders in software, so frame rates measured here mean nothing.
