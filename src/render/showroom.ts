import * as THREE from 'three';
import { CarVisual } from '../carmodel/car';
import { M, Soup, type Mat, type V3 } from '../carmodel/soup';
import { wheelSets, buildWheels, wheelKey } from '../carmodel/model';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../core/math';
import type { Styling } from '../data/setup';
import type { Quality } from '../data/quality';
import { hook, inject } from './globals';
import { MirrorFloor } from './mirrorfloor';
import type { Stage } from './stage';

export type Focus = 'all' | 'front' | 'rear' | 'side' | 'wheel' | 'hood' | 'low' | 'window';

const W = 9, D = 8.4, H = 4.6;
const tube: Mat = { ...M.drl, c: [1, 0.96, 0.88] }, wall: Mat = { c: [0.62, 0.61, 0.56], metal: 0, rough: 0.7, rim: 1 }, steelRed: Mat = { c: [0.42, 0.03, 0.02], metal: 0.1, rough: 0.4 }, teal: Mat = { c: [0.012, 0.085, 0.08], metal: 0.1, rough: 0.42 };
const yellow: Mat = { c: [0.75, 0.42, 0.005], metal: 0.1, rough: 0.45 }, wood: Mat = { c: [0.28, 0.16, 0.075], metal: 0, rough: 0.7 }, door: Mat = { c: [0.4, 0.42, 0.42], metal: 0.55, rough: 0.5, rim: 2 }, conc: Mat = { c: [0.4, 0.39, 0.37], metal: 0, rough: 0.85, rim: 3 };

/** The county depot after hours: painted brick, strip lights, a polished floor and one car. */
export class Showroom {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
  car: CarVisual | null = null;
  /** Share of the screen the interface covers on the right and at the bottom, so the car can sit in what is left. */
  inset = { right: 0, bottom: 0 };
  private key = new THREE.DirectionalLight(0xfff4e2, 1.5);
  private floor: MirrorFloor;
  private env: THREE.WebGLRenderTarget;
  private yaw = 2.5; private pitch = 0.16; private dist = 7;
  private want = { yaw: 2.5, pitch: 0.16, dist: 6.4, t: new THREE.Vector3(0, 0.55, 0) };
  private target = new THREE.Vector3(0, 0.55, 0);
  private idle = 0;
  private focusName: Focus = 'all';
  private wheelYaw = 0;

  constructor(private stage: Stage, q: Quality, sign: THREE.Texture) {
    const s = new Soup(), lamp = new Soup();
    // Shell of the room. Faces look inward, so a camera outside a wall sees through it.
    const face = (a: V3, b: V3, c: V3, d: V3, m: Mat) => s.quad(a, b, c, d, m);
    face([-W, 0, -D], [W, 0, -D], [W, H, -D], [-W, H, -D], wall); face([W, 0, D], [-W, 0, D], [-W, H, D], [W, H, D], wall);
    face([-W, 0, D], [-W, 0, -D], [-W, H, -D], [-W, H, D], wall); face([W, 0, -D], [W, 0, D], [W, H, D], [W, H, -D], wall);
    face([-W, H, -D], [W, H, -D], [W, H, D], [-W, H, D], { ...conc, c: [0.13, 0.135, 0.135] });
    // Roof beams and pillars.
    for (let i = -2; i <= 2; i++) s.box([0, H - 0.14, i * 3.4], [W, 0.13, 0.07], { ...teal, rough: 0.6 }, 0.01);
    for (const x of [-W + 0.12, W - 0.12]) for (let i = -2; i <= 2; i++) s.box([x, H / 2, i * 3.4], [0.12, H / 2, 0.14], { ...teal, rough: 0.6 }, 0.015);
    // Strip lights in three rows with white reflectors.
    for (const x of [-3.6, 0, 3.6]) for (const z of [-4.8, 0, 4.8]) {
      s.box([x, H - 0.42, z], [0.19, 0.03, 1.55], { c: [0.7, 0.7, 0.68], metal: 0, rough: 0.5 }, 0.015);
      for (const k of [-0.09, 0.09]) lamp.tube([[x + k, H - 0.475, z - 1.45], [x + k, H - 0.475, z + 1.45]], 0.022, tube, 8);
      for (const k of [-1.1, 1.1]) s.tube([[x, H - 0.4, z + k], [x, H - 0.05, z + k]], 0.006, M.black, 5);
    }
    // Roller door behind the nose with daylight strips.
    s.box([0, 1.75, -D + 0.05], [2.9, 1.75, 0.03], door); for (const x of [-2.98, 2.98]) s.box([x, 1.8, -D + 0.1], [0.09, 1.8, 0.1], yellow, 0.01); s.box([0, 3.68, -D + 0.2], [3.05, 0.2, 0.22], teal, 0.03);
    for (let i = -3; i <= 3; i++) lamp.quad([i * 0.78 - 0.3, 2.16, -D + 0.09], [i * 0.78 + 0.3, 2.16, -D + 0.09], [i * 0.78 + 0.3, 2.44, -D + 0.09], [i * 0.78 - 0.3, 2.44, -D + 0.09], { ...M.drl, c: [0.42, 0.52, 0.6] });
    this.props(s);
    const mat = roomMaterial(), room = new THREE.Mesh(s.geometry(30), mat), lamps = new THREE.Mesh(lamp.geometry(40), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8.6, 7.9), toneMapped: false }));
    room.receiveShadow = true;
    this.scene.add(room, lamps);
    // Lettering over the bench.
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), new THREE.MeshStandardMaterial({ map: sign, roughness: 0.6, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }));
    plate.position.set(-7.1, 2.15, D - 0.02); plate.scale.setScalar(0.8); plate.rotation.y = Math.PI; this.scene.add(plate);
    // A stack of spare wheels in one corner.
    const spare = wheelSets.take(wheelKey('tern', 0.6, 9, 0, false), () => buildWheels('tern', 0.6, 9, 0, false)), spareMat = roomMaterial();
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(spare.front, spareMat); m.rotation.z = Math.PI / 2; m.position.set(-W + 0.85, 0.12 + i * 0.235, -D + 0.9); this.scene.add(m); }
    const lean = new THREE.Mesh(spare.rear, spareMat); lean.rotation.set(0.0, -Math.PI / 2 + 0.25, -0.16); lean.position.set(-W + 1.75, 0.32, -D + 0.5); this.scene.add(lean);

    this.key.castShadow = true; this.key.position.set(1.2, 7, 0.8);
    const c = (this.key.shadow.camera = new THREE.OrthographicCamera(-3.6, 3.6, 3.6, -3.6, 1, 12)); c.updateProjectionMatrix();
    this.key.shadow.mapSize.set(q.shadowSizes[0]!, q.shadowSizes[0]!); this.key.shadow.radius = 5; this.key.shadow.bias = -0.0004; this.key.shadow.normalBias = 0.01; this.key.shadow.autoUpdate = false;
    this.scene.add(this.key, this.key.target);

    // The room lights the car through its own reflection.
    const pm = new THREE.PMREMGenerator(stage.renderer);
    const hemi = new THREE.HemisphereLight(0xfff6e8, 0x55524c, 1.6); this.scene.add(hemi);
    this.floor = new MirrorFloor(q);
    this.scene.add(this.floor.mesh);
    this.floor.mesh.visible = true;
    this.env = pm.fromScene(this.scene, 0, 0.1, 40, { size: 512, position: new THREE.Vector3(0, 0.9, 0) });
    pm.dispose(); hemi.removeFromParent(); hemi.dispose();
    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = 1.15;
  }

  private props(s: Soup) {
    // Bench with drawers and a tool board along the back wall.
    const z = D - 0.42;
    s.box([-3.2, 0.9, z], [2.1, 0.035, 0.38], wood, 0.01);
    for (const x of [-5.1, -3.2, -1.3]) s.box([x, 0.43, z], [0.03, 0.43, 0.34], teal);
    for (let i = 0; i < 4; i++) { s.box([-4.2, 0.2 + i * 0.19, z - 0.33], [0.82, 0.085, 0.02], steelRed, 0.012); s.box([-4.2, 0.25 + i * 0.19, z - 0.36], [0.5, 0.008, 0.012], M.steel); }
    s.box([-3.2, 1.75, D - 0.03], [2.1, 0.55, 0.02], { c: [0.3, 0.24, 0.17], metal: 0, rough: 0.8 });
    for (let i = 0; i < 12; i++) { const x = -5 + i * 0.33, l = 0.16 + ((i * 37) % 5) * 0.035; s.box([x, 1.95 - l * 0.4, D - 0.065], [0.016, l, 0.01], M.steel, 0.004); if (i % 3 === 0) s.box([x, 1.98, D - 0.07], [0.05, 0.035, 0.014], M.steel, 0.006); else s.box([x, 1.95 - l * 1.2, D - 0.067], [0.022, 0.07, 0.016], i % 2 ? steelRed : yellow, 0.008); }
    s.box([-2.4, 1.01, z + 0.05], [0.16, 0.09, 0.1], M.steel, 0.02); s.box([-2.4, 1.13, z + 0.05], [0.05, 0.035, 0.16], M.steel, 0.01);
    // Rolling chest.
    s.box([2.2, 0.56, z + 0.05], [0.46, 0.42, 0.26], steelRed, 0.02); s.box([2.2, 1.0, z + 0.05], [0.47, 0.02, 0.27], M.black, 0.008); for (let i = 0; i < 5; i++) { s.box([2.2, 0.24 + i * 0.16, z - 0.215], [0.42, 0.066, 0.008], steelRed, 0.006); s.box([2.2, 0.28 + i * 0.16, z - 0.228], [0.36, 0.008, 0.01], M.chrome); }
    for (const x of [1.85, 2.55]) for (const q of [-0.18, 0.2]) s.lathe([x - 0.02, 0.07, z + 0.05 + q], [[0, 0.068], [0.04, 0.068], [0.04, 0]], M.rubber, 14);
    // Shelves with tins and boxes.
    for (const y of [0.5, 1.15, 1.8]) s.box([5.4, y, z + 0.08], [1.4, 0.02, 0.26], M.steel); for (const x of [4.02, 6.78]) for (const q of [-0.22, 0.24]) s.box([x, 1.05, z + 0.08 + q], [0.02, 1.05, 0.02], M.steel);
    const tins = [steelRed, teal, yellow, { c: [0.55, 0.55, 0.5], metal: 0, rough: 0.5 } as Mat, { c: [0.03, 0.09, 0.2], metal: 0, rough: 0.5 } as Mat];
    for (const [j, y] of [0.52, 1.17, 1.82].entries()) for (let i = 0; i < 8; i++) { const x = 4.25 + i * 0.33, m = tins[(i * 7 + j * 3) % 5]!, h = 0.1 + ((i * 5 + j * 11) % 4) * 0.035; if ((i + j) % 3 === 0) s.box([x, y + h, z + 0.08], [0.13, h, 0.15], { ...wood, c: [0.34, 0.24, 0.14] }, 0.004); else { const n = 14, ring = (yy: number, r: number): V3[] => Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2; return [x + Math.cos(a) * r, yy, z + 0.06 + Math.sin(a) * r]; }); s.grid([ring(y, 0.095), ring(y + h * 1.7, 0.095), ring(y + h * 1.7 + 0.01, 0.085), ring(y + h * 1.7 + 0.01, 0.001)], m, true, true); } }
    // Two-post lift at the far side, extinguisher, cones and a compressor.
    for (const zz of [-1.5, 1.5]) { s.box([-W + 0.75, 1.7, zz], [0.14, 1.7, 0.1], yellow, 0.02); s.box([-W + 0.75, 0.012, zz], [0.3, 0.012, 0.28], M.steel); s.box([-W + 1.2, 0.22, zz * 0.72], [0.42, 0.045, 0.06], yellow, 0.012); }
    s.box([-W + 0.75, 3.42, 0], [0.12, 0.08, 1.6], yellow, 0.02);
    s.tube([[W - 0.35, 0.95, -3.0], [W - 0.35, 1.4, -3.0]], 0.085, steelRed, 16); s.tube([[W - 0.35, 1.4, -3.0], [W - 0.35, 1.5, -3.0]], 0.03, M.black, 10);
    s.tube([[W - 0.9, 0.42, 2.0], [W - 0.9, 0.42, 3.3]], 0.26, teal, 22); s.box([W - 0.9, 0.78, 2.5], [0.16, 0.12, 0.2], M.black, 0.02); for (const q of [2.25, 3.05]) s.box([W - 0.9, 0.09, q], [0.2, 0.09, 0.04], M.black);
    for (const [x, zz] of [[W - 1.0, -5.6], [W - 1.35, -6.4], [W - 0.7, -6.6]] as const) { s.box([x, 0.02, zz], [0.19, 0.02, 0.19], { c: [0.7, 0.12, 0.01], metal: 0, rough: 0.6 }, 0.01); const n = 18, ring = (y: number, r: number): V3[] => Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2; return [x + Math.cos(a) * r, y, zz + Math.sin(a) * r]; }); s.grid([ring(0.04, 0.15), ring(0.28, 0.095), ring(0.3, 0.09), ring(0.46, 0.055), ring(0.7, 0.02), ring(0.7, 0.001)], (_i, j) => (j === 1 || j === 2 ? { c: [0.75, 0.75, 0.72], metal: 0, rough: 0.5 } : { c: [0.7, 0.12, 0.01], metal: 0, rough: 0.6 }), true, true); }
  }

  /** Shows a car, or restyles the one that is there. */
  show(id: string, style: Styling) {
    if (this.car?.def.id !== id) { this.car?.dispose(); this.car = new CarVisual(id, 1, style, true); this.scene.add(this.car.node); this.car.mats.lamps.set([0, 0.6, 1.6, 0.4, 0, 0, 0, 0, 1.2]); } else this.car.setStyle(style);
    this.car.pose(style, this.wheelYaw); this.car.setGlow(0.16);
    this.key.shadow.needsUpdate = true;
    this.focus(this.focusName, false);
  }

  /** Moves the camera to the part being worked on. */
  focus(f: Focus, turn = true) {
    const w = this.want, g = this.car?.geo, p = this.car?.def.physics, size = p ? p.length / 4.5 : 1, mid = g ? -(g.nose + g.tail) / 2 : 0, h = p?.height ?? 1.3;
    this.focusName = f;
    const set = (yaw: number, pitch: number, dist: number, x: number, y: number, z: number) => { if (turn) { w.yaw = this.yaw + wrapAngle(yaw - this.yaw); w.pitch = pitch; } w.dist = dist * size; w.t.set(x, y, z); };
    // Yaw 0 looks at the tail; pi looks at the nose.
    if (f === 'all') set(2.5, 0.15, 7.1, 0, h * 0.4, mid);
    else if (f === 'front') set(2.72, 0.12, 4.6, 0, h * 0.36, mid - 1.0);
    else if (f === 'rear') set(0.55, 0.2, 4.9, 0, h * 0.45, mid + 1.0);
    else if (f === 'side') set(1.62, 0.09, 7.0, 0, h * 0.4, mid);
    else if (f === 'wheel') set(1.98, 0.09, 2.7, (g?.wheelX[0] ?? 0.8), 0.36, p ? -p.wheelbase / 2 : -1.3);
    else if (f === 'hood') set(2.75, 0.52, 4.2, 0, h * 0.5, mid - 1.0);
    else if (f === 'window') set(2.15, 0.2, 4.6, 0, h * 0.66, mid);
    else set(2.3, 0.045, 6.2, 0, 0.36, mid);
    this.wheelYaw = f === 'wheel' ? 0.42 : 0; this.idle = turn ? 0 : this.idle;
  }

  update(dt: number, drag: { x: number; y: number; wheel: number }, stick: { x: number; y: number }) {
    const w = this.want, k = 1 - Math.exp(-dt * 5);
    if (drag.x || drag.y || drag.wheel || stick.x || stick.y) this.idle = 0;
    w.yaw -= drag.x * 0.006 + stick.x * dt * 2.2; w.pitch = clamp(w.pitch + drag.y * 0.004 + stick.y * dt * 1.2, 0.015, 1.15);
    w.dist = clamp(w.dist * Math.exp(drag.wheel * 0.0011), 2.3, 7.6);
    drag.x = drag.y = drag.wheel = 0;
    this.idle += dt;
    if (this.focusName === 'all' && this.idle > 5) w.yaw += dt * 0.09 * smoothstep(5, 9, this.idle);
    this.yaw = lerp(this.yaw, w.yaw, k); this.pitch = lerp(this.pitch, w.pitch, k); this.dist = lerp(this.dist, w.dist, k); this.target.lerp(w.t, k);
    const c = this.camera, v = this.stage.canvas, cw = v.clientWidth || 1, ch = v.clientHeight || 1, portrait = clamp(1.5 / ((cw * (1 - this.inset.right)) / (ch * (1 - this.inset.bottom))), 1, 1.9), d = Math.min(8.6, this.dist * portrait), cp = Math.cos(this.pitch);
    c.position.set(clamp(this.target.x + Math.sin(this.yaw) * cp * d, -W + 0.3, W - 0.3), Math.max(0.12, this.target.y + Math.sin(this.pitch) * d), clamp(this.target.z + Math.cos(this.yaw) * cp * d, -D + 0.3, D - 0.3));
    c.lookAt(this.target);
    c.aspect = cw / ch;
    // Slide the picture out from under the panels.
    c.setViewOffset(cw, ch, (cw * this.inset.right) / 2, (ch * this.inset.bottom) / 2, cw, ch);
    c.updateProjectionMatrix();
    const car = this.car;
    if (car) { this.steer = damp(this.steer, this.wheelYaw, 6, dt); if (Math.abs(this.steer - this.steered) > 0.002) { this.steered = this.steer; car.pose(car.style, this.steer); this.key.shadow.needsUpdate = true; } }
    c.updateMatrixWorld();
    this.floor.render(this.stage.renderer, this.scene, c);
    this.stage.present(dt, this.scene, c, 1.22);
  }
  private steer = 0;
  private steered = 0;

  dispose() { this.car?.dispose(); this.car = null; }
}

/** One material for everything in the room but the floor; brick, ribs and dust come from the position. */
function roomMaterial() {
  return hook(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1 }), 'room', (s) => {
    inject(s, 'vertexShader', '#include <common>', 'attribute vec3 tint; attribute vec4 aux; varying vec3 vTint, vP, vN; varying vec4 vPart;');
    inject(s, 'vertexShader', '#include <begin_vertex>', 'vTint = tint; vPart = aux; vP = ( modelMatrix * vec4( position, 1.0 ) ).xyz; vN = mat3( modelMatrix ) * normal;');
    inject(s, 'fragmentShader', '#include <common>', `varying vec3 vTint, vP, vN; varying vec4 vPart; float gR = 0.0; float gH = 0.0;
      float rh( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
      float rn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( rh( i ), rh( i + vec2( 1, 0 ) ), f.x ), mix( rh( i + vec2( 0, 1 ) ), rh( i + 1.0 ), f.x ), f.y ); }`);
    inject(s, 'fragmentShader', '#include <map_fragment>', `diffuseColor.rgb = vTint;
      vec3 an = abs( vN ); vec2 wp = an.y > max( an.x, an.z ) ? vP.xz : an.x > an.z ? vP.zy : vP.xy;
      int tg = int( vPart.w + 0.5 ); float grain = rn( wp * 9.0 ) * 0.5 + rn( wp * 31.0 ) * 0.3 + rn( wp * 2.1 ) * 0.4;
      if ( tg == 1 ) {
        // Painted brick: teal to shoulder height, a white line, then cream.
        vec2 b = wp / vec2( 0.225, 0.075 ); b.x += 0.5 * mod( floor( b.y ), 2.0 ); vec2 e = abs( fract( b ) - 0.5 ); vec2 fw = fwidth( b );
        float mort = 1.0 - ( 1.0 - smoothstep( 0.45 - fw.x, 0.48 + fw.x, e.x ) ) * ( 1.0 - smoothstep( 0.4 - fw.y, 0.46 + fw.y, e.y ) );
        float y = vP.y, w = fwidth( y );
        vec3 c = mix( vec3( 0.012, 0.085, 0.08 ), vec3( 0.7, 0.68, 0.6 ), smoothstep( 1.34 - w, 1.34 + w, y ) ); c = mix( c, vec3( 0.52, 0.5, 0.44 ), smoothstep( 1.44 - w, 1.44 + w, y ) );
        diffuseColor.rgb = c * ( 0.86 + 0.22 * rh( floor( b ) ) ) * ( 1.0 - 0.3 * mort ) * ( 0.8 + 0.3 * grain ) * mix( 0.62, 1.0, smoothstep( 0.0, 0.35, y + grain * 0.1 ) );
        gH = - mort * 0.0022 + grain * 0.0006; gR = 0.1 * mort;
      } else if ( tg == 2 ) { float r = fract( vP.y / 0.095 ); gH = smoothstep( 0.0, 0.25, r ) * smoothstep( 1.0, 0.75, r ) * 0.012; diffuseColor.rgb *= ( 0.75 + 0.25 * smoothstep( 0.0, 0.2, r ) ) * ( 0.8 + 0.25 * grain ); }
      else diffuseColor.rgb *= 0.86 + 0.2 * grain;`, 'replace');
    inject(s, 'fragmentShader', '#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( vPart.y + gR, 0.04, 1.0 );', 'replace');
    inject(s, 'fragmentShader', '#include <metalnessmap_fragment>', 'float metalnessFactor = vPart.x;', 'replace');
    inject(s, 'fragmentShader', '#include <normal_fragment_maps>', '{ vec3 dpx = dFdx( - vViewPosition ), dpy = dFdy( - vViewPosition ); vec3 r1 = cross( dpy, normal ), r2 = cross( normal, dpx ); float det = dot( dpx, r1 ); vec3 g = sign( det ) * ( dFdx( gH ) * r1 + dFdy( gH ) * r2 ); normal = normalize( abs( det ) * normal - g * step( length( dpx ), 0.03 ) ); }');
  });
}

/** White lettering on nothing, painted on the brick. */
export function wallSign(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f3f1e7'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = "italic 700 300px 'Barlow Condensed', 'Arial Narrow', sans-serif"; g.fillText('Merrow Run', 1024, 190);
  g.font = "600 84px 'Overpass Variable', sans-serif"; g.fillStyle = '#f7b500'; g.fillText('County depot, bay 4', 1024, 420);
  // Worn paint.
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 5200; i++) { const x = (Math.sin(i * 12.9898) * 43758.5453) % 1, y = (Math.sin(i * 78.233) * 12543.123) % 1; g.globalAlpha = 0.5; g.fillRect(Math.abs(x) * 2048, Math.abs(y) * 512, 1 + (i % 5), 1 + (i % 3)); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
