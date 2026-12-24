// ============================================================================
// viewer3d.js — Bộ dựng hình Three.js (xoay 360°, chạm chọn khối & thanh sắt)
// Có chế độ 'Mượt' tắt bóng đổ để chạy êm trên Android TV Box + XP-15T
// ============================================================================

export class RoofViewer3D {
  constructor(containerEl, fallbackEl, callbacks = {}) {
    this.container = containerEl;
    this.fallback = fallbackEl;
    this.onPickBlock = callbacks.onPickBlock || (() => {});
    this.onPickMember = callbacks.onPickMember || (() => {});
    this.webglOk = true;
    this.pickables = [];
    this.memberPickables = [];
    this.cachedTex = { mode: null, color: null, tex: null };
    this.orbit = { theta: 0.72, phi: 1.02, radius: 24, target: new THREE.Vector3(0, 2.5, 1.0) };
    this.lowPerf = false;

    this._init();
  }

  _init() {
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
      this.renderer.shadowMap.enabled = !this.lowPerf;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.container.appendChild(this.renderer.domElement);
    } catch (e) {
      this.webglOk = false;
      if (this.fallback) this.fallback.classList.remove('hidden');
      return;
    }

    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xf0f9ff, 0xcbd5e1, 0.92));

    this.dirLight = new THREE.DirectionalLight(0xffffff, 0.85);
    this.dirLight.position.set(16, 26, 18);
    this.dirLight.castShadow = !this.lowPerf;
    this.dirLight.shadow.mapSize.width = 1024;
    this.dirLight.shadow.mapSize.height = 1024;
    const d = 22;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.scene.add(this.dirLight);

    const fill = new THREE.DirectionalLight(0xe0f2fe, 0.35);
    fill.position.set(-14, 12, -14);
    this.scene.add(fill);

    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(100, 100),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.95 })
    );
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = -0.02;
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);
    this.scene.add(new THREE.GridHelper(48, 48, 0x94a3b8, 0xcbd5e1));

    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);

    this.camera = new THREE.PerspectiveCamera(
      42, this.container.clientWidth / Math.max(1, this.container.clientHeight), 0.2, 180
    );
    this.updateCamera();
    this._bindControls();
  }

  setLowPerf(enabled) {
    this.lowPerf = !!enabled;
    if (!this.webglOk) return;
    this.renderer.shadowMap.enabled = !this.lowPerf;
    this.dirLight.castShadow = !this.lowPerf;
    this.renderer.setPixelRatio(this.lowPerf ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.render();
  }

  _bindControls() {
    let dragging = false, moved = 0, lastX = 0, lastY = 0, lastPinch = null;
    const ray = new THREE.Raycaster();
    const ptr = new THREE.Vector2();

    const onDown = (x, y) => { dragging = true; moved = 0; lastX = x; lastY = y; };
    const onMove = (x, y) => {
      if (!dragging) return;
      const dx = x - lastX, dy = y - lastY;
      moved += Math.hypot(dx, dy);
      this.orbit.theta -= dx * 0.0075;
      this.orbit.phi = Math.max(0.18, Math.min(Math.PI / 2 - 0.04, this.orbit.phi - dy * 0.0075));
      lastX = x; lastY = y;
      this.updateCamera();
      this.render();
    };
    const onUp = (x, y) => {
      if (dragging && moved < 7 && typeof x === 'number') {
        const rect = this.renderer.domElement.getBoundingClientRect();
        ptr.x = ((x - rect.left) / rect.width) * 2 - 1;
        ptr.y = -((y - rect.top) / rect.height) * 2 + 1;
        ray.setFromCamera(ptr, this.camera);

        // Ưu tiên chọn thanh sắt khi đang ẩn mái hoặc bật trong suốt
        if (this.memberPickables.length > 0 && this._preferMembers) {
          const mh = ray.intersectObjects(this.memberPickables, false);
          if (mh.length > 0 && mh[0].object.userData.member) {
            this.onPickMember(mh[0].object.userData.member);
            dragging = false; lastPinch = null; return;
          }
        }
        if (this.pickables.length > 0) {
          const bh = ray.intersectObjects(this.pickables, false);
          if (bh.length > 0 && bh[0].object.userData.blockId) {
            this.onPickBlock(bh[0].object.userData.blockId);
            dragging = false; lastPinch = null; return;
          }
        }
        if (this.memberPickables.length > 0) {
          const mh = ray.intersectObjects(this.memberPickables, false);
          if (mh.length > 0 && mh[0].object.userData.member) {
            this.onPickMember(mh[0].object.userData.member);
          }
        }
      }
      dragging = false; lastPinch = null;
    };

    const dom = this.renderer.domElement;
    dom.addEventListener('mousedown', (e) => onDown(e.clientX, e.clientY));
    window.addEventListener('mousemove', (e) => onMove(e.clientX, e.clientY));
    window.addEventListener('mouseup', (e) => onUp(e.clientX, e.clientY));
    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.orbit.radius = Math.max(7, Math.min(58, this.orbit.radius + e.deltaY * 0.016));
      this.updateCamera(); this.render();
    }, { passive: false });
    dom.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1) onDown(e.touches[0].clientX, e.touches[0].clientY);
      else if (e.touches.length === 2) {
        dragging = false;
        lastPinch = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      }
    }, { passive: true });
    dom.addEventListener('touchmove', (e) => {
      if (e.touches.length === 1 && dragging) {
        e.preventDefault(); onMove(e.touches[0].clientX, e.touches[0].clientY);
      } else if (e.touches.length === 2 && lastPinch !== null) {
        e.preventDefault();
        const dist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        this.orbit.radius = Math.max(7, Math.min(58, this.orbit.radius - (dist - lastPinch) * 0.045));
        lastPinch = dist; this.updateCamera(); this.render();
      }
    }, { passive: false });
    dom.addEventListener('touchend', (e) => {
      const ch = e.changedTouches && e.changedTouches[0];
      onUp(ch ? ch.clientX : undefined, ch ? ch.clientY : undefined);
    });
    window.addEventListener('resize', () => this.resize());
  }

  setCameraPreset(mode) {
    if (mode === 'iso') { this.orbit.theta = 0.72; this.orbit.phi = 1.02; this.orbit.radius = 24; }
    else if (mode === 'top') { this.orbit.theta = 0; this.orbit.phi = 0.19; this.orbit.radius = 29; }
    else if (mode === 'front') { this.orbit.theta = 0; this.orbit.phi = 1.32; this.orbit.radius = 23; }
    else if (mode === 'side') { this.orbit.theta = Math.PI / 2; this.orbit.phi = 1.32; this.orbit.radius = 24; }
    this.updateCamera();
    this.render();
  }

  updateCamera() {
    if (!this.camera) return;
    const sinP = Math.sin(this.orbit.phi);
    this.camera.position.set(
      this.orbit.target.x + this.orbit.radius * sinP * Math.sin(this.orbit.theta),
      this.orbit.target.y + this.orbit.radius * Math.cos(this.orbit.phi),
      this.orbit.target.z + this.orbit.radius * sinP * Math.cos(this.orbit.theta)
    );
    this.camera.lookAt(this.orbit.target);
  }

  resize() {
    if (!this.webglOk || !this.renderer || !this.camera) return;
    const w = Math.max(100, this.container.clientWidth);
    const h = Math.max(100, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.render();
  }

  _disposeGroup(g) {
    while (g.children.length > 0) {
      const obj = g.children[0];
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
      g.remove(obj);
    }
  }

  _getRoofTexture(colorHex, isTile) {
    const key = isTile ? 'tile' : 'sheet';
    if (this.cachedTex.mode === key && this.cachedTex.color === colorHex && this.cachedTex.tex) {
      return this.cachedTex.tex;
    }
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = colorHex;
    ctx.fillRect(0, 0, 256, 256);

    if (isTile) {
      const rows = 8, cols = 8, rh = 32, cw = 32;
      for (let r = 0; r < rows; r++) {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(0, r * rh + rh - 3, 256, 3);
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(0, r * rh, 256, 2);
        for (let col = 0; col < cols; col++) {
          const x = col * cw;
          const grad = ctx.createLinearGradient(x, 0, x + cw, 0);
          grad.addColorStop(0, 'rgba(0,0,0,0.16)');
          grad.addColorStop(0.5, 'rgba(255,255,255,0.12)');
          grad.addColorStop(1, 'rgba(0,0,0,0.16)');
          ctx.fillStyle = grad;
          ctx.fillRect(x, r * rh, cw, rh - 2);
        }
      }
    } else {
      const ribs = 16, rw = 16;
      for (let i = 0; i < ribs; i++) {
        const x = i * rw;
        const grad = ctx.createLinearGradient(x, 0, x + rw, 0);
        grad.addColorStop(0, 'rgba(0,0,0,0.18)');
        grad.addColorStop(0.45, 'rgba(255,255,255,0.14)');
        grad.addColorStop(1, 'rgba(0,0,0,0.18)');
        ctx.fillStyle = grad;
        ctx.fillRect(x, 0, rw, 256);
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(0.5, 0.5);
    this.cachedTex = { mode: key, color: colorHex, tex };
    return tex;
  }

  _makeTextSprite(text, color = '#0f172a') {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillRect(10, 8, 236, 48);
    ctx.strokeStyle = 'rgba(15,23,42,0.22)';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 8, 236, 48);
    ctx.fillStyle = color;
    ctx.font = 'bold 26px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 33);
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true }));
    spr.scale.set(2.9, 0.72, 1);
    return spr;
  }

  update(state, calc) {
    if (!this.webglOk || !this.rootGroup) return;
    this._disposeGroup(this.rootGroup);
    this.pickables = [];
    this.memberPickables = [];
    this._preferMembers = !state.showSheet || state.xray || state.memberEditMode;

    const { model } = calc;
    const matKeo = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.45, metalness: 0.55 });
    const matCp = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.4, metalness: 0.5 });
    const matLito = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4, metalness: 0.45 });
    const matHL = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, roughness: 0.25, metalness: 0.4 });
    const matSelM = new THREE.MeshStandardMaterial({ color: 0xa855f7, emissive: 0x581c87, roughness: 0.25, metalness: 0.4 });
    const matWall = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 });
    const matPillar = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.8 });
    const matTrim = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 });
    const matDoor = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.7 });
    const matWin = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.2, metalness: 0.6, opacity: 0.75, transparent: true });

    const effectiveXray = state.xray || !!state.highlightCut || state.memberEditMode;
    const matSheet = new THREE.MeshStandardMaterial({
      map: this._getRoofTexture(state.color, calc.mat.isTile),
      roughness: calc.mat.isTile ? 0.65 : 0.38,
      metalness: calc.mat.isTile ? 0.08 : 0.32,
      side: THREE.DoubleSide,
      transparent: effectiveXray,
      opacity: effectiveXray ? 0.22 : 0.98
    });

    const hlIds = new Set();
    if (state.highlightCut) {
      const grpData = calc.cuts[state.highlightCut.group];
      const bar = grpData && grpData.bars[state.highlightCut.barIndex];
      if (bar) bar.cuts.forEach((c) => hlIds.add(c.memberId));
    }

    if (state.showWalls) {
      for (const w of model.walls) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w.w, w.h, w.d), matWall);
        mesh.position.set(w.x, w.h / 2, w.z);
        mesh.castShadow = !this.lowPerf; mesh.receiveShadow = true;
        this.rootGroup.add(mesh);
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(w.w + 0.16, 0.32, w.d + 0.16), matTrim);
        plinth.position.set(w.x, 0.16, w.z);
        this.rootGroup.add(plinth);
        if (w.w >= 4.0) {
          const door = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.25, 0.08), matDoor);
          door.position.set(w.x, 1.44, w.z + w.d / 2 + 0.03);
          this.rootGroup.add(door);
          const step = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.22, 0.65), matPillar);
          step.position.set(w.x, 0.11, w.z + w.d / 2 + 0.32);
          this.rootGroup.add(step);
          if (w.w >= 7.0) {
            [-w.w * 0.31, w.w * 0.31].forEach((dx) => {
              const win = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.25, 0.08), matWin);
              win.position.set(w.x + dx, 1.85, w.z + w.d / 2 + 0.03);
              this.rootGroup.add(win);
            });
          }
        }
      }
      for (const p of model.pillars) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, p.h, 0.32), matPillar);
        mesh.position.set(p.x, p.h / 2, p.z);
        mesh.castShadow = !this.lowPerf;
        this.rootGroup.add(mesh);
      }
    }

    for (const m of model.members) {
      const isHL = hlIds.has(m.id);
      const isSelM = state.selectedMemberId === m.id;
      if (!isHL && !isSelM) {
        if (m.group === 'keo' && !state.showKeo) continue;
        if ((m.group === 'cauphong' || m.group === 'lito') && !state.showLito) continue;
      }
      const mat = isHL ? matHL : (isSelM ? matSelM : (m.group === 'keo' ? matKeo : (m.group === 'cauphong' ? matCp : matLito)));
      const va = new THREE.Vector3(m.a.x, m.a.y, m.a.z), vb = new THREE.Vector3(m.b.x, m.b.y, m.b.z);
      const dir = new THREE.Vector3().subVectors(vb, va);
      const len = dir.length();
      if (len < 0.05) continue;
      const rad = (isHL || isSelM) ? Math.max(0.058, m.r * 1.55) : m.r;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(rad * 1.9, len, rad * 1.9), mat);
      mesh.position.copy(va).add(vb).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      mesh.userData.member = m;
      this.rootGroup.add(mesh);
      this.memberPickables.push(mesh);
    }

    if (state.showSheet && model.faces.length > 0) {
      const byBlk = {};
      for (const f of model.faces) {
        if (!byBlk[f.blockId]) byBlk[f.blockId] = { pos: [], uv: [] };
        for (const v of f.tri) {
          byBlk[f.blockId].pos.push(v.x, v.y + 0.045, v.z);
          byBlk[f.blockId].uv.push(v.x * 0.45, (v.z + v.y) * 0.45);
        }
      }
      for (const bid of Object.keys(byBlk)) {
        const isSel = bid === state.selectedId;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(byBlk[bid].pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(byBlk[bid].uv, 2));
        geo.computeVertexNormals();
        const mesh = new THREE.Mesh(geo, matSheet);
        mesh.userData.blockId = bid;
        mesh.castShadow = !effectiveXray && !this.lowPerf;
        mesh.receiveShadow = true;
        this.rootGroup.add(mesh);
        this.pickables.push(mesh);

        this.rootGroup.add(new THREE.LineSegments(
          new THREE.EdgesGeometry(geo, 16),
          new THREE.LineBasicMaterial({ color: isSel ? 0x10b981 : 0x0f172a, transparent: true, opacity: isSel ? 0.95 : 0.35 })
        ));
      }
      for (const fn of model.finials) {
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.85, 8), matTrim);
        spire.position.set(fn.x, fn.y + 0.45, fn.z);
        this.rootGroup.add(spire);
      }
    }

    if (state.showDim && state.blocks.length > 0) {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const b of state.blocks) {
        minX = Math.min(minX, b.x - b.L / 2 - b.ov);
        maxX = Math.max(maxX, b.x + b.L / 2 + b.ov);
        minZ = Math.min(minZ, b.z - b.W / 2 - b.ov);
        maxZ = Math.max(maxZ, b.z + b.W / 2 + b.ov);
      }
      const dimMat = new THREE.LineBasicMaterial({ color: 0x059669 });
      this.rootGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(minX, 0.12, maxZ + 1.1), new THREE.Vector3(maxX, 0.12, maxZ + 1.1)
      ]), dimMat));
      const lblX = this._makeTextSprite(`Dài ${(maxX - minX).toFixed(1)}m`, '#047857');
      lblX.position.set((minX + maxX) / 2, 0.6, maxZ + 1.1);
      this.rootGroup.add(lblX);

      this.rootGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(maxX + 1.1, 0.12, minZ), new THREE.Vector3(maxX + 1.1, 0.12, maxZ)
      ]), dimMat));
      const lblZ = this._makeTextSprite(`Rộng ${(maxZ - minZ).toFixed(1)}m`, '#047857');
      lblZ.position.set(maxX + 1.1, 0.6, (minZ + maxZ) / 2);
      this.rootGroup.add(lblZ);

      const lblH = this._makeTextSprite(`Đỉnh ${model.maxHeight.toFixed(1)}m`, '#0369a1');
      lblH.position.set(0, model.maxHeight + 0.9, 0);
      this.rootGroup.add(lblH);
    }

    this.render();
  }

  render() {
    if (this.webglOk && this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  snapshotDataUrl() {
    if (!this.webglOk || !this.renderer) return null;
    this.render();
    return this.renderer.domElement.toDataURL('image/png');
  }
}
