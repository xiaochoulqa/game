/* 云上星芽 · 主循环与玩法 */
(function () {
  'use strict';

  const LEVEL = window.LEVEL;
  const D = window.EGGY_DATA;
  const S = window.gameSound;

  const GRAVITY = 26;
  const MOVE_SPEED = 6.8;
  const JUMP_V = 10.4;
  const DOUBLE_JUMP_V = 9.2;
  const SPRING_V = 16.2;
  const PLAYER_R = 0.34;
  const CAM_OFFSET = new THREE.Vector3(3.6, 7.0, 8.8);
  const LOOK_AHEAD = new THREE.Vector3(0, 1.1, -2.2);

  const $ = (id) => document.getElementById(id);
  const canvas = $('scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.1, 900);
  camera.position.set(4.2, 9, 14);

  let eggy, world;
  let state = 'loading';
  const keys = Object.create(null);
  const touchInput = { x: 0, z: 0, jumpQueued: false };

  const player = {
    pos: new THREE.Vector3(0, 0, 3),
    vel: new THREE.Vector3(),
    grounded: true,
    ground: null,
    jumpsLeft: 2,
    coyote: 0,
    jumpBuffer: 0,
    idleTime: 0,
    yaw: 0.39,
  };
  const stats = { dews: 0, buds: 0, falls: 0, time: 0, combo: 0, comboTimer: 0, maxCombo: 0 };
  let bloomed = new Set();
  let activeCheckpoint = 'P00';
  let respawnPos = new THREE.Vector3(0, 0, 3);
  let finaleTimer = 0;
  let toastTimer = 0;
  let moodState = 'normal';
  let skinIndex = 0;
  const moodURIs = { normal: [], jump: [] };

  function show(id, on) { $(id).classList.toggle('visible', !!on); }
  function formatTime(sec) {
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }
  function toast(msg, dur) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    toastTimer = dur || 1.8;
  }
  function flash() {
    const el = $('flash');
    el.classList.add('show');
    setTimeout(() => el.classList.remove('show'), 90);
  }
  function updateHUD() {
    $('stat-dew').textContent = stats.dews;
    $('stat-dew-total').textContent = LEVEL.dews.length;
    $('stat-bud').textContent = stats.buds;
    $('timer').textContent = formatTime(stats.time);
    const pct = THREE.MathUtils.clamp((-player.pos.z + 3) / 109.2, 0, 1);
    $('progress-fill').style.width = (pct * 100).toFixed(1) + '%';
    const z = -player.pos.z;
    $('zone-name').textContent = z < 37 ? '晨露草甸' : z < 72 ? '风铃云桥' : '星夜树冠';
  }
  function setMood(m) {
    if (moodState === m) return;
    moodState = m;
    $('mood-bubble').classList.toggle('jump', m === 'jump');
    $('mood-label').textContent = m === 'jump' ? '跳跃' : '常态';
    $('mood-img').src = moodURIs[m][skinIndex] || (m === 'jump' ? D.skinJump : D.skinNormal);
  }
  function buildMoodImages() {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const ctx = c.getContext('2d');
      for (let i = 0; i < 4; i++) {
        for (let row = 0; row < 2; row++) {
          ctx.clearRect(0, 0, 256, 256);
          ctx.drawImage(img, i * 256, row * 512, 256, 256, 0, 0, 256, 256);
          moodURIs[row === 0 ? 'normal' : 'jump'][i] = c.toDataURL();
        }
      }
      setMood(moodState);
      $('mood-img').src = moodURIs.normal[skinIndex];
    };
    img.src = D.atlas;
  }
  function buildSkinChips() {
    ['title-skins', 'pause-skins'].forEach((id) => {
      const box = $(id);
      box.innerHTML = '';
      eggy.variants.forEach((v, i) => {
        const el = document.createElement('div');
        el.className = 'skin-chip' + (i === skinIndex ? ' active' : '');
        el.dataset.skin = i;
        el.title = v.name;
        el.onclick = () => {
          S.unlock(); S.click();
          skinIndex = i;
          eggy.setVariant(i);
          setMood(moodState);
          document.querySelectorAll('.skin-chip').forEach((c) => c.classList.toggle('active', +c.dataset.skin === i));
        };
        box.appendChild(el);
      });
    });
  }

  function resetLevel() {
    stats.dews = 0; stats.buds = 0; stats.falls = 0; stats.time = 0;
    stats.combo = 0; stats.comboTimer = 0; stats.maxCombo = 0;
    bloomed = new Set();
    activeCheckpoint = 'P00';
    const start = LEVEL.byId.P00;
    respawnPos.set(start.x, start.y, start.z + 0.4);
    player.pos.copy(respawnPos);
    player.vel.set(0, 0, 0);
    player.grounded = true;
    player.ground = start;
    player.jumpsLeft = 2;
    player.coyote = 0.14;
    player.jumpBuffer = 0;
    player.idleTime = 1;
    player.yaw = 0.39;
    world.lanternControllers.forEach((l) => l.reset());
    world.dewObjects.forEach((d) => { d.visible = true; d.userData.collected = false; });
    world.budControllers.forEach((b) => b.ctrl.bloomReset());
    eggy.setWaveLoop(false);
    eggy.resetPose();
    eggy.root.position.copy(player.pos);
    eggy.root.rotation.y = player.yaw;
    setMood('normal');
    updateHUD();
  }

  function startGame() {
    S.unlock(); S.click();
    resetLevel();
    state = 'playing';
    show('title', false); show('pause', false); show('result', false);
    $('hud').classList.add('visible');
    if (window.matchMedia('(pointer:coarse)').matches) $('touch').classList.add('visible');
    toast('跟着星露，一路向云海深处出发 ✦', 2.4);
  }
  function goHome() {
    S.click();
    state = 'title';
    show('pause', false); show('result', false); show('title', true);
    $('hud').classList.remove('visible');
    $('touch').classList.remove('visible');
    resetLevel();
    eggy.setWaveLoop(true);
    eggy.playWave();
  }
  function togglePause() {
    if (state === 'playing') {
      state = 'paused';
      show('pause', true);
      $('touch').classList.remove('visible');
    } else if (state === 'paused') {
      state = 'playing';
      show('pause', false);
      if (window.matchMedia('(pointer:coarse)').matches) $('touch').classList.add('visible');
    }
  }

  function triggerFinale() {
    if (state !== 'playing') return;
    state = 'finale';
    finaleTimer = 0;
    player.vel.set(0, 0, 0);
    eggy.resetPose();
    eggy.setWaveLoop(false);
    eggy.playWave();
    world.setGreatTreeIgnite();
    S.win();
    const peak = player.pos.clone().add(new THREE.Vector3(0, 3, -1));
    world.particles.burst(peak, 0xffe4a3, 90, { speed: 6, life: 1.6, size: 0.9, up: 3 });
    toast('星芽之树，亮起来了！', 2.6);
    $('touch').classList.remove('visible');
  }
  function showResult() {
    state = 'result';
    const score = stats.dews * 10 + stats.buds * 35 + Math.max(0, 600 - Math.floor(stats.time) * 2) - stats.falls * 20;
    const grade = score >= 950 ? 'S' : score >= 720 ? 'A' : score >= 480 ? 'B' : 'C';
    $('grade').textContent = grade;
    $('res-dew').textContent = stats.dews + ' / ' + LEVEL.dews.length;
    $('res-bud').textContent = stats.buds + ' / 8';
    $('res-time').textContent = formatTime(stats.time);
    $('res-fall').textContent = stats.falls;
    show('result', true);
  }

  function respawn() {
    stats.falls++;
    stats.combo = 0;
    const p = LEVEL.byId[activeCheckpoint];
    player.pos.set(p.x, p.y + 0.2, p.z);
    if (p.move) player.pos.x += Math.sin(perfTime * p.move.speed + p.move.phase) * p.move.amp * (p.move.axis === 'x' ? 1 : 0);
    player.vel.set(0, 0, 0);
    player.grounded = false;
    player.ground = null;
    player.jumpsLeft = 2;
    S.fall();
    flash();
    toast('回到暖灯旁，再试一次～', 1.5);
  }

  function angleLerp(a, b, t) {
    return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
  }

  let perfTime = 0;
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.035, (now - last) / 1000);
    last = now;
    perfTime += dt;

    // 移动平台
    LEVEL.platforms.forEach((p) => {
      if (!p.move) { p.currX = p.x; p.currY = p.y; p.currZ = p.z; p.dx = 0; p.dz = 0; return; }
      const off = Math.sin(perfTime * p.move.speed + p.move.phase) * p.move.amp;
      const nx = p.move.axis === 'x' ? p.x + off : p.x;
      const nz = p.move.axis === 'z' ? p.z + off : p.z;
      p.dx = nx - (p.currX == null ? nx : p.currX);
      p.dz = nz - (p.currZ == null ? nz : p.currZ);
      p.currX = nx; p.currY = p.y; p.currZ = nz;
      const g = world.islandObjects.get(p.id);
      if (g) g.position.set(nx, p.y, nz);
    });

    if (state === 'playing') {
      stats.time += dt;
      let ix = touchInput.x, iz = touchInput.z;
      if (keys.KeyA || keys.ArrowLeft) ix -= 1;
      if (keys.KeyD || keys.ArrowRight) ix += 1;
      if (keys.KeyW || keys.ArrowUp) iz -= 1;
      if (keys.KeyS || keys.ArrowDown) iz += 1;
      const ilen = Math.hypot(ix, iz);
      if (ilen > 1) { ix /= ilen; iz /= ilen; }
      const inputMag = Math.min(1, ilen);

      // 随移动平台移动
      if (player.grounded && player.ground && player.ground.move) {
        player.pos.x += player.ground.dx;
        player.pos.z += player.ground.dz;
      }
      const accel = player.grounded ? 34 : 20;
      const tx = ix * MOVE_SPEED, tz = iz * MOVE_SPEED;
      const k = Math.min(1, accel * dt / MOVE_SPEED);
      player.vel.x += (tx - player.vel.x) * k;
      player.vel.z += (tz - player.vel.z) * k;
      if (inputMag < 0.05) {
        const damp = Math.exp(-(player.grounded ? 12 : 3.5) * dt);
        player.vel.x *= damp; player.vel.z *= damp;
      }

      if (player.grounded) player.coyote = 0.14;
      else player.coyote = Math.max(0, player.coyote - dt);
      if (keys.Space || touchInput.jumpQueued) {
        player.jumpBuffer = 0.15;
        touchInput.jumpQueued = false;
      } else player.jumpBuffer = Math.max(0, player.jumpBuffer - dt);

      if (player.jumpBuffer > 0) {
        if (player.grounded || player.coyote > 0) {
          player.vel.y = JUMP_V;
          player.grounded = false; player.ground = null;
          player.jumpsLeft = 1; player.coyote = 0; player.jumpBuffer = 0;
          eggy.pulseSquash(0.8);
          world.particles.burst(player.pos.clone().add(new THREE.Vector3(0, 0.1, 0)), 0xfff3dc, 10, { speed: 2.2, life: 0.5, size: 0.42, up: 0.5 });
          S.jump();
        } else if (player.jumpsLeft > 0) {
          player.vel.y = DOUBLE_JUMP_V;
          player.jumpsLeft = 0; player.jumpBuffer = 0;
          eggy.pulseSquash(0.7);
          world.particles.burst(player.pos.clone().add(new THREE.Vector3(0, 0.2, 0)), 0xffd8a8, 18, { speed: 3.6, life: 0.65, size: 0.5, up: 0.3 });
          S.doubleJump();
        }
      }

      const prevY = player.pos.y;
      const prevVY = player.vel.y;
      player.vel.y -= GRAVITY * dt;
      player.pos.addScaledVector(player.vel, dt);

      // 平台落地检测
      let landed = null;
      for (const p of LEVEL.platforms) {
        const dx = player.pos.x - p.currX, dz = player.pos.z - p.currZ;
        const rad = p.r + PLAYER_R;
        if (dx * dx + dz * dz > rad * rad) continue;
        if (prevY >= p.currY - 0.16 && player.pos.y <= p.currY + 0.08 && player.vel.y <= 0.2) {
          if (!landed || p.currY > landed.currY) landed = p;
        }
      }
      if (landed) {
        const impact = -prevVY;
        player.pos.y = landed.currY;
        player.vel.y = 0;
        player.grounded = true;
        player.ground = landed;
        player.jumpsLeft = 2;
        if (impact > 3) {
          eggy.pulseSquash(-Math.min(1.1, impact * 0.07));
          world.particles.burst(player.pos.clone().add(new THREE.Vector3(0, 0.06, 0)), 0xfff0db, 12, { speed: 2.6, life: 0.5, size: 0.4, up: 0.2 });
          S.land();
        }
        if (landed.kind === 'spring') {
          player.vel.y = SPRING_V;
          player.grounded = false; player.ground = null;
          player.jumpsLeft = 1;
          const mush = world.mushroomControllers.get(landed.id);
          if (mush) mush.bounce();
          eggy.pulseSquash(1.2);
          world.particles.burst(player.pos.clone().add(new THREE.Vector3(0, 0.4, 0)), 0xff9d8f, 26, { speed: 4.2, life: 0.8, size: 0.6, up: 2.2 });
          S.spring();
        } else if ((landed.kind === 'bud' || landed.bud) && !bloomed.has(landed.id)) {
          bloomed.add(landed.id);
          stats.buds++;
          const b = world.budControllers.find((x) => x.id === landed.id);
          if (b) b.ctrl.bloom();
          world.particles.burst(new THREE.Vector3(landed.currX, landed.currY + 0.6, landed.currZ), 0xffb5ce, 34, { speed: 3.6, life: 1.1, size: 0.7, up: 2.0 });
          world.particles.burst(new THREE.Vector3(landed.currX, landed.currY + 0.6, landed.currZ), 0xffe29a, 18, { speed: 2.6, life: 1.2, size: 0.55, up: 2.4 });
          S.bloom();
          toast('花苞绽放  ✿ ' + stats.buds + ' / 8', 1.5);
        } else if (landed.kind === 'checkpoint' && activeCheckpoint !== landed.id) {
          activeCheckpoint = landed.id;
          respawnPos.set(landed.currX, landed.currY, landed.currZ);
          const l = world.lanternControllers.get(landed.id);
          if (l) l.lightUp();
          world.particles.burst(new THREE.Vector3(landed.currX - landed.r * 0.42, landed.currY + 1.5, landed.currZ), 0xffd28a, 24, { speed: 2.5, life: 1.0, size: 0.6, up: 1.5 });
          S.checkpoint();
          toast('暖灯已点亮 · 检查点', 1.6);
        } else if (landed.kind === 'summit') {
          triggerFinale();
        }
      } else {
        player.grounded = false;
        player.ground = null;
      }

      // 星露收集
      const pcy = player.pos.y + 0.62;
      for (const d of world.dewObjects) {
        if (d.userData.collected) continue;
        const dx = d.position.x - player.pos.x;
        const dy = d.position.y - pcy;
        const dz = d.position.z - player.pos.z;
        if (dx * dx + dy * dy + dz * dz < 1.05 * 1.05) {
          d.userData.collected = true;
          d.visible = false;
          stats.dews++;
          stats.combo++;
          stats.comboTimer = 3.2;
          stats.maxCombo = Math.max(stats.maxCombo, stats.combo);
          world.particles.burst(d.position, 0xffe29a, 16, { speed: 3.2, life: 0.75, size: 0.55, up: 1.4 });
          S.collect(stats.combo);
          if (stats.combo >= 3) {
            const ce = $('combo');
            ce.textContent = '连拾 × ' + stats.combo;
            ce.classList.add('show');
            clearTimeout(ce._t);
            ce._t = setTimeout(() => ce.classList.remove('show'), 900);
          }
        }
      }
      if (stats.comboTimer > 0) {
        stats.comboTimer -= dt;
        if (stats.comboTimer <= 0) stats.combo = 0;
      }
      if (player.pos.y < -9) respawn();

      // 角色朝向：移动时朝向速度方向并略微偏向镜头，静止时正面朝向镜头
      const speed = Math.hypot(player.vel.x, player.vel.z);
      if (speed > 0.45) player.idleTime = 0;
      else player.idleTime += dt;
      const camYaw = Math.atan2(CAM_OFFSET.x, CAM_OFFSET.z);
      let targetYaw = camYaw;
      if (player.idleTime < 0.35 && speed > 0.45) {
        const moveYaw = Math.atan2(player.vel.x, player.vel.z);
        const bias = player.grounded ? 0.32 : 0.48;
        targetYaw = angleLerp(moveYaw, camYaw, bias);
      }
      player.yaw = angleLerp(player.yaw, targetYaw, Math.min(1, dt * 7));
      setMood(player.grounded ? 'normal' : 'jump');
      updateHUD();
    } else if (state === 'finale') {
      finaleTimer += dt;
      player.yaw = angleLerp(player.yaw, Math.atan2(CAM_OFFSET.x, CAM_OFFSET.z), Math.min(1, dt * 4));
      if (Math.random() < dt * 14) {
        const summit = LEVEL.byId.P20;
        world.particles.burst(new THREE.Vector3(summit.x + (Math.random() - 0.5) * 5, summit.y + 1, summit.z - 0.6 + (Math.random() - 0.5) * 4),
          [0xffe4a3, 0xffb5ce, 0xc9b8ff][Math.floor(Math.random() * 3)], 6,
          { speed: 2.2, life: 1.8, size: 0.7, up: 3.4, spread: 0.8 });
      }
      if (finaleTimer > 2.6) showResult();
    } else if (state === 'title') {
      player.yaw = angleLerp(player.yaw, Math.atan2(CAM_OFFSET.x, CAM_OFFSET.z), Math.min(1, dt * 3));
    }

    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0) $('toast').classList.remove('show');
    }

    // 更新角色
    eggy.root.position.copy(player.pos);
    eggy.root.rotation.y = player.yaw;
    const movingSpeed = state === 'playing' ? Math.hypot(player.vel.x, player.vel.z) : 0;
    eggy.update(dt, {
      speed: movingSpeed,
      vy: player.vel.y,
      grounded: player.grounded,
      finale: state === 'finale' || state === 'result' || state === 'title',
    });

    // 相机
    const camTarget = new THREE.Vector3();
    if (state === 'title') {
      const a = Math.sin(perfTime * 0.28) * 0.5;
      camTarget.set(player.pos.x + 1.8 + a, player.pos.y + 2.7, player.pos.z + 5.8);
    } else if (state === 'finale' || state === 'result') {
      camTarget.set(player.pos.x + 5.5, player.pos.y + 5.2, player.pos.z + 8.5);
    } else {
      camTarget.copy(player.pos).add(CAM_OFFSET);
      camTarget.x += player.vel.x * 0.16;
      camTarget.z += player.vel.z * 0.16;
    }
    camera.position.lerp(camTarget, 1 - Math.exp(-(state === 'title' ? 2.5 : 4.5) * dt));
    const look = new THREE.Vector3();
    if (state === 'title') look.set(player.pos.x - 0.55, player.pos.y + 1.15, player.pos.z);
    else if (state === 'finale' || state === 'result') look.set(player.pos.x - 0.2, player.pos.y + 2.2, player.pos.z - 1.2);
    else look.copy(player.pos).add(LOOK_AHEAD);
    camera.lookAt(look);

    world.update(dt, perfTime, player.pos);
    renderer.render(scene, camera);
  }

  // 输入
  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
    if (e.code === 'KeyM') toggleMute();
    if (e.code === 'Enter' && state === 'title') startGame();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  function toggleMute() {
    S.unlock();
    S.setMuted(!S.muted);
    const icon = S.muted ? '🔇' : '🔊';
    $('btn-mute').textContent = icon;
    $('btn-mute-title').textContent = icon;
  }
  $('btn-mute').onclick = toggleMute;
  $('btn-mute-title').onclick = toggleMute;
  $('btn-start').onclick = startGame;
  $('btn-pause').onclick = togglePause;
  $('btn-resume').onclick = togglePause;
  $('btn-restart-pause').onclick = startGame;
  $('btn-home').onclick = goHome;
  $('btn-replay').onclick = startGame;
  $('btn-result-home').onclick = goHome;

  // 触控摇杆
  const joy = $('joystick'), knob = $('knob');
  let joyId = null, joyBase = { x: 0, y: 0 };
  joy.addEventListener('pointerdown', (e) => {
    joyId = e.pointerId; joy.setPointerCapture(e.pointerId);
    const r = joy.getBoundingClientRect();
    joyBase = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    moveJoy(e);
  });
  joy.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) moveJoy(e); });
  function moveJoy(e) {
    const dx = e.clientX - joyBase.x, dy = e.clientY - joyBase.y;
    const dist = Math.hypot(dx, dy), max = 42;
    const k = dist > max ? max / dist : 1;
    knob.style.transform = `translate(${dx * k}px,${dy * k}px)`;
    touchInput.x = (dx * k) / max;
    touchInput.z = (dy * k) / max;
  }
  function endJoy(e) {
    if (e.pointerId !== joyId) return;
    joyId = null;
    knob.style.transform = 'translate(0,0)';
    touchInput.x = 0; touchInput.z = 0;
  }
  joy.addEventListener('pointerup', endJoy);
  joy.addEventListener('pointercancel', endJoy);
  $('touch-jump').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    touchInput.jumpQueued = true;
  });

  // 初始化
  Promise.all([window.createEggy(renderer)]).then(([e]) => {
    eggy = e;
    scene.add(eggy.root);
    world = window.buildWorld(scene, renderer, LEVEL);
    buildMoodImages();
    buildSkinChips();
    resetLevel();
    eggy.setWaveLoop(true);
    eggy.playWave();
    $('load-text').textContent = '浮岛已苏醒';
    setTimeout(() => {
      show('loading', false);
      if (location.search.includes('play=1')) startGame();
      else { show('title', true); state = 'title'; }
    }, 350);
    requestAnimationFrame(frame);
  }).catch((err) => {
    console.error(err);
    $('load-text').textContent = '加载失败：' + err.message;
  });
})();
