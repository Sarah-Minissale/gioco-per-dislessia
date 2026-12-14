import * as THREE from "/vendor/three.module.min.js";

const $ = (selector) => document.querySelector(selector);
const ui = {
  canvas: $("#world"),
  questTitle: $("#quest-title"),
  questObjective: $("#quest-objective"),
  questProgress: $("#quest-progress"),
  zoneLabel: $("#zone-label"),
  toast: $("#toast"),
  audioBtn: $("#audio-btn"),
  inventoryBtn: $("#inventory-btn"),
  inventoryCount: $("#inventory-count"),
  settingsBtn: $("#settings-btn"),
  interactBtn: $("#interact-btn"),
  interactLabel: $("#interact-label"),
  joystick: $("#joystick"),
  joystickThumb: $("#joystick-thumb"),
  dialogue: $("#dialogue"),
  speakerAvatar: $("#speaker-avatar"),
  speakerName: $("#speaker-name"),
  dialogueText: $("#dialogue-text"),
  repeatDialogue: $("#repeat-dialogue"),
  continueDialogue: $("#continue-dialogue"),
  puzzlePanel: $("#puzzle-panel"),
  puzzleTitle: $("#puzzle-title"),
  puzzleContext: $("#puzzle-context"),
  puzzleVisual: $("#puzzle-visual"),
  puzzleOptions: $("#puzzle-options"),
  puzzleFeedback: $("#puzzle-feedback"),
  puzzleHint: $("#puzzle-hint"),
  puzzleListen: $("#puzzle-listen"),
  inventoryPanel: $("#inventory-panel"),
  inventoryGrid: $("#inventory-grid"),
  settingsPanel: $("#settings-panel"),
  onboarding: $("#onboarding"),
  ageStep: $("#onboarding-step-age"),
  difficultyStep: $("#onboarding-step-difficulty"),
  voiceSpeed: $("#voice-speed"),
  voiceSpeedValue: $("#voice-speed-value"),
  voiceVolume: $("#voice-volume"),
  voiceVolumeValue: $("#voice-volume-value"),
  musicVolume: $("#music-volume"),
  musicVolumeValue: $("#music-volume-value"),
  effectsVolume: $("#effects-volume"),
  effectsVolumeValue: $("#effects-volume-value"),
};

const SAVE_KEY = "lumera-save-v2";
const defaultState = {
  started: false,
  age: "6-7",
  difficulty: "adventurer",
  questStage: 0,
  inventory: { alga: 0, conchiglia: 0, conchiglie: 0, essenza: 0, miscela: 0 },
  collected: [],
  sideCrabStarted: false,
  sideCrabDone: false,
  sideSeahorseDone: false,
  gateOpen: false,
  solved: {},
  position: { x: -7.2, z: 1.8 },
  settings: { voiceSpeed: 1, voiceVolume: .8, musicVolume: .25, effectsVolume: .45, audioEnabled: true },
};

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
    if (!saved) return structuredClone(defaultState);
    return {
      ...structuredClone(defaultState),
      ...saved,
      inventory: { ...defaultState.inventory, ...saved.inventory },
      settings: { ...defaultState.settings, ...saved.settings },
      position: { ...defaultState.position, ...saved.position },
    };
  } catch (_) {
    return structuredClone(defaultState);
  }
}

let state = loadState();
let currentInteraction = null;
let currentDialogue = null;
let currentPuzzle = null;
let toastTimer = 0;
let zoneTimer = 0;
let currentZone = "community";
let gameReady = false;
let lastFrame = performance.now();

function saveState() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (_) { /* local save is optional */ }
}

function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
function distance2D(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }

// ---------- Audio accessibile ----------
let audioContext = null;
let masterGain = null;
let musicGain = null;
let effectsGain = null;
let ambienceTimer = null;
let ambienceStep = 0;
let narrationAudio = null;
let narrationRequestId = 0;
const narrationCache = new Map();

function ensureAudio() {
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;
  if (!audioContext) {
    audioContext = new AudioCtor();
    masterGain = audioContext.createGain();
    musicGain = audioContext.createGain();
    effectsGain = audioContext.createGain();
    musicGain.connect(masterGain);
    effectsGain.connect(masterGain);
    masterGain.connect(audioContext.destination);
  }
  if (audioContext.state === "suspended") audioContext.resume();
  updateAudioGains();
  return audioContext;
}

function updateAudioGains() {
  if (!masterGain) return;
  const enabled = state.settings.audioEnabled ? 1 : 0;
  masterGain.gain.setTargetAtTime(enabled, audioContext.currentTime, .03);
  musicGain.gain.setTargetAtTime(state.settings.musicVolume, audioContext.currentTime, .03);
  effectsGain.gain.setTargetAtTime(state.settings.effectsVolume, audioContext.currentTime, .03);
}

function tunedFrequency(semitonesFromA = 0, octaveShift = 0) {
  return 432 * Math.pow(2, semitonesFromA / 12 + octaveShift);
}

function playTone(kind = "good") {
  if (!state.settings.audioEnabled || state.settings.effectsVolume <= 0) return;
  const context = ensureAudio();
  if (!context) return;
  const notes = kind === "good" ? [-9, -5, 0] : [-5, -7];
  notes.forEach((note, index) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = tunedFrequency(note, -1);
    gain.gain.setValueAtTime(.0001, context.currentTime + index * .06);
    gain.gain.exponentialRampToValueAtTime(.12, context.currentTime + .02 + index * .06);
    gain.gain.exponentialRampToValueAtTime(.0001, context.currentTime + .45 + index * .06);
    oscillator.connect(gain).connect(effectsGain);
    oscillator.start(context.currentTime + index * .06);
    oscillator.stop(context.currentTime + .52 + index * .06);
  });
}

function startAmbience() {
  if (ambienceTimer || !state.settings.audioEnabled) return;
  const context = ensureAudio();
  if (!context) return;
  const schedule = () => {
    if (!state.settings.audioEnabled) return;
    const bpm = currentPuzzle || currentDialogue ? 64 : 74;
    const notes = [-12, -5, -9, -2, -7, -9];
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = tunedFrequency(notes[ambienceStep % notes.length], -1);
    gain.gain.setValueAtTime(.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(.045, context.currentTime + .08);
    gain.gain.exponentialRampToValueAtTime(.0001, context.currentTime + 1.2);
    oscillator.connect(gain).connect(musicGain);
    oscillator.start();
    oscillator.stop(context.currentTime + 1.3);
    ambienceStep += 1;
    ambienceTimer = window.setTimeout(schedule, 60000 / bpm);
  };
  schedule();
}

function stopNarration() {
  narrationRequestId += 1;
  if (narrationAudio) {
    narrationAudio.pause();
    narrationAudio.currentTime = 0;
    narrationAudio = null;
  }
  if ("speechSynthesis" in window) speechSynthesis.cancel();
}

function browserSpeak(text) {
  if (!("speechSynthesis" in window) || !state.settings.audioEnabled) return;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "it-IT";
  utterance.rate = state.settings.voiceSpeed;
  utterance.volume = state.settings.voiceVolume;
  speechSynthesis.speak(utterance);
}

async function speak(text) {
  if (!text || !state.settings.audioEnabled || state.settings.voiceVolume <= 0) return;
  stopNarration();
  const requestId = narrationRequestId;
  try {
    let url = narrationCache.get(text);
    if (!url) {
      const response = await fetch("/api/speak", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!response.ok) throw new Error("voice unavailable");
      url = URL.createObjectURL(await response.blob());
      narrationCache.set(text, url);
    }
    if (requestId !== narrationRequestId) return;
    narrationAudio = new Audio(url);
    narrationAudio.volume = state.settings.voiceVolume;
    narrationAudio.playbackRate = state.settings.voiceSpeed;
    narrationAudio.preservesPitch = true;
    await narrationAudio.play();
  } catch (_) {
    if (requestId === narrationRequestId) browserSpeak(text);
  }
}

// ---------- Mondo 3D ----------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xb8d2df);
scene.fog = new THREE.FogExp2(0xb8d2df, .026);

const renderer = new THREE.WebGLRenderer({ canvas: ui.canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = .92;

const camera = new THREE.OrthographicCamera(-8, 8, 5, -5, .1, 100);
const cameraTarget = new THREE.Vector3(state.position.x, 0, state.position.z);

scene.add(new THREE.HemisphereLight(0xfff3dc, 0x729eb0, 2.4));
const keyLight = new THREE.DirectionalLight(0xffead5, 3.2);
keyLight.position.set(-7, 14, 8);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.camera.left = -16;
keyLight.shadow.camera.right = 16;
keyLight.shadow.camera.top = 16;
keyLight.shadow.camera.bottom = -16;
scene.add(keyLight);
const fillLight = new THREE.PointLight(0xa6cde0, 3, 32);
fillLight.position.set(6, 8, -6);
scene.add(fillLight);

const materials = {
  sand: new THREE.MeshStandardMaterial({ color: 0xf3ddbd, roughness: .92 }),
  path: new THREE.MeshStandardMaterial({ color: 0xe7e5e2, roughness: .82 }),
  peach: new THREE.MeshStandardMaterial({ color: 0xefb9a2, roughness: .62 }),
  peachDark: new THREE.MeshStandardMaterial({ color: 0xd98976, roughness: .7 }),
  powder: new THREE.MeshStandardMaterial({ color: 0xb8d2df, roughness: .58 }),
  cream: new THREE.MeshStandardMaterial({ color: 0xfff3dc, roughness: .76 }),
  pearl: new THREE.MeshPhysicalMaterial({ color: 0xf1efeb, roughness: .28, metalness: .05, clearcoat: .45 }),
  kelp: new THREE.MeshStandardMaterial({ color: 0x87a996, roughness: .78 }),
  kelpLight: new THREE.MeshStandardMaterial({ color: 0xa9bea1, roughness: .78 }),
  rock: new THREE.MeshStandardMaterial({ color: 0x8c9ca0, roughness: .95 }),
  ink: new THREE.MeshStandardMaterial({ color: 0x314858, roughness: .6 }),
};

const seabed = new THREE.Mesh(new THREE.PlaneGeometry(34, 20, 1, 1), materials.sand);
seabed.rotation.x = -Math.PI / 2;
seabed.receiveShadow = true;
scene.add(seabed);

function mesh(geometry, material, position, scale = [1, 1, 1]) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(...position);
  object.scale.set(...scale);
  object.castShadow = true;
  object.receiveShadow = true;
  return object;
}

function createOctopus(color = 0xdf8f79) {
  const group = new THREE.Group();
  group.userData.tentacles = [];
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: .52 });
  const head = mesh(new THREE.SphereGeometry(.62, 28, 20), bodyMat, [0, .85, 0], [1, 1.12, .95]);
  group.add(head);
  for (let arm = 0; arm < 8; arm += 1) {
    const angle = arm / 8 * Math.PI * 2;
    const armGroup = new THREE.Group();
    armGroup.position.set(Math.cos(angle) * .28, .52, Math.sin(angle) * .28);
    armGroup.rotation.y = -angle;
    for (let part = 0; part < 3; part += 1) {
      const segment = mesh(new THREE.CapsuleGeometry(.12 - part * .02, .38, 4, 8), bodyMat, [0, -.2 - part * .27, .22 + part * .22], [1, 1, 1]);
      segment.rotation.x = Math.PI / 3 + part * .13;
      armGroup.add(segment);
    }
    group.userData.tentacles.push(armGroup);
    group.add(armGroup);
  }
  const eyeWhite = new THREE.MeshStandardMaterial({ color: 0xfffdf8, roughness: .3 });
  [-.23, .23].forEach((x) => {
    const eye = mesh(new THREE.SphereGeometry(.15, 16, 12), eyeWhite, [x, 1.0, .5], [1, 1.15, .55]);
    const pupil = mesh(new THREE.SphereGeometry(.07, 12, 8), materials.ink, [x, 1.0, .59], [1, 1, .45]);
    group.add(eye, pupil);
  });
  return group;
}

const octo = createOctopus();
octo.position.set(state.position.x, .1, state.position.z);
scene.add(octo);

function createTurtle() {
  const group = new THREE.Group();
  const shell = mesh(new THREE.SphereGeometry(.72, 22, 16), materials.kelp, [0, .72, 0], [1, .55, 1.1]);
  const skin = new THREE.MeshStandardMaterial({ color: 0x9abaaa, roughness: .7 });
  const head = mesh(new THREE.SphereGeometry(.32, 18, 12), skin, [0, .73, .85], [1, .9, 1.1]);
  group.add(shell, head);
  [[-.62, .55, .28], [.62, .55, .28], [-.55, .5, -.48], [.55, .5, -.48]].forEach((p, index) => {
    const fin = mesh(new THREE.SphereGeometry(.27, 14, 10), skin, p, [index < 2 ? .55 : .4, .18, .95]);
    fin.rotation.y = index % 2 ? -.4 : .4;
    group.add(fin);
  });
  return group;
}

function createCrab() {
  const group = new THREE.Group();
  const body = mesh(new THREE.SphereGeometry(.48, 18, 12), materials.peachDark, [0, .42, 0], [1.25, .6, .9]);
  group.add(body);
  [-1, 1].forEach((side) => {
    const claw = mesh(new THREE.SphereGeometry(.23, 12, 8), materials.peach, [side * .68, .55, .12], [1, .7, 1]);
    group.add(claw);
    for (let leg = 0; leg < 3; leg += 1) {
      const limb = mesh(new THREE.CylinderGeometry(.035, .045, .65, 8), materials.peachDark, [side * (.5 + leg * .08), .25, -.1 + leg * .18], [1, 1, 1]);
      limb.rotation.z = side * (.9 + leg * .12);
      group.add(limb);
    }
  });
  return group;
}

function createSeahorse() {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xe8c98e, roughness: .55 });
  const head = mesh(new THREE.SphereGeometry(.3, 18, 12), mat, [0, 1.05, 0], [1, .9, .8]);
  const body = mesh(new THREE.SphereGeometry(.35, 18, 12), mat, [0, .58, 0], [.65, 1.15, .58]);
  const snout = mesh(new THREE.CylinderGeometry(.09, .12, .42, 12), mat, [0, 1.04, .31], [1, 1, 1]);
  snout.rotation.x = Math.PI / 2;
  const tail = mesh(new THREE.TorusGeometry(.24, .075, 8, 20, Math.PI * 1.55), mat, [.08, .15, 0], [1, 1, 1]);
  tail.rotation.z = -.45;
  group.add(head, body, snout, tail);
  return group;
}

function createMarker(color = "#df8f79") {
  const marker = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: .15, roughness: .45 });
  marker.add(mesh(new THREE.SphereGeometry(.15, 12, 8), mat, [0, 0, 0]));
  marker.add(mesh(new THREE.ConeGeometry(.1, .24, 10), mat, [0, -.2, 0]));
  marker.userData.float = true;
  return marker;
}

const interactions = [];
function addInteraction(id, object, label, handler, radius = 1.55) {
  const entry = { id, object, label, handler, radius, enabled: true };
  interactions.push(entry);
  return entry;
}

function addWorld() {
  // Sentiero tra comunità e foresta.
  for (let i = -10; i <= 10; i += 1) {
    const stone = mesh(new THREE.CylinderGeometry(.62, .72, .12, 10), materials.path, [i * 1.05, .06, Math.sin(i * .6) * .35], [1, 1, .72]);
    stone.rotation.y = i * .31;
    scene.add(stone);
  }

  // Case naturali e fontana della comunità.
  [[-8, -3.4], [-5.8, 4.1], [-3.6, -4.1]].forEach(([x, z], index) => {
    const house = new THREE.Group();
    house.add(mesh(new THREE.SphereGeometry(1.05, 20, 14), index % 2 ? materials.cream : materials.peach, [0, .75, 0], [1, .85, 1]));
    house.add(mesh(new THREE.CylinderGeometry(.32, .38, .82, 16), materials.powder, [0, .45, .87], [1, 1, .45]));
    house.position.set(x, 0, z);
    house.rotation.y = index * .8;
    scene.add(house);
  });
  const fountain = mesh(new THREE.TorusGeometry(1.05, .18, 10, 28), materials.pearl, [-6.6, .25, .3], [1, 1, 1]);
  fountain.rotation.x = Math.PI / 2;
  scene.add(fountain);

  // Coralli tenui.
  for (let i = 0; i < 22; i += 1) {
    const x = -10 + Math.random() * 20;
    const z = -6 + Math.random() * 12;
    if (Math.abs(z) < 1.3) continue;
    const coral = new THREE.Group();
    const coralMat = i % 2 ? materials.peach : materials.powder;
    for (let branch = 0; branch < 3; branch += 1) {
      const stem = mesh(new THREE.CapsuleGeometry(.08, .45 + Math.random() * .45, 4, 7), coralMat, [(branch - 1) * .2, .35, 0]);
      stem.rotation.z = (branch - 1) * .28;
      coral.add(stem);
    }
    coral.position.set(x, 0, z);
    scene.add(coral);
  }

  // Foresta delle alghe, a destra del passaggio.
  for (let i = 0; i < 34; i += 1) {
    const group = new THREE.Group();
    const height = 1.1 + Math.random() * 2.2;
    const stalk = mesh(new THREE.CylinderGeometry(.06, .12, height, 8), i % 2 ? materials.kelp : materials.kelpLight, [0, height / 2, 0]);
    group.add(stalk);
    group.position.set(2.2 + Math.random() * 8.5, 0, -5.7 + Math.random() * 11.4);
    group.userData.sway = Math.random() * Math.PI * 2;
    scene.add(group);
    kelpObjects.push(group);
  }

  // NPC.
  const nerina = createTurtle();
  nerina.position.set(-6.3, .05, 1.55);
  nerina.rotation.y = Math.PI * .9;
  scene.add(nerina);
  const nerinaMarker = createMarker();
  nerinaMarker.position.set(0, 2.05, 0);
  nerina.add(nerinaMarker);
  addInteraction("nerina", nerina, "Parla con Nerina", interactNerina, 1.8);

  const brio = createCrab();
  brio.position.set(-4.3, .05, -2.9);
  scene.add(brio);
  const brioMarker = createMarker("#e8c98e");
  brioMarker.position.set(0, 1.55, 0);
  brio.add(brioMarker);
  addInteraction("brio", brio, "Parla con Brio", interactBrio, 1.65);

  const luma = createSeahorse();
  luma.position.set(6.6, .05, 1.6);
  scene.add(luma);
  const lumaMarker = createMarker("#b28eb4");
  lumaMarker.position.set(0, 1.75, 0);
  luma.add(lumaMarker);
  addInteraction("luma", luma, "Parla con Luma", interactLuma, 1.6);

  // Officina naturale.
  const workshop = new THREE.Group();
  const bowl = mesh(new THREE.CylinderGeometry(.72, .52, .5, 24, 1, true), materials.pearl, [0, .42, 0]);
  const liquid = mesh(new THREE.CylinderGeometry(.55, .55, .04, 24), materials.powder, [0, .66, 0]);
  workshop.add(bowl, liquid);
  workshop.position.set(-2.2, 0, 3.3);
  scene.add(workshop);
  addInteraction("workshop", workshop, "Usa l’officina", interactWorkshop, 1.75);

  // Passaggio ostruito.
  blockage = new THREE.Group();
  for (let i = 0; i < 5; i += 1) {
    blockage.add(mesh(new THREE.DodecahedronGeometry(.55 + Math.random() * .28, 0), materials.rock, [(i - 2) * .42, .38 + (i % 2) * .35, (i % 3 - 1) * .25]));
  }
  blockage.position.set(.35, 0, 0);
  blockage.scale.setScalar(state.gateOpen ? .001 : 1);
  scene.add(blockage);
  addInteraction("blockage", blockage, state.gateOpen ? "Passaggio libero" : "Osserva il passaggio", interactBlockage, 1.8);

  // Ingredienti e conchiglie secondarie.
  addCollectible("main-alga", "alga", [-1.4, .35, -2.2], "Raccogli l’alga soffice", "🌿");
  addCollectible("main-shell", "conchiglia", [-5.2, .3, 3.7], "Osserva la conchiglia", "◒");
  addCollectible("shell-a", "conchiglie", [-8.7, .28, -3.4], "Raccogli la conchiglia", "◒");
  addCollectible("shell-b", "conchiglie", [-2.7, .28, -4.6], "Raccogli la conchiglia", "◒");
  addCollectible("shell-c", "conchiglie", [5.1, .28, -3.9], "Raccogli la conchiglia", "◒");
}

const kelpObjects = [];
const collectibleMeshes = new Map();
let blockage = null;

function addCollectible(id, item, position, label, icon) {
  const group = new THREE.Group();
  const mat = item === "alga" ? materials.kelpLight : materials.pearl;
  if (item === "alga") {
    for (let i = 0; i < 3; i += 1) {
      const leaf = mesh(new THREE.CapsuleGeometry(.09, .6, 4, 8), mat, [(i - 1) * .18, .35, 0]);
      leaf.rotation.z = (i - 1) * .3;
      group.add(leaf);
    }
  } else {
    const shell = mesh(new THREE.SphereGeometry(.32, 18, 12), mat, [0, .25, 0], [1.1, .45, .9]);
    group.add(shell);
  }
  group.position.set(...position);
  group.userData.float = true;
  group.userData.baseY = group.position.y;
  group.userData.icon = icon;
  if (state.collected.includes(id)) group.visible = false;
  scene.add(group);
  collectibleMeshes.set(id, group);
  const interaction = addInteraction(id, group, label, () => interactCollectible(id, item, group), 1.25);
  interaction.enabled = !state.collected.includes(id);
}

// Bollicine ambientali.
const bubbleGeometry = new THREE.BufferGeometry();
const bubblePositions = new Float32Array(150 * 3);
for (let i = 0; i < 150; i += 1) {
  bubblePositions[i * 3] = -14 + Math.random() * 28;
  bubblePositions[i * 3 + 1] = .3 + Math.random() * 10;
  bubblePositions[i * 3 + 2] = -8 + Math.random() * 16;
}
bubbleGeometry.setAttribute("position", new THREE.BufferAttribute(bubblePositions, 3));
const bubbles = new THREE.Points(bubbleGeometry, new THREE.PointsMaterial({ color: 0xffffff, size: .06, transparent: true, opacity: .48 }));
scene.add(bubbles);

addWorld();

// ---------- Narrazione, missioni e inventario ----------
const questData = [
  ["Un passaggio tra le alghe", "Parla con Nerina vicino alla fontana.", 8],
  ["Gli ingredienti giusti", "Trova un’alga soffice e una conchiglia madreperla.", 30],
  ["La miscela di bolle", "Porta gli ingredienti all’officina naturale.", 53],
  ["Il sentiero ostruito", "Usa la miscela vicino alle rocce sul sentiero.", 74],
  ["Una buona notizia", "Torna da Nerina e raccontale cosa è successo.", 90],
  ["La foresta è aperta", "Esplora la foresta delle alghe e aiuta gli abitanti.", 100],
];

function updateQuestUI() {
  const [title, objective, progress] = questData[state.questStage] || questData[5];
  ui.questTitle.textContent = title;
  ui.questObjective.textContent = objective;
  ui.questProgress.style.width = `${progress}%`;
  renderInventory();
  saveState();
}

function setQuestStage(stage) {
  state.questStage = Math.max(state.questStage, stage);
  updateQuestUI();
  showToast(stage === 5 ? "La foresta delle alghe è aperta!" : "La missione continua");
  playTone("good");
}

function showToast(message) {
  ui.toast.textContent = message;
  ui.toast.classList.add("is-visible");
  toastTimer = 2.6;
}

function showZone(name) {
  ui.zoneLabel.textContent = name;
  ui.zoneLabel.classList.add("is-visible");
  zoneTimer = 2.4;
}

function showDialogue({ name, avatar, lines, onComplete }) {
  stopNarration();
  currentDialogue = { name, avatar, lines, index: 0, onComplete };
  ui.dialogue.hidden = false;
  ui.speakerName.textContent = name;
  ui.speakerAvatar.textContent = avatar;
  renderDialogueLine();
}

function renderDialogueLine() {
  if (!currentDialogue) return;
  const line = currentDialogue.lines[currentDialogue.index];
  ui.dialogueText.textContent = line;
  ui.continueDialogue.textContent = currentDialogue.index === currentDialogue.lines.length - 1 ? "Va bene" : "Continua";
  speak(line);
}

function closeDialogue(complete = true) {
  const finished = currentDialogue;
  currentDialogue = null;
  ui.dialogue.hidden = true;
  stopNarration();
  if (complete) finished?.onComplete?.();
}

ui.continueDialogue.addEventListener("click", () => {
  if (!currentDialogue) return;
  if (currentDialogue.index < currentDialogue.lines.length - 1) {
    currentDialogue.index += 1;
    renderDialogueLine();
  } else {
    closeDialogue(true);
  }
});
ui.repeatDialogue.addEventListener("click", () => currentDialogue && speak(currentDialogue.lines[currentDialogue.index]));

function interactNerina() {
  if (state.questStage === 0) {
    showDialogue({
      name: "Nerina", avatar: "🐢",
      lines: [
        "Octo, la corrente ha spinto rocce e alghe sul sentiero della foresta.",
        "Nella mia vecchia ricetta c’è una miscela di bolle. Servono un’alga soffice e una conchiglia madreperla.",
      ],
      onComplete: () => setQuestStage(1),
    });
  } else if (state.questStage === 4) {
    showDialogue({
      name: "Nerina", avatar: "🐢",
      lines: ["Hai liberato il sentiero senza danneggiare il fondale. La foresta può respirare di nuovo.", "Ora puoi esplorarla. Luma, il cavalluccio marino, ha lasciato un indizio per te."],
      onComplete: () => setQuestStage(5),
    });
  } else {
    const reminders = [
      "La ricetta aspetta. Cerca vicino alle case e al margine delle alghe.",
      "L’officina naturale è accanto al sentiero. Lì potrai preparare la miscela.",
      "Porta la miscela alle rocce. Le bolle faranno il lavoro più delicato.",
      "Il sentiero è libero. Vieni a raccontarmi cosa hai scoperto.",
      "Segui il sentiero chiaro: la foresta delle alghe è davanti a te.",
    ];
    showDialogue({ name: "Nerina", avatar: "🐢", lines: [reminders[Math.max(0, state.questStage - 1)]] });
  }
}

function interactBrio() {
  if (state.sideCrabDone) {
    showDialogue({ name: "Brio", avatar: "🦀", lines: ["Le conchiglie risuonano bene insieme. Ascolta: sembra quasi una piccola canzone."] });
    return;
  }
  if (!state.sideCrabStarted) {
    showDialogue({
      name: "Brio", avatar: "🦀",
      lines: ["Sto costruendo un sonaglio per la piazza, ma mi mancano due piccole conchiglie.", "Se ne trovi due, portamele. Non c’è fretta."],
      onComplete: () => { state.sideCrabStarted = true; saveState(); showToast("Missione secondaria: due conchiglie per Brio"); },
    });
    return;
  }
  if (state.inventory.conchiglie >= 2) {
    showDialogue({
      name: "Brio", avatar: "🦀",
      lines: ["Sono proprio quelle giuste! Il loro suono è leggero e non spaventerà i pesci.", "Tieni questa essenza di perla. Potrà servirti in una futura miscela."],
      onComplete: () => { state.inventory.conchiglie -= 2; state.inventory.essenza += 1; state.sideCrabDone = true; renderInventory(); saveState(); playTone("good"); },
    });
  } else {
    showDialogue({ name: "Brio", avatar: "🦀", lines: [`Hai trovato ${state.inventory.conchiglie} conchiglie. Me ne servono due in tutto.`] });
  }
}

function interactLuma() {
  if (!state.gateOpen) {
    showToast("Luma è dall’altra parte del passaggio");
    return;
  }
  if (state.sideSeahorseDone) {
    showDialogue({ name: "Luma", avatar: "🐴", lines: ["La parola FORESTA è tornata sul cartello. Ora nessuno perderà il sentiero."] });
    return;
  }
  showDialogue({
    name: "Luma", avatar: "🐴",
    lines: ["La corrente ha staccato le parti del cartello della foresta.", "Puoi rimettere le sillabe nel loro ordine?"],
    onComplete: () => openPuzzle(makeForestPuzzle(), () => { state.sideSeahorseDone = true; state.inventory.essenza += 1; saveState(); renderInventory(); showToast("Cartello riparato: FORESTA"); }),
  });
}

function interactWorkshop() {
  if (state.questStage < 2) {
    showDialogue({ name: "Octo", avatar: "🐙", lines: ["L’officina è pronta, ma prima servono gli ingredienti della ricetta."] });
    return;
  }
  if (state.inventory.miscela > 0) {
    showDialogue({ name: "Octo", avatar: "🐙", lines: ["La miscela di bolle è pronta. Devo usarla vicino alle rocce sul sentiero."] });
    return;
  }
  openPuzzle(makeBubblePuzzle(), () => {
    state.inventory.alga = Math.max(0, state.inventory.alga - 1);
    state.inventory.conchiglia = Math.max(0, state.inventory.conchiglia - 1);
    state.inventory.miscela = 1;
    setQuestStage(3);
    renderInventory();
    showToast("Hai preparato la miscela di bolle");
  });
}

function interactBlockage() {
  if (state.gateOpen) {
    showDialogue({ name: "Octo", avatar: "🐙", lines: ["Il sentiero è libero. Le alghe si muovono di nuovo con la corrente."] });
  } else if (state.questStage === 3 && state.inventory.miscela > 0) {
    showDialogue({
      name: "Octo", avatar: "🐙",
      lines: ["Verso la miscela tra le rocce. Le bolle entrano negli spazi senza graffiare il fondale."],
      onComplete: openGate,
    });
  } else {
    showDialogue({ name: "Octo", avatar: "🐙", lines: ["Le rocce sono incastrate. Spingerle potrebbe rovinare le alghe: serve un modo più delicato."] });
  }
}

function openGate() {
  state.inventory.miscela = 0;
  state.gateOpen = true;
  setQuestStage(4);
  renderInventory();
  blockage.userData.opening = 1;
  playTone("good");
}

function interactCollectible(id, item, object) {
  if (state.collected.includes(id)) return;
  if (id === "main-alga") {
    if (state.questStage < 1) return showDialogue({ name: "Octo", avatar: "🐙", lines: ["Questa alga è morbida e profumata. Forse un giorno servirà per una ricetta."] });
    return openPuzzle(makeAlgaPuzzle(), () => collectItem(id, item, object, "Alga soffice raccolta"));
  }
  if (id === "main-shell") {
    if (state.questStage < 1) return showDialogue({ name: "Octo", avatar: "🐙", lines: ["La conchiglia riflette una luce tenue. La lascio qui finché non ne avrò bisogno."] });
    return openPuzzle(makeShellPuzzle(), () => collectItem(id, item, object, "Conchiglia madreperla raccolta"));
  }
  collectItem(id, item, object, "Piccola conchiglia raccolta");
}

function collectItem(id, item, object, message) {
  state.collected.push(id);
  state.inventory[item] += 1;
  object.visible = false;
  const interaction = interactions.find((entry) => entry.id === id);
  if (interaction) interaction.enabled = false;
  if (state.questStage === 1 && state.inventory.alga > 0 && state.inventory.conchiglia > 0) setQuestStage(2);
  renderInventory();
  saveState();
  showToast(message);
  playTone("good");
}

function renderInventory() {
  const entries = [
    ["alga", "🌿", "Alga soffice"],
    ["conchiglia", "◒", "Madreperla"],
    ["conchiglie", "◒", "Conchiglie"],
    ["essenza", "✦", "Essenza"],
    ["miscela", "◌", "Miscela di bolle"],
  ];
  ui.inventoryGrid.innerHTML = entries.map(([key, icon, label]) => `<div class="inventory-item"><span>${icon}</span><div><strong>${label}</strong><small>Quantità: ${state.inventory[key]}</small></div></div>`).join("");
  const count = Object.values(state.inventory).reduce((sum, value) => sum + value, 0);
  ui.inventoryCount.textContent = String(count);
}

// ---------- Enigmi integrati ----------
function makeAlgaPuzzle() {
  return {
    id: "alga", title: "L’ingrediente della ricetta", context: "Nerina ha detto che il nome inizia con il suono A.", visual: "Quale ingrediente inizia con A?",
    options: state.age === "6-7" ? ["ALGA", "PERLA", "CORALLO"] : ["ALGA SOFFICE", "ESSENZA PERLATA", "CORALLO ROSA"],
    answer: state.age === "6-7" ? "ALGA" : "ALGA SOFFICE", audio: "Trova l’ingrediente che inizia con il suono A. Alga.", hint: "Ascolta il primo suono: A come alga.",
  };
}

function makeShellPuzzle() {
  if (state.age === "6-7") return { id: "shell", title: "Il nome sulla ricetta", context: "Una parte della parola è rimasta sotto la sabbia.", visual: "CONCHI + ?", options: ["GLIA", "GRIA", "LIA"], answer: "GLIA", audio: "Completa la parola conchiglia. Conchi, glia.", hint: "La parte finale suona come GLIA." };
  return { id: "shell", title: "Il nome sulla ricetta", context: "Tre lettere sono state cancellate dalla corrente.", visual: "CONCHI __ A", options: ["GLI", "GHI", "LI"], answer: "GLI", audio: "Completa la parola conchiglia. Manca il gruppo GLI.", hint: "Cerca il gruppo che senti al centro di conchiglia: GLI." };
}

function makeBubblePuzzle() {
  const options = state.difficulty === "master" ? ["LE", "BOL", "BE"] : ["BOL", "LE", "BE"];
  return { id: "bubble", type: "order", title: "Prepara la miscela", context: "Pronuncia il suo nome mentre Octo mescola gli ingredienti.", visual: "_  +  _  =  BOLLE", options, answer: ["BOL", "LE"], audio: "Metti in ordine le sillabe BOL e LE per formare la parola BOLLE.", hint: "La parola inizia con BOL." };
}

function makeForestPuzzle() {
  const options = state.difficulty === "explorer" ? ["FO", "RE", "STA"] : ["STA", "FO", "RE", "TA"];
  return { id: "forest", type: "order", title: "Ripara il cartello", context: "Le parti devono formare il nome del luogo davanti a te.", visual: "_  +  _  +  _  =  FORESTA", options, answer: ["FO", "RE", "STA"], audio: "Metti in ordine le sillabe FO, RE e STA per formare FORESTA.", hint: "Inizia con FO e termina con STA." };
}

function openPuzzle(puzzle, onSolved) {
  currentPuzzle = { ...puzzle, onSolved, selected: [] };
  ui.puzzleTitle.textContent = puzzle.title;
  ui.puzzleContext.textContent = puzzle.context;
  ui.puzzleVisual.textContent = puzzle.visual;
  ui.puzzleFeedback.textContent = "";
  ui.puzzlePanel.hidden = false;
  renderPuzzleOptions();
  speak(puzzle.audio);
}

function renderPuzzleOptions() {
  const puzzle = currentPuzzle;
  if (!puzzle) return;
  ui.puzzleOptions.innerHTML = "";
  puzzle.options.forEach((option, index) => {
    const button = document.createElement("button");
    button.className = "puzzle-option";
    button.type = "button";
    button.textContent = option;
    button.dataset.index = String(index);
    if (puzzle.type === "order" && puzzle.selected.includes(index)) button.classList.add("is-selected");
    button.addEventListener("click", () => choosePuzzleOption(index));
    ui.puzzleOptions.append(button);
  });
}

function choosePuzzleOption(index) {
  const puzzle = currentPuzzle;
  if (!puzzle) return;
  if (puzzle.type === "order") {
    if (puzzle.selected.includes(index)) return;
    puzzle.selected.push(index);
    const chosen = puzzle.selected.map((position) => puzzle.options[position]);
    ui.puzzleVisual.textContent = chosen.join(" + ") + (chosen.length < puzzle.answer.length ? " + …" : "");
    renderPuzzleOptions();
    if (chosen.length === puzzle.answer.length) {
      if (chosen.every((part, partIndex) => part === puzzle.answer[partIndex])) solvePuzzle();
      else {
        puzzle.selected = [];
        ui.puzzleFeedback.textContent = "Quasi. Le parti sono giuste, ma prova un altro ordine.";
        playTone("soft");
        window.setTimeout(() => { if (currentPuzzle === puzzle) { ui.puzzleVisual.textContent = puzzle.visual; renderPuzzleOptions(); } }, 900);
      }
    }
  } else if (puzzle.options[index] === puzzle.answer) {
    solvePuzzle();
  } else {
    ui.puzzleFeedback.textContent = "Non ancora. Puoi ascoltare di nuovo o chiedere un piccolo aiuto.";
    playTone("soft");
  }
}

function solvePuzzle() {
  const puzzle = currentPuzzle;
  if (!puzzle) return;
  ui.puzzleFeedback.textContent = "Hai trovato il significato giusto!";
  state.solved[puzzle.id] = true;
  saveState();
  playTone("good");
  window.setTimeout(() => {
    if (currentPuzzle !== puzzle) return;
    currentPuzzle = null;
    ui.puzzlePanel.hidden = true;
    stopNarration();
    puzzle.onSolved?.();
  }, 720);
}

ui.puzzleHint.addEventListener("click", () => {
  if (!currentPuzzle) return;
  ui.puzzleFeedback.textContent = currentPuzzle.hint;
  speak(currentPuzzle.hint);
});
ui.puzzleListen.addEventListener("click", () => currentPuzzle && speak(currentPuzzle.audio));
$("#puzzle-close").addEventListener("click", () => { currentPuzzle = null; ui.puzzlePanel.hidden = true; stopNarration(); });

// ---------- Pannelli e preferenze ----------
function openPanel(panel) { panel.hidden = false; }
function closePanel(panel) { panel.hidden = true; }
ui.inventoryBtn.addEventListener("click", () => { renderInventory(); openPanel(ui.inventoryPanel); });
ui.settingsBtn.addEventListener("click", () => openPanel(ui.settingsPanel));
document.querySelectorAll("[data-close-panel]").forEach((button) => button.addEventListener("click", () => closePanel(document.getElementById(button.dataset.closePanel))));

function formatPercent(value) { return `${Math.round(Number(value) * 100)}%`; }
function syncSettingsUI() {
  ui.voiceSpeed.value = state.settings.voiceSpeed;
  ui.voiceVolume.value = state.settings.voiceVolume;
  ui.musicVolume.value = state.settings.musicVolume;
  ui.effectsVolume.value = state.settings.effectsVolume;
  ui.voiceSpeedValue.textContent = `${Number(state.settings.voiceSpeed).toFixed(2).replace(".", ",")}×`;
  ui.voiceVolumeValue.textContent = formatPercent(state.settings.voiceVolume);
  ui.musicVolumeValue.textContent = formatPercent(state.settings.musicVolume);
  ui.effectsVolumeValue.textContent = formatPercent(state.settings.effectsVolume);
  ui.audioBtn.setAttribute("aria-pressed", String(!state.settings.audioEnabled));
  ui.audioBtn.textContent = state.settings.audioEnabled ? "♪" : "×";
  document.querySelectorAll("[data-difficulty]").forEach((button) => button.classList.toggle("is-active", button.dataset.difficulty === state.difficulty));
}

[[ui.voiceSpeed, "voiceSpeed", ui.voiceSpeedValue], [ui.voiceVolume, "voiceVolume", ui.voiceVolumeValue], [ui.musicVolume, "musicVolume", ui.musicVolumeValue], [ui.effectsVolume, "effectsVolume", ui.effectsVolumeValue]].forEach(([input, key, output]) => {
  input.addEventListener("input", () => {
    state.settings[key] = Number(input.value);
    output.textContent = key === "voiceSpeed" ? `${Number(input.value).toFixed(2).replace(".", ",")}×` : formatPercent(input.value);
    if (key === "voiceVolume" && narrationAudio) narrationAudio.volume = state.settings.voiceVolume;
    updateAudioGains();
    saveState();
  });
});

document.querySelectorAll("[data-difficulty]").forEach((button) => button.addEventListener("click", () => {
  state.difficulty = button.dataset.difficulty;
  syncSettingsUI();
  saveState();
  showToast("Difficoltà aggiornata senza perdere i progressi");
}));

ui.audioBtn.addEventListener("click", () => {
  state.settings.audioEnabled = !state.settings.audioEnabled;
  if (state.settings.audioEnabled) { ensureAudio(); startAmbience(); playTone("good"); }
  else { stopNarration(); if (ambienceTimer) { clearTimeout(ambienceTimer); ambienceTimer = null; } }
  syncSettingsUI();
  updateAudioGains();
  saveState();
});

// ---------- Onboarding ----------
document.querySelectorAll("[data-age]").forEach((button) => button.addEventListener("click", () => {
  state.age = button.dataset.age;
  ui.ageStep.hidden = true;
  ui.difficultyStep.hidden = false;
}));

document.querySelectorAll("[data-start-difficulty]").forEach((button) => button.addEventListener("click", () => {
  state.difficulty = button.dataset.startDifficulty;
  state.started = true;
  ui.onboarding.hidden = true;
  gameReady = true;
  ensureAudio();
  startAmbience();
  syncSettingsUI();
  updateQuestUI();
  saveState();
  showZone("La comunità marina");
  if (state.questStage === 0) showDialogue({ name: "Octo", avatar: "🐙", lines: ["La piazza è tranquilla oggi. Nerina sembra cercarmi vicino alla fontana."] });
}));

function prepareReturningPlayer() {
  if (!state.started) return;
  ui.ageStep.innerHTML = `<h2>Bentornato a Lumera</h2><p>I tuoi progressi sono al sicuro su questo dispositivo.</p><div class="choice-grid"><button id="resume-game" class="choice-card" type="button"><strong>Continua l’avventura</strong><span>Riparti dall’ultimo luogo visitato</span></button><button id="new-game" class="choice-card" type="button"><strong>Nuova partita</strong><span>Ricomincia dalla comunità marina</span></button></div>`;
  $("#resume-game").addEventListener("click", () => {
    ui.onboarding.hidden = true;
    gameReady = true;
    ensureAudio(); startAmbience(); showZone(state.gateOpen && octo.position.x > 1 ? "La foresta delle alghe" : "La comunità marina");
  });
  $("#new-game").addEventListener("click", () => {
    state = structuredClone(defaultState);
    localStorage.removeItem(SAVE_KEY);
    window.location.reload();
  });
}

// ---------- Movimento e interazioni ----------
const movement = { x: 0, z: 0, keys: new Set(), pointerId: null };
function setJoystick(event) {
  const rect = ui.joystick.getBoundingClientRect();
  const dx = event.clientX - (rect.left + rect.width / 2);
  const dy = event.clientY - (rect.top + rect.height / 2);
  const max = rect.width * .32;
  const length = Math.hypot(dx, dy) || 1;
  const amount = Math.min(max, length);
  const nx = dx / length;
  const ny = dy / length;
  ui.joystickThumb.style.transform = `translate(calc(-50% + ${nx * amount}px), calc(-50% + ${ny * amount}px))`;
  movement.x = nx * Math.min(1, length / max);
  movement.z = ny * Math.min(1, length / max);
}
ui.joystick.addEventListener("pointerdown", (event) => { movement.pointerId = event.pointerId; ui.joystick.setPointerCapture(event.pointerId); setJoystick(event); ensureAudio(); });
ui.joystick.addEventListener("pointermove", (event) => { if (event.pointerId === movement.pointerId) setJoystick(event); });
function releaseJoystick(event) {
  if (event && movement.pointerId !== null && event.pointerId !== movement.pointerId) return;
  movement.pointerId = null; movement.x = 0; movement.z = 0; ui.joystickThumb.style.transform = "translate(-50%, -50%)";
}
ui.joystick.addEventListener("pointerup", releaseJoystick);
ui.joystick.addEventListener("pointercancel", releaseJoystick);

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d", "e", " "].includes(key)) event.preventDefault();
  movement.keys.add(key);
  if ((key === "e" || key === " ") && currentInteraction && !isUiLocked()) currentInteraction.handler();
});
window.addEventListener("keyup", (event) => movement.keys.delete(event.key.toLowerCase()));
ui.interactBtn.addEventListener("click", () => { ensureAudio(); if (currentInteraction && !isUiLocked()) currentInteraction.handler(); });

function isUiLocked() {
  return !gameReady || Boolean(currentDialogue || currentPuzzle || !ui.inventoryPanel.hidden || !ui.settingsPanel.hidden);
}

function updateInteraction() {
  if (isUiLocked()) return;
  let nearest = null;
  let nearestDistance = Infinity;
  for (const entry of interactions) {
    if (!entry.enabled || !entry.object.visible) continue;
    if (entry.id === "luma" && !state.gateOpen) continue;
    const distance = distance2D(octo.position, entry.object.position);
    if (distance < entry.radius && distance < nearestDistance) { nearest = entry; nearestDistance = distance; }
  }
  currentInteraction = nearest;
  ui.interactBtn.disabled = !nearest;
  ui.interactLabel.textContent = nearest ? nearest.label : "Avvicinati";
}

function updateMovement(dt) {
  if (isUiLocked()) return;
  let x = movement.x;
  let z = movement.z;
  if (movement.keys.has("arrowleft") || movement.keys.has("a")) x -= 1;
  if (movement.keys.has("arrowright") || movement.keys.has("d")) x += 1;
  if (movement.keys.has("arrowup") || movement.keys.has("w")) z -= 1;
  if (movement.keys.has("arrowdown") || movement.keys.has("s")) z += 1;
  const length = Math.hypot(x, z);
  if (length < .05) return;
  x /= Math.max(1, length);
  z /= Math.max(1, length);
  const speed = 3.8;
  const nextX = clamp(octo.position.x + x * speed * dt, -10.5, 10.5);
  const nextZ = clamp(octo.position.z + z * speed * dt, -6.2, 6.2);
  if (!state.gateOpen && octo.position.x < .35 && nextX >= -.25) {
    octo.position.x = -.35;
  } else {
    octo.position.x = nextX;
  }
  octo.position.z = nextZ;
  octo.rotation.y = Math.atan2(x, z);
  state.position.x = octo.position.x;
  state.position.z = octo.position.z;
}

window.setInterval(() => { if (gameReady) saveState(); }, 4000);

// ---------- Rendering ----------
function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height, false);
  const aspect = width / height;
  const view = aspect < 1.4 ? 12 : 10;
  camera.left = -view * aspect / 2;
  camera.right = view * aspect / 2;
  camera.top = view / 2;
  camera.bottom = -view / 2;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

function animate(timestamp) {
  const dt = Math.min(.035, (timestamp - lastFrame) / 1000 || 0);
  lastFrame = timestamp;
  updateMovement(dt);
  updateInteraction();

  const time = timestamp / 1000;
  octo.position.y = .1 + Math.sin(time * 2.1) * .08;
  octo.userData.tentacles.forEach((arm, index) => { arm.rotation.z = Math.sin(time * 2.4 + index) * .12; });
  kelpObjects.forEach((kelp) => { kelp.rotation.z = Math.sin(time * .9 + kelp.userData.sway) * .08; });
  collectibleMeshes.forEach((object) => { if (object.visible) { object.position.y = object.userData.baseY + Math.sin(time * 2 + object.position.x) * .08; object.rotation.y += dt * .65; } });
  interactions.forEach((entry) => {
    entry.object.children.forEach((child) => { if (child.userData.float) child.position.y += Math.sin(time * 2.2) * .001; });
  });
  bubbles.rotation.y = time * .015;
  const positions = bubbles.geometry.attributes.position;
  for (let i = 0; i < positions.count; i += 1) {
    let y = positions.getY(i) + dt * (.08 + (i % 7) * .012);
    if (y > 10) y = .2;
    positions.setY(i, y);
  }
  positions.needsUpdate = true;

  if (blockage?.userData.opening) {
    blockage.scale.multiplyScalar(Math.pow(.02, dt));
    blockage.rotation.y += dt * .7;
    if (blockage.scale.x < .01) { blockage.visible = false; blockage.userData.opening = 0; }
  }

  cameraTarget.lerp(new THREE.Vector3(octo.position.x, 0, octo.position.z), 1 - Math.pow(.001, dt));
  camera.position.set(cameraTarget.x + 7.5, 10.5, cameraTarget.z + 10.5);
  camera.lookAt(cameraTarget.x, .2, cameraTarget.z);

  if (currentZone === "community" && octo.position.x > 1.5) { currentZone = "forest"; showZone("La foresta delle alghe"); }
  if (currentZone === "forest" && octo.position.x < .7) { currentZone = "community"; showZone("La comunità marina"); }
  if (toastTimer > 0 && (toastTimer -= dt) <= 0) ui.toast.classList.remove("is-visible");
  if (zoneTimer > 0 && (zoneTimer -= dt) <= 0) ui.zoneLabel.classList.remove("is-visible");

  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

syncSettingsUI();
renderInventory();
updateQuestUI();
prepareReturningPlayer();
requestAnimationFrame(animate);
