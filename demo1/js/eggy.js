/* 蛋仔角色：从原始蒙皮数据重建骨骼网格、动画片段与表情切换 */
(function () {
  'use strict';

  function decodeBase64(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  function loadTexture(src, renderer) {
    return new Promise((resolve, reject) => {
      new THREE.TextureLoader().load(src, (tex) => {
        tex.flipY = false;
        tex.encoding = THREE.sRGBEncoding;
        tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        tex.needsUpdate = true;
        resolve(tex);
      }, undefined, reject);
    });
  }

  function createEggy(renderer) {
    const D = window.EGGY_DATA;
    const ab = decodeBase64(D.binB64);
    const json = D.json;
    const m = json.mesh;
    const f32 = (o, n) => new Float32Array(ab, o, n);
    const u8 = (o, n) => new Uint8Array(ab, o, n);
    const u16 = (o, n) => new Uint16Array(ab, o, n);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(f32(m.position[0], m.position[1]), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(f32(m.normal[0], m.normal[1]), 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(f32(m.uv[0], m.uv[1]), 2));
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(u8(m.skinIndex[0], m.skinIndex[1]), 4));
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(u8(m.skinWeight[0], m.skinWeight[1]), 4, true));
    geometry.setIndex(new THREE.BufferAttribute(u16(m.index[0], m.index[1]), 1));
    geometry.computeBoundingSphere();

    const bi = f32(json.boneInverses[0], json.boneInverses[1]);
    const inverses = json.bones.map((_, i) => new THREE.Matrix4().fromArray(bi, i * 16));

    const clips = json.clips.map((c) => new THREE.AnimationClip(
      c.name,
      c.duration,
      c.tracks.map((t) => {
        const Cls = t.path === 'quaternion' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
        return new Cls('.bones[' + t.bone + '].' + t.path, f32(t.times[0], t.times[1]), f32(t.values[0], t.values[1]));
      })
    ));

    const bones = json.bones.map((b, i) => {
      const bone = new THREE.Bone();
      bone.name = b.name || 'bone_' + i;
      bone.position.fromArray(b.position);
      bone.quaternion.fromArray(b.quaternion);
      bone.scale.fromArray(b.scale || [1, 1, 1]);
      return bone;
    });

    const root = new THREE.Group();
    root.name = 'eggyRoot';
    const scaleGroup = new THREE.Group();
    scaleGroup.name = 'eggySquash';
    root.add(scaleGroup);

    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.46,
      metalness: 0.0,
      side: THREE.FrontSide,
    });
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.name = 'Eggy';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    json.bones.forEach((b, i) => {
      if (b.parent >= 0) bones[b.parent].add(bones[i]);
      else scaleGroup.add(bones[i]);
    });
    scaleGroup.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
    mesh.position.y = -json.sourceGroundY;
    scaleGroup.add(mesh);
    scaleGroup.scale.setScalar(0.72);

    const mixer = new THREE.AnimationMixer(mesh);
    const actions = new Map();
    clips.forEach((c) => actions.set(c.name, mixer.clipAction(c)));
    const idle = actions.get('idle_default');
    const run = actions.get('run1');
    const jump1 = actions.get('jump1_1');
    const jump2 = actions.get('jump1_2');
    const jump3 = actions.get('jump1_3');
    const wave = actions.get('wave');
    wave.setLoop(THREE.LoopOnce, 1);
    wave.clampWhenFinished = true;

    // 表情贴图：skin_0_0 = 常态睁眼，skin_1_0 = 跳跃闭眼；另有 4 色图集换装
    const textures = {};
    const variants = [
      { id: 'yellow', name: '蛋小黄' },
      { id: 'blue', name: '蛋小蓝' },
      { id: 'black', name: '蛋小黑' },
      { id: 'pink', name: '蛋小粉' },
    ];

    return Promise.all([
      loadTexture(D.skinNormal, renderer),
      loadTexture(D.skinJump, renderer),
      loadTexture(D.atlas, renderer),
    ]).then(([normalTex, jumpTex, atlasTex]) => {
      textures.normal = normalTex;
      textures.jump = jumpTex;
      textures.atlas = atlasTex;

      function makeVariantTex(atlas, idx, row) {
        const t = atlas.clone();
        t.repeat.set(0.25, 0.5);
        t.offset.set(idx * 0.25, row * 0.5);
        t.needsUpdate = true;
        return t;
      }
      variants.forEach((v, idx) => {
        v.normal = idx === 0 ? normalTex : makeVariantTex(atlasTex, idx, 0);
        v.jump = idx === 0 ? jumpTex : makeVariantTex(atlasTex, idx, 1);
      });

      let variantIndex = 0;
      let currentClip = 'idle_default';
      let expression = 'normal';
      let squashVel = 0;
      let squash = 0;

      function setVariant(idx) {
        variantIndex = ((idx % variants.length) + variants.length) % variants.length;
        applyExpression();
        return variants[variantIndex];
      }
      function applyExpression() {
        const v = variants[variantIndex];
        const desired = expression;
        material.map = desired === 'jump' ? v.jump : v.normal;
        material.needsUpdate = true;
      }
      function setExpression(e) {
        if (expression === e) return;
        expression = e;
        applyExpression();
      }
      function play(name, fade) {
        if (currentClip === name) return;
        const next = actions.get(name);
        if (!next) return;
        const prev = actions.get(currentClip);
        next.reset();
        next.enabled = true;
        next.setEffectiveWeight(1);
        next.play();
        if (prev && fade > 0) prev.crossFadeTo(next, fade, false);
        else if (prev) prev.stop();
        currentClip = name;
      }
      function pulseSquash(amount) {
        squashVel += amount;
      }

      function update(dt, state) {
        // state: { speed, vy, grounded, jumping, finale }
        const moving = state.speed > 0.45;
        if (state.finale) {
          play('wave', 0.2);
        } else if (!state.grounded) {
          if (state.vy > 3.2) play('jump1_1', 0.08);
          else if (state.vy > -2.5) play('jump2', 0.09);
          else play('jump3', 0.09);
        } else if (moving) {
          play('run1', 0.12);
          run.timeScale = Math.min(1.65, 0.75 + state.speed * 0.13);
        } else {
          play('idle_default', 0.18);
        }

        if (state.vy > 0 || !state.grounded) {
          setExpression('jump');
        } else {
          setExpression('normal');
        }

        // 弹性挤压：起跳拉长、落地压扁
        const target = 0;
        squashVel += (target - squash) * 62 * dt;
        squashVel *= Math.exp(-9 * dt);
        squash += squashVel * dt;
        squash = THREE.MathUtils.clamp(squash, -0.28, 0.28);
        const sy = 1 + squash;
        const sxz = 1 - squash * 0.55;
        scaleGroup.scale.set(0.72 * sxz, 0.72 * sy, 0.72 * sxz);

        mixer.update(dt);
      }

      applyExpression();
      idle.play();

      return {
        root,
        mesh,
        variants,
        setVariant,
        getVariant: () => variants[variantIndex],
        setExpression,
        pulseSquash,
        update,
        setWaveLoop: (loop) => {
          wave.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
          wave.clampWhenFinished = !loop;
        },
        playWave: () => { play('wave', 0.18); },
        resetPose: () => { play('idle_default', 0); idle.reset().play(); },
      };
    });
  }

  window.createEggy = createEggy;
})();
