/* 云上星芽：场景、氛围、浮岛与粒子系统 */
(function () {
  'use strict';

  const PALETTES = [
    { grass: 0x76c99a, grassHi: 0x96dfb1, rim: 0xf7e4c8, rock: 0xb9856e, flowers: [0xf2766a, 0xf7c24b, 0xfff0dc, 0xf08fb4] },
    { grass: 0x6fc4be, grassHi: 0x90ddd4, rim: 0xf7e7d2, rock: 0xa87b90, flowers: [0xa88ee8, 0xf5cf72, 0xfbe9e2, 0x74bfe8] },
    { grass: 0x9989cf, grassHi: 0xb8a8e6, rim: 0xf4d9c0, rock: 0x776394, flowers: [0xf7c266, 0xef92b8, 0xc9b2f5, 0xfae5c4] },
    { grass: 0xeeb3a6, grassHi: 0xf8cebf, rim: 0xfff2df, rock: 0xc29284, flowers: [0xff8f9e, 0xffd46a, 0xfff5e6, 0xf6a8cf] },
    { grass: 0x8ab8e0, grassHi: 0xb2d6f5, rim: 0xf0f6ff, rock: 0x7b89ab, flowers: [0xffe08a, 0xbfe4ff, 0xf4ecff, 0xa9d8f5] },
  ];
  const SKY_DAY = { top: new THREE.Color(0x4e94c8), mid: new THREE.Color(0xf0a681), bottom: new THREE.Color(0xf7d6b7), sun: new THREE.Color(0xffd79b), fog: new THREE.Color(0xe8b79e) };
  const SKY_NIGHT = { top: new THREE.Color(0x1b214e), mid: new THREE.Color(0x8d4d76), bottom: new THREE.Color(0xd99282), sun: new THREE.Color(0xffcaa0), fog: new THREE.Color(0x7a5272) };

  function seeded(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function radialTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.28, 'rgba(255,255,255,0.75)');
    gr.addColorStop(0.65, 'rgba(255,255,255,0.18)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  class Particles {
    constructor(scene, maxCount, tex) {
      this.max = maxCount;
      this.pos = new Float32Array(maxCount * 3);
      this.col = new Float32Array(maxCount * 3);
      this.size = new Float32Array(maxCount);
      this.alpha = new Float32Array(maxCount);
      this.vel = new Float32Array(maxCount * 3);
      this.life = new Float32Array(maxCount);
      this.maxLife = new Float32Array(maxCount);
      this.cursor = 0;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
      geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
      const mat = new THREE.ShaderMaterial({
        uniforms: { uMap: { value: tex } },
        vertexShader: `
          attribute vec3 aColor; attribute float aSize; attribute float aAlpha;
          varying vec3 vColor; varying float vAlpha;
          void main(){ vColor=aColor; vAlpha=aAlpha;
            vec4 mv=modelViewMatrix*vec4(position,1.0);
            gl_PointSize=aSize*(260.0/max(1.0,-mv.z));
            gl_Position=projectionMatrix*mv;
          }`,
        fragmentShader: `
          uniform sampler2D uMap; varying vec3 vColor; varying float vAlpha;
          void main(){ float a=texture2D(uMap,gl_PointCoord).a*vAlpha;
            if(a<0.01) discard; gl_FragColor=vec4(vColor,a);
          }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      this.points = new THREE.Points(geo, mat);
      this.points.frustumCulled = false;
      this.geo = geo;
      scene.add(this.points);
    }
    burst(origin, colorHex, count, opts = {}) {
      const c = new THREE.Color(colorHex);
      const speed = opts.speed || 3.2;
      const life = opts.life || 0.85;
      const size = opts.size || 0.5;
      const up = opts.up == null ? 1.2 : opts.up;
      for (let i = 0; i < count; i++) {
        const k = this.cursor % this.max;
        this.cursor++;
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        const s = speed * (0.35 + Math.random() * 0.85);
        this.pos[k * 3] = origin.x + (Math.random() - 0.5) * (opts.spread || 0.3);
        this.pos[k * 3 + 1] = origin.y + (Math.random() - 0.5) * (opts.spread || 0.3);
        this.pos[k * 3 + 2] = origin.z + (Math.random() - 0.5) * (opts.spread || 0.3);
        this.vel[k * 3] = Math.sin(ph) * Math.cos(th) * s;
        this.vel[k * 3 + 1] = Math.abs(Math.cos(ph)) * s * 0.7 + up;
        this.vel[k * 3 + 2] = Math.sin(ph) * Math.sin(th) * s;
        this.col[k * 3] = c.r; this.col[k * 3 + 1] = c.g; this.col[k * 3 + 2] = c.b;
        this.size[k] = size * (0.6 + Math.random() * 0.9);
        this.life[k] = this.maxLife[k] = life * (0.65 + Math.random() * 0.6);
        this.alpha[k] = 1;
      }
    }
    update(dt) {
      for (let i = 0; i < this.max; i++) {
        if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
        this.life[i] -= dt;
        const k = i * 3;
        this.vel[k + 1] -= 4.2 * dt;
        this.pos[k] += this.vel[k] * dt;
        this.pos[k + 1] += this.vel[k + 1] * dt;
        this.pos[k + 2] += this.vel[k + 2] * dt;
        this.vel[k] *= 0.985; this.vel[k + 2] *= 0.985;
        this.alpha[i] = Math.max(0, this.life[i] / this.maxLife[i]);
      }
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.aColor.needsUpdate = true;
      this.geo.attributes.aSize.needsUpdate = true;
      this.geo.attributes.aAlpha.needsUpdate = true;
    }
  }

  function buildWorld(scene, renderer, LEVEL) {
    const root = new THREE.Group();
    root.name = 'levelRoot';
    scene.add(root);
    const texGlow = radialTexture();
    const particles = new Particles(root, 650, texGlow);
    const B = LEVEL.bounds;
    const spanZ = B.maxZ - B.minZ;
    const midZ = (B.maxZ + B.minZ) / 2;
    const baseY = B.minY;

    // 天空渐变球
    const skyUniforms = {
      uTop: { value: SKY_DAY.top.clone() },
      uMid: { value: SKY_DAY.mid.clone() },
      uBottom: { value: SKY_DAY.bottom.clone() },
      uSunColor: { value: SKY_DAY.sun.clone() },
      uSunDir: { value: new THREE.Vector3(-0.42, 0.16, -0.89).normalize() },
    };
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(460, 32, 20),
      new THREE.ShaderMaterial({
        uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false,
        vertexShader: `varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `
          varying vec3 vDir; uniform vec3 uTop,uMid,uBottom,uSunColor,uSunDir;
          void main(){
            vec3 d=normalize(vDir); float h=d.y;
            vec3 col = h>0.0 ? mix(uMid,uTop,pow(clamp(h,0.0,1.0),0.65))
                             : mix(uMid,uBottom,pow(clamp(-h,0.0,1.0),0.55));
            float sd=max(dot(d,normalize(uSunDir)),0.0);
            col+=uSunColor*(pow(sd,42.0)*0.42+pow(sd,6.0)*0.09);
            gl_FragColor=vec4(col,1.0);
          }`,
      })
    );
    sky.frustumCulled = false;
    root.add(sky);

    // 星点（入夜后渐显）
    const starPos = new Float32Array(700 * 3);
    const starSize = new Float32Array(700);
    for (let i = 0; i < 700; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(Math.random() * 0.9 + 0.05);
      const R = 420;
      starPos[i * 3] = Math.sin(ph) * Math.cos(th) * R;
      starPos[i * 3 + 1] = Math.cos(ph) * R;
      starPos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * R;
      starSize[i] = 1.2 + Math.random() * 2.6;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSize, 1));
    const starUniforms = { uOpacity: { value: 0 }, uMap: { value: texGlow }, uTime: { value: 0 } };
    const stars = new THREE.Points(starGeo, new THREE.ShaderMaterial({
      uniforms: starUniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float aSize; varying float vTw; uniform float uTime;
        void main(){ vTw=0.65+0.35*sin(uTime*2.0+position.x*0.05);
          vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=aSize*(320.0/460.0)*8.0; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D uMap; uniform float uOpacity; varying float vTw;
        void main(){ float a=texture2D(uMap,gl_PointCoord).a*uOpacity*vTw; if(a<0.01)discard;
          gl_FragColor=vec4(1.0,0.96,0.86,a); }`,
    }));
    root.add(stars);

    // 灯光
    const hemi = new THREE.HemisphereLight(0xffe4cc, 0x7a6588, 0.62);
    root.add(hemi);
    const sun = new THREE.DirectionalLight(0xffd6a4, 1.15);
    sun.position.set(-18, 28, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 110;
    const S = 26;
    sun.shadow.camera.left = -S; sun.shadow.camera.right = S;
    sun.shadow.camera.top = S; sun.shadow.camera.bottom = -S;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.025;
    root.add(sun);
    root.add(sun.target);
    const fill = new THREE.DirectionalLight(0xa8c8f5, 0.28);
    fill.position.set(16, 12, -20);
    root.add(fill);

    scene.fog = new THREE.FogExp2(SKY_DAY.fog.clone(), 0.0044);

    // 软云材质
    const cloudMatDay = new THREE.MeshStandardMaterial({ color: 0xfff2e8, roughness: 1, metalness: 0, transparent: true, opacity: 0.84 });
    const cloudMatPink = new THREE.MeshStandardMaterial({ color: 0xf6cdcb, roughness: 1, metalness: 0, transparent: true, opacity: 0.72 });
    const cloudGeo = new THREE.SphereGeometry(1, 12, 10);
    const clouds = [];
    const cloudCount = Math.max(30, Math.floor(spanZ * 0.55));
    for (let i = 0; i < cloudCount; i++) {
      const g = new THREE.Group();
      const n = 4 + Math.floor(seeded(i + 2) * 3);
      for (let j = 0; j < n; j++) {
        const m = new THREE.Mesh(cloudGeo, j % 3 === 0 ? cloudMatPink : cloudMatDay);
        const s = 1.4 + seeded(i * 11 + j * 3) * 2.2;
        m.scale.set(s * 1.6, s * 0.62, s * 1.1);
        m.position.set((j - n / 2) * 1.5 + seeded(i + j) * 0.6, seeded(i * 7 + j) * 0.5, (seeded(i * 5 + j) - 0.5) * 1.4);
        g.add(m);
      }
      const side = (seeded(i * 17) < 0.5 ? -1 : 1);
      g.position.set(side * (22 + seeded(i * 3) * 26), baseY - 5 + seeded(i * 9) * 28, B.maxZ + 18 - i * (spanZ + 36) / cloudCount);
      g.userData = { baseX: g.position.x, drift: 0.25 + seeded(i * 13) * 0.5, phase: seeded(i * 19) * 6.28 };
      root.add(g);
      clouds.push(g);
    }
    // 云海底层（保持在浮岛下方较远处）
    const seaCount = Math.max(20, Math.floor(spanZ * 0.35));
    for (let i = 0; i < seaCount; i++) {
      const m = new THREE.Mesh(cloudGeo, cloudMatDay);
      const s = 4 + seeded(i * 23) * 4.5;
      m.scale.set(s * 2.0, s * 0.3, s * 1.6);
      m.position.set((seeded(i * 31) - 0.5) * 80, baseY - 14 - seeded(i * 7) * 3, B.maxZ + 16 - i * (spanZ + 32) / seaCount);
      root.add(m);
    }

    // 共享几何与材质
    const matRim = new THREE.MeshStandardMaterial({ color: 0xfff4de, roughness: 0.7 });
    const matStem = new THREE.MeshStandardMaterial({ color: 0x6dbb86, roughness: 0.9 });
    const matGold = new THREE.MeshStandardMaterial({ color: 0xffe39a, roughness: 0.35, emissive: 0xffb84d, emissiveIntensity: 0.35 });
    const petalGeo = new THREE.SphereGeometry(0.11, 8, 6);
    const stemGeo = new THREE.CylinderGeometry(0.025, 0.035, 0.34, 6);
    const grassGeo = new THREE.ConeGeometry(0.06, 0.32, 5);
    const pebbleGeo = new THREE.DodecahedronGeometry(0.14, 0);
    const zoneMats = PALETTES.map((p) => ({
      grass: new THREE.MeshStandardMaterial({ color: p.grass, roughness: 0.9 }),
      grassHi: new THREE.MeshStandardMaterial({ color: p.grassHi, roughness: 0.88 }),
      rock: new THREE.MeshStandardMaterial({ color: p.rock, roughness: 0.95, flatShading: true }),
      flowerMats: p.flowers.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, emissive: c, emissiveIntensity: 0.08 })),
      tuft: new THREE.MeshStandardMaterial({ color: p.grassHi, roughness: 0.9 }),
    }));

    function makeFlower(zm, scale, colorIdx) {
      const g = new THREE.Group();
      const stem = new THREE.Mesh(stemGeo, matStem);
      stem.position.y = 0.17;
      g.add(stem);
      const mat = zm.flowerMats[colorIdx % zm.flowerMats.length];
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const p = new THREE.Mesh(petalGeo, mat);
        p.scale.set(1, 0.45, 1.5);
        p.position.set(Math.cos(a) * 0.11, 0.35, Math.sin(a) * 0.11);
        p.rotation.y = -a;
        g.add(p);
      }
      const core = new THREE.Mesh(petalGeo, matGold);
      core.scale.setScalar(0.62);
      core.position.y = 0.36;
      g.add(core);
      g.scale.setScalar(scale);
      return g;
    }

    function makeBud(zm) {
      const g = new THREE.Group();
      const petals = [];
      const matPetal = new THREE.MeshStandardMaterial({ color: 0xffb7c8, roughness: 0.5, emissive: 0xff8fab, emissiveIntensity: 0.12, side: THREE.DoubleSide });
      const matCore = new THREE.MeshStandardMaterial({ color: 0xffe28c, roughness: 0.3, emissive: 0xffc04d, emissiveIntensity: 0.45 });
      for (let i = 0; i < 6; i++) {
        const pivot = new THREE.Group();
        pivot.rotation.y = (i / 6) * Math.PI * 2;
        const petal = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), matPetal);
        petal.scale.set(0.55, 1.35, 0.32);
        petal.position.set(0, 0.34, 0.12);
        petal.rotation.x = -0.28;
        pivot.add(petal);
        g.add(pivot);
        petals.push(pivot);
      }
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), matCore);
      core.position.y = 0.3;
      g.add(core);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: texGlow, color: 0xffdf9a, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false }));
      halo.position.y = 0.5; halo.scale.setScalar(2.4);
      g.add(halo);
      let open = 0, target = 0;
      return {
        group: g,
        bloom() { target = 1; },
        bloomReset() { target = 0; open = 0; },
        isOpen: () => target === 1,
        update(dt) {
          open += (target - open) * Math.min(1, dt * 5);
          petals.forEach((p, i) => {
            const wave = Math.sin(performance.now() * 0.002 + i) * 0.03 * open;
            p.children[0].rotation.x = -0.28 - open * 1.05 + wave;
            p.children[0].position.z = 0.12 + open * 0.18;
            p.children[0].position.y = 0.34 - open * 0.08;
            p.children[0].material.emissiveIntensity = 0.12 + open * 0.5;
          });
          core.scale.setScalar(1 + open * 0.85);
          halo.material.opacity = open * 0.55;
          g.position.y = Math.sin(performance.now() * 0.0018) * 0.04 + open * 0.04;
        },
      };
    }

    function makeMushroom() {
      const g = new THREE.Group();
      const stemMat = new THREE.MeshStandardMaterial({ color: 0xfff1df, roughness: 0.8 });
      const capMat = new THREE.MeshStandardMaterial({ color: 0xff7c72, roughness: 0.45, emissive: 0xff5e52, emissiveIntensity: 0.12 });
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.52, 14), stemMat);
      stem.position.y = 0.26; stem.castShadow = true;
      g.add(stem);
      const capGroup = new THREE.Group();
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.78, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), capMat);
      cap.position.y = 0.46; cap.scale.y = 0.85; cap.castShadow = true;
      capGroup.add(cap);
      const dotGeo = new THREE.SphereGeometry(0.1, 8, 6);
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4, rad = 0.2 + (i % 3) * 0.18;
        const dot = new THREE.Mesh(dotGeo, stemMat);
        dot.scale.set(1, 0.35, 1);
        dot.position.set(Math.cos(a) * rad, 0.46 + Math.sqrt(Math.max(0.05, 0.78 * 0.78 - rad * rad)) * 0.85, Math.sin(a) * rad);
        capGroup.add(dot);
      }
      g.add(capGroup);
      let bounceT = 0;
      return {
        group: g,
        bounce() { bounceT = 1; },
        update(dt) {
          bounceT = Math.max(0, bounceT - dt * 3.2);
          const s = 1 - Math.sin(bounceT * Math.PI) * 0.28;
          capGroup.scale.set(1 + (1 - s) * 0.6, s, 1 + (1 - s) * 0.6);
        },
      };
    }

    function makeLantern(isCheckpoint) {
      const g = new THREE.Group();
      const postMat = new THREE.MeshStandardMaterial({ color: 0x8c6b5d, roughness: 0.85 });
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 1.7, 8), postMat);
      post.position.y = 0.85; post.castShadow = true;
      g.add(post);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.55, 8), postMat);
      arm.rotation.z = Math.PI / 2;
      arm.position.set(0.24, 1.65, 0);
      g.add(arm);
      const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff0c2, roughness: 0.3, emissive: 0xffb853, emissiveIntensity: 0.25 });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), bulbMat);
      bulb.position.set(0.46, 1.44, 0);
      g.add(bulb);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: texGlow, color: 0xffd48a, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }));
      halo.position.copy(bulb.position); halo.scale.setScalar(1.05);
      g.add(halo);
      const defaultLit = !isCheckpoint;
      let lit = defaultLit;
      const light = new THREE.PointLight(0xffc478, 0, 7);
      light.position.copy(bulb.position);
      g.add(light);
      return {
        group: g,
        lightUp() { lit = true; },
        reset() { lit = defaultLit; },
        update(t) {
          bulb.material.emissiveIntensity = lit ? 0.9 + Math.sin(t * 3) * 0.12 : 0.22;
          halo.material.opacity = lit ? 0.42 + Math.sin(t * 3) * 0.05 : 0.14;
          light.intensity = lit ? 0.8 : 0.08;
        },
      };
    }

    function makeGreatTree() {
      const g = new THREE.Group();
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8d6a63, roughness: 0.9 });
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.65, 3.6, 10), trunkMat);
      trunk.position.y = 1.8; trunk.castShadow = true;
      g.add(trunk);
      const canopyMats = [];
      const canopyGroup = new THREE.Group();
      const clusters = [
        [0, 4.4, 0, 1.5], [-1.1, 3.9, 0.5, 1.05], [1.15, 4.0, -0.4, 1.1],
        [0.3, 5.3, -0.6, 1.0], [-0.7, 4.9, -0.9, 0.9], [0.9, 3.5, 0.9, 0.85],
      ];
      const ico = new THREE.IcosahedronGeometry(1, 2);
      clusters.forEach(([x, y, z, s], i) => {
        const col = [0xffd79b, 0xffb7cd, 0xc7b5f5, 0xffecb8][i % 4];
        const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.75, emissive: col, emissiveIntensity: 0.05, flatShading: true });
        canopyMats.push(mat);
        const m = new THREE.Mesh(ico, mat);
        m.position.set(x, y, z); m.scale.setScalar(s); m.castShadow = true;
        canopyGroup.add(m);
      });
      g.add(canopyGroup);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: texGlow, color: 0xffdf9a, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false }));
      halo.position.set(0, 4.6, 0); halo.scale.setScalar(10);
      g.add(halo);
      const light = new THREE.PointLight(0xffd28a, 0, 24);
      light.position.set(0, 4.6, 0);
      g.add(light);
      // 悬挂的星灯
      const stars = [];
      const starMat = new THREE.MeshStandardMaterial({ color: 0xffe9a8, roughness: 0.3, emissive: 0xffc45a, emissiveIntensity: 0.15 });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.19, 0), starMat);
        st.position.set(Math.cos(a) * 1.9, 3.3 + Math.sin(i * 2) * 0.5, Math.sin(a) * 1.9);
        g.add(st); stars.push(st);
      }
      let igniteT = 0, target = 0;
      return {
        group: g,
        ignite() { target = 1; },
        update(dt, t) {
          igniteT += (target - igniteT) * Math.min(1, dt * 1.3);
          canopyMats.forEach((m) => { m.emissiveIntensity = 0.05 + igniteT * 0.85; });
          starMat.emissiveIntensity = 0.15 + igniteT * 1.4;
          halo.material.opacity = igniteT * 0.6 + Math.sin(t * 2) * 0.04 * igniteT;
          light.intensity = igniteT * 3.2;
          stars.forEach((s, i) => { s.rotation.y = t * 0.8 + i; s.position.y += Math.sin(t * 1.5 + i) * 0.002; });
          canopyGroup.rotation.y = Math.sin(t * 0.25) * 0.05;
        },
      };
    }

    // 实例化所有浮岛
    const islandObjects = new Map();
    const budControllers = [];
    const mushroomControllers = new Map();
    const lanternControllers = new Map();
    let greatTree = null;

    LEVEL.platforms.forEach((p, idx) => {
      const zm = zoneMats[p.zone];
      const g = new THREE.Group();
      g.position.set(p.x, p.y, p.z);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r * 0.97, 0.42, 32), zm.grass);
      cap.position.y = -0.21; cap.receiveShadow = true; cap.castShadow = true;
      g.add(cap);
      const lawn = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 0.94, p.r * 0.94, 0.06, 32), zm.grassHi);
      lawn.position.y = 0.015; lawn.receiveShadow = true;
      g.add(lawn);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(p.r * 0.985, 0.075, 8, 40), p.zone === 2 ? matRim : matRim);
      rim.rotation.x = Math.PI / 2; rim.position.y = -0.02;
      g.add(rim);
      const depth = p.r * 1.45 + 0.45;
      const rock = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 0.96, p.r * 0.2, depth, 11, 1), zm.rock);
      rock.position.y = -0.42 - depth / 2;
      rock.castShadow = true;
      g.add(rock);
      for (let k = 0; k < 3; k++) {
        const a = seeded(idx * 13 + k) * Math.PI * 2;
        const rr = p.r * (0.3 + seeded(idx * 7 + k) * 0.45);
        const chunk = new THREE.Mesh(pebbleGeo, zm.rock);
        chunk.scale.setScalar(1.5 + seeded(idx * 5 + k) * 2.2);
        chunk.position.set(Math.cos(a) * rr, -depth * (0.3 + seeded(idx * 3 + k) * 0.5), Math.sin(a) * rr);
        g.add(chunk);
      }
      // 花与草丛装饰
      const decoCount = Math.max(3, Math.floor(p.r * 2.2));
      for (let k = 0; k < decoCount; k++) {
        const a = seeded(idx * 19 + k * 3) * Math.PI * 2;
        const rr = p.r * (0.45 + seeded(idx * 11 + k * 7) * 0.42);
        const fx = Math.cos(a) * rr, fz = Math.sin(a) * rr;
        if (k % 3 === 0) {
          const tuft = new THREE.Mesh(grassGeo, zm.tuft);
          tuft.position.set(fx, 0.16, fz);
          tuft.scale.setScalar(0.8 + seeded(idx + k) * 0.7);
          g.add(tuft);
        } else {
          const flower = makeFlower(zm, 0.75 + seeded(idx * 3 + k) * 0.65, idx + k);
          flower.position.set(fx, 0.03, fz);
          flower.rotation.y = seeded(idx * 29 + k) * 6.28;
          g.add(flower);
        }
      }

      if (p.kind === 'bud' || p.bud) {
        const bud = makeBud(zm);
        bud.group.position.set(0, 0.04, 0);
        g.add(bud.group);
        budControllers.push({ id: p.id, ctrl: bud, pos: new THREE.Vector3(p.x, p.y, p.z) });
      }
      if (p.kind === 'spring') {
        const mush = makeMushroom();
        mush.group.position.set(0, 0.04, 0);
        g.add(mush.group);
        mushroomControllers.set(p.id, mush);
      }
      if (p.kind === 'start' || p.kind === 'checkpoint') {
        const lantern = makeLantern(p.kind === 'checkpoint');
        lantern.group.position.set(-p.r * 0.42, 0.04, -p.r * 0.15);
        g.add(lantern.group);
        lanternControllers.set(p.id, lantern);
      }
      if (p.kind === 'start') {
        // 起点小门牌
        const archMat = new THREE.MeshStandardMaterial({ color: 0xd7a97a, roughness: 0.8 });
        const left = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.5, 8), archMat);
        left.position.set(-1.4, 1.25, -2.0); left.castShadow = true;
        const right = left.clone(); right.position.x = 1.4;
        const beam = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.22, 0.18), archMat);
        beam.position.set(0, 2.45, -2.0); beam.castShadow = true;
        g.add(left, right, beam);
        const sign = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.52, 0.1), new THREE.MeshStandardMaterial({ color: 0xfff0d4, roughness: 0.7 }));
        sign.position.set(0, 2.05, -2.0);
        g.add(sign);
      }
      if (p.kind === 'summit') {
        greatTree = makeGreatTree();
        greatTree.group.position.set(0, 0.05, -0.6);
        g.add(greatTree.group);
      }
      if (p.kind === 'moving') {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(p.r * 0.7, 0.04, 6, 24),
          new THREE.MeshBasicMaterial({ color: 0xffe7b0, transparent: true, opacity: 0.65 })
        );
        ring.rotation.x = Math.PI / 2; ring.position.y = 0.08;
        g.add(ring);
      }
      root.add(g);
      islandObjects.set(p.id, g);
    });

    // 风铃装饰（第二主题起）
    const chimes = [];
    const chimeCount = LEVEL.zone >= 1 ? 7 : 3;
    for (let i = 0; i < chimeCount; i++) {
      const g = new THREE.Group();
      const barMat = new THREE.MeshStandardMaterial({ color: 0xffdca3, roughness: 0.35, metalness: 0.55 });
      const top = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.025, 6, 16), barMat);
      top.rotation.x = Math.PI / 2;
      g.add(top);
      for (let j = 0; j < 4; j++) {
        const a = (j / 4) * Math.PI * 2;
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.55 + j * 0.12, 6), barMat);
        rod.position.set(Math.cos(a) * 0.3, -0.35 - j * 0.06, Math.sin(a) * 0.3);
        g.add(rod);
        const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.65, 0.01), new THREE.MeshStandardMaterial({ color: 0xffb7c8, roughness: 0.8, side: THREE.DoubleSide }));
        ribbon.position.set(Math.cos(a) * 0.3, -0.95 - j * 0.06, Math.sin(a) * 0.3);
        g.add(ribbon);
      }
      g.position.set((i % 2 ? 1 : -1) * (5.5 + seeded(i * 7) * 3), baseY + 10 + seeded(i * 5) * 3, B.maxZ - 4 - i * (spanZ + 8) / chimeCount);
      g.userData.phase = i * 0.9;
      root.add(g);
      chimes.push(g);
    }

    // 星露
    const dewGeo = new THREE.OctahedronGeometry(0.24, 0);
    const dewMat = new THREE.MeshStandardMaterial({ color: 0xffe8a2, roughness: 0.25, metalness: 0.1, emissive: 0xf5b23e, emissiveIntensity: 0.45 });
    const dewHaloMat = new THREE.SpriteMaterial({ map: texGlow, color: 0xffd98a, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false });
    const dewObjects = LEVEL.dews.map((d, i) => {
      const g = new THREE.Group();
      const core = new THREE.Mesh(dewGeo, dewMat);
      const halo = new THREE.Sprite(dewHaloMat); halo.scale.setScalar(0.95);
      g.add(core, halo);
      g.position.set(d.x, d.y, d.z);
      g.userData = { baseY: d.y, phase: i * 0.7, collected: false };
      root.add(g);
      return g;
    });

    // 漂浮微光
    const moteCount = 420;
    const motePos = new Float32Array(moteCount * 3);
    const motePhase = new Float32Array(moteCount);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (seeded(i * 3) - 0.5) * 34;
      motePos[i * 3 + 1] = baseY - 2 + seeded(i * 7) * 26;
      motePos[i * 3 + 2] = B.maxZ + 10 - seeded(i * 11) * (spanZ + 24);
      motePhase[i] = seeded(i * 13) * 6.28;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    moteGeo.setAttribute('aPhase', new THREE.BufferAttribute(motePhase, 1));
    const moteUniforms = { uTime: { value: 0 }, uMap: { value: texGlow } };
    const motes = new THREE.Points(moteGeo, new THREE.ShaderMaterial({
      uniforms: moteUniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float aPhase; uniform float uTime; varying float vA;
        void main(){ vec3 p=position; p.y+=sin(uTime*0.7+aPhase)*0.8; p.x+=cos(uTime*0.45+aPhase)*0.6;
          vA=0.35+0.35*sin(uTime*1.6+aPhase*2.0);
          vec4 mv=modelViewMatrix*vec4(p,1.0); gl_PointSize=(1.6+1.4*sin(aPhase))*(220.0/max(1.0,-mv.z)); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D uMap; varying float vA;
        void main(){ float a=texture2D(uMap,gl_PointCoord).a*vA; if(a<0.01)discard; gl_FragColor=vec4(1.0,0.93,0.72,a); }`,
    }));
    root.add(motes);

    // 远景小岛剪影
    const farCount = Math.max(10, Math.floor(spanZ * 0.18));
    for (let i = 0; i < farCount; i++) {
      const side = i % 2 ? 1 : -1;
      const g = new THREE.Group();
      const r = 2 + seeded(i * 17) * 3;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.9, 0.4, 12), zoneMats[i % zoneMats.length].grass);
      const rock = new THREE.Mesh(new THREE.ConeGeometry(r * 0.9, r * 1.4, 9), zoneMats[i % zoneMats.length].rock);
      rock.rotation.x = Math.PI; rock.position.y = -r * 0.7 - 0.2;
      g.add(cap, rock);
      g.position.set(side * (24 + seeded(i * 5) * 24), baseY + 2 + seeded(i * 9) * 18, B.maxZ + 12 - i * (spanZ + 24) / farCount);
      root.add(g);
    }

    function update(dt, t, playerPos) {
      // 天空随本关主题在黄昏→星夜间取值
      const night = LEVEL.night;
      skyUniforms.uTop.value.copy(SKY_DAY.top).lerp(SKY_NIGHT.top, night);
      skyUniforms.uMid.value.copy(SKY_DAY.mid).lerp(SKY_NIGHT.mid, night);
      skyUniforms.uBottom.value.copy(SKY_DAY.bottom).lerp(SKY_NIGHT.bottom, night);
      skyUniforms.uSunColor.value.copy(SKY_DAY.sun).lerp(SKY_NIGHT.sun, night);
      scene.fog.color.copy(SKY_DAY.fog).lerp(SKY_NIGHT.fog, night);
      starUniforms.uOpacity.value = THREE.MathUtils.smoothstep(night, 0.25, 0.95) * 0.9;
      starUniforms.uTime.value = t;
      sun.intensity = 1.45 - night * 0.45;
      hemi.intensity = 0.95 - night * 0.2;
      moteUniforms.uTime.value = t;

      // 跟随玩家的阴影相机
      sun.position.set(playerPos.x - 18, playerPos.y + 28, playerPos.z + 12);
      sun.target.position.set(playerPos.x, playerPos.y, playerPos.z - 6);
      sun.target.updateMatrixWorld();

      clouds.forEach((c) => {
        c.position.x = c.userData.baseX + Math.sin(t * c.userData.drift + c.userData.phase) * 2.2;
      });
      chimes.forEach((c) => {
        c.rotation.z = Math.sin(t * 1.1 + c.userData.phase) * 0.09;
        c.rotation.x = Math.cos(t * 0.8 + c.userData.phase) * 0.06;
      });
      budControllers.forEach((b) => b.ctrl.update(dt));
      mushroomControllers.forEach((m) => m.update(dt));
      lanternControllers.forEach((l) => l.update(t));
      if (greatTree) greatTree.update(dt, t);
      dewObjects.forEach((d) => {
        if (d.userData.collected) return;
        d.position.y = d.userData.baseY + Math.sin(t * 2.1 + d.userData.phase) * 0.18;
        d.children[0].rotation.y = t * 1.4 + d.userData.phase;
        d.children[0].rotation.x = t * 0.7;
      });
      particles.update(dt);
    }

    function dispose() {
      scene.remove(root);
      const seen = new Set();
      root.traverse((o) => {
        if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => { if (!seen.has(m)) { seen.add(m); m.dispose(); } });
        }
      });
      texGlow.dispose();
      scene.fog = null;
    }

    return {
      particles, texGlow, islandObjects, budControllers, mushroomControllers,
      lanternControllers, dewObjects,
      setGreatTreeIgnite: () => greatTree && greatTree.ignite(),
      update, dispose,
    };
  }

  window.buildWorld = buildWorld;
})();
