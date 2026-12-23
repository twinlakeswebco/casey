// 3D marching drummer. The still image stays in place until the model is ready,
// and remains if the browser can't run it.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const STEPS_PER_MIN = 120; // 120 is the clip's own tempo

const stage = document.querySelector('.drummer-stage');
const button = document.querySelector('.drummer-toggle');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

async function start() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping; // keeps brand colors close
  renderer.shadowMap.enabled = true;

  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;

  const sun = new THREE.DirectionalLight('#FFF6EA', 2);
  sun.position.set(-2.2, 4, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = 0.01;
  Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 2, bottom: -2 });
  scene.add(sun);

  const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 64), new THREE.ShadowMaterial({ opacity: 0.25 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 30);
  camera.position.set(-1.2, 1.4, 4.4);

  const canvas = renderer.domElement;
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0.95, 0);
  controls.enableDamping = true;
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.minPolarAngle = controls.maxPolarAngle = controls.getPolarAngle(); // spin only
  canvas.style.touchAction = 'pan-y'; // a vertical swipe still scrolls the page

  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(new URL('../models/drummer.glb', import.meta.url).href);
  gltf.scene.traverse((o) => {
    if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; }
  });
  scene.add(gltf.scene);

  const mixer = new THREE.AnimationMixer(gltf.scene);
  mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, 'MarkTime')).play();
  mixer.timeScale = STEPS_PER_MIN / 120;
  mixer.update(0);

  let playing = !reduced;
  let last = performance.now();
  function frame(now) {
    if (playing) mixer.update(Math.min((now - last) / 1000, 0.1)); // no jump after a tab switch
    last = now;
    controls.update();
    renderer.render(scene, camera);
  }

  new ResizeObserver(() => {
    renderer.setSize(stage.clientWidth, stage.clientHeight, false);
    camera.aspect = stage.clientWidth / stage.clientHeight;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }).observe(stage);

  const label = () => { button.textContent = playing ? 'Pause' : 'Play'; };
  button.addEventListener('click', () => { playing = !playing; label(); });
  label();

  await renderer.compileAsync(scene, camera);
  canvas.setAttribute('aria-hidden', 'true');
  stage.append(canvas);
  stage.classList.add('is-ready');
  button.hidden = false;

  // Only draw while it is on screen
  new IntersectionObserver(([entry]) => {
    renderer.setAnimationLoop(entry.isIntersecting ? frame : null);
  }).observe(stage);
}

start().catch((error) => console.warn('3D drummer unavailable, showing the still image.', error));
