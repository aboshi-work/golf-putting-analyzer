/**
 * ゴルフ場のグリーンの 3D 場面（three.js）。Web のスタート画面とホームで使う。
 *
 * 低い目線で、手前にディンプルのあるボール、奥にカップとピンフラッグ、朝もやの林。
 * 画像ファイルは使わず、芝・林・ボールはすべてその場で作る。単位は m（ボールとカップは実物の比率）。
 */
import type * as T from "three";

export type GolfVariant = "start" | "home";
export type GolfScene = {
  resize: (w: number, h: number) => void;
  /** time は秒。still = true なら動かさない（ポスター用） */
  render: (time: number) => void;
  dispose: () => void;
};

const BALL_R = 0.0214;
const CUP_R = 0.054;
const CUP = { x: 0.1, z: -2.55 };

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** グリーンの起伏。カップの周りは平ら */
function ground(x: number, z: number): number {
  const d = Math.hypot(x - CUP.x, z - CUP.z);
  const flat = Math.min(1, Math.max(0, (d - 0.25) / 1.6));
  const roll = 0.05 * Math.sin(x * 0.9 + 0.6) * Math.cos(z * 0.55) + 0.035 * Math.sin(z * 0.8 + x * 0.35);
  const back = z < -5 ? (-5 - z) * 0.035 + 0.16 * Math.sin(x * 0.28 + 1) * Math.min(1, (-5 - z) / 5) : 0;
  // 左奥のバンカー。砂が手前から見えるように、奥を土手にして手前へ傾ける
  const bank = 0.62 * Math.exp(-(((x + 1.7) / 2.1) ** 2 + ((z + 9.6) / 1.5) ** 2)) - 0.1 * Math.exp(-(((x + 1.5) / 1.1) ** 2 + ((z + 7.9) / 0.7) ** 2));
  return roll * flat + back + bank;
}

/** 転がりの道筋（カップの手前で左へ曲がって入る） */
function puttPath(k: number, start: { x: number; z: number }) {
  const u = 1 - k;
  const cx = start.x + 0.42;
  const cz = start.z + (CUP.z - start.z) * 0.62;
  return { x: u * u * start.x + 2 * u * k * cx + k * k * CUP.x, z: u * u * start.z + 2 * u * k * cz + k * k * CUP.z };
}

export function createGolfScene(THREE: typeof T, canvas: HTMLCanvasElement, opts: { variant: GolfVariant; dpr: number; quality?: "high" | "normal" }): GolfScene {
  const high = opts.quality === "high";
  const rand = rng(7);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: high });
  renderer.setPixelRatio(opts.dpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const haze = new THREE.Color("#a9c2b2");
  scene.fog = new THREE.Fog(haze, 9, 60);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.02, 120);
  const trash: { dispose: () => void }[] = [];
  const keep = <X extends { dispose: () => void }>(x: X): X => {
    trash.push(x);
    return x;
  };

  // ─── 空と環境光 ───
  const skyMat = keep(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: `varying vec3 d;
        void main(){
          vec3 n = normalize(d);
          float h = clamp(n.y, 0.0, 1.0);
          vec3 low = vec3(0.92,0.86,0.66), mid = vec3(0.27,0.47,0.44), top = vec3(0.025,0.13,0.12);
          vec3 c = mix(low, mid, smoothstep(0.0, 0.17, h));
          c = mix(c, top, smoothstep(0.10, 0.42, h));
          float s = max(dot(n, normalize(vec3(-0.55, 0.30, -0.78))), 0.0);
          c += vec3(1.0,0.86,0.58) * (pow(s, 6.0) * 0.28 + pow(s, 60.0) * 0.5);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(90, 32, 20)), skyMat);
  const envScene = new THREE.Scene();
  envScene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = keep(pmrem.fromScene(envScene, 0.02));
  pmrem.dispose();
  scene.environment = env.texture;
  scene.environmentIntensity = 0.42;
  scene.add(sky);

  const sun = new THREE.DirectionalLight("#ffdca0", 4.6);
  sun.position.set(-4.4, 2.5, -2.9);
  sun.target.position.set(0, 0, -1.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(high ? 4096 : 2048, high ? 4096 : 2048);
  const sc = sun.shadow.camera;
  sc.left = -2.4;
  sc.right = 2.4;
  sc.top = 2.4;
  sc.bottom = -2.4;
  sc.near = 0.5;
  sc.far = 14;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.0015;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight("#cfe6dc", "#16301c", 0.5));

  // ─── 芝 ───
  const N = 512;
  const cv = document.createElement("canvas");
  cv.width = cv.height = N;
  const g = cv.getContext("2d")!;
  g.fillStyle = "#33703c";
  g.fillRect(0, 0, N, N);
  for (let i = 0; i < 15000; i++) {
    const x = rand() * N;
    const y = rand() * N;
    const l = 5 + rand() * 9;
    const a = -Math.PI / 2 + (rand() - 0.5) * 1.5;
    const v = rand();
    g.strokeStyle = `hsla(${112 + rand() * 24}, ${38 + rand() * 18}%, ${16 + v * 26}%, ${0.35 + rand() * 0.45})`;
    g.lineWidth = 0.8 + rand();
    for (const ox of [0, -N, N])
      if (x + ox > -16 && x + ox < N + 16) {
        g.beginPath();
        g.moveTo(x + ox, y);
        g.lineTo(x + ox + Math.cos(a) * l, y + Math.sin(a) * l);
        g.stroke();
      }
  }
  const turf = keep(new THREE.CanvasTexture(cv));
  turf.wrapS = turf.wrapT = THREE.RepeatWrapping;
  turf.colorSpace = THREE.SRGBColorSpace;
  turf.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());

  const geo = keep(new THREE.PlaneGeometry(60, 60, 260, 260));
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as T.BufferAttribute;
  // 手前ほど細かい網目にする
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i) / 30;
    const nz = pos.getZ(i) / 30;
    const x = Math.sign(nx) * Math.pow(Math.abs(nx), 2.2) * 34;
    const z = Math.sign(nz) * Math.pow(Math.abs(nz), 2.2) * 34 - 1.5;
    pos.setXYZ(i, x, ground(x, z), z);
  }
  geo.computeVertexNormals();
  const uv = geo.attributes.uv as T.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 0.24, pos.getZ(i) / 0.24);

  const turfMat = keep(new THREE.MeshStandardMaterial({ map: turf, bumpMap: turf, bumpScale: 1.2, roughness: 0.92, metalness: 0 }));
  turfMat.onBeforeCompile = (s) => {
    s.uniforms.uCup = { value: new THREE.Vector3(CUP.x, CUP_R, CUP.z) };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvW = position;");
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vW; uniform vec3 uCup;
        float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1)))*43758.5); }
        float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }`,
      )
      .replace(
        "#include <map_fragment>",
        `
        if (distance(vW.xz, uCup.xz) < uCup.y) discard;
        vec3 fine = texture2D(map, vMapUv).rgb;
        vec3 wide = texture2D(map, vMapUv * 0.13 + 0.37).rgb;
        vec3 tcol = mix(fine, wide, 0.4);
        // グリーンの外（カラーとラフ）
        float edge = length((vW.xz - vec2(0.2,-2.6)) * vec2(0.80, 0.92)) + 0.35*vn(vW.xz*0.7);
        float rough = smoothstep(4.3, 4.6, edge);
        // 刈り目
        float st = smoothstep(-0.12, 0.12, sin((vW.x*0.93 + vW.z*0.36) * 5.2));
        tcol *= mix(mix(0.86, 1.12, st), 0.62 + 0.4*vn(vW.xz*3.0), rough);
        tcol *= 0.88 + 0.26 * vn(vW.xz * 1.7);
        tcol = mix(tcol, tcol * vec3(0.92,0.96,0.72), rough);
        // バンカー
        float b = length((vW.xz - vec2(-1.55,-8.45)) * vec2(0.72, 1.02)) + 0.42*vn(vW.xz*1.5);
        float b2 = length((vW.xz - vec2(4.4,-9.6)) * vec2(0.42, 1.0)) + 0.28*vn(vW.xz*1.1+4.0);
        float sand = 1.0 - smoothstep(1.02, 1.09, min(b, b2));
        tcol = mix(tcol, vec3(0.86,0.80,0.66) * (0.9+0.18*vn(vW.xz*14.0)), sand);
        diffuseColor.rgb *= tcol;`,
      );
  };
  const turfMesh = new THREE.Mesh(geo, turfMat);
  turfMesh.receiveShadow = true;
  scene.add(turfMesh);

  // 手前の芝の葉（刈り込んだ長さ）
  const blade = keep(new THREE.BufferGeometry());
  const tri: number[] = [];
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257 + 0.4;
    const r = 0.0019;
    const ox = Math.cos(a) * r;
    const oz = Math.sin(a) * r;
    const w = 0.00042;
    const h = 0.0036 + ((i * 37) % 11) * 0.00016;
    const lean = 0.0013;
    tri.push(ox - Math.sin(a) * w, 0, oz + Math.cos(a) * w, ox + Math.sin(a) * w, 0, oz - Math.cos(a) * w, ox + Math.cos(a) * lean, h, oz + Math.sin(a) * lean);
  }
  blade.setAttribute("position", new THREE.Float32BufferAttribute(tri, 3));
  blade.setAttribute("normal", new THREE.Float32BufferAttribute(tri.map((_, i) => [0, 1, 0][i % 3]), 3));
  const count = high ? 130000 : 46000;
  const bladeMat = keep(new THREE.MeshStandardMaterial({ roughness: 0.75, side: THREE.DoubleSide }));
  const blades = new THREE.InstancedMesh(blade, bladeMat, count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v3 = new THREE.Vector3();
  const s3 = new THREE.Vector3();
  const col = new THREE.Color();
  for (let i = 0; i < count; i++) {
    // 目線に近い所ほど密に。奥は地面の模様に溶け込むよう、まばらで低くする
    const far = Math.pow(rand(), 1.5);
    const z = 0.27 - far * 1.5;
    const x = (rand() - 0.5) * (0.2 + far * 1.15);
    e.set((rand() - 0.5) * 0.5, rand() * 6.283, (rand() - 0.5) * 0.5);
    const k = (0.7 + rand() * 0.6) * (1 - far * 0.75);
    m.compose(v3.set(x, ground(x, z) - 0.0004, z), q.setFromEuler(e), s3.set(1, k, 1));
    blades.setMatrixAt(i, m);
    const stripe = Math.sin((x * 0.93 + z * 0.36) * 5.2) > 0 ? 1.1 : 0.84;
    col.setHSL(0.30 + rand() * 0.05, 0.46 + rand() * 0.12, (0.10 + rand() * 0.085) * stripe);
    blades.setColorAt(i, col);
  }
  blades.receiveShadow = true;
  blades.frustumCulled = false;
  scene.add(blades);

  // ─── カップ ───
  const cupY = ground(CUP.x, CUP.z);
  const wall = new THREE.Mesh(keep(new THREE.CylinderGeometry(CUP_R, CUP_R, 0.11, 48, 1, true)), keep(new THREE.MeshStandardMaterial({ color: "#e9ebe6", roughness: 0.6, side: THREE.BackSide })));
  wall.position.set(CUP.x, cupY - 0.079, CUP.z);
  const soil = new THREE.Mesh(keep(new THREE.CylinderGeometry(CUP_R, CUP_R, 0.025, 48, 1, true)), keep(new THREE.MeshStandardMaterial({ color: "#3a2c1c", roughness: 1, side: THREE.BackSide })));
  soil.position.set(CUP.x, cupY - 0.0125, CUP.z);
  const bottom = new THREE.Mesh(keep(new THREE.CircleGeometry(CUP_R, 32)), keep(new THREE.MeshStandardMaterial({ color: "#1b1f1c", roughness: 1 })));
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.set(CUP.x, cupY - 0.13, CUP.z);
  scene.add(wall, soil, bottom);

  // ─── ピンフラッグ ───
  const POLE = opts.variant === "home" ? 0.98 : 0.86;
  const pole = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.0065, 0.0075, POLE + 0.12, 16)), keep(new THREE.MeshStandardMaterial({ color: "#f4f3ea", roughness: 0.35 })));
  pole.position.set(CUP.x, cupY - 0.12 + (POLE + 0.12) / 2, CUP.z);
  const caster = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.012, 0.012, POLE, 8)), keep(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })));
  caster.position.set(CUP.x, cupY + POLE / 2, CUP.z);
  caster.castShadow = true;
  scene.add(caster);
  scene.add(pole);
  const FW = 0.33;
  const FH = 0.215;
  const flagGeo = keep(new THREE.PlaneGeometry(FW, FH, 28, 12));
  flagGeo.translate(FW / 2, 0, 0);
  const flagBase = (flagGeo.attributes.position as T.BufferAttribute).array.slice() as Float32Array;
  const flag = new THREE.Mesh(flagGeo, keep(new THREE.MeshStandardMaterial({ color: "#cf2f1e", roughness: 0.8, side: THREE.DoubleSide, emissive: "#b3200f", emissiveIntensity: 0.42 })));
  flag.position.set(CUP.x + 0.006, cupY + POLE - FH / 2 - 0.01, CUP.z);
  flag.rotation.y = 0.22;
  flag.castShadow = true;
  scene.add(flag);
  const waveFlag = (t: number) => {
    const p = flagGeo.attributes.position as T.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = flagBase[i * 3];
      const y = flagBase[i * 3 + 1];
      const k = Math.max(0, x / FW);
      p.setXYZ(i, x * (1 - 0.04 * k), y - 0.03 * k * k + 0.008 * k * Math.sin(t * 2.1 + x * 9), 0.05 * Math.sqrt(k) * Math.sin(x * 23 - t * 4.4 + y * 4) + 0.016 * k * Math.sin(x * 41 - t * 6.1 - y * 9));
    }
    p.needsUpdate = true;
    flagGeo.computeVertexNormals();
  };

  // ─── ボール（ディンプルは形そのものをへこませる） ───
  const ballGeo = keep(new THREE.SphereGeometry(1, high ? 420 : 240, high ? 300 : 168));
  const D = 336;
  const dimples: number[] = [];
  for (let i = 0; i < D; i++) {
    const y = 1 - ((i + 0.5) * 2) / D;
    const r = Math.sqrt(1 - y * y);
    const a = i * Math.PI * (3 - Math.sqrt(5));
    dimples.push(Math.cos(a) * r, y, Math.sin(a) * r);
  }
  const bp = ballGeo.attributes.position as T.BufferAttribute;
  const RAD = 0.088;
  const cosMin = Math.cos(RAD);
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i);
    const y = bp.getY(i);
    const z = bp.getZ(i);
    // y の近い点だけ調べる
    const a = Math.max(0, Math.floor(((1 - y - RAD) * D) / 2 - 1));
    const b = Math.min(D - 1, Math.ceil(((1 - y + RAD) * D) / 2 + 1));
    let depth = 0;
    for (let j = a; j <= b; j++) {
      const c = x * dimples[j * 3] + y * dimples[j * 3 + 1] + z * dimples[j * 3 + 2];
      if (c > cosMin) {
        const r = Math.acos(Math.min(1, c)) / RAD;
        depth = Math.max(depth, Math.pow(1 - r * r, 0.8));
      }
    }
    const k = 1 - depth * 0.03;
    bp.setXYZ(i, x * k, y * k, z * k);
  }
  ballGeo.computeVertexNormals();
  const ball = new THREE.Mesh(ballGeo, keep(new THREE.MeshPhysicalMaterial({ color: "#f3f3ef", roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.25, envMapIntensity: 0.9 })));
  ball.scale.setScalar(BALL_R);
  ball.castShadow = true;
  ball.receiveShadow = true;
  ball.rotation.set(0.5, 0.3, 0.2);
  scene.add(ball);

  // ─── 林（遠いほど もやに溶ける） ───
  const treeLayer = (seed: number, base: [number, number, number], tall: number, conifer: number) => {
    const r = rng(seed);
    const W = 2048;
    const H = 640;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const x = c.getContext("2d")!;
    const dab = (px: number, py: number, size: number, light: number) => {
      const [h, s, l] = base;
      x.fillStyle = `hsla(${h + (r() - 0.5) * 14}, ${s}%, ${l * light}%, 0.9)`;
      for (const ox of [0, -W, W]) {
        x.beginPath();
        x.ellipse(px + ox, py, size, size * (0.55 + r() * 0.4), r() * 3, 0, 7);
        x.fill();
      }
    };
    // 幹の間が抜けて見えないよう、下を暗い茂みで埋めておく
    const under = x.createLinearGradient(0, H, 0, H * (1 - tall * 0.5));
    under.addColorStop(0, `hsla(${base[0]}, ${base[1]}%, ${base[2] * 0.5}%, 1)`);
    under.addColorStop(0.55, `hsla(${base[0]}, ${base[1]}%, ${base[2] * 0.5}%, 1)`);
    under.addColorStop(1, `hsla(${base[0]}, ${base[1]}%, ${base[2] * 0.5}%, 0)`);
    x.fillStyle = under;
    x.fillRect(0, 0, W, H);
    for (let i = 0; i < 9000; i++) dab(r() * W, H - Math.pow(r(), 1.2) * H * tall * 0.6, 3 + r() * 6, 0.45 + r() * 0.35);
    const body = (px: number, py: number, rx: number, ry: number) => {
      x.fillStyle = `hsl(${base[0]}, ${base[1]}%, ${base[2] * 0.62}%)`;
      for (const ox of [0, -W, W]) {
        x.beginPath();
        x.ellipse(px + ox, py, rx, ry, 0, 0, 7);
        x.fill();
      }
    };
    for (let px = 0; px < W; px += 26 + r() * 46) {
      const h = H * tall * (0.5 + r() * 0.5);
      if (r() < conifer) {
        const w = h * (0.17 + r() * 0.06);
        x.fillStyle = `hsl(${base[0]}, ${base[1]}%, ${base[2] * 0.62}%)`;
        x.beginPath();
        x.moveTo(px, H - h);
        x.lineTo(px + w * 0.8, H);
        x.lineTo(px - w * 0.8, H);
        x.fill();
        for (let i = 0; i < 1500; i++) {
          const k = Math.pow(r(), 0.75);
          const tier = 0.72 + 0.28 * Math.abs(((k * 9) % 1) * 2 - 1);
          const dx = (r() * 2 - 1) * w * k * tier;
          dab(px + dx, H - h + k * h * 0.96, 1.1 + r() * 2.2, 0.72 + 0.5 * r() - (dx / (w + 1)) * 0.32);
        }
      } else {
        const w = h * (0.36 + r() * 0.16);
        const blobs = Array.from({ length: 15 }, () => ({ x: (r() - 0.5) * w * 1.2, y: -h * (0.36 + r() * 0.56), s: w * (0.13 + r() * 0.2) }));
        for (const b of blobs) body(px + b.x, H + b.y, b.s * 0.72, b.s * 0.56);
        body(px, H - h * 0.25, w * 0.5, h * 0.3);
        for (const b of blobs)
          for (let i = 0; i < 330; i++) {
            const a = r() * 6.283;
            const d = Math.sqrt(r()) * b.s * (0.86 + r() * 0.34);
            const dx = Math.cos(a) * d;
            const dy = Math.sin(a) * d * 0.8;
            dab(px + b.x + dx, H + b.y + dy, 1.2 + r() * 2.6, 0.95 - (dy / b.s) * 0.5 - (dx / b.s) * 0.35 + (r() - 0.5) * 0.4);
          }
      }
    }

    const t = keep(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };
  const layers: [number, number, [number, number, number], number, number, number][] = [
    // z, 高さ, 色, 木の高さ, 針葉樹の割合, もやの濃さ
    [-34, 9.6, [152, 16, 44], 0.86, 0.7, 0.55],
    [-25, 6.0, [146, 26, 27], 0.88, 0.5, 0.28],
    [-17.5, 3.5, [130, 30, 17], 0.9, 0.4, 0.12],
  ];
  layers.forEach(([z, h, base, tall, conifer, mist], i) => {
    const tex = treeLayer(21 + i * 9, base, tall, conifer);
    const w = 90;
    tex.repeat.set(w / (h * 3.2), 1);
    tex.offset.x = i * 0.31;
    const mat = keep(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { map: { value: tex }, haze: { value: haze }, mist: { value: mist }, rep: { value: tex.repeat }, off: { value: tex.offset } },
        vertexShader: "varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
        fragmentShader: `uniform sampler2D map; uniform vec3 haze; uniform float mist; uniform vec2 rep; uniform vec2 off; varying vec2 u;
          void main(){
            vec4 t = texture2D(map, u * rep + off);
            if (t.a < 0.02) discard;
            float low = smoothstep(0.5, 0.05, u.y);
            vec3 c = t.rgb * vec3(1.06,1.0,0.86);
            c = mix(c, haze, clamp(mist + low * 0.3, 0.0, 1.0));
            gl_FragColor = vec4(c, t.a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    const mesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), mat);
    mesh.position.set(0, ground(0, z) + h / 2 - 0.55, z);
    mesh.renderOrder = -3 + i;
    scene.add(mesh);
  });

  // ─── 動き ───
  const home = opts.variant === "home";
  const START = home ? { x: 0.13, z: -0.55 } : { x: -0.035, z: 0.0 };
  const REST = 1.4; // 構えの間
  const ROLL = 4.2;
  const HOLD = 4.6; // カップインのあと、旗を見せる
  const BACK = 1.6;
  const LOOP = REST + ROLL + HOLD + BACK;
  const ease = (k: number) => k * k * (3 - 2 * k);
  const axis = new THREE.Vector3();
  const spin = new THREE.Quaternion();
  const baseQ = ball.quaternion.clone();
  const look = new THREE.Vector3();
  let aspect = 1;

  const place = (time: number) => {
    const t = time % LOOP;
    const k = Math.min(1, Math.max(0, (t - REST) / ROLL));
    // 芝の抵抗で減速する転がり
    const s = k < 1 ? 1 - Math.pow(1 - k, 1.7) : 1;
    const p = puttPath(s, START);
    const after = t - REST - ROLL;
    const drop = after > 0 ? Math.min(0.085, 4.9 * after * after) : 0;
    ball.position.set(p.x, ground(p.x, p.z) + BALL_R - drop, p.z);
    if (after > HOLD) {
      // 次のボールを構えの位置に戻す（カメラも戻る間に小さく現れる）
      const b = Math.min(1, (after - HOLD) / BACK);
      ball.position.set(START.x, ground(START.x, START.z) + BALL_R, START.z);
      ball.scale.setScalar(BALL_R * ease(Math.max(0, b * 2 - 1)) + 1e-5);
    } else ball.scale.setScalar(BALL_R);
    const dist = Math.hypot(p.x - START.x, p.z - START.z);
    axis.set(p.z - START.z, 0, -(p.x - START.x));
    if (axis.lengthSq() > 1e-9) {
      spin.setFromAxisAngle(axis.normalize(), dist / BALL_R);
      ball.quaternion.copy(spin).multiply(baseQ);
    } else ball.quaternion.copy(baseQ);

    // カメラは構えの後ろから、転がりを追って少し前へ。戻りはゆっくり
    const go = ease(Math.min(1, Math.max(0, (t - REST) / (ROLL + 0.4)))) * (after > HOLD ? 1 - ease(Math.min(1, (after - HOLD) / BACK)) : 1);
    const sway = Math.sin(time * 0.35) * 0.006;
    const wide = Math.min(1, Math.max(0, (aspect - 0.6) / 1.2));
    if (home) {
      camera.fov = 40 - wide * 6;
      camera.position.set(-0.05 + sway, 0.15 + go * 0.07, 0.42 - go * 0.2);
      look.set(-0.18, 0.2 - go * 0.03, -2.55);
    } else {
      camera.fov = 50 - wide * 16;
      camera.position.set(-0.02 + sway, 0.095 + go * 0.2, 0.33 - go * 0.5);
      look.set(0.02 + go * 0.04, 0.27 + go * 0.08, -2.55);
    }
    const gy = ground(camera.position.x, camera.position.z);
    camera.position.y += gy;
    camera.lookAt(look);
    // 下にボタンや数字が載るぶん、場面全体を上へずらす
    const lift = home ? 0.06 : 0.11 * (1 - wide * 0.4);
    camera.setViewOffset(1000 * aspect, 1000, 0, 1000 * lift, 1000 * aspect, 1000);
    camera.updateProjectionMatrix();
  };

  return {
    resize(w, h) {
      aspect = w / h;
      camera.aspect = aspect;
      renderer.setSize(w, h, false);
    },
    render(time) {
      place(time);
      waveFlag(time);
      renderer.render(scene, camera);
    },
    dispose() {
      trash.forEach((x) => x.dispose());
      blades.dispose();
      renderer.dispose();
    },
  };
}
