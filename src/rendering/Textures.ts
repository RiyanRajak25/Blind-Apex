import * as THREE from 'three';

function mkCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  return [c, g];
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Generate heightfield-derived normal DataTexture (tangent space RGB) */
function normalFromHeight(h: Float32Array, w: number, hh: number, strength = 2.2): THREE.DataTexture {
  const d = new Uint8Array(w * hh * 4);
  const at = (x: number, y: number) => h[((y + hh) % hh) * w + ((x + w) % w)];
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const l = Math.hypot(-dx, -dy, 1) || 1;
      const idx = (y * w + x) * 4;
      d[idx] = Math.round(((-dx / l) * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round(((-dy / l) * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round(((1 / l) * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(d, w, hh, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

export interface TextureLibrary {
  gravelMap: THREE.CanvasTexture;
  gravelNorm: THREE.DataTexture;
  tarmacMap: THREE.CanvasTexture;
  tarmacNorm: THREE.DataTexture;
  grassMap: THREE.CanvasTexture;
  pineBark: THREE.CanvasTexture;
  birchBark: THREE.CanvasTexture;
  pineBranch: THREE.CanvasTexture;
  birchBranch: THREE.CanvasTexture;
  larchBranch: THREE.CanvasTexture;
  bushCluster: THREE.CanvasTexture;
  grassTuft: THREE.CanvasTexture;
  hedgeMap: THREE.CanvasTexture;
  carbonMap: THREE.CanvasTexture;
  honeyGrille: THREE.CanvasTexture;
  chevronMap: THREE.CanvasTexture;
  startBanner: THREE.CanvasTexture;
  finishBanner: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  blobShadow: THREE.CanvasTexture;
  mudflapMap: THREE.CanvasTexture;
  plateMap: THREE.CanvasTexture;
  rockMap: THREE.CanvasTexture;
  rockNorm: THREE.DataTexture;
  switchPanel: THREE.CanvasTexture;
  signTex: (kind: string, text: string) => THREE.CanvasTexture;
  dispose: () => void;
}

let cachedLib: TextureLibrary | null = null;

export function getTextureLibrary(): TextureLibrary {
  if (cachedLib) return cachedLib;
  const created: THREE.Texture[] = [];
  const reg = <T extends THREE.Texture>(t: T): T => {
    created.push(t);
    return t;
  };
  const wrapTex = (c: HTMLCanvasElement, repeat = true, srgb = true): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(c);
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return reg(t);
  };

  // 1. Detailed sandy-gravel surface + finite-difference pebble normal map
  const [grC, grG] = mkCanvas(512, 512);
  const grH = new Float32Array(256 * 256);
  {
    const rng = makeRng(1103);
    grG.fillStyle = '#998972';
    grG.fillRect(0, 0, 512, 512);
    // Subtle rut darkening bands across U
    const gL = grG.createLinearGradient(0, 0, 512, 0);
    gL.addColorStop(0.0, 'rgba(62,74,38,0.22)');
    gL.addColorStop(0.16, 'rgba(130,115,92,0.0)');
    gL.addColorStop(0.32, 'rgba(72,62,48,0.22)');
    gL.addColorStop(0.5, 'rgba(166,152,128,0.18)');
    gL.addColorStop(0.68, 'rgba(72,62,48,0.22)');
    gL.addColorStop(0.84, 'rgba(130,115,92,0.0)');
    gL.addColorStop(1.0, 'rgba(62,74,38,0.22)');
    grG.fillStyle = gL;
    grG.fillRect(0, 0, 512, 512);
    // Fine packed aggregate gravel & sand micro-grain (high-frequency detail, no blotchy oversized stones)
    for (let i = 0; i < 12000; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const r = 0.45 + Math.pow(rng(), 2.6) * 1.9;
      const v = 98 + Math.floor(rng() * 108);
      const warm = rng() > 0.45 ? 11 : -7;
      grG.fillStyle = `rgb(${Math.min(238, v + warm)},${v},${Math.max(46, v - 14)})`;
      grG.beginPath();
      grG.arc(x, y, r, 0, Math.PI * 2);
      grG.fill();
      if (x < 6) grG.fillRect(x + 512, y, r, r);
      if (y < 6) grG.fillRect(x, y + 512, r, r);
      const hx = Math.floor(x * 0.5) & 255;
      const hy = Math.floor(y * 0.5) & 255;
      grH[hy * 256 + hx] += r * 0.22;
    }
  }
  const gravelMap = wrapTex(grC);
  const gravelNorm = reg(normalFromHeight(grH, 256, 256, 2.4));

  // 2. Tarmac aggregate + fine micro-bump + subtle asphalt lines
  const [tmC, tmG] = mkCanvas(512, 512);
  const tmH = new Float32Array(256 * 256);
  {
    const rng = makeRng(2207);
    tmG.fillStyle = '#36393e';
    tmG.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const v = 38 + Math.floor(rng() * 38);
      tmG.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
      tmG.fillRect(x, y, 2, 2);
      const hx = Math.floor(x * 0.5) & 255;
      const hy = Math.floor(y * 0.5) & 255;
      tmH[hy * 256 + hx] += rng() * 0.5;
    }
    // Crisp white road shoulder strips
    tmG.fillStyle = 'rgba(232,232,226,0.72)';
    tmG.fillRect(88, 0, 8, 512);
    tmG.fillRect(416, 0, 8, 512);
    // Dashed center stripe
    tmG.fillStyle = 'rgba(230,196,95,0.68)';
    for (let y = 16; y < 512; y += 96) {
      tmG.fillRect(253, y, 6, 44);
    }
  }
  const tarmacMap = wrapTex(tmC);
  const tarmacNorm = reg(normalFromHeight(tmH, 256, 256, 1.8));

  // 3. Organic forest floor moss, pine needles & soil blend
  const [gsC, gsG] = mkCanvas(512, 512);
  {
    const rng = makeRng(3309);
    gsG.fillStyle = '#4c6030';
    gsG.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 5500; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const dry = rng() > 0.65;
      gsG.fillStyle = dry
        ? `rgba(${98 + (rng() * 32) | 0}, ${82 + (rng() * 24) | 0}, 42, 0.45)`
        : `rgba(${56 + (rng() * 44) | 0}, ${82 + (rng() * 48) | 0}, ${34 + (rng() * 18) | 0}, 0.55)`;
      gsG.beginPath();
      gsG.ellipse(x, y, 2 + rng() * 6, 1 + rng() * 2.5, rng() * Math.PI, 0, Math.PI * 2);
      gsG.fill();
    }
  }
  const grassMap = wrapTex(gsC);

  // 4. Bark textures (Pine red-brown plates, White Birch horizontal lenticels)
  const [pbC, pbG] = mkCanvas(256, 512);
  {
    const rng = makeRng(4411);
    pbG.fillStyle = '#4c3424';
    pbG.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 650; i++) {
      const x = rng() * 256;
      const y = rng() * 512;
      const w = 6 + rng() * 16;
      const h = 24 + rng() * 68;
      const dk = rng() < 0.45;
      pbG.fillStyle = dk ? 'rgba(38,24,16,0.6)' : 'rgba(116,74,46,0.52)';
      pbG.fillRect(x, y, w, h);
    }
  }
  const pineBark = wrapTex(pbC);

  const [bbC, bbG] = mkCanvas(256, 512);
  {
    const rng = makeRng(5513);
    bbG.fillStyle = '#dedcd4';
    bbG.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 420; i++) {
      const x = rng() * 256;
      const y = rng() * 512;
      bbG.fillStyle = `rgba(38,36,32,${0.35 + rng() * 0.45})`;
      bbG.fillRect(x, y, 14 + rng() * 48, 2 + rng() * 3.5);
    }
  }
  const birchBark = wrapTex(bbC);

  // 5. High-detail alpha-cutout Pine, Birch, and Larch Branch Cards
  const makeConiferBranch = (hueA: string, hueB: string, seedV: number): THREE.CanvasTexture => {
    const [c, g] = mkCanvas(256, 256);
    const rng = makeRng(seedV);
    g.clearRect(0, 0, 256, 256);
    // Woody center stem
    g.strokeStyle = '#3a2818';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(128, 252);
    g.lineTo(128, 22);
    g.stroke();
    // Lateral sub-twigs & rich needle clusters
    for (let b = 0; b < 14; b++) {
      const t = b / 13;
      const yBase = 236 - t * 204;
      const span = 18 + (1 - t * 0.72) * 96;
      for (const s of [-1, 1]) {
        const ex = 128 + s * span;
        const ey = yBase - 16 - (1 - t) * 14;
        g.strokeStyle = '#3c2a1b';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(128, yBase);
        g.lineTo(ex, ey);
        g.stroke();

        const steps = 16;
        for (let k = 0; k < steps; k++) {
          const f = k / (steps - 1);
          const nx = 128 + (ex - 128) * f;
          const ny = yBase + (ey - yBase) * f;
          for (let nIdx = 0; nIdx < 7; nIdx++) {
            const ang = (s > 0 ? -0.35 : Math.PI + 0.35) + (rng() - 0.5) * 1.6;
            const len = 12 + rng() * 14;
            g.strokeStyle = rng() > 0.45 ? hueA : hueB;
            g.lineWidth = 2.4;
            g.beginPath();
            g.moveTo(nx, ny);
            g.lineTo(nx + Math.cos(ang) * len, ny + Math.sin(ang) * len);
            g.stroke();
          }
        }
      }
    }
    return wrapTex(c, false);
  };

  const pineBranch = makeConiferBranch('#1f441c', '#2d5c24', 601);
  const larchBranch = makeConiferBranch('#d89c28', '#e6b83c', 602);

  const [brC, brG] = mkCanvas(256, 256);
  {
    const rng = makeRng(603);
    brG.clearRect(0, 0, 256, 256);
    brG.strokeStyle = '#5a5042';
    brG.lineWidth = 4;
    brG.beginPath();
    brG.moveTo(128, 250);
    brG.quadraticCurveTo(118, 130, 128, 24);
    brG.stroke();
    for (let i = 0; i < 160; i++) {
      const a = rng() * Math.PI * 2;
      const dist = rng() * 98;
      const x = 128 + Math.cos(a) * dist * 1.02;
      const y = 122 + Math.sin(a) * dist * 0.92;
      if (y > 235) continue;
      brG.fillStyle = rng() > 0.4 ? '#4d7c32' : rng() > 0.5 ? '#66943c' : '#3a6224';
      brG.beginPath();
      brG.ellipse(x, y, 7 + rng() * 6, 4 + rng() * 3, rng() * Math.PI, 0, Math.PI * 2);
      brG.fill();
    }
  }
  const birchBranch = wrapTex(brC, false);

  const [buC, buG] = mkCanvas(256, 256);
  {
    const rng = makeRng(604);
    buG.clearRect(0, 0, 256, 256);
    for (let i = 0; i < 190; i++) {
      const x = 32 + rng() * 192;
      const y = 36 + rng() * 192;
      buG.fillStyle = rng() > 0.5 ? '#355c22' : '#4a7a2e';
      buG.beginPath();
      buG.ellipse(x, y, 10 + rng() * 11, 5 + rng() * 6, rng() * Math.PI, 0, Math.PI * 2);
      buG.fill();
    }
  }
  const bushCluster = wrapTex(buC, false);

  // Grass tuft cutout card (multi-blade silhouette)
  const [gtC, gtG] = mkCanvas(128, 128);
  {
    const rng = makeRng(701);
    gtG.clearRect(0, 0, 128, 128);
    for (let b = 0; b < 18; b++) {
      const bx = 22 + (b / 17) * 84 + (rng() - 0.5) * 6;
      const lean = (bx - 64) * 0.42 + (rng() - 0.5) * 18;
      const tipY = 12 + rng() * 38;
      const grad = gtG.createLinearGradient(bx, 126, bx + lean, tipY);
      grad.addColorStop(0, '#2c4218');
      grad.addColorStop(0.65, '#4b6c26');
      grad.addColorStop(1, '#798d35');
      gtG.fillStyle = grad;
      gtG.beginPath();
      gtG.moveTo(bx - 3.5, 128);
      gtG.lineTo(bx + 3.5, 128);
      gtG.quadraticCurveTo(bx + lean * 0.4, 70, bx + lean, tipY);
      gtG.closePath();
      gtG.fill();
    }
  }
  const grassTuft = wrapTex(gtC, false);

  // Hedgerow leafy wall
  const [hgC, hgG] = mkCanvas(256, 256);
  {
    const rng = makeRng(702);
    hgG.fillStyle = '#2d451c';
    hgG.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 650; i++) {
      hgG.fillStyle = rng() > 0.5 ? 'rgba(84,116,44,0.68)' : 'rgba(42,66,24,0.72)';
      hgG.beginPath();
      hgG.ellipse(rng() * 256, rng() * 256, 6 + rng() * 8, 3 + rng() * 4, rng() * Math.PI, 0, Math.PI * 2);
      hgG.fill();
    }
  }
  const hedgeMap = wrapTex(hgC);

  // Carbon fiber weave
  const [cbC, cbG] = mkCanvas(64, 64);
  {
    cbG.fillStyle = '#18191c';
    cbG.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 8) {
      for (let x = 0; x < 64; x += 8) {
        cbG.fillStyle = ((x + y) / 8) % 2 === 0 ? '#272a30' : '#111215';
        cbG.fillRect(x, y, 4, 8);
      }
    }
  }
  const carbonMap = wrapTex(cbC);
  carbonMap.repeat.set(8, 8);

  // Honeycomb grille
  const [hnC, hnG] = mkCanvas(64, 64);
  {
    hnG.fillStyle = '#09090b';
    hnG.fillRect(0, 0, 64, 64);
    hnG.strokeStyle = '#2a2d33';
    hnG.lineWidth = 2;
    for (let y = 4; y < 64; y += 8) {
      for (let x = 4; x < 64; x += 8) {
        hnG.strokeRect(x - 3, y - 3, 6, 6);
      }
    }
  }
  const honeyGrille = wrapTex(hnC);
  honeyGrille.repeat.set(6, 2);

  // Chevron hairpin board
  const [chC, chG] = mkCanvas(256, 64);
  {
    chG.fillStyle = '#e7c624';
    chG.fillRect(0, 0, 256, 64);
    chG.fillStyle = '#141517';
    for (let x = 18; x < 256; x += 56) {
      chG.beginPath();
      chG.moveTo(x, 6);
      chG.lineTo(x + 26, 6);
      chG.lineTo(x + 42, 32);
      chG.lineTo(x + 26, 58);
      chG.lineTo(x, 58);
      chG.lineTo(x + 16, 32);
      chG.closePath();
      chG.fill();
    }
    chG.strokeStyle = '#141517';
    chG.lineWidth = 5;
    chG.strokeRect(2, 2, 252, 60);
  }
  const chevronMap = wrapTex(chC, false);

  // Start & Finish Overhead Banners
  const [stC, stG] = mkCanvas(512, 96);
  {
    stG.fillStyle = '#ff6b1a';
    stG.fillRect(0, 0, 512, 96);
    stG.fillStyle = '#141816';
    stG.fillRect(0, 0, 512, 12);
    stG.fillRect(0, 84, 512, 12);
    stG.fillStyle = '#141816';
    stG.font = '900 52px Impact, Arial Black, sans-serif';
    stG.textAlign = 'center';
    stG.textBaseline = 'middle';
    stG.fillText('STAGE START', 256, 50);
  }
  const startBanner = wrapTex(stC, false);

  const [fnC, fnG] = mkCanvas(512, 96);
  {
    fnG.fillStyle = '#f2f3f5';
    fnG.fillRect(0, 0, 512, 96);
    for (let x = 0; x < 512; x += 24) {
      for (let y = 0; y < 96; y += 24) {
        if (((x / 24) + (y / 24)) % 2 === 0) {
          fnG.fillStyle = '#141618';
          fnG.fillRect(x, y, 24, 24);
        }
      }
    }
    fnG.fillStyle = '#ff6b1a';
    fnG.fillRect(150, 18, 212, 60);
    fnG.fillStyle = '#ffffff';
    fnG.font = '900 42px Impact, Arial Black, sans-serif';
    fnG.textAlign = 'center';
    fnG.textBaseline = 'middle';
    fnG.fillText('FINISH', 256, 50);
  }
  const finishBanner = wrapTex(fnC, false);

  // Radial Glow & Contact Blob Shadow
  const [glC, glG] = mkCanvas(128, 128);
  {
    const g = glG.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,248,225,1)');
    g.addColorStop(0.25, 'rgba(255,235,190,0.75)');
    g.addColorStop(1, 'rgba(255,220,160,0)');
    glG.fillStyle = g;
    glG.fillRect(0, 0, 128, 128);
  }
  const glowSprite = wrapTex(glC, false);

  const [blC, blG] = mkCanvas(128, 128);
  {
    const g = blG.createRadialGradient(64, 64, 18, 64, 64, 60);
    g.addColorStop(0, 'rgba(0,0,0,0.62)');
    g.addColorStop(0.6, 'rgba(0,0,0,0.32)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    blG.fillStyle = g;
    blG.fillRect(0, 0, 128, 128);
  }
  const blobShadow = wrapTex(blC, false);

  // Mudflap & Rally Plate
  const [mfC, mfG] = mkCanvas(64, 96);
  {
    mfG.fillStyle = '#151719';
    mfG.fillRect(0, 0, 64, 96);
    mfG.fillStyle = '#ff6b1a';
    mfG.fillRect(8, 64, 48, 16);
  }
  const mudflapMap = wrapTex(mfC, false);

  const [plC, plG] = mkCanvas(256, 64);
  {
    plG.fillStyle = '#f2f3f5';
    plG.fillRect(0, 0, 256, 64);
    plG.fillStyle = '#ff6b1a';
    plG.fillRect(0, 0, 36, 64);
    plG.fillStyle = '#181a1d';
    plG.font = '800 32px Arial Black, sans-serif';
    plG.textAlign = 'center';
    plG.textBaseline = 'middle';
    plG.fillText('BLIND APEX', 146, 34);
  }
  const plateMap = wrapTex(plC, false);

  // Granite rock texture + normal map
  const [rkC, rkG] = mkCanvas(256, 256);
  const rkH = new Float32Array(256 * 256);
  {
    const rng = makeRng(808);
    rkG.fillStyle = '#6d7074';
    rkG.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2400; i++) {
      const x = rng() * 256;
      const y = rng() * 256;
      const v = 78 + (rng() * 75) | 0;
      rkG.fillStyle = `rgb(${v},${v},${v + 2})`;
      rkG.fillRect(x, y, 4, 3);
      rkH[((y | 0) & 255) * 256 + ((x | 0) & 255)] += rng();
    }
  }
  const rockMap = wrapTex(rkC);
  const rockNorm = reg(normalFromHeight(rkH, 256, 256, 2.0));

  // Center Switch Panel graphic
  const [swC, swG] = mkCanvas(256, 128);
  {
    swG.fillStyle = '#1a1c1f';
    swG.fillRect(0, 0, 256, 128);
    swG.strokeStyle = '#3a3f46';
    swG.lineWidth = 2;
    for (const x of [48, 128, 208]) {
      swG.beginPath();
      swG.arc(x, 38, 24, 0, Math.PI * 2);
      swG.fillStyle = '#0e1013';
      swG.fill();
      swG.stroke();
      swG.strokeStyle = '#e8ecf0';
      swG.beginPath();
      swG.moveTo(x, 38);
      swG.lineTo(x + 12, 24);
      swG.stroke();
      swG.strokeStyle = '#3a3f46';
    }
    swG.fillStyle = '#d93829';
    swG.fillRect(24, 96, 36, 14);
    swG.fillStyle = '#9aa1a8';
    swG.font = 'bold 12px monospace';
    swG.textAlign = 'center';
    swG.fillText('OIL', 48, 72);
    swG.fillText('WATER', 128, 72);
    swG.fillText('BOOST', 208, 72);
  }
  const switchPanel = wrapTex(swC, false);

  const signCache = new Map<string, THREE.CanvasTexture>();
  const signTex = (kind: string, text: string): THREE.CanvasTexture => {
    const key = `${kind}:${text}`;
    const existing = signCache.get(key);
    if (existing) return existing;
    const [c, g] = mkCanvas(kind === 'summit' ? 384 : 192, 192);
    if (kind === 'summit') {
      g.fillStyle = '#184b2c';
      g.fillRect(0, 0, c.width, c.height);
      g.strokeStyle = '#ffffff';
      g.lineWidth = 8;
      g.strokeRect(8, 8, c.width - 16, c.height - 16);
      g.fillStyle = '#ffffff';
      g.textAlign = 'center';
      const lines = text.split('\n');
      g.font = '800 32px Arial, sans-serif';
      g.fillText(lines[0] || '', c.width / 2, 76);
      g.font = '700 28px monospace';
      g.fillText(lines[1] || '', c.width / 2, 128);
    } else if (kind === 'speed') {
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(96, 96, 86, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#d62839';
      g.lineWidth = 20;
      g.stroke();
      g.fillStyle = '#141517';
      g.font = '900 76px Arial Black, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text || '60', 96, 99);
    } else {
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(96, 12);
      g.lineTo(182, 174);
      g.lineTo(10, 174);
      g.closePath();
      g.fill();
      g.strokeStyle = '#d62839';
      g.lineWidth = 14;
      g.stroke();
      g.fillStyle = '#141517';
      g.font = '800 44px Arial Black, sans-serif';
      g.textAlign = 'center';
      g.fillText(text || '!', 96, 146);
    }
    const tex = wrapTex(c, false);
    signCache.set(key, tex);
    return tex;
  };

  cachedLib = {
    gravelMap,
    gravelNorm,
    tarmacMap,
    tarmacNorm,
    grassMap,
    pineBark,
    birchBark,
    pineBranch,
    birchBranch,
    larchBranch,
    bushCluster,
    grassTuft,
    hedgeMap,
    carbonMap,
    honeyGrille,
    chevronMap,
    startBanner,
    finishBanner,
    glowSprite,
    blobShadow,
    mudflapMap,
    plateMap,
    rockMap,
    rockNorm,
    switchPanel,
    signTex,
    dispose: () => {
      for (const t of created) t.dispose();
      cachedLib = null;
    },
  };
  return cachedLib;
}
