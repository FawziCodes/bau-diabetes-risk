// X-ray anatomy figure: rigged human mesh (Mixamo X Bot, idle animation) rendered as a fresnel "scan",
// with a skeleton and organs that follow the rig's bones every frame.
import * as THREE from "three";
import { OrbitControls } from "./OrbitControls.js";
import { GLTFLoader } from "./GLTFLoader.js";

const SKIN = 0x8FD0F2, BONE = 0xE6F2FB;
const LOW = new THREE.Color(0x3DDC97), MID = new THREE.Color(0xF5C451), HIGH = new THREE.Color(0xFF6B6B);
const v = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const UP = new THREE.Vector3(0, 1, 0);

// ---------- materials ----------
function xraySkin({ color = SKIN, base = 0.02, rim = 0.85, power = 2.4 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uColor: { value: new THREE.Color(color) }, uBase: { value: base }, uRim: { value: rim }, uPow: { value: power } });
    shader.fragmentShader = "uniform vec3 uColor; uniform float uBase; uniform float uRim; uniform float uPow;\n" +
      shader.fragmentShader.replace("#include <dithering_fragment>",
        `#include <dithering_fragment>
         float fres = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), uPow);
         gl_FragColor = vec4(uColor, uBase + fres * uRim);`);
  };
  return m;
}
const boneMat = new THREE.MeshStandardMaterial({ color: BONE, roughness: 0.55, transparent: true, opacity: 0.62, emissive: 0x3A6E96, emissiveIntensity: 0.4, depthWrite: false });
function organMat(color, opacity, emissive = 0.3) {
  return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: emissive, roughness: 0.45, transparent: true, opacity, depthWrite: false });
}
function ellipsoid(r, sx, sy, sz, pos, mat, seg = 28) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)), mat);
  m.scale.set(sx, sy, sz); m.position.copy(pos); return m;
}

// ---------- bones drawn between two rig joints, updated every frame ----------
const STICK_GEO = new THREE.CylinderGeometry(1, 0.85, 1, 10);
class Stick {
  constructor(parent, a, b, r, opt = {}) {
    this.a = a; this.b = b; this.off = opt.offset || v(0, 0, 0); this.shrink = opt.shrink ?? 0.06;
    this.mesh = new THREE.Mesh(STICK_GEO, boneMat);
    this.r = r; parent.add(this.mesh);
  }
  update(pa, pb) {
    const A = pa.clone().add(this.off), B = pb.clone().add(this.off);
    const d = new THREE.Vector3().subVectors(B, A), len = d.length();
    const core = Math.max(len * (1 - 2 * this.shrink), 0.001);
    this.mesh.position.copy(A).addScaledVector(d, 0.5);
    this.mesh.quaternion.setFromUnitVectors(UP, d.normalize());
    this.mesh.scale.set(this.r, core, this.r);   // unit cylinder: radius -> x/z, length -> y
  }
}

// ---------- static anatomy built in "torso space" (origin at chest bone, y up, z forward) ----------
function buildRibcage() {
  const g = new THREE.Group();
  for (let i = 0; i < 9; i++) {
    const a = 0.105 + Math.sin((i + 1) / 10 * Math.PI) * 0.035, b = 0.085, y = 0.12 - i * 0.03, gap = 0.42 + i * 0.045;
    const pts = [];
    for (let k = 0; k <= 44; k++) {
      const t = Math.PI / 2 + gap + (k / 44) * (2 * Math.PI - 2 * gap);
      pts.push(v(a * Math.cos(t), y - 0.03 * (1 + Math.sin(t)) / 2, b * Math.sin(t) - 0.005));
    }
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 56, 0.0055, 6), boneMat));
  }
  const sternum = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.15, 4, 8), boneMat);
  sternum.position.set(0, 0.03, 0.082); sternum.scale.z = 0.5; g.add(sternum);
  for (const s of [-1, 1]) {                         // shoulder blades
    const sc = new THREE.Mesh(new THREE.CircleGeometry(0.055, 3), boneMat);
    sc.position.set(0.075 * s, 0.075, -0.088); sc.rotation.set(0, Math.PI + 0.35 * s, Math.PI / 2 + 0.3 * s); sc.scale.set(1, 1.25, 1);
    g.add(sc);
  }
  return g;
}

function buildTorsoOrgans() {
  const g = new THREE.Group();
  const lung = organMat(0x9FD3F0, 0.26, 0.2);
  g.add(ellipsoid(0.072, 0.85, 1.45, 0.82, v(-0.068, 0.04, 0.012), lung), ellipsoid(0.072, 0.8, 1.4, 0.82, v(0.072, 0.04, 0.012), lung));
  const heart = new THREE.Group();
  const hm = organMat(0xFF5A6E, 0.85, 0.6);
  heart.add(ellipsoid(0.04, 1, 1.15, 0.9, v(0, 0, 0), hm), ellipsoid(0.022, 1, 1, 1, v(-0.018, 0.03, -0.005), hm), ellipsoid(0.02, 1, 1, 1, v(0.016, 0.034, -0.008), hm));
  const aorta = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.007, 8, 20, Math.PI), hm);
  aorta.position.set(0.0, 0.05, -0.01); aorta.rotation.y = Math.PI / 2; heart.add(aorta);
  heart.position.set(0.022, 0.015, 0.045); heart.rotation.z = -0.45;
  g.add(heart);
  return { group: g, heart };
}

function buildAbdomen() {      // origin at the Spine1 bone
  const g = new THREE.Group();
  g.add(ellipsoid(0.07, 1.5, 0.6, 0.95, v(-0.05, 0.0, 0.03), organMat(0xC9785A, 0.5)));             // liver
  g.add(ellipsoid(0.048, 1.15, 0.85, 0.8, v(0.065, -0.005, 0.04), organMat(0xF2B8A0, 0.45)));         // stomach
  const kid = organMat(0xB5647A, 0.45);
  g.add(ellipsoid(0.027, 0.8, 1.35, 0.7, v(-0.062, -0.075, -0.045), kid), ellipsoid(0.027, 0.8, 1.35, 0.7, v(0.062, -0.07, -0.045), kid));
  const pancMat = new THREE.MeshStandardMaterial({ color: MID, emissive: MID, emissiveIntensity: 0.8, roughness: 0.4, transparent: true, opacity: 0.95 });
  const pancreas = new THREE.Group();
  const head = ellipsoid(0.022, 1.1, 1, 0.9, v(-0.035, 0, 0), pancMat), bodyP = new THREE.Mesh(new THREE.CapsuleGeometry(0.015, 0.1, 6, 12), pancMat);
  bodyP.rotation.z = Math.PI / 2 - 0.18; bodyP.position.set(0.025, 0.006, 0);
  pancreas.add(head, bodyP); pancreas.position.set(0.0, -0.058, 0.012);
  g.add(pancreas);
  return { group: g, pancreas, pancMat };
}

function buildIntestines() {   // origin at the Spine bone
  const g = new THREE.Group();
  const colon = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.016, 10, 40, Math.PI * 1.6), organMat(0xE7A7B5, 0.3, 0.18));
  colon.rotation.z = -Math.PI * 0.3 - Math.PI / 2 + Math.PI; colon.position.set(0, -0.06, 0.03); colon.scale.set(1.05, 0.9, 0.7); g.add(colon);
  const small = new THREE.Mesh(new THREE.TorusKnotGeometry(0.04, 0.011, 120, 8, 3, 7), organMat(0xF0B9C4, 0.28, 0.15));
  small.position.set(0, -0.07, 0.035); small.scale.set(1.1, 0.85, 0.6); g.add(small);
  return g;
}

function buildPelvis() {       // origin at the Hips bone
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const ilium = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.013, 8, 24, Math.PI * 0.95), boneMat);
    ilium.position.set(0.055 * s, 0.01, -0.005); ilium.rotation.set(-0.3, 0.55 * s, s > 0 ? -0.2 : Math.PI + 0.2); g.add(ilium);
  }
  const sacrum = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 8), boneMat);
  sacrum.position.set(0, -0.015, -0.06); sacrum.rotation.x = Math.PI + 0.3; g.add(sacrum);
  const pubis = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.009, 6, 20, Math.PI), boneMat);
  pubis.position.set(0, -0.055, 0.035); pubis.rotation.x = -Math.PI / 2 - 0.4; pubis.rotation.z = Math.PI; g.add(pubis);
  return g;
}

function buildHead() {         // origin at the Head bone (base of skull)
  const g = new THREE.Group();
  const skullMat = boneMat.clone(); skullMat.opacity = 0.22;
  g.add(ellipsoid(0.083, 0.9, 1.0, 1.08, v(0, 0.095, 0.0), skullMat, 32));
  const jaw = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 6, 20, Math.PI), boneMat);
  jaw.position.set(0, 0.02, 0.035); jaw.rotation.x = Math.PI / 2 + 0.25; jaw.rotation.z = Math.PI; g.add(jaw);
  g.add(ellipsoid(0.072, 0.88, 0.8, 1.02, v(0, 0.11, -0.005),
    new THREE.MeshBasicMaterial({ color: 0xF7B2C1, wireframe: true, transparent: true, opacity: 0.2, depthWrite: false }), 18));   // brain
  for (const s of [-1, 1]) g.add(ellipsoid(0.012, 1, 1, 1, v(0.031 * s, 0.06, 0.088), organMat(0xCFEFFF, 0.6, 0.6), 12));      // eyes
  return g;
}

function buildScanner() {
  const g = new THREE.Group();
  const line = (r, op) => new THREE.Mesh(new THREE.RingGeometry(r, r + 0.006, 96), new THREE.MeshBasicMaterial({ color: SKIN, transparent: true, opacity: op, side: THREE.DoubleSide, depthWrite: false }));
  for (const [r, op] of [[0.4, 0.5], [0.48, 0.22]]) { const m = line(r, op); m.rotation.x = -Math.PI / 2; g.add(m); }
  const ticks = new THREE.Group();
  const tickMat = new THREE.MeshBasicMaterial({ color: SKIN, transparent: true, opacity: 0.45 });
  for (let i = 0; i < 72; i++) {
    const t = new THREE.Mesh(new THREE.PlaneGeometry(0.004, i % 6 === 0 ? 0.05 : 0.025), tickMat);
    const a = (i / 72) * Math.PI * 2;
    t.position.set(Math.cos(a) * 0.44, 0.001, Math.sin(a) * 0.44); t.rotation.set(-Math.PI / 2, 0, -a + Math.PI / 2);
    ticks.add(t);
  }
  g.add(ticks);
  const slice = new THREE.Mesh(new THREE.CircleGeometry(0.5, 64), new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(SKIN) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 uColor; varying vec2 vUv; void main(){ float d = distance(vUv, vec2(0.5)) * 2.0; gl_FragColor = vec4(uColor, smoothstep(1.0, 0.2, d) * 0.14); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  }));
  slice.rotation.x = -Math.PI / 2;
  const ring = line(0.36, 0.5); ring.rotation.x = -Math.PI / 2;
  const sliceGroup = new THREE.Group(); sliceGroup.add(slice, ring); g.add(sliceGroup);
  return { group: g, ticks, sliceGroup };
}

// ---------- main ----------
export function initBody(stage, { callout, calloutText, readout, modelUrl } = {}) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
  catch (e) { stage.querySelector(".scan-fallback")?.removeAttribute("hidden"); return { setRisk() {} }; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  stage.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 0.92, 3.65);
  scene.add(new THREE.AmbientLight(0xbfdcf0, 0.9));
  const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(2, 3, 4); scene.add(key);

  const scanner = buildScanner(); scene.add(scanner.group);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.85, 0); controls.enableZoom = false; controls.enablePan = false; controls.enableDamping = true;
  controls.minPolarAngle = Math.PI * 0.32; controls.maxPolarAngle = Math.PI * 0.6;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  controls.autoRotate = !reduced; controls.autoRotateSpeed = 1.5; controls.update();

  function resize() { const { clientWidth: w, clientHeight: h } = stage; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  new ResizeObserver(resize).observe(stage); resize();

  let target = MID.clone(), rig = null;
  const clock = new THREE.Clock(), tmp = new THREE.Vector3();

  new GLTFLoader().load(modelUrl, (gltf) => {
    const model = gltf.scene;
    const surface = xraySkin(), joints = xraySkin({ base: 0.0, rim: 0.4 });
    const wire = new THREE.MeshBasicMaterial({ color: SKIN, wireframe: true, transparent: true, opacity: 0.035, depthWrite: false, blending: THREE.AdditiveBlending });
    const wires = [];
    model.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      o.material = o.name.includes("Joints") ? joints : surface; o.frustumCulled = false; o.renderOrder = 2;
      if (!o.name.includes("Joints")) { const w = new THREE.SkinnedMesh(o.geometry, wire); w.bind(o.skeleton, o.bindMatrix); w.frustumCulled = false; wires.push([o.parent, w]); }
    });
    for (const [p, w] of wires) p.add(w);
    scene.add(model);

    const mixer = new THREE.AnimationMixer(model);
    if (gltf.animations[0]) mixer.clipAction(gltf.animations[0]).play();
    const bone = (n) => model.getObjectByName("mixamorig" + n);

    // anatomy groups that follow a bone (position + rotation, without the rig's 0.01 scale)
    const anatomy = new THREE.Group(); scene.add(anatomy);
    const follow = (boneName, obj) => { const g = new THREE.Group(); g.add(obj); anatomy.add(g); return { g, b: bone(boneName) }; };
    const torso = buildTorsoOrgans(), abdomen = buildAbdomen();
    const followers = [follow("Spine2", buildRibcage()), follow("Spine2", torso.group), follow("Spine1", abdomen.group),
      follow("Spine", buildIntestines()), follow("Hips", buildPelvis()), follow("Head", buildHead())];

    // skeleton sticks between joints
    const pairs = [];
    const add = (a, b, r, opt) => pairs.push([bone(a), bone(b), new Stick(anatomy, null, null, r, opt)]);
    for (const S of ["Left", "Right"]) {
      add(S + "Shoulder", S + "Arm", 0.007, { shrink: 0, offset: v(0, 0.005, 0.03) });             // clavicle
      add(S + "Arm", S + "ForeArm", 0.012);                                                         // humerus
      add(S + "ForeArm", S + "Hand", 0.007, { offset: v(0, 0, 0.009) });                            // radius
      add(S + "ForeArm", S + "Hand", 0.006, { offset: v(0, 0, -0.009) });                           // ulna
      add(S + "UpLeg", S + "Leg", 0.017);                                                           // femur
      add(S + "Leg", S + "Foot", 0.013, { offset: v(0, 0, 0.006) });                                // tibia
      add(S + "Leg", S + "Foot", 0.006, { offset: v(0, 0, -0.014) });                               // fibula
      add(S + "Foot", S + "ToeBase", 0.009, { shrink: 0 });                                         // foot
      for (const f of ["Thumb", "Index", "Middle", "Ring", "Pinky"])
        for (let k = 1; k < 4; k++) if (bone(`${S}Hand${f}${k}`) && bone(`${S}Hand${f}${k + 1}`)) add(`${S}Hand${f}${k}`, `${S}Hand${f}${k + 1}`, 0.0032, { shrink: 0.1 });
      for (const f of ["Index", "Middle", "Ring", "Pinky"]) if (bone(`${S}Hand${f}1`)) add(S + "Hand", `${S}Hand${f}1`, 0.0035, { shrink: 0.05 }); // metacarpals
    }
    // vertebrae along the spine chain, behind the body's centre line
    const chain = ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head"].map(bone);
    const vertebrae = [];
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.016, 10), boneMat); anatomy.add(m); vertebrae.push(m);
      const proc = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.008, 0.022), boneMat); proc.position.z = -0.016; m.add(proc);
    }

    const P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3();
    rig = {
      mixer, wires, followers, pairs, vertebrae, chain, heart: torso.heart, pancreas: abdomen.pancreas, pancMat: abdomen.pancMat,
      update(dt) {
        mixer.update(dt); model.updateMatrixWorld(true);
        for (const f of followers) { f.b.matrixWorld.decompose(P, Q, S); f.g.position.copy(P); f.g.quaternion.copy(Q); }
        for (const [a, b, s] of pairs) s.update(a.getWorldPosition(new THREE.Vector3()), b.getWorldPosition(new THREE.Vector3()));
        const pts = chain.map((b) => b.getWorldPosition(new THREE.Vector3()));
        const curve = new THREE.CatmullRomCurve3(pts);
        vertebrae.forEach((m, i) => {
          const t = 0.02 + (i / (vertebrae.length - 1)) * 0.86, p = curve.getPointAt(t), tan = curve.getTangentAt(t);
          const depth = -0.045 - Math.sin(t * Math.PI) * 0.025;                 // lumbar/thoracic curve, toward the back
          m.position.set(p.x, p.y, p.z + depth); m.quaternion.setFromUnitVectors(UP, tan);
          const sc = 1.15 - t * 0.5; m.scale.set(sc, 1, sc);
        });
      },
    };
  }, undefined, () => stage.querySelector(".scan-fallback")?.removeAttribute("hidden"));

  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    if (rig) {
      rig.update(reduced ? 0 : dt);
      const beat = Math.pow(Math.max(0, Math.sin(t * 7.5)), 12) + 0.5 * Math.pow(Math.max(0, Math.sin(t * 7.5 - 0.9)), 12);
      rig.heart.scale.setScalar(1 + beat * 0.12);
      rig.pancMat.color.lerp(target, 0.06); rig.pancMat.emissive.copy(rig.pancMat.color);
      rig.pancMat.emissiveIntensity = 0.6 + Math.sin(t * 2.4) * 0.25;
      if (callout) {
        rig.pancreas.getWorldPosition(tmp).project(camera);
        callout.style.transform = `translate(${(tmp.x * 0.5 + 0.5) * stage.clientWidth}px, ${(-tmp.y * 0.5 + 0.5) * stage.clientHeight}px)`;
        callout.style.setProperty("--c", "#" + rig.pancMat.color.getHexString());
        callout.classList.add("on");
      }
    }
    if (!reduced) {
      const y = 0.92 + Math.sin(t * 0.6) * 0.86;
      scanner.sliceGroup.position.y = y; scanner.ticks.rotation.y = t * 0.15;
      if (readout) readout.textContent = `Y ${y.toFixed(2)} m`;
    }
    controls.update(dt); renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  frame();

  return {
    setRisk(p) {
      target = p < 0.5 ? LOW.clone().lerp(MID, p / 0.5) : MID.clone().lerp(HIGH, (p - 0.5) / 0.5);
      if (calloutText) calloutText.textContent = `model risk ${Math.round(p * 100)}%`;
    },
  };
}
