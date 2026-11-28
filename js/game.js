import * as THREE from "three";

const canvas = document.getElementById("game");
const hud = document.getElementById("hud");
const overlay = document.getElementById("overlay");
const pauseOverlay = document.getElementById("pause");
const gameoverOverlay = document.getElementById("gameover");
const startBtn = document.getElementById("start-btn");
const resumeBtn = document.getElementById("resume-btn");
const retryBtn = document.getElementById("retry-btn");
const crosshair = document.getElementById("crosshair");
const damageFlash = document.getElementById("damage-flash");
const hitMarker = document.getElementById("hit-marker");

const el = {
  wave: document.getElementById("wave"),
  kills: document.getElementById("kills"),
  score: document.getElementById("score"),
  hpFill: document.getElementById("hp-fill"),
  hpText: document.getElementById("hp-text"),
  ammo: document.getElementById("ammo"),
  reserve: document.getElementById("reserve"),
  finalWave: document.getElementById("final-wave"),
  finalKills: document.getElementById("final-kills"),
  finalScore: document.getElementById("final-score"),
};

const CFG = {
  gravity: 28,
  walkSpeed: 11,
  sprintSpeed: 17,
  jumpSpeed: 9.5,
  mouseSens: 0.0022,
  playerRadius: 0.55,
  playerHeight: 1.7,
  eyeHeight: 1.55,
  magSize: 30,
  maxReserve: 90,
  fireRate: 0.09,
  reloadTime: 1.35,
  bulletDamage: 34,
  bulletRange: 80,
  maxHp: 100,
  arenaHalf: 28,
  hurtIFrames: 0.7,
};

const state = {
  playing: false,
  paused: false,
  locked: false,
  hp: CFG.maxHp,
  ammo: CFG.magSize,
  reserve: CFG.maxReserve,
  reloading: false,
  reloadT: 0,
  fireCooldown: 0,
  wave: 1,
  kills: 0,
  score: 0,
  yaw: 0,
  pitch: 0,
  vel: new THREE.Vector3(),
  onGround: true,
  keys: new Set(),
  spawnTimer: 0,
  toSpawn: 0,
  waveClearDelay: 0,
  hitMarkerT: 0,
  damageT: 0,
  iFrames: 0,
};

const clock = new THREE.Clock();
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x121a16);
scene.fog = new THREE.FogExp2(0x121a16, 0.018);

const camera = new THREE.PerspectiveCamera(75, 1, 0.08, 200);
camera.rotation.order = "YXZ";

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const hemi = new THREE.HemisphereLight(0xd7e8d8, 0x2a2218, 0.95);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffe8c4, 1.55);
sun.position.set(18, 28, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 80;
sun.shadow.camera.left = -40;
sun.shadow.camera.right = 40;
sun.shadow.camera.top = 40;
sun.shadow.camera.bottom = -40;
scene.add(sun);

const rim = new THREE.PointLight(0xd4ff4a, 1.8, 48, 2);
rim.position.set(-12, 6, -10);
scene.add(rim);
const fill = new THREE.PointLight(0x88aaff, 0.55, 50, 2);
fill.position.set(10, 8, 12);
scene.add(fill);

const colliders = [];
const enemies = [];
const projectiles = [];
const particles = [];
const pickups = [];

const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const raycaster = new THREE.Raycaster();
const playerBox = new THREE.Box3();

function addBox(w, h, d, x, y, z, color, opts = {}) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.85,
    metalness: opts.metalness ?? 0.08,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  if (opts.collide !== false) {
    const half = new THREE.Vector3(w / 2, h / 2, d / 2);
    colliders.push({
      mesh,
      min: new THREE.Vector3(x - half.x, y - half.y, z - half.z),
      max: new THREE.Vector3(x + half.x, y + half.y, z + half.z),
      center: new THREE.Vector3(x, y, z),
      half,
    });
  }
  return mesh;
}

function buildArena() {
  addBox(60, 0.4, 60, 0, -0.2, 0, 0x27332c, { collide: false });
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.MeshStandardMaterial({
      color: 0x2a3830,
      roughness: 0.92,
      metalness: 0.05,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const grid = new THREE.GridHelper(60, 30, 0x2f3d34, 0x243029);
  grid.position.y = 0.01;
  scene.add(grid);

  const wallH = 5.5;
  const wallT = 1.2;
  const half = CFG.arenaHalf;
  addBox(half * 2 + wallT, wallH, wallT, 0, wallH / 2, -half, 0x2a3330);
  addBox(half * 2 + wallT, wallH, wallT, 0, wallH / 2, half, 0x2a3330);
  addBox(wallT, wallH, half * 2 + wallT, -half, wallH / 2, 0, 0x2a3330);
  addBox(wallT, wallH, half * 2 + wallT, half, wallH / 2, 0, 0x2a3330);

  const crates = [
    [4, 1.2, 2.4, -8, 0.6, -6, 0x4a3a28],
    [2.2, 2.2, 2.2, -6.5, 1.1, -4.8, 0x3d3226],
    [5, 1.4, 2, 7, 0.7, 9, 0x45504a],
    [2, 2.8, 2, 9, 1.4, 8, 0x39443e],
    [3.5, 1.1, 3.5, 0, 0.55, 0, 0x526056],
    [2.4, 3.2, 2.4, -14, 1.6, 10, 0x3a2f24],
    [6, 1.2, 1.6, 14, 0.6, -12, 0x4e5a52],
    [1.8, 1.8, 4.5, -3, 0.9, 14, 0x44382c],
    [2.6, 2.4, 2.6, 16, 1.2, 4, 0x36403a],
    [3, 1.3, 3, -16, 0.65, -14, 0x4a4034],
  ];
  for (const c of crates) addBox(...c);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const x = Math.cos(a) * 20;
    const z = Math.sin(a) * 20;
    addBox(0.35, 4.2, 0.35, x, 2.1, z, 0x6d7a62, {
      roughness: 0.4,
      metalness: 0.55,
    });
    const lamp = new THREE.PointLight(0xd4ff4a, 1.05, 18, 2);
    lamp.position.set(x, 3.8, z);
    scene.add(lamp);
  }
}

function makeEnemy() {
  const body = new THREE.Group();
  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 1.15, 0.55),
    new THREE.MeshStandardMaterial({
      color: 0xb83a2c,
      roughness: 0.55,
      emissive: 0x3a0c08,
      emissiveIntensity: 0.35,
    })
  );
  torso.position.y = 1.15;
  torso.castShadow = true;
  body.add(torso);

  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.5, 0.5),
    new THREE.MeshStandardMaterial({
      color: 0xe25a42,
      roughness: 0.45,
      emissive: 0x4a1008,
      emissiveIntensity: 0.25,
    })
  );
  head.position.y = 1.95;
  head.castShadow = true;
  body.add(head);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 0.14, 0.12),
    new THREE.MeshStandardMaterial({
      color: 0xd4ff4a,
      emissive: 0x6f8f18,
      emissiveIntensity: 0.8,
    })
  );
  visor.position.set(0, 1.98, 0.22);
  body.add(visor);

  const legGeo = new THREE.BoxGeometry(0.28, 0.85, 0.35);
  const legMat = new THREE.MeshStandardMaterial({ color: 0x4a221c });
  const legL = new THREE.Mesh(legGeo, legMat);
  const legR = new THREE.Mesh(legGeo, legMat);
  legL.position.set(-0.24, 0.42, 0);
  legR.position.set(0.24, 0.42, 0);
  legL.castShadow = true;
  legR.castShadow = true;
  body.add(legL, legR);

  scene.add(body);
  return {
    mesh: body,
    hp: 100,
    maxHp: 100,
    speed: 4.2,
    damage: 12,
    attackCd: 0,
    alive: true,
    hitFlash: 0,
  };
}

function randomSpawnPoint() {
  for (let i = 0; i < 30; i++) {
    const ang = Math.random() * Math.PI * 2;
    const dist = 12 + Math.random() * 12;
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    if (Math.hypot(x - camera.position.x, z - camera.position.z) > 10) {
      return new THREE.Vector3(x, 0, z);
    }
  }
  return new THREE.Vector3(18, 0, 18);
}

function spawnEnemy() {
  const e = makeEnemy();
  const p = randomSpawnPoint();
  e.mesh.position.copy(p);
  e.hp = 70 + state.wave * 12;
  e.maxHp = e.hp;
  e.speed = 3.8 + state.wave * 0.35;
  e.damage = 10 + state.wave * 1.5;
  enemies.push(e);
}

function beginWave() {
  state.toSpawn = 3 + state.wave * 2;
  state.spawnTimer = 0.4;
  state.waveClearDelay = 0;
  updateHud();
}

function spawnPickup(pos) {
  if (Math.random() > 0.35) return;
  const kind = Math.random() > 0.45 ? "ammo" : "health";
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.55, 0.55),
    new THREE.MeshStandardMaterial({
      color: kind === "health" ? 0xff5a3c : 0xd4ff4a,
      emissive: kind === "health" ? 0x66180e : 0x4a6210,
      emissiveIntensity: 0.5,
      roughness: 0.4,
    })
  );
  mesh.position.copy(pos);
  mesh.position.y = 0.45;
  scene.add(mesh);
  pickups.push({ mesh, kind, life: 20 });
}

function burst(pos, color, count = 10) {
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.08, 0.08),
      new THREE.MeshBasicMaterial({ color })
    );
    m.position.copy(pos);
    scene.add(m);
    particles.push({
      mesh: m,
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * 8,
        Math.random() * 6 + 1,
        (Math.random() - 0.5) * 8
      ),
      life: 0.45 + Math.random() * 0.35,
    });
  }
}

function collideXZ(nx, nz, y) {
  const r = CFG.playerRadius;
  playerBox.min.set(nx - r, y, nz - r);
  playerBox.max.set(nx + r, y + CFG.playerHeight, nz + r);

  let cx = nx;
  let cz = nz;
  for (const c of colliders) {
    const overlapsX = playerBox.max.x > c.min.x && playerBox.min.x < c.max.x;
    const overlapsZ = playerBox.max.z > c.min.z && playerBox.min.z < c.max.z;
    const overlapsY = playerBox.max.y > c.min.y && playerBox.min.y < c.max.y;
    if (!(overlapsX && overlapsY && overlapsZ)) continue;

    const pushL = playerBox.max.x - c.min.x;
    const pushR = c.max.x - playerBox.min.x;
    const pushF = playerBox.max.z - c.min.z;
    const pushB = c.max.z - playerBox.min.z;
    const minPush = Math.min(pushL, pushR, pushF, pushB);
    if (minPush === pushL) cx -= pushL;
    else if (minPush === pushR) cx += pushR;
    else if (minPush === pushF) cz -= pushF;
    else cz += pushB;

    playerBox.min.x = cx - r;
    playerBox.max.x = cx + r;
    playerBox.min.z = cz - r;
    playerBox.max.z = cz + r;
  }

  const limit = CFG.arenaHalf - 1.2;
  cx = THREE.MathUtils.clamp(cx, -limit, limit);
  cz = THREE.MathUtils.clamp(cz, -limit, limit);
  return { x: cx, z: cz };
}

function updatePlayer(dt) {
  const forward = new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
  const right = new THREE.Vector3(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
  const wish = new THREE.Vector3();
  if (state.keys.has("KeyW") || state.keys.has("ArrowUp")) wish.add(forward);
  if (state.keys.has("KeyS") || state.keys.has("ArrowDown")) wish.sub(forward);
  if (state.keys.has("KeyA") || state.keys.has("ArrowLeft")) wish.sub(right);
  if (state.keys.has("KeyD") || state.keys.has("ArrowRight")) wish.add(right);
  if (wish.lengthSq() > 0) wish.normalize();

  const sprint = state.keys.has("ShiftLeft") || state.keys.has("ShiftRight");
  const speed = sprint ? CFG.sprintSpeed : CFG.walkSpeed;
  state.vel.x = wish.x * speed;
  state.vel.z = wish.z * speed;
  state.vel.y -= CFG.gravity * dt;

  if (state.onGround && state.keys.has("Space")) {
    state.vel.y = CFG.jumpSpeed;
    state.onGround = false;
  }

  let x = camera.position.x + state.vel.x * dt;
  let z = camera.position.z + state.vel.z * dt;
  let y = camera.position.y - CFG.eyeHeight + state.vel.y * dt;

  const resolved = collideXZ(x, z, Math.max(0, y));
  x = resolved.x;
  z = resolved.z;

  if (y <= 0) {
    y = 0;
    state.vel.y = 0;
    state.onGround = true;
  } else {
    state.onGround = false;
  }

  camera.position.set(x, y + CFG.eyeHeight, z);
  camera.rotation.y = state.yaw;
  camera.rotation.x = state.pitch;
}

function tryShoot() {
  if (!state.playing || state.paused || state.reloading) return;
  if (state.fireCooldown > 0 || state.ammo <= 0) {
    if (state.ammo <= 0) startReload();
    return;
  }

  state.ammo -= 1;
  state.fireCooldown = CFG.fireRate;
  crosshair.classList.add("firing");
  setTimeout(() => crosshair.classList.remove("firing"), 60);
  updateHud();

  const origin = camera.getWorldPosition(tmpV.set(0, 0, 0));
  const dir = camera.getWorldDirection(tmpV2);
  raycaster.set(origin, dir);
  raycaster.far = CFG.bulletRange;

  const enemyMeshes = enemies.filter((e) => e.alive).map((e) => e.mesh);
  const hits = raycaster.intersectObjects(enemyMeshes, true);
  if (hits.length) {
    const hit = hits[0];
    let root = hit.object;
    while (root.parent && root.parent !== scene) root = root.parent;
    const enemy = enemies.find((e) => e.mesh === root && e.alive);
    if (enemy) {
      enemy.hp -= CFG.bulletDamage;
      enemy.hitFlash = 0.12;
      showHitMarker();
      burst(hit.point, 0xff8a6a, 6);
      if (enemy.hp <= 0) killEnemy(enemy);
    }
  } else {
    const end = origin.clone().addScaledVector(dir, 40);
    burst(end, 0xb8c4b0, 3);
  }

  // muzzle flash via brief camera FOV punch
  camera.fov = 78;
  camera.updateProjectionMatrix();
  setTimeout(() => {
    camera.fov = 75;
    camera.updateProjectionMatrix();
  }, 40);
}

function startReload() {
  if (state.reloading || state.ammo === CFG.magSize || state.reserve <= 0) return;
  state.reloading = true;
  state.reloadT = CFG.reloadTime;
}

function finishReload() {
  const need = CFG.magSize - state.ammo;
  const take = Math.min(need, state.reserve);
  state.ammo += take;
  state.reserve -= take;
  state.reloading = false;
  updateHud();
}

function killEnemy(enemy) {
  enemy.alive = false;
  burst(enemy.mesh.position.clone().setY(1.2), 0xd4ff4a, 16);
  spawnPickup(enemy.mesh.position.clone());
  scene.remove(enemy.mesh);
  state.kills += 1;
  state.score += 100 + state.wave * 25;
  updateHud();
}

function showHitMarker() {
  state.hitMarkerT = 0.12;
  hitMarker.classList.add("show");
}

function damagePlayer(amount) {
  if (state.iFrames > 0) return;
  state.hp = Math.max(0, state.hp - amount);
  state.damageT = 0.18;
  state.iFrames = CFG.hurtIFrames;
  damageFlash.classList.add("on");
  updateHud();
  if (state.hp <= 0) endGame();
}

function updateEnemies(dt) {
  const playerPos = camera.position;

  for (const e of enemies) {
    if (!e.alive) continue;
    const pos = e.mesh.position;
    tmpV.set(playerPos.x - pos.x, 0, playerPos.z - pos.z);
    const dist = tmpV.length();
    const stopDist = 1.85;
    if (dist > 0.001) {
      tmpV.normalize();
      e.mesh.lookAt(playerPos.x, pos.y, playerPos.z);
      if (dist > stopDist) {
        pos.x += tmpV.x * e.speed * dt;
        pos.z += tmpV.z * e.speed * dt;
      } else if (dist < stopDist - 0.15) {
        // keep enemies from clipping into the camera
        pos.x -= tmpV.x * e.speed * 1.4 * dt;
        pos.z -= tmpV.z * e.speed * 1.4 * dt;
      }
    }

    // keep inside arena / soft collide crates
    const limit = CFG.arenaHalf - 1.5;
    pos.x = THREE.MathUtils.clamp(pos.x, -limit, limit);
    pos.z = THREE.MathUtils.clamp(pos.z, -limit, limit);

    e.attackCd = Math.max(0, e.attackCd - dt);
    if (dist < 1.55 && e.attackCd <= 0) {
      damagePlayer(e.damage);
      e.attackCd = 1.05;
      // knock the attacker back so melee cannot chain-stun the player
      if (dist > 0.001) {
        pos.x -= tmpV.x * 2.4;
        pos.z -= tmpV.z * 2.4;
      }
    }

    if (e.hitFlash > 0) {
      e.hitFlash -= dt;
      e.mesh.traverse((c) => {
        if (c.isMesh && c.material && c.material.emissive) {
          if (e.hitFlash > 0) {
            c.material.emissive.setHex(0xffffff);
            c.material.emissiveIntensity = 0.55;
          } else if (c !== e.mesh) {
            // restore base glow for body parts that had it
            const isVisor = c.material.color && c.material.color.getHex() === 0xd4ff4a;
            c.material.emissive.setHex(isVisor ? 0x6f8f18 : 0x3a0c08);
            c.material.emissiveIntensity = isVisor ? 0.8 : 0.3;
          }
        }
      });
    }
  }

  // cleanup dead refs
  for (let i = enemies.length - 1; i >= 0; i--) {
    if (!enemies[i].alive) enemies.splice(i, 1);
  }
}

function updatePickups(dt) {
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i];
    p.life -= dt;
    p.mesh.rotation.y += dt * 2.2;
    p.mesh.position.y = 0.45 + Math.sin(performance.now() * 0.005 + i) * 0.12;
    if (p.life <= 0) {
      scene.remove(p.mesh);
      pickups.splice(i, 1);
      continue;
    }
    if (p.mesh.position.distanceTo(camera.position) < 1.6) {
      if (p.kind === "health") {
        state.hp = Math.min(CFG.maxHp, state.hp + 30);
      } else {
        state.reserve = Math.min(CFG.maxReserve, state.reserve + 30);
      }
      scene.remove(p.mesh);
      pickups.splice(i, 1);
      updateHud();
    }
  }
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    p.vel.y -= 12 * dt;
    p.mesh.position.addScaledVector(p.vel, dt);
    p.mesh.scale.multiplyScalar(0.96);
    if (p.life <= 0) {
      scene.remove(p.mesh);
      particles.splice(i, 1);
    }
  }
}

function updateWaves(dt) {
  if (state.toSpawn > 0) {
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      spawnEnemy();
      state.toSpawn -= 1;
      state.spawnTimer = Math.max(0.35, 1.1 - state.wave * 0.05);
    }
    return;
  }

  if (enemies.length === 0) {
    state.waveClearDelay += dt;
    if (state.waveClearDelay > 1.6) {
      state.wave += 1;
      state.score += 250;
      state.reserve = Math.min(CFG.maxReserve, state.reserve + 20);
      beginWave();
    }
  }
}

function updateHud() {
  el.wave.textContent = String(state.wave);
  el.kills.textContent = String(state.kills);
  el.score.textContent = String(state.score);
  el.ammo.textContent = String(state.ammo);
  el.reserve.textContent = String(state.reserve);
  el.hpText.textContent = String(Math.ceil(state.hp));
  const ratio = state.hp / CFG.maxHp;
  el.hpFill.style.transform = `scaleX(${Math.max(0, ratio)})`;
  el.hpFill.parentElement.classList.toggle("low", ratio < 0.35);
}

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}

function resetGame() {
  for (const e of enemies) scene.remove(e.mesh);
  enemies.length = 0;
  for (const p of pickups) scene.remove(p.mesh);
  pickups.length = 0;
  for (const p of particles) scene.remove(p.mesh);
  particles.length = 0;
  projectiles.length = 0;

  state.hp = CFG.maxHp;
  state.ammo = CFG.magSize;
  state.reserve = CFG.maxReserve;
  state.reloading = false;
  state.reloadT = 0;
  state.fireCooldown = 0;
  state.wave = 1;
  state.kills = 0;
  state.score = 0;
  state.yaw = 0;
  state.pitch = 0;
  state.vel.set(0, 0, 0);
  state.onGround = true;
  camera.position.set(0, CFG.eyeHeight, 8);
  camera.rotation.set(0, 0, 0);
  beginWave();
  updateHud();
}

function startGame() {
  resetGame();
  overlay.classList.add("hidden");
  gameoverOverlay.classList.add("hidden");
  pauseOverlay.classList.add("hidden");
  hud.classList.remove("hidden");
  state.playing = true;
  state.paused = false;
  canvas.requestPointerLock();
}

function pauseGame() {
  if (!state.playing) return;
  state.paused = true;
  pauseOverlay.classList.remove("hidden");
  document.exitPointerLock();
}

function resumeGame() {
  if (!state.playing) return;
  state.paused = false;
  pauseOverlay.classList.add("hidden");
  canvas.requestPointerLock();
}

function endGame() {
  state.playing = false;
  state.paused = false;
  hud.classList.add("hidden");
  pauseOverlay.classList.add("hidden");
  el.finalWave.textContent = String(state.wave);
  el.finalKills.textContent = String(state.kills);
  el.finalScore.textContent = String(state.score);
  gameoverOverlay.classList.remove("hidden");
  document.exitPointerLock();
}

function onPointerLockChange() {
  state.locked = document.pointerLockElement === canvas;
  if (!state.locked && state.playing && !state.paused && state.hp > 0) {
    pauseGame();
  }
}

function onMouseMove(e) {
  if (!state.locked || !state.playing || state.paused) return;
  state.yaw -= e.movementX * CFG.mouseSens;
  state.pitch -= e.movementY * CFG.mouseSens;
  state.pitch = THREE.MathUtils.clamp(state.pitch, -1.4, 1.4);
}

function tick() {
  const dt = Math.min(0.033, clock.getDelta());

  if (state.playing && !state.paused) {
    state.fireCooldown = Math.max(0, state.fireCooldown - dt);
    state.iFrames = Math.max(0, state.iFrames - dt);
    if (state.reloading) {
      state.reloadT -= dt;
      if (state.reloadT <= 0) finishReload();
    }

    updatePlayer(dt);
    updateEnemies(dt);
    updatePickups(dt);
    updateParticles(dt);
    updateWaves(dt);

    if (state.hitMarkerT > 0) {
      state.hitMarkerT -= dt;
      if (state.hitMarkerT <= 0) hitMarker.classList.remove("show");
    }
    if (state.damageT > 0) {
      state.damageT -= dt;
      if (state.damageT <= 0) damageFlash.classList.remove("on");
    }
  }

  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

buildArena();
camera.position.set(0, CFG.eyeHeight, 8);
resize();
updateHud();
requestAnimationFrame(tick);

window.addEventListener("resize", resize);
document.addEventListener("pointerlockchange", onPointerLockChange);
document.addEventListener("mousemove", onMouseMove);

window.addEventListener("keydown", (e) => {
  state.keys.add(e.code);
  if (e.code === "KeyR") startReload();
  if (e.code === "Escape" && state.playing) {
    if (state.paused) resumeGame();
    else pauseGame();
  }
});
window.addEventListener("keyup", (e) => state.keys.delete(e.code));
window.addEventListener("mousedown", (e) => {
  if (e.button === 0) tryShoot();
});

startBtn.addEventListener("click", startGame);
resumeBtn.addEventListener("click", resumeGame);
retryBtn.addEventListener("click", startGame);
