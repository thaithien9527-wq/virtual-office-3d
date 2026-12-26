// Engine đồ họa 3D Isometric cho Văn phòng ảo (Three.js + OrthographicCamera)

class VirtualOffice3D {
  constructor(canvas, pillsLayer, options) {
    this.canvas = canvas;
    this.pillsLayer = pillsLayer;
    this.onSelectRoom = options.onSelectRoom || function () {};
    this.onHoverRoom = options.onHoverRoom || function () {};
    this.onClickMonitor = options.onClickMonitor || function () {};

    this.data = null;
    this.activeFloor = 1; // 1, 2, 3 hoặc 'all'
    this.selectedRoomId = null;
    this.hoveredRoomId = null;
    this.searchQuery = "";
    this.isDark = false;

    this.floorGroups = {}; // floorId -> THREE.Group
    this.roomEntries = {}; // roomId -> { room, floorId, hitMesh, highlightMesh, anchorPos, pillEl, group }
    this.animatedAvatars = [];
    this.seatedAvatars = {}; // staffName -> avatarGroup
    this.seatedAvatarMeta = {}; // staffName -> { name, floorId, roomId, x, y, z }
    this.monitorHitMeshes = []; // clickable 3D computer monitors
    this.decorMeshes = {}; // staffName -> THREE.Group
    this.moodBadges = []; // { el, floorId, pos }
    this.animatedRings = [];
    this.walkers = [];
    this.speechBubbles = [];
    this.buildingColumns = null;

    // Camera transition state
    this.camAnim = null;
    this.isoAngleIndex = 0; // 0, 1, 2, 3 (xoay 90 độ)
    this.drawerOffsetTarget = 0;
    this.drawerOffsetCurrent = 0;

    this._initScene();
    this._initLights();
    this._initMaterials();
    this._initEvents();
    this._animate();
  }

  _initScene() {
    this.scene = new THREE.Scene();

    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const aspect = w / h;
    this.frustumSize = 19.0;
    const effFrustum = this._getEffectiveFrustum(aspect);

    this.camera = new THREE.OrthographicCamera(
      (-effFrustum * aspect) / 2,
      (effFrustum * aspect) / 2,
      effFrustum / 2,
      -effFrustum / 2,
      -100,
      200
    );
    this.camera.position.set(22, 20, 22);
    this.camera.lookAt(0, 0, 0);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;

    this.controls = new THREE.OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.rotateSpeed = 0.65;
    this.controls.zoomSpeed = 0.9;
    this.controls.minZoom = 0.52;
    this.controls.maxZoom = 2.6;
    this.controls.minPolarAngle = Math.PI / 6;
    this.controls.maxPolarAngle = Math.PI / 2.25;
    this.controls.target.set(0, 0.5, 0);

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.pointerDownPos = { x: 0, y: 0 };

    // Root container
    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);
  }

  _initLights() {
    // Ánh sáng cân bằng dịu mắt, tránh cháy trắng mặt sàn và tạo độ sâu kiến trúc rõ
    this.hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x94a3b8, 0.56);
    this.hemiLight.position.set(0, 30, 0);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff9ee, 0.78);
    this.dirLight.position.set(18, 30, 15);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.width = 2048;
    this.dirLight.shadow.mapSize.height = 2048;
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 90;
    const d = 19;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0005;
    this.scene.add(this.dirLight);

    this.fillLight = new THREE.DirectionalLight(0xc7d9f2, 0.24);
    this.fillLight.position.set(-20, 14, -14);
    this.scene.add(this.fillLight);
  }

  _createWoodFloorTexture() {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#dfd5c5";
    ctx.fillRect(0, 0, 512, 512);

    // Các thanh ván sàn gỗ sồi sáng ấm
    const plankH = 32;
    for (let y = 0; y < 512; y += plankH) {
      const shade = ((y / plankH) % 3) * 5 - 5;
      ctx.fillStyle = `rgb(${216 + shade}, ${205 + shade}, ${189 + shade})`;
      ctx.fillRect(0, y, 512, plankH - 1);
      // Mạch gỗ ngang mảnh
      ctx.fillStyle = "rgba(120, 102, 82, 0.16)";
      ctx.fillRect(0, y + plankH - 1, 512, 1);
      // Mối nối dọc sole
      const offset = ((y / plankH) % 2) * 128 + 64;
      for (let x = offset; x < 512; x += 256) {
        ctx.fillRect(x, y, 1, plankH);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  _createTileFloorTexture() {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#d9dee6";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "rgba(100, 116, 139, 0.22)";
    ctx.lineWidth = 2;
    for (let i = 0; i <= 256; i += 64) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(9, 1);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  _initMaterials() {
    this.woodFloorTex = this._createWoodFloorTexture();
    this.tileFloorTex = this._createTileFloorTexture();

    this.mats = {
      slabSide: new THREE.MeshStandardMaterial({ color: 0xb8c2cf, roughness: 0.72 }),
      wallBack: new THREE.MeshStandardMaterial({ color: 0xf1f4f8, roughness: 0.85 }),
      wallTrim: new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 }),
      frameDark: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.35 }),
      glass: new THREE.MeshStandardMaterial({
        color: 0x93c5fd,
        transparent: true,
        opacity: 0.24,
        roughness: 0.1,
        metalness: 0.15,
        depthWrite: false
      }),
      woodLight: new THREE.MeshStandardMaterial({ color: 0xd4ae86, roughness: 0.62 }),
      woodDark: new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.55 }),
      woodMahogany: new THREE.MeshStandardMaterial({ color: 0x451f10, roughness: 0.42, metalness: 0.08 }),
      goldTrim: new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.3, metalness: 0.72 }),
      rugRed: new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.92 }),
      rugNavy: new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 }),
      rugLight: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.92 }),
      deskWhite: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }),
      metalDark: new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.4 }),
      chairSeat: new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7 }),
      screenFrame: new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35 }),
      screenGlow: new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.55,
        roughness: 0.2
      }),
      screenWarm: new THREE.MeshStandardMaterial({
        color: 0xfde68a,
        emissive: 0xd97706,
        emissiveIntensity: 0.35,
        roughness: 0.2
      }),
      sofa: new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 }),
      sofaAccent: new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.8 }),
      plantPot: new THREE.MeshStandardMaterial({ color: 0xe7e2d8, roughness: 0.55 }),
      plantSoil: new THREE.MeshStandardMaterial({ color: 0x4a3525, roughness: 0.95 }),
      plantTrunk: new THREE.MeshStandardMaterial({ color: 0x6d4c33, roughness: 0.88 }),
      plantLeaf: new THREE.MeshStandardMaterial({ color: 0x2e8b57, roughness: 0.68 }),
      plantLeafLight: new THREE.MeshStandardMaterial({ color: 0x43a86b, roughness: 0.65 }),
      plantLeafDark: new THREE.MeshStandardMaterial({ color: 0x1e603d, roughness: 0.72 }),
      poolFelt: new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.8 }),
      skin: new THREE.MeshStandardMaterial({ color: 0xf0bfa0, roughness: 0.62 }),
      hairDark: new THREE.MeshStandardMaterial({ color: 0x1f242d, roughness: 0.72 }),
      hairBrown: new THREE.MeshStandardMaterial({ color: 0x4a3222, roughness: 0.72 }),
      pantsDark: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.78 }),
      skirtDark: new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 }),
      collarWhite: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 }),
      aiBody: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.2 }),
      aiGlow: new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.9,
        roughness: 0.1
      }),
      corridor: new THREE.MeshStandardMaterial({
        map: this.tileFloorTex,
        color: 0xe6ebf2,
        roughness: 0.52,
        metalness: 0.06
      }),
      marble: new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.3 }),
      coffeeMachine: new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.35, metalness: 0.4 })
    };
  }

  setTheme(isDark) {
    this.isDark = isDark;
    this.hemiLight.intensity = isDark ? 0.45 : 0.56;
    this.dirLight.intensity = isDark ? 0.85 : 0.78;
    this.mats.slabSide.color.setHex(isDark ? 0x334155 : 0xb8c2cf);
    this.mats.wallBack.color.setHex(isDark ? 0xcfd7e3 : 0xf1f4f8);
    this.mats.corridor.color.setHex(isDark ? 0xbcc6d4 : 0xe6ebf2);
  }

  build(data) {
    this.data = data;

    // Clear old scene objects
    while (this.rootGroup.children.length) {
      this.rootGroup.remove(this.rootGroup.children[0]);
    }
    this.pillsLayer.innerHTML = "";
    this.floorGroups = {};
    this.roomEntries = {};
    this.animatedAvatars = [];
    this.seatedAvatars = {};
    this.seatedAvatarMeta = {};
    this.monitorHitMeshes = [];
    this.decorMeshes = {};
    this.moodBadges = [];
    this.animatedRings = [];

    const floorSpacing = 5.4;

    data.floors.forEach((floor, idx) => {
      const fGroup = new THREE.Group();
      fGroup.userData.floorId = floor.id;
      fGroup.userData.stackY = idx * floorSpacing;
      this._buildFloor(fGroup, floor);
      this.rootGroup.add(fGroup);
      this.floorGroups[floor.id] = fGroup;
    });

    // 4 cột góc mảnh cho chế độ xem toàn tòa nhà (tự động theo số tầng)
    this.buildingColumns = new THREE.Group();
    const numFloors = data.floors.length;
    const totalH = floorSpacing * Math.max(1, numFloors - 1) + 2.6;
    const colGeo = new THREE.BoxGeometry(0.24, totalH, 0.24);
    const colPositions = [
      [-9.15, -6.15],
      [9.15, -6.15],
      [-9.15, 6.15],
      [9.15, 6.15]
    ];
    colPositions.forEach(([cx, cz]) => {
      const col = new THREE.Mesh(colGeo, this.mats.frameDark);
      col.position.set(cx, totalH / 2 - 0.2, cz);
      col.castShadow = true;
      this.buildingColumns.add(col);
    });
    this.buildingColumns.visible = false;
    this.rootGroup.add(this.buildingColumns);

    // Khởi tạo nhân sự đi dạo giao lưu trên Tầng 1 (sang phòng nhau nói chuyện & ra góc Cà phê)
    this._initOfficeWalkers();

    // Áp dụng cá nhân hóa nhân vật, đồ trang trí bàn 3D & Mood nếu có
    if (data.life && data.life.profiles) {
      this.applyLifePersonalization(data.life.profiles);
    }

    this.setFloor(this.activeFloor, true);
  }

  _initOfficeWalkers() {
    const f1 = this.floorGroups[1];
    if (!f1) return;
    this.walkers = [];
    this.walkerByName = {};
    this.speechBubbles = [];
    this.nextAmbientWalkAt = performance.now() + 35000; // Giãn cách tự nhiên 45-60 giây mới có 1 lượt đi dạo

    const walkerProfiles = [
      { name: "Nhi", color: "#9333EA", gender: "female", doorX: -8.25, doorZ: 1.05 },
      { name: "Chị Mai", color: "#B45309", gender: "female", doorX: -2.75, doorZ: 1.05 },
      { name: "Thiên", color: "#2563EB", gender: "male", doorX: 2.75, doorZ: 1.05 },
      { name: "Nga", color: "#059669", gender: "female", doorX: -2.75, doorZ: -0.55 },
      { name: "Lý", color: "#0891B2", gender: "female", doorX: -2.75, doorZ: -0.55 },
      { name: "Chị Diệu", color: "#047857", gender: "female", doorX: 2.75, doorZ: -0.55 },
      { name: "Chị Phượng", color: "#0D9488", gender: "female", doorX: 8.25, doorZ: -0.55 }
    ];

    this.roomDoorSpots = {
      p1_cafe: { x: 8.1, z: 2.9 },
      p1_phapche: { x: 2.75, z: 0.1 },
      p1_ketoan: { x: 8.25, z: 0.1 },
      p1_thuquy: { x: -2.75, z: 0.1 },
      p1_hr: { x: -8.25, z: 0.45 },
      p1_qs: { x: -2.75, z: 0.45 },
      p1_qltk: { x: 2.75, z: 0.45 },
      p1_hop: { x: -8.25, z: 0.1 }
    };

    const ambientSpots = [
      { x: 7.8, z: 2.8, lines: ["Ra lấy cốc nước cho tỉnh táo ☕", "Nghỉ giải lao 2 phút nào~"] },
      { x: 2.75, z: 0.1, lines: ["Chị Diệu ơi xem giúp em bộ hồ sơ nhé 📄"] },
      { x: 8.25, z: 0.1, lines: ["Chị Phượng ơi em gửi chứng từ nhé!"] }
    ];

    walkerProfiles.forEach((wp, idx) => {
      const g = new THREE.Group();
      this._addAvatar(g, 0, 0, 0, { name: wp.name, color: wp.color, gender: wp.gender }, false);
      g.position.set(wp.doorX, 0, wp.doorZ);
      g.visible = false;
      f1.add(g);

      const wk = {
        name: wp.name,
        mesh: g,
        doorX: wp.doorX,
        doorZ: wp.doorZ,
        state: "seated", // seated -> going -> chatting -> returning -> seated
        waypoints: [],
        wpIndex: 0,
        speed: 1.75,
        nextActionAt: 0,
        pendingBubble: "",
        ambientSpots,
        phase: idx * 1.7
      };
      this.walkers.push(wk);
      this.walkerByName[wp.name.toLowerCase()] = wk;
    });
  }

  sendPersonToSpot(personName, targetRoomId, bubbleText) {
    // Cho đúng nhân vật đứng dậy rời bàn, đi tới đúng phòng/góc Cà phê nói chuyện rồi tự quay về ngồi làm việc
    const low = String(personName || "").toLowerCase();
    let wk = null;
    for (const k of Object.keys(this.walkerByName || {})) {
      if (low.includes(k) || k.includes(low)) {
        wk = this.walkerByName[k];
        break;
      }
    }
    const spot = (this.roomDoorSpots && this.roomDoorSpots[targetRoomId]) || { x: 8.1, z: 2.9 };
    if (!wk || wk.state !== "seated") {
      if (bubbleText) this._spawnBubble(1, spot.x, 2.1, spot.z, `${personName}: ${bubbleText}`.slice(0, 62), 5000);
      return;
    }
    const seatedMesh = this.seatedAvatars[wk.name];
    if (seatedMesh) seatedMesh.visible = false;
    wk.mesh.position.set(wk.doorX, 0, wk.doorZ);
    wk.waypoints = [
      { x: wk.doorX, z: 0.25 },
      { x: spot.x, z: 0.25 },
      { x: spot.x, z: spot.z }
    ];
    wk.wpIndex = 0;
    wk.pendingBubble = bubbleText ? `${wk.name}: ${bubbleText}`.slice(0, 64) : "";
    wk.mesh.visible = true;
    wk.state = "going";
  }

  triggerCafeSpeech(senderName, message) {
    this.sendPersonToSpot(senderName, "p1_cafe", message);
  }

  _findAvatarMeta(personName) {
    const low = String(personName || "").trim().toLowerCase();
    if (!low) return null;
    const keys = Object.keys(this.seatedAvatarMeta || {});
    for (const k of keys) {
      if (k.toLowerCase() === low) return this.seatedAvatarMeta[k];
    }
    for (const k of keys) {
      const kl = k.toLowerCase();
      if (low.includes(kl) || kl.includes(low)) return this.seatedAvatarMeta[k];
    }
    return null;
  }

  triggerStaffSpeech(senderName, message, opts) {
    const o = opts || {};
    let clean = String(message || "")
      .replace(/^\[REP:[^\]]*\]\s*/, "")
      .replace(/\[IMG:[^\]]*\]/, "🖼️ [Hình ảnh]")
      .trim();
    if (!clean) return;
    const shortMsg = clean.length > 90 ? clean.slice(0, 88) + "…" : clean;

    // 1. Luôn hiện bong bóng nội dung chat rõ nét ngay trên đầu người nhắn!
    const meta = this._findAvatarMeta(senderName);
    if (meta) {
      this._spawnBubble(meta.floorId, meta.x, 1.95, meta.z, `${meta.name}: ${shortMsg}`, 9000, meta.name);
    }

    // 2. Chỉ đứng dậy đi khi có động từ hoạt động hoặc giao việc!
    if (o.shouldWalk) {
      const walkerName = o.walkerName || senderName;
      const targetRoomId = o.targetRoomId || "p1_cafe";
      this.sendPersonToSpot(walkerName, targetRoomId, o.walkBubble || shortMsg);
    }
  }

  _spawnBubble(floorId, x, y, z, text, durationMs, ownerName) {
    // Nếu cùng 1 người đang có bong bóng cũ -> gỡ cái cũ để thay bằng tin nhắn mới, không bị chồng đè
    if (ownerName) {
      for (let i = this.speechBubbles.length - 1; i >= 0; i--) {
        if (this.speechBubbles[i].ownerName === ownerName) {
          if (this.speechBubbles[i].el.parentNode) {
            this.speechBubbles[i].el.parentNode.removeChild(this.speechBubbles[i].el);
          }
          this.speechBubbles.splice(i, 1);
        }
      }
    }
    const el = document.createElement("div");
    el.className = "speech-bubble";
    const colonIdx = String(text || "").indexOf(": ");
    if (colonIdx > 0 && colonIdx < 24) {
      const whoSpan = document.createElement("span");
      whoSpan.className = "speech-bubble-who";
      whoSpan.textContent = text.slice(0, colonIdx);
      const bodySpan = document.createElement("span");
      bodySpan.textContent = text.slice(colonIdx + 2);
      el.appendChild(whoSpan);
      el.appendChild(bodySpan);
    } else {
      el.textContent = text;
    }
    this.pillsLayer.appendChild(el);
    this.speechBubbles.push({
      el,
      floorId,
      ownerName: ownerName || "",
      pos: new THREE.Vector3(x, y, z),
      expiresAt: performance.now() + (durationMs || 8500)
    });
  }

  _buildDeskDecor3D(type) {
    const g = new THREE.Group();
    if (type === "tulip") {
      const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.16, 10), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }));
      vase.position.y = 0.08;
      g.add(vase);
      const stemMat = new THREE.MeshStandardMaterial({ color: 0x16a34a });
      const flowerCols = [0xf43f5e, 0xec4899, 0xfbbf24];
      [-0.03, 0, 0.03].forEach((ox, i) => {
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6), stemMat);
        stem.position.set(ox, 0.2, (i - 1) * 0.02);
        g.add(stem);
        const bud = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), new THREE.MeshStandardMaterial({ color: flowerCols[i] }));
        bud.position.set(ox, 0.29, (i - 1) * 0.02);
        g.add(bud);
      });
    } else if (type === "succulent") {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.12, 10), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 }));
      pot.position.y = 0.06;
      g.add(pot);
      const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(0.09, 0), new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.5 }));
      leaf.position.y = 0.15;
      g.add(leaf);
    } else if (type === "boba") {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.042, 0.16, 10), new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.3 }));
      cup.position.y = 0.08;
      g.add(cup);
      const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.22, 6), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
      straw.position.set(0.015, 0.14, 0);
      straw.rotation.z = -0.18;
      g.add(straw);
    } else if (type === "cat") {
      const catMat = new THREE.MeshStandardMaterial({ color: 0xfb923c, roughness: 0.65 });
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), catMat);
      body.scale.set(1, 0.9, 1.25);
      body.position.y = 0.1;
      g.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), catMat);
      head.position.set(0, 0.22, 0.07);
      g.add(head);
      [-0.045, 0.045].forEach((ex) => {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.06, 4), catMat);
        ear.position.set(ex, 0.3, 0.07);
        g.add(ear);
      });
    } else if (type === "cake") {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.11, 14), new THREE.MeshStandardMaterial({ color: 0xfbcfe8, roughness: 0.4 }));
      base.position.y = 0.055;
      g.add(base);
      const icing = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.03, 14), new THREE.MeshStandardMaterial({ color: 0xffffff }));
      icing.position.y = 0.115;
      g.add(icing);
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.09, 6), new THREE.MeshStandardMaterial({ color: 0x3b82f6 }));
      candle.position.y = 0.17;
      g.add(candle);
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
      flame.position.y = 0.23;
      g.add(flame);
    }
    return g;
  }

  applyLifePersonalization(profiles) {
    if (!profiles) return;
    // Xóa mood badges cũ
    (this.moodBadges || []).forEach((b) => {
      if (b.el && b.el.parentNode) b.el.parentNode.removeChild(b.el);
    });
    this.moodBadges = [];

    Object.keys(profiles).forEach((name) => {
      const prof = profiles[name];
      if (!prof) return;
      const meta = this._findAvatarMeta(name);
      if (!meta) return;

      // 1. Đổi màu áo/váy 3D
      if (prof.outfitColor && this.seatedAvatars[meta.name]) {
        const av = this.seatedAvatars[meta.name];
        const col = new THREE.Color(prof.outfitColor);
        av.traverse((obj) => {
          if (obj.isMesh && obj.userData && obj.userData.isOutfit) {
            obj.material = obj.material.clone();
            obj.material.color.copy(col);
          }
        });
      }

      // 2. Đặt đồ trang trí 3D bên cạnh/trên bàn làm việc
      if (this.decorMeshes[meta.name] && this.decorMeshes[meta.name].parent) {
        this.decorMeshes[meta.name].parent.remove(this.decorMeshes[meta.name]);
        delete this.decorMeshes[meta.name];
      }
      if (prof.decor && prof.decor !== "none" && this.floorGroups[meta.floorId]) {
        const dg = this._buildDeskDecor3D(prof.decor);
        // Tìm màn hình máy tính gần nhân sự này nhất để đặt đồ trang trí CHUẨN NGAY TRÊN MẶT BÀN cạnh màn hình!
        let baseX = meta.x;
        let baseZ = meta.z;
        let bestD = Infinity;
        (this.monitorHitMeshes || []).forEach((m) => {
          if (m.userData && m.userData.roomId === meta.roomId) {
            const d = Math.hypot(m.userData.deskX - meta.x, m.userData.deskZ - meta.z);
            if (d < bestD) {
              bestD = d;
              baseX = m.userData.deskX;
              baseZ = m.userData.deskZ;
            }
          }
        });
        const yOff = prof.decor === "cat" ? 0.02 : 0.76;
        const offX = prof.decor === "cat" ? 0.52 : 0.42;
        const offZ = prof.decor === "cat" ? 0.35 : 0.06;
        dg.position.set(baseX + offX, yOff, baseZ + offZ);
        this.floorGroups[meta.floorId].add(dg);
        this.decorMeshes[meta.name] = dg;
      }

      // 3. Hiển thị Mood badge nhỏ trên đầu nhân sự
      if (prof.mood) {
        const el = document.createElement("div");
        el.className = "mood-badge-3d";
        el.textContent = prof.mood;
        this.pillsLayer.appendChild(el);
        this.moodBadges.push({
          el,
          floorId: meta.floorId,
          pos: new THREE.Vector3(meta.x, 1.55, meta.z)
        });
      }
    });
  }

  _projectWorldToScreen(floorId, x, y, z) {
    const fGroup = this.floorGroups[floorId];
    if (!fGroup) return null;
    const v = new THREE.Vector3(x, y + fGroup.position.y, z);
    v.project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height
    };
  }

  triggerKudosEffect(fromName, toName, emoji, msg) {
    const toMeta = this._findAvatarMeta(toName);
    const fromMeta = this._findAvatarMeta(fromName) || toMeta;
    if (!toMeta) return;

    const pFrom = this._projectWorldToScreen(fromMeta.floorId, fromMeta.x, 1.5, fromMeta.z);
    const pTo = this._projectWorldToScreen(toMeta.floorId, toMeta.x, 1.5, toMeta.z);
    if (pFrom && pTo) {
      const count = emoji === "🎆" || emoji === "🎂" ? 12 : 8;
      for (let i = 0; i < count; i++) {
        setTimeout(() => {
          const el = document.createElement("div");
          el.className = "kudos-fly-particle";
          el.textContent = emoji || "💖";
          el.style.left = `${pFrom.x + (Math.random() - 0.5) * 30}px`;
          el.style.top = `${pFrom.y + (Math.random() - 0.5) * 20}px`;
          el.style.opacity = "1";
          document.body.appendChild(el);
          requestAnimationFrame(() => {
            const dx = pTo.x - pFrom.x + (Math.random() - 0.5) * 70;
            const dy = pTo.y - pFrom.y - 40 - Math.random() * 60;
            el.style.transform = `translate(${dx}px, ${dy}px) scale(${1.1 + Math.random() * 0.5})`;
            el.style.opacity = "0";
          });
          setTimeout(() => {
            if (el.parentNode) el.parentNode.removeChild(el);
          }, 1350);
        }, i * 90);
      }
    }

    const bubbleTxt = `${fromName} ${emoji} ${toMeta.name}: ${msg || "Cảm ơn nhiều ạ!"}`;
    this._spawnBubble(toMeta.floorId, toMeta.x, 1.95, toMeta.z, bubbleTxt, 9500, toMeta.name);
  }

  _buildFloor(group, floor) {
    // Tự động tính biên X theo danh sách phòng của từng tầng (hỗ trợ tầng 1 rộng 22 với 8 phòng, các tầng khác 18)
    let minX = -9, maxX = 9;
    if (floor.rooms && floor.rooms.length) {
      minX = Math.min(...floor.rooms.map((r) => r.x));
      maxX = Math.max(...floor.rooms.map((r) => r.x + r.w));
    }
    const innerW = maxX - minX;
    const centerX = (minX + maxX) / 2;
    const W = innerW + 0.4;
    const D = 12.4;

    // Đế sàn chính
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(W, 0.42, D),
      [
        this.mats.slabSide,
        this.mats.slabSide,
        new THREE.MeshStandardMaterial({ color: floor.floorColor || 0xe9e6df, roughness: 0.8 }),
        this.mats.slabSide,
        this.mats.slabSide,
        this.mats.slabSide
      ]
    );
    slab.position.set(centerX, -0.21, 0);
    slab.receiveShadow = true;
    slab.castShadow = true;
    group.add(slab);

    // Hành lang trung tâm (z = -0.5 .. 1.0)
    const corr = new THREE.Mesh(new THREE.BoxGeometry(innerW, 0.03, 1.5), this.mats.corridor);
    corr.position.set(centerX, 0.015, 0.25);
    corr.receiveShadow = true;
    group.add(corr);

    // 2 Tường kiến trúc cắt góc Isometric ở cạnh sau (z = -6.08) và cạnh trái (x = minX - 0.08)
    const wallH = 2.45;
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(innerW + 0.24, wallH, 0.16), this.mats.wallBack);
    backWall.position.set(centerX, wallH / 2, -6.08);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    group.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.16, wallH, 12.24), this.mats.wallBack);
    leftWall.position.set(minX - 0.08, wallH / 2, 0);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    group.add(leftWall);

    // Nẹp viền trên tường màu tối sang trọng
    const backCap = new THREE.Mesh(new THREE.BoxGeometry(innerW + 0.26, 0.08, 0.2), this.mats.wallTrim);
    backCap.position.set(centerX, wallH + 0.04, -6.08);
    group.add(backCap);

    const leftCap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 12.26), this.mats.wallTrim);
    leftCap.position.set(minX - 0.08, wallH + 0.04, 0);
    group.add(leftCap);

    // Cây xanh trang trí hành lang
    this._addPlant(group, minX + 0.7, 0.25, 0.9);
    this._addPlant(group, maxX - 0.7, 0.25, 0.9);

    // Dựng từng phòng
    floor.rooms.forEach((room) => {
      this._buildRoom(group, floor.id, room, maxX);
    });
  }

  _buildRoom(floorGroup, floorId, room, floorMaxX) {
    const rGroup = new THREE.Group();
    const cx = room.x + room.w / 2;
    const cz = room.z + room.d / 2;

    // 1. Sàn riêng của phòng (có vân gỗ sồi dịu mắt + phản xạ nhẹ, tránh chói trắng)
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.woodFloorTex,
      color: room.floorTint || 0xdfd8cc,
      roughness: 0.58,
      metalness: 0.04
    });
    const roomFloor = new THREE.Mesh(
      new THREE.BoxGeometry(room.w - 0.12, 0.04, room.d - 0.12),
      floorMat
    );
    roomFloor.position.set(cx, 0.02, cz);
    roomFloor.receiveShadow = true;
    rGroup.add(roomFloor);

    // 2. Hitbox ẩn để click/hover chọn phòng dễ dàng
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(room.w - 0.1, 1.8, room.d - 0.1), hitMat);
    hitMesh.position.set(cx, 0.9, cz);
    hitMesh.userData.roomId = room.id;
    hitMesh.userData.floorId = floorId;
    rGroup.add(hitMesh);

    // 3. Viền highlight khi hover / select
    const hlGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(room.w - 0.08, 0.12, room.d - 0.08));
    const hlMat = new THREE.LineBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0 });
    const hlMesh = new THREE.LineSegments(hlGeo, hlMat);
    hlMesh.position.set(cx, 0.09, cz);
    rGroup.add(hlMesh);

    // Tấm glow nền khi selected
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(room.w - 0.16, room.d - 0.16), glowMat);
    glowPlane.rotation.x = -Math.PI / 2;
    glowPlane.position.set(cx, 0.055, cz);
    rGroup.add(glowPlane);

    // 4. Vách kính khung nhôm tối màu
    const glassH = 2.15;
    const isTopRow = room.z < 0;
    const isOpenArea = room.type === "cafe" || room.type === "lounge" || room.type === "play";

    // Vách kính phía hành lang (có chừa lối đi mở)
    if (!isOpenArea) {
      const corridorZ = isTopRow ? room.z + room.d : room.z;
      this._addGlassPartition(rGroup, room.x, corridorZ, room.x + room.w, corridorZ, glassH, true);
    } else {
      // Khu tiện ích mở: chỉ dựng 1 đoạn vách kính lửng trang trí hoặc cột mảnh
      const corridorZ = isTopRow ? room.z + room.d : room.z;
      this._addGlassPartition(rGroup, room.x, corridorZ, room.x + room.w * 0.35, corridorZ, 1.35, false);
    }

    // Vách kính ngăn ngang bên phải (nếu không phải biên phải của tầng)
    if (room.x + room.w < (floorMaxX || 9) - 0.1) {
      this._addGlassPartition(
        rGroup,
        room.x + room.w,
        room.z,
        room.x + room.w,
        room.z + room.d,
        glassH,
        false
      );
    }

    // 5. Nội thất theo loại phòng + nhân sự thu nhỏ
    this._currentBuildFloorId = floorId;
    this._currentBuildRoom = room;
    this._populateFurniture(rGroup, room, cx, cz);
    this._currentBuildRoom = null;

    floorGroup.add(rGroup);

    // 6. Tạo Floating Status Pill DOM
    const pillEl = this._createPillElement(room, floorId);
    this.pillsLayer.appendChild(pillEl);

    this.roomEntries[room.id] = {
      room,
      floorId,
      hitMesh,
      hlMat,
      glowMat,
      group: rGroup,
      localAnchor: new THREE.Vector3(cx, 3.15, cz),
      pillEl
    };
  }

  _addGlassPartition(parent, x1, z1, x2, z2, height, withDoorGap) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) return;

    const angle = Math.atan2(dz, dx);
    const pGroup = new THREE.Group();
    pGroup.position.set(x1, 0, z1);
    pGroup.rotation.y = -angle;

    const frameT = 0.06;

    const buildSegment = (startX, segLen) => {
      if (segLen <= 0.15) return;
      const midX = startX + segLen / 2;

      // Thanh khung dưới & trên
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.08, frameT), this.mats.frameDark);
      botBar.position.set(midX, 0.04, 0);
      pGroup.add(botBar);

      const topBar = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.07, frameT), this.mats.frameDark);
      topBar.position.set(midX, height - 0.035, 0);
      pGroup.add(topBar);

      // Tấm kính
      const glass = new THREE.Mesh(new THREE.BoxGeometry(segLen - 0.04, height - 0.14, 0.02), this.mats.glass);
      glass.position.set(midX, height / 2, 0);
      pGroup.add(glass);

      // Đố đứng chia ô kính
      const panels = Math.max(1, Math.round(segLen / 1.6));
      for (let i = 0; i <= panels; i++) {
        const px = startX + (segLen * i) / panels;
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.055, height, frameT), this.mats.frameDark);
        mullion.position.set(px, height / 2, 0);
        mullion.castShadow = true;
        pGroup.add(mullion);
      }
    };

    if (withDoorGap && len > 2.6) {
      const doorW = 1.15;
      const doorStart = len * 0.5 - doorW / 2;
      buildSegment(0, doorStart);
      buildSegment(doorStart + doorW, len - (doorStart + doorW));
      // Thanh ngang trên cửa
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorW, 0.07, frameT), this.mats.frameDark);
      lintel.position.set(doorStart + doorW / 2, height - 0.035, 0);
      pGroup.add(lintel);
    } else {
      buildSegment(0, len);
    }

    parent.add(pGroup);
  }

  _populateFurniture(parent, room, cx, cz) {
    const staff = room.staff || [];
    const type = room.type;

    if (type === "chairman") {
      // PHÒNG CHỦ TỊCH: Quyền uy nhất — Thảm đỏ đô viền vàng đồng, bàn gỗ gụ đặc cỡ lớn, sofa tiếp khách riêng & tủ sách gỗ gụ
      const rugOuter = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.02, 3.6), this.mats.goldTrim);
      rugOuter.position.set(cx, 0.042, cz + 0.1);
      parent.add(rugOuter);
      const rugInner = new THREE.Mesh(new THREE.BoxGeometry(4.42, 0.024, 3.42), this.mats.rugRed);
      rugInner.position.set(cx, 0.045, cz + 0.1);
      parent.add(rugInner);

      // Bàn Chủ tịch gỗ gụ nguyên khối có yếm đặc + chỉ vàng đồng
      this._addDesk(parent, cx - 0.6, cz - 0.85, 2.5, 1.0, 0, true, this.mats.woodMahogany);
      const modesty = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.66, 0.08), this.mats.woodMahogany);
      modesty.position.set(cx - 0.6, 0.36, cz - 0.42);
      modesty.castShadow = true;
      parent.add(modesty);
      const goldBar = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.05, 0.1), this.mats.goldTrim);
      goldBar.position.set(cx - 0.6, 0.66, cz - 0.41);
      parent.add(goldBar);
      // Bàn phụ chữ L gỗ gụ
      this._addDesk(parent, cx + 0.72, cz - 0.12, 1.35, 0.65, Math.PI / 2, false, this.mats.woodMahogany);

      // Ghế Chủ tịch + Nhân sự
      this._addChair(parent, cx - 0.6, cz - 1.62, 0, true);
      if (staff[0]) this._addAvatar(parent, cx - 0.6, cz - 1.62, 0, staff[0], true);

      // Bộ Sofa tiếp khách VIP riêng trong phòng Chủ tịch
      this._addSofa(parent, cx - 0.8, cz + 1.35, 2.2, 0.74, Math.PI);
      const vipTbl = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.06, 0.65), this.mats.woodMahogany);
      vipTbl.position.set(cx - 0.8, 0.4, cz + 0.42);
      vipTbl.castShadow = true;
      parent.add(vipTbl);
      const vipLeg = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.36, 0.4), this.mats.goldTrim);
      vipLeg.position.set(cx - 0.8, 0.19, cz + 0.42);
      parent.add(vipLeg);

      // Hệ tủ sách gỗ gụ + tranh khung vàng phía sau lưng
      const bookCab = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.85, 0.48), this.mats.woodMahogany);
      bookCab.position.set(cx - 0.4, 0.925, room.z + 0.42);
      bookCab.castShadow = true;
      parent.add(bookCab);
      const artFrame = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.75, 0.06), this.mats.goldTrim);
      artFrame.position.set(cx - 0.4, 1.85, room.z + 0.16);
      parent.add(artFrame);

      this._addPlant(parent, room.x + 0.68, room.z + 0.68, 1.25);
      this._addPlant(parent, room.x + room.w - 0.68, room.z + room.d - 0.72, 1.15);
    } else if (type === "director") {
      // PHÒNG GIÁM ĐỐC: Sang trọng hiện đại — Thảm xanh Navy, bàn chữ L gỗ óc chó, 2 ghế khách & bàn trà tròn góc phòng
      const rug = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.02, 2.7), this.mats.rugNavy);
      rug.position.set(cx, 0.045, cz);
      parent.add(rug);

      // Bàn giám đốc chữ L gỗ óc chó
      this._addDesk(parent, cx - 0.25, cz - 0.65, 2.2, 0.9, 0, true, this.mats.woodDark);
      this._addDesk(parent, cx + 0.9, cz + 0.1, 1.3, 0.65, Math.PI / 2, false, this.mats.woodDark);

      // Ghế giám đốc + nhân sự 1
      this._addChair(parent, cx - 0.25, cz - 1.38, 0, true);
      if (staff[0]) this._addAvatar(parent, cx - 0.25, cz - 1.38, 0, staff[0], true);

      // 2 ghế khách đối diện bàn
      this._addChair(parent, cx - 0.75, cz + 0.25, Math.PI, false);
      this._addChair(parent, cx + 0.15, cz + 0.25, Math.PI, false);
      if (staff[1]) this._addAvatar(parent, cx + 1.45, cz - 0.9, -Math.PI / 3, staff[1], false);

      // Bàn trà nhỏ tiếp khách góc phòng
      const sideTbl = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.06, 16), this.mats.woodDark);
      sideTbl.position.set(room.x + 0.95, 0.56, room.z + room.d - 0.95);
      sideTbl.castShadow = true;
      parent.add(sideTbl);
      const sideLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.2, 0.54, 10), this.mats.metalDark);
      sideLeg.position.set(room.x + 0.95, 0.27, room.z + room.d - 0.95);
      parent.add(sideLeg);

      // Tủ hồ sơ sau lưng
      this._addCabinet(parent, cx - 0.3, room.z + 0.42, 2.8, 1.6, 0.45);
      this._addPlant(parent, room.x + 0.65, room.z + 0.65, 1.1);
      this._addPlant(parent, room.x + room.w - 0.65, room.z + room.d - 0.7, 0.95);
    } else if (type === "vp") {
      // PHÒNG PHÓ GIÁM ĐỐC: Hiện đại năng động — Thảm ghi sáng, bàn gỗ sồi sáng chữ L, màn hình theo dõi tiến độ
      const rug = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.02, 2.4), this.mats.rugLight);
      rug.position.set(cx, 0.045, cz);
      parent.add(rug);

      const faceInward = room.z > 0;
      if (faceInward) {
        this._addDesk(parent, cx + 0.15, cz + 0.35, 2.05, 0.86, Math.PI, true, this.mats.woodLight);
        this._addDesk(parent, cx + 1.02, cz - 0.35, 1.15, 0.58, Math.PI / 2, false, this.mats.woodLight);
        this._addChair(parent, cx + 0.15, cz + 1.06, Math.PI, true);
        if (staff[0]) this._addAvatar(parent, cx + 0.15, cz + 1.06, Math.PI, staff[0], true);
        this._addChair(parent, cx - 0.25, cz - 0.55, 0, false);
        this._addCabinet(parent, room.x + 0.45, cz, 0.42, 1.4, 1.9);
      } else {
        this._addDesk(parent, cx - 0.15, cz - 0.45, 2.05, 0.86, 0, true, this.mats.woodLight);
        this._addDesk(parent, cx + 0.72, cz + 0.25, 1.15, 0.58, Math.PI / 2, false, this.mats.woodLight);
        this._addChair(parent, cx - 0.15, cz - 1.16, 0, true);
        if (staff[0]) this._addAvatar(parent, cx - 0.15, cz - 1.16, 0, staff[0], true);
        this._addChair(parent, cx - 0.5, cz + 0.45, Math.PI, false);
        this._addCabinet(parent, cx - 0.2, room.z + 0.42, 2.2, 1.45, 0.44);
      }

      // Màn hình dashboard theo dõi tiến độ dự án gắn tường/giá đứng
      const dashFrame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.95, 1.35), this.mats.screenFrame);
      dashFrame.position.set(room.x + room.w - 0.42, 1.35, cz);
      parent.add(dashFrame);
      const dashScreen = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.82, 1.22), this.mats.screenGlow);
      dashScreen.position.set(room.x + room.w - 0.46, 1.35, cz);
      parent.add(dashScreen);

      this._addPlant(parent, room.x + 0.6, room.z + room.d - 0.65, 0.95);
    } else if (type === "meeting") {
      // Bàn họp lớn giữa phòng
      const tblW = Math.min(3.2, room.w - 2.1);
      const tblD = 1.45;
      const top = new THREE.Mesh(new THREE.BoxGeometry(tblW, 0.08, tblD), this.mats.woodLight);
      top.position.set(cx, 0.72, cz);
      top.castShadow = true;
      top.receiveShadow = true;
      parent.add(top);

      // Chân bàn
      [-tblW * 0.35, tblW * 0.35].forEach((ox) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.7, tblD * 0.65), this.mats.metalDark);
        leg.position.set(cx + ox, 0.35, cz);
        leg.castShadow = true;
        parent.add(leg);
      });

      // Ghế họp 2 bên
      const seatsPerSide = tblW > 2.5 ? 3 : 2;
      for (let i = 0; i < seatsPerSide; i++) {
        const sx = cx - tblW * 0.32 + (i * tblW * 0.64) / Math.max(1, seatsPerSide - 1);
        this._addChair(parent, sx, cz - tblD / 2 - 0.42, 0, false);
        this._addChair(parent, sx, cz + tblD / 2 + 0.42, Math.PI, false);
      }

      // Nhân sự ngồi họp
      if (staff[0]) this._addAvatar(parent, cx - 0.6, cz - tblD / 2 - 0.42, 0, staff[0], true);
      if (staff[1]) this._addAvatar(parent, cx + 0.6, cz + tblD / 2 + 0.42, Math.PI, staff[1], true);

      // Màn hình trình chiếu lớn
      const tvX = room.x + 0.32;
      const tvStand = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 2.2), this.mats.screenFrame);
      tvStand.position.set(tvX, 1.3, cz);
      parent.add(tvStand);
      const tvScreen = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.25, 2.0), this.mats.screenGlow);
      tvScreen.position.set(tvX + 0.06, 1.3, cz);
      parent.add(tvScreen);

      this._addPlant(parent, room.x + room.w - 0.65, room.z + 0.65, 1.0);
    } else if (type === "lounge") {
      // Thảm ấm áp
      const rug = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 0.02, 2.8),
        new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.92 })
      );
      rug.position.set(cx - 0.3, 0.045, cz + 0.15);
      parent.add(rug);

      // Sofa chữ L
      this._addSofa(parent, cx - 0.4, cz + 1.1, 2.8, 0.78, Math.PI);
      this._addSofa(parent, cx - 2.0, cz - 0.1, 1.8, 0.78, Math.PI / 2);

      // Bàn trà thấp
      const coffeeTbl = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.07, 0.85), this.mats.woodLight);
      coffeeTbl.position.set(cx - 0.4, 0.42, cz - 0.05);
      coffeeTbl.castShadow = true;
      parent.add(coffeeTbl);
      const coffeeBase = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.38, 0.55), this.mats.metalDark);
      coffeeBase.position.set(cx - 0.4, 0.2, cz - 0.05);
      parent.add(coffeeBase);

      // Quầy lễ tân bên phải
      const recep = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.02, 0.65), this.mats.marble);
      recep.position.set(room.x + room.w - 1.35, 0.51, room.z + 0.95);
      recep.castShadow = true;
      parent.add(recep);
      if (staff[0]) {
        this._addAvatar(parent, room.x + room.w - 1.35, room.z + 1.55, Math.PI, staff[0], false);
      }

      this._addPlant(parent, room.x + 0.65, room.z + room.d - 0.65, 1.2);
      this._addPlant(parent, room.x + room.w - 0.6, room.z + room.d - 0.65, 0.95);
    } else if (type === "cafe") {
      // Quầy bar cà phê
      const barW = Math.min(2.8, room.w - 1.4);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(barW, 1.0, 0.75), this.mats.woodDark);
      bar.position.set(cx, 0.5, room.z + room.d - 0.75);
      bar.castShadow = true;
      parent.add(bar);
      const barTop = new THREE.Mesh(new THREE.BoxGeometry(barW + 0.08, 0.07, 0.85), this.mats.marble);
      barTop.position.set(cx, 1.03, room.z + room.d - 0.75);
      parent.add(barTop);

      // Máy pha cà phê Espresso
      const espresso = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.42), this.mats.coffeeMachine);
      espresso.position.set(cx - 0.5, 1.28, room.z + room.d - 0.75);
      espresso.castShadow = true;
      parent.add(espresso);

      // 2 bàn tròn cà phê nhỏ
      [-1.1, 1.0].forEach((ox) => {
        if (Math.abs(ox) < room.w / 2 - 0.7) {
          const bTop = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.06, 18), this.mats.woodLight);
          bTop.position.set(cx + ox, 0.72, cz - 0.7);
          bTop.castShadow = true;
          parent.add(bTop);
          const bLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.22, 0.7, 12), this.mats.metalDark);
          bLeg.position.set(cx + ox, 0.35, cz - 0.7);
          parent.add(bLeg);
        }
      });

      if (staff[0]) this._addAvatar(parent, cx + 0.5, cz - 0.2, -Math.PI / 4, staff[0], false);
      this._addPlant(parent, room.x + 0.6, room.z + room.d - 0.65, 1.05);
    } else if (type === "play") {
      // Bàn Bi-a xanh lá nổi bật
      const pFrame = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.18, 1.35), this.mats.woodDark);
      pFrame.position.set(cx - 0.3, 0.78, cz - 0.2);
      pFrame.castShadow = true;
      parent.add(pFrame);
      const pFelt = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.04, 1.12), this.mats.poolFelt);
      pFelt.position.set(cx - 0.3, 0.88, cz - 0.2);
      parent.add(pFelt);
      [
        [-1.0, -0.5],
        [1.0, -0.5],
        [-1.0, 0.5],
        [1.0, 0.5]
      ].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 0.12), this.mats.metalDark);
        leg.position.set(cx - 0.3 + lx, 0.36, cz - 0.2 + lz);
        parent.add(leg);
      });

      // 2 ghế Beanbag thư giãn
      const bbColors = [0xf59e0b, 0x3b82f6];
      bbColors.forEach((col, i) => {
        const bb = new THREE.Mesh(
          new THREE.SphereGeometry(0.46, 16, 12),
          new THREE.MeshStandardMaterial({ color: col, roughness: 0.85 })
        );
        bb.scale.set(1.1, 0.65, 1.1);
        bb.position.set(cx - 1.2 + i * 1.4, 0.28, cz + 1.35);
        bb.castShadow = true;
        parent.add(bb);
      });

      if (staff[0]) this._addAvatar(parent, cx + 1.25, cz - 0.2, -Math.PI / 2, staff[0], false);
      this._addPlant(parent, room.x + room.w - 0.65, room.z + 0.65, 1.1);
    } else if (type === "training") {
      // Bảng trình chiếu lớn bên trái
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.3, 2.8), this.mats.screenFrame);
      board.position.set(room.x + 0.28, 1.35, cz);
      parent.add(board);
      const bScreen = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.12, 2.6), this.mats.screenWarm);
      bScreen.position.set(room.x + 0.34, 1.35, cz);
      parent.add(bScreen);

      // 2 dãy bàn học viên
      [cx - 0.4, cx + 1.55].forEach((dx) => {
        this._addDesk(parent, dx, cz - 0.9, 1.3, 0.68, Math.PI / 2, true, this.mats.deskWhite);
        this._addDesk(parent, dx, cz + 0.9, 1.3, 0.68, Math.PI / 2, true, this.mats.deskWhite);
        this._addChair(parent, dx + 0.65, cz - 0.9, -Math.PI / 2, false);
        this._addChair(parent, dx + 0.65, cz + 0.9, -Math.PI / 2, false);
      });

      if (staff[0]) this._addAvatar(parent, room.x + 1.15, cz, Math.PI / 2, staff[0], false);
      if (staff[1]) this._addAvatar(parent, cx + 0.25, cz - 0.9, -Math.PI / 2, staff[1], true);
      this._addPlant(parent, room.x + room.w - 0.65, room.z + room.d - 0.65, 1.0);
    } else {
      // 'office' hoặc 'studio': Dựng ĐÚNG số bàn theo số nhân sự thật, phòng 1 người làm bàn lớn cân giữa
      const deskMat = type === "studio" ? this.mats.woodLight : this.mats.deskWhite;
      const count = staff.length;

      if (count === 0) {
        // Khu hồ sơ / dự án không có nhân sự ngồi cố định: dựng 1 bàn trải bản vẽ lớn trung tâm + tủ hồ sơ
        const layoutTbl = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 1.3), this.mats.woodLight);
        layoutTbl.position.set(cx, 0.78, cz);
        layoutTbl.castShadow = true;
        layoutTbl.receiveShadow = true;
        parent.add(layoutTbl);
        [-1.0, 1.0].forEach((ox) => {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.74, 1.0), this.mats.metalDark);
          leg.position.set(cx + ox, 0.37, cz);
          parent.add(leg);
        });
        // Tập bản vẽ A1 trên bàn
        const sheet = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.02, 0.75), this.mats.deskWhite);
        sheet.position.set(cx - 0.15, 0.83, cz);
        parent.add(sheet);
      } else if (count === 1) {
        // Phòng 1 người: Bàn lớn chữ L đặt cân giữa; hàng dưới (z > 0) quay mặt vào hành lang
        const bigW = Math.min(2.35, room.w - 2.3);
        const bigD = 0.92;
        const faceInward = room.z > 0;

        if (faceInward) {
          this._addDesk(parent, cx + 0.1, cz + 0.25, bigW, bigD, Math.PI, true, deskMat);
          this._addDesk(parent, cx + 0.1 + bigW / 2 - 0.3, cz - 0.52, 0.85, 0.56, Math.PI / 2, false, deskMat);
          this._addChair(parent, cx + 0.1, cz + 0.96, Math.PI, true);
          this._addAvatar(parent, cx + 0.1, cz + 0.96, Math.PI, staff[0], true);
          this._addChair(parent, cx - 0.35, cz - 0.62, 0, false);
        } else {
          this._addDesk(parent, cx + 0.1, cz - 0.25, bigW, bigD, 0, true, deskMat);
          this._addDesk(parent, cx + 0.1 + bigW / 2 - 0.3, cz + 0.52, 0.85, 0.56, Math.PI / 2, false, deskMat);
          this._addChair(parent, cx + 0.1, cz - 0.96, 0, true);
          this._addAvatar(parent, cx + 0.1, cz - 0.96, 0, staff[0], true);
          this._addChair(parent, cx - 0.35, cz + 0.62, Math.PI, false);
        }
      } else {
        // Phòng 2, 3 hoặc 4+ người: chỉ dựng ĐÚNG số bàn có người ngồi, bỏ hoàn toàn bàn trống
        let positions = [];
        if (count === 2) {
          positions = [
            { x: cx - 0.1, z: cz - 0.95, rotY: 0, chairOffset: -0.62 },
            { x: cx - 0.1, z: cz + 0.9, rotY: Math.PI, chairOffset: 0.62 }
          ];
        } else if (count === 3) {
          positions = [
            { x: cx - 1.35, z: cz - 0.95, rotY: 0, chairOffset: -0.62 },
            { x: cx + 1.15, z: cz - 0.95, rotY: 0, chairOffset: -0.62 },
            { x: cx - 0.1, z: cz + 0.9, rotY: Math.PI, chairOffset: 0.62 }
          ];
        } else {
          positions = [
            { x: cx - 1.35, z: cz - 1.0, rotY: 0, chairOffset: -0.62 },
            { x: cx + 1.15, z: cz - 1.0, rotY: 0, chairOffset: -0.62 },
            { x: cx - 1.35, z: cz + 0.9, rotY: Math.PI, chairOffset: 0.62 },
            { x: cx + 1.15, z: cz + 0.9, rotY: Math.PI, chairOffset: 0.62 }
          ];
        }

        staff.forEach((member, idx) => {
          if (idx < positions.length) {
            const p = positions[idx];
            this._addDesk(parent, p.x, p.z, 1.75, 0.78, p.rotY, true, deskMat);
            this._addChair(parent, p.x, p.z + p.chairOffset, p.rotY, false);
            this._addAvatar(parent, p.x, p.z + p.chairOffset, p.rotY, member, true);
          } else {
            this._addAvatar(parent, room.x + room.w - 1.0, cz + (idx - positions.length) * 0.85, -Math.PI / 2, member, false);
          }
        });
      }

      // Tủ hồ sơ & cây xanh
      this._addCabinet(parent, room.x + 0.45, cz, 0.42, 1.35, 1.8);
      this._addPlant(parent, room.x + room.w - 0.55, room.z + 0.55, 0.95);
    }
  }

  _addDesk(parent, x, z, w, d, rotY, withMonitor, topMat) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;

    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), topMat || this.mats.deskWhite);
    top.position.set(0, 0.72, 0);
    top.castShadow = true;
    top.receiveShadow = true;
    g.add(top);

    const legGeo = new THREE.BoxGeometry(0.06, 0.7, 0.06);
    [
      [-w / 2 + 0.08, -d / 2 + 0.08],
      [w / 2 - 0.08, -d / 2 + 0.08],
      [-w / 2 + 0.08, d / 2 - 0.08],
      [w / 2 - 0.08, d / 2 - 0.08]
    ].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, this.mats.metalDark);
      leg.position.set(lx, 0.35, lz);
      leg.castShadow = true;
      g.add(leg);
    });

    if (withMonitor) {
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.08), this.mats.screenFrame);
      stand.position.set(0, 0.85, 0.14);
      g.add(stand);

      const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.36, 0.04), this.mats.screenFrame);
      monitor.position.set(0, 1.03, 0.14);
      monitor.castShadow = true;
      g.add(monitor);

      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.3, 0.015), this.mats.screenGlow);
      screen.position.set(0, 1.03, 0.115);
      g.add(screen);

      // Bàn phím nhỏ
      const kb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 0.12), this.mats.metalDark);
      kb.position.set(0, 0.76, -0.14);
      g.add(kb);

      // Hitbox vô hình bao quanh màn hình máy tính để bấm trực tiếp vào máy tính 3D mở khung Chat!
      if (this._currentBuildRoom) {
        const monHit = new THREE.Mesh(
          new THREE.BoxGeometry(0.76, 0.56, 0.36),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        monHit.position.set(0, 1.03, 0.12);
        monHit.userData = {
          isMonitor: true,
          roomId: this._currentBuildRoom.id,
          floorId: this._currentBuildFloorId || 1,
          deskX: x,
          deskZ: z
        };
        g.add(monHit);
        this.monitorHitMeshes.push(monHit);
      }
    }

    parent.add(g);
  }

  _addChair(parent, x, z, rotY, isExecutive) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.24, 0.42, 8), this.mats.metalDark);
    base.position.set(0, 0.21, 0);
    g.add(base);

    const seatMat = isExecutive ? this.mats.frameDark : this.mats.chairSeat;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.44), seatMat);
    seat.position.set(0, 0.44, 0);
    seat.castShadow = true;
    g.add(seat);

    const backH = isExecutive ? 0.58 : 0.44;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, backH, 0.07), seatMat);
    back.position.set(0, 0.44 + backH / 2, -0.2);
    back.castShadow = true;
    g.add(back);

    parent.add(g);
  }

  _addSofa(parent, x, z, w, d, rotY) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;

    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.38, d), this.mats.sofa);
    base.position.set(0, 0.22, 0);
    base.castShadow = true;
    g.add(base);

    const back = new THREE.Mesh(new THREE.BoxGeometry(w, 0.46, 0.18), this.mats.sofa);
    back.position.set(0, 0.56, -d / 2 + 0.09);
    back.castShadow = true;
    g.add(back);

    [-w / 2 + 0.1, w / 2 - 0.1].forEach((ax) => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.26, d), this.mats.sofa);
      arm.position.set(ax, 0.48, 0);
      g.add(arm);
    });

    // Gối tựa điểm nhấn
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.12), this.mats.sofaAccent);
    cushion.position.set(-w * 0.28, 0.52, -d / 2 + 0.24);
    cushion.rotation.z = 0.15;
    g.add(cushion);

    parent.add(g);
  }

  _addCabinet(parent, x, z, w, h, d) {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.mats.deskWhite);
    cab.position.set(x, h / 2, z);
    cab.castShadow = true;
    cab.receiveShadow = true;
    parent.add(cab);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.06, d + 0.02), this.mats.woodLight);
    trim.position.set(x, h + 0.03, z);
    parent.add(trim);
  }

  _addPlant(parent, x, z, scale) {
    // Cây cảnh văn phòng tự nhiên: chậu gốm bo viền, đất nâu, thân phân nhánh & tán lá xếp lớp
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(scale || 1);

    // Chậu gốm có viền miệng
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.17, 0.36, 16), this.mats.plantPot);
    pot.position.set(0, 0.18, 0);
    pot.castShadow = true;
    pot.receiveShadow = true;
    g.add(pot);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.024, 8, 18), this.mats.plantPot);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, 0.36, 0);
    g.add(rim);

    // Đất nâu trong chậu
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.03, 14), this.mats.plantSoil);
    soil.position.set(0, 0.35, 0);
    g.add(soil);

    // Thân chính & 2 cành nhánh mảnh
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.042, 0.56, 8), this.mats.plantTrunk);
    trunk.position.set(0, 0.62, 0);
    trunk.castShadow = true;
    g.add(trunk);

    const br1 = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.34, 7), this.mats.plantTrunk);
    br1.position.set(0.08, 0.78, 0.05);
    br1.rotation.z = -0.45;
    g.add(br1);

    const br2 = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.32, 7), this.mats.plantTrunk);
    br2.position.set(-0.08, 0.74, -0.05);
    br2.rotation.z = 0.42;
    g.add(br2);

    // 9 tán lá mềm xếp lớp tự nhiên (kiểu cây Bàng Singapore / cây cảnh nội thất)
    const leafGeo = new THREE.SphereGeometry(0.18, 10, 8);
    const leafConfigs = [
      { p: [0, 1.06, 0], s: [1.15, 0.48, 1.15], m: this.mats.plantLeafLight },
      { p: [0.18, 0.94, 0.1], s: [1.05, 0.42, 0.95], m: this.mats.plantLeaf },
      { p: [-0.18, 0.9, -0.08], s: [1.0, 0.42, 0.95], m: this.mats.plantLeafDark },
      { p: [0.12, 0.82, -0.16], s: [0.95, 0.38, 0.9], m: this.mats.plantLeaf },
      { p: [-0.14, 0.84, 0.16], s: [0.92, 0.4, 0.92], m: this.mats.plantLeafLight },
      { p: [0.22, 0.74, -0.02], s: [0.85, 0.36, 0.82], m: this.mats.plantLeafDark },
      { p: [-0.22, 0.72, 0.04], s: [0.85, 0.36, 0.85], m: this.mats.plantLeaf },
      { p: [0.02, 0.76, 0.22], s: [0.82, 0.35, 0.82], m: this.mats.plantLeafDark },
      { p: [-0.02, 0.78, -0.22], s: [0.82, 0.35, 0.82], m: this.mats.plantLeafLight }
    ];
    leafConfigs.forEach((lc) => {
      const leaf = new THREE.Mesh(leafGeo, lc.m);
      leaf.position.set(lc.p[0], lc.p[1], lc.p[2]);
      leaf.scale.set(lc.s[0], lc.s[1], lc.s[2]);
      leaf.castShadow = true;
      g.add(leaf);
    });

    parent.add(g);
  }

  _addAvatar(parent, x, z, rotY, staffMember, isSeated) {
    // Nhân vật 3D hình người Nam / Nữ văn phòng rõ nét (đầu, tóc nam/nữ, cổ áo, vai, 2 cánh tay, chân)
    const g = new THREE.Group();
    const baseY = isSeated ? 0.45 : 0.04;
    g.position.set(x, baseY, z);
    g.rotation.y = rotY;

    const isAI = !!staffMember.isAI;
    const isFemale = staffMember.gender === "female";
    const shirtMat = isAI
      ? this.mats.aiBody
      : new THREE.MeshStandardMaterial({ color: staffMember.color || "#2563EB", roughness: 0.62 });
    const hairMat = isFemale ? this.mats.hairBrown : this.mats.hairDark;
    const bottomMat = isFemale ? this.mats.skirtDark : this.mats.pantsDark;

    if (isSeated) {
      // Đùi ngồi hướng về phía trước (+Z) & cẳng chân thả xuống
      [-0.085, 0.085].forEach((lx) => {
        const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.28), bottomMat);
        thigh.position.set(lx, 0.05, 0.14);
        thigh.castShadow = true;
        g.add(thigh);
        const shin = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.34, 0.095), bottomMat);
        shin.position.set(lx, -0.14, 0.25);
        shin.castShadow = true;
        g.add(shin);
      });
    } else {
      // Đứng thẳng: 2 chân riêng + váy chữ A nhẹ nếu là nữ
      if (isFemale) {
        const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 0.32, 12), bottomMat);
        skirt.position.set(0, 0.42, 0);
        skirt.castShadow = true;
        g.add(skirt);
      }
      [-0.075, 0.075].forEach((lx) => {
        const leg = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055, 0.048, isFemale ? 0.38 : 0.56, 10),
          isFemale ? this.mats.skin : bottomMat
        );
        leg.position.set(lx, isFemale ? 0.19 : 0.28, 0);
        leg.castShadow = true;
        g.add(leg);
        const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.05, 0.14), this.mats.frameDark);
        shoe.position.set(lx, 0.025, 0.02);
        g.add(shoe);
      });
    }

    // Thân trên (vai nam rộng hơn, eo nữ thon gọn hơn)
    const torsoY = isSeated ? 0.29 : 0.72;
    const topR = isFemale ? 0.125 : 0.155;
    const botR = isFemale ? 0.105 : 0.135;
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(topR, botR, 0.42, 14), shirtMat);
    torso.userData.isOutfit = true;
    torso.scale.set(1.18, 1, 0.78);
    torso.position.set(0, torsoY, 0);
    torso.castShadow = true;
    g.add(torso);

    // Cổ áo sơ mi trắng tinh tế
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 0.06, 12), this.mats.collarWhite);
    collar.position.set(0, torsoY + 0.21, 0);
    g.add(collar);

    // Cổ & Đầu
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.07, 10), this.mats.skin);
    neck.position.set(0, torsoY + 0.26, 0);
    g.add(neck);

    const headY = torsoY + 0.39;
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.135, 16, 14),
      isAI ? this.mats.aiBody : this.mats.skin
    );
    head.position.set(0, headY, 0);
    head.castShadow = true;
    g.add(head);

    // Hai cánh tay (khi ngồi sẽ vươn nhẹ ra phía trước như đang gõ bàn phím)
    [-1, 1].forEach((side) => {
      const shoulderX = side * (isFemale ? 0.165 : 0.195);
      const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.038, 0.24, 8), shirtMat);
      if (isSeated) {
        upperArm.position.set(shoulderX, torsoY + 0.06, 0.06);
        upperArm.rotation.x = -0.65;
        upperArm.rotation.z = side * 0.12;
        g.add(upperArm);

        const foreArm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.22, 8), this.mats.skin);
        foreArm.position.set(shoulderX * 0.85, torsoY - 0.01, 0.21);
        foreArm.rotation.x = -1.35;
        g.add(foreArm);
      } else {
        upperArm.position.set(shoulderX, torsoY + 0.02, 0);
        upperArm.rotation.z = side * 0.12;
        g.add(upperArm);

        const foreArm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.18, 8), this.mats.skin);
        foreArm.position.set(shoulderX * 1.05, torsoY - 0.15, 0.02);
        g.add(foreArm);
      }
    });

    if (isAI) {
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.08), this.mats.aiGlow);
      visor.position.set(0, headY + 0.01, 0.11);
      g.add(visor);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.022, 8, 28), this.mats.aiGlow);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, isSeated ? 0.05 : 0.08, 0);
      g.add(ring);
      this.animatedRings.push(ring);
    } else if (isFemale) {
      // Kiểu tóc nữ: mái ôm đầu + đuôi tóc dài sau lưng
      const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.144, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
      hairTop.position.set(0, headY + 0.01, -0.01);
      g.add(hairTop);

      const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.11), hairMat);
      hairBack.position.set(0, headY - 0.1, -0.09);
      hairBack.castShadow = true;
      g.add(hairBack);

      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), hairMat);
      bun.position.set(0, headY + 0.02, -0.14);
      g.add(bun);
    } else {
      // Kiểu tóc nam gọn gàng
      const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.142, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), hairMat);
      hairCap.position.set(0, headY + 0.015, -0.01);
      g.add(hairCap);
    }

    this.animatedAvatars.push({
      mesh: g,
      baseY: baseY,
      phase: Math.random() * Math.PI * 2,
      isAI
    });

    if (isSeated && staffMember && staffMember.name) {
      this.seatedAvatars[staffMember.name] = g;
      this.seatedAvatarMeta[staffMember.name] = {
        name: staffMember.name,
        floorId: this._currentBuildFloorId || 1,
        roomId: this._currentBuildRoom ? this._currentBuildRoom.id : null,
        x,
        y: baseY + 1.4,
        z
      };
    }

    parent.add(g);
  }

  _createPillElement(room, floorId) {
    const el = document.createElement("div");
    el.className = "status-pill";
    el.dataset.roomId = room.id;
    el.innerHTML = this._renderPillHTML(room, floorId);
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      this.selectRoom(room.id);
    });
    el.addEventListener("mouseenter", () => {
      this._setHover(room.id);
    });
    el.addEventListener("mouseleave", () => {
      this._setHover(null);
    });
    return el;
  }

  _renderPillHTML(room, floorId) {
    const floorTag = this.activeFloor === "all" ? `<span class="pill-floor-tag">T${floorId}</span>` : "";
    return `
      <span class="pill-dot ${room.status || "active"}"></span>
      <div class="pill-body">
        <div class="pill-title">${floorTag}${this._escape(room.shortName || room.name)}</div>
        <div class="pill-sub">${this._escape(room.statusText || "Đang hoạt động")}</div>
      </div>
    `;
  }

  refreshRoomPill(roomId) {
    const entry = this.roomEntries[roomId];
    if (!entry) return;
    entry.pillEl.innerHTML = this._renderPillHTML(entry.room, entry.floorId);
  }

  refreshAllPills() {
    Object.keys(this.roomEntries).forEach((id) => this.refreshRoomPill(id));
  }

  setFloor(floorId, instant) {
    this.activeFloor = floorId;
    const isAll = floorId === "all";

    Object.keys(this.floorGroups).forEach((fid) => {
      const grp = this.floorGroups[fid];
      const numId = Number(fid);
      if (isAll) {
        grp.visible = true;
        grp.position.y = grp.userData.stackY;
      } else {
        grp.visible = numId === Number(floorId);
        grp.position.y = 0;
      }
    });

    if (this.buildingColumns) {
      this.buildingColumns.visible = isAll;
    }

    this.refreshAllPills();

    // Điều chỉnh camera & zoom mượt cho chế độ 1 tầng vs toàn bộ các tầng
    const nFloors = this.data ? this.data.floors.length : 3;
    const targetY = isAll ? ((nFloors - 1) * 5.4) / 2 + 0.4 : 0.4;
    const targetZoom = isAll ? (nFloors >= 4 ? 0.54 : 0.64) : 0.96;
    if (instant) {
      this.controls.target.set(0, targetY, 0);
      this.camera.zoom = targetZoom;
      this.camera.updateProjectionMatrix();
    } else {
      this._animateCameraTo(null, new THREE.Vector3(0, targetY, 0), targetZoom);
    }
  }

  setSearchFilter(query) {
    this.searchQuery = (query || "").trim().toLowerCase();
    Object.values(this.roomEntries).forEach((entry) => {
      if (!this.searchQuery) {
        entry.pillEl.classList.remove("dimmed");
        return;
      }
      const r = entry.room;
      const haystack = [
        r.name,
        r.shortName,
        r.statusText,
        r.lead,
        ...(r.staff || []).map((s) => s.name + " " + s.role),
        ...(r.tasks || []).map((t) => t.title)
      ]
        .join(" ")
        .toLowerCase();
      const matched = haystack.includes(this.searchQuery);
      entry.pillEl.classList.toggle("dimmed", !matched);
    });
  }

  selectRoom(roomId) {
    // Reset old selection visual
    if (this.selectedRoomId && this.roomEntries[this.selectedRoomId]) {
      const old = this.roomEntries[this.selectedRoomId];
      old.pillEl.classList.remove("selected");
      old.hlMat.opacity = 0;
      old.glowMat.opacity = 0;
    }

    this.selectedRoomId = roomId;
    if (!roomId || !this.roomEntries[roomId]) {
      this.onSelectRoom(null);
      return;
    }

    const entry = this.roomEntries[roomId];
    // Nếu đang ở tầng khác mà chọn phòng tầng khác -> tự chuyển tầng
    if (this.activeFloor !== "all" && Number(this.activeFloor) !== Number(entry.floorId)) {
      this.setFloor(entry.floorId, false);
    }

    entry.pillEl.classList.add("selected");
    entry.hlMat.opacity = 0.95;
    entry.glowMat.opacity = 0.14;
    this.onSelectRoom(entry.room, entry.floorId);
  }

  _setHover(roomId) {
    if (this.hoveredRoomId === roomId) return;
    if (this.hoveredRoomId && this.hoveredRoomId !== this.selectedRoomId) {
      const prev = this.roomEntries[this.hoveredRoomId];
      if (prev) {
        prev.hlMat.opacity = 0;
        prev.glowMat.opacity = 0;
      }
    }
    this.hoveredRoomId = roomId;
    if (roomId && roomId !== this.selectedRoomId) {
      const cur = this.roomEntries[roomId];
      if (cur) {
        cur.hlMat.opacity = 0.6;
        cur.glowMat.opacity = 0.08;
      }
    }
    this.canvas.classList.toggle("pointer", !!roomId);
    this.onHoverRoom(roomId);
  }

  rotate90() {
    this.isoAngleIndex = (this.isoAngleIndex + 1) % 4;
    const angles = [
      [22, 20, 22],
      [-22, 20, 22],
      [-22, 20, -22],
      [22, 20, -22]
    ];
    const [x, y, z] = angles[this.isoAngleIndex];
    const ty = this.activeFloor === "all" ? 5.2 : 0.4;
    this._animateCameraTo(new THREE.Vector3(x, y + (this.activeFloor === "all" ? 5 : 0), z), new THREE.Vector3(0, ty, 0), null);
  }

  resetView() {
    this.isoAngleIndex = 0;
    const isAll = this.activeFloor === "all";
    const nFloors = this.data ? this.data.floors.length : 3;
    const ty = isAll ? ((nFloors - 1) * 5.4) / 2 + 0.4 : 0.4;
    const tz = isAll ? (nFloors >= 4 ? 0.54 : 0.64) : 0.96;
    this._animateCameraTo(new THREE.Vector3(22, isAll ? 25 : 20, 22), new THREE.Vector3(0, ty, 0), tz);
  }

  _animateCameraTo(pos, target, zoom) {
    this.camAnim = {
      startTime: performance.now(),
      duration: 420,
      fromPos: this.camera.position.clone(),
      toPos: pos ? pos.clone() : this.camera.position.clone(),
      fromTarget: this.controls.target.clone(),
      toTarget: target ? target.clone() : this.controls.target.clone(),
      fromZoom: this.camera.zoom,
      toZoom: zoom != null ? zoom : this.camera.zoom
    };
  }

  _initEvents() {
    window.addEventListener("resize", () => this._onResize());

    this.canvas.addEventListener("pointerdown", (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    });

    this.canvas.addEventListener("pointermove", (e) => {
      const monHit = this._raycastMonitor(e);
      if (monHit) {
        this.canvas.classList.add("pointer");
        this.canvas.title = `💻 Bấm vào máy tính để chat với ${monHit.staffName || "nhân sự phòng này"}`;
        return;
      }
      this.canvas.title = "";
      const hit = this._raycastRoom(e);
      this._setHover(hit);
    });

    this.canvas.addEventListener("pointerup", (e) => {
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (dist > 6) return; // Đang xoay/pan camera, không phải click
      const monHit = this._raycastMonitor(e);
      if (monHit) {
        this.onClickMonitor(monHit.staffName, monHit.roomId, monHit.floorId);
        return;
      }
      const hit = this._raycastRoom(e);
      if (hit) {
        this.selectRoom(hit);
      }
    });
  }

  _raycastMonitor(e) {
    if (!this.monitorHitMeshes || !this.monitorHitMeshes.length) return null;
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const activeMons = this.monitorHitMeshes.filter((m) => {
      const fg = this.floorGroups[m.userData.floorId];
      return fg && fg.visible;
    });
    if (!activeMons.length) return null;
    const intersects = this.raycaster.intersectObjects(activeMons, false);
    if (!intersects.length) return null;

    const ud = intersects[0].object.userData;
    // Tìm nhân sự ngồi gần màn hình này nhất trong phòng
    let bestName = "";
    let bestDist = Infinity;
    Object.values(this.seatedAvatarMeta || {}).forEach((meta) => {
      if (meta.roomId === ud.roomId) {
        const d = Math.hypot(meta.x - ud.deskX, meta.z - ud.deskZ);
        if (d < bestDist) {
          bestDist = d;
          bestName = meta.name;
        }
      }
    });
    if (!bestName && this.roomEntries[ud.roomId] && this.roomEntries[ud.roomId].room.lead) {
      bestName = this.roomEntries[ud.roomId].room.lead;
    }
    return { staffName: bestName, roomId: ud.roomId, floorId: ud.floorId };
  }

  _raycastRoom(e) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const activeMeshes = [];
    Object.values(this.roomEntries).forEach((entry) => {
      const fGroup = this.floorGroups[entry.floorId];
      if (fGroup && fGroup.visible) {
        activeMeshes.push(entry.hitMesh);
      }
    });

    const intersects = this.raycaster.intersectObjects(activeMeshes, false);
    if (intersects.length > 0) {
      return intersects[0].object.userData.roomId;
    }
    return null;
  }

  _getEffectiveFrustum(aspect) {
    // Trên điện thoại dọc (aspect < 1), nới rộng đủ để cả 8 phòng Tầng 1 và nhãn 2 bên nằm trọn trong màn hình
    if (aspect < 1) {
      return (this.frustumSize * 1.12) / Math.max(aspect, 0.45);
    }
    return this.frustumSize;
  }

  setDrawerOpen(isOpen) {
    // Trên desktop (>768px), khi mở bảng bên phải (380px + 16px), tự động dịch tâm 3D vào chính giữa vùng trống bên trái
    const w = this.canvas.clientWidth || window.innerWidth;
    if (w <= 768) {
      this.drawerOffsetTarget = 0;
      return;
    }
    this.drawerOffsetTarget = isOpen ? 198 : 0;
    const isAll = this.activeFloor === "all";
    const nFloors = this.data ? this.data.floors.length : 4;
    const baseZoom = isAll ? (nFloors >= 4 ? 0.54 : 0.64) : 0.96;
    const targetZoom = isOpen ? baseZoom * 0.86 : baseZoom;
    this._animateCameraTo(null, null, targetZoom);
  }

  _applyViewOffset() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    if (Math.abs(this.drawerOffsetCurrent) > 0.25 && w > 768) {
      this.camera.setViewOffset(w, h, this.drawerOffsetCurrent, 0, w, h);
    } else {
      this.camera.clearViewOffset();
    }
  }

  _onResize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const aspect = w / h;
    const effFrustum = this._getEffectiveFrustum(aspect);

    this.camera.left = (-effFrustum * aspect) / 2;
    this.camera.right = (effFrustum * aspect) / 2;
    this.camera.top = effFrustum / 2;
    this.camera.bottom = -effFrustum / 2;
    if (w <= 768) {
      this.drawerOffsetTarget = 0;
      this.drawerOffsetCurrent = 0;
    }
    this._applyViewOffset();
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  _updatePillsPosition() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const tempV = new THREE.Vector3();

    Object.values(this.roomEntries).forEach((entry) => {
      const fGroup = this.floorGroups[entry.floorId];
      if (!fGroup || !fGroup.visible) {
        entry.pillEl.style.display = "none";
        return;
      }

      tempV.copy(entry.localAnchor);
      tempV.y += fGroup.position.y;
      tempV.project(this.camera);

      const x = (tempV.x * 0.5 + 0.5) * w;
      const y = (-tempV.y * 0.5 + 0.5) * h;

      if (x < -120 || x > w + 120 || y < -80 || y > h + 80) {
        entry.pillEl.style.display = "none";
      } else {
        entry.pillEl.style.display = "flex";
        entry.pillEl.style.left = `${x.toFixed(1)}px`;
        entry.pillEl.style.top = `${y.toFixed(1)}px`;
        entry.pillEl.style.zIndex = String(Math.round(20 - tempV.z * 5));
      }
    });
    // Cập nhật Mood badges 3D
    (this.moodBadges || []).forEach((b) => {
      const fGroup = this.floorGroups[b.floorId];
      if (!fGroup || !fGroup.visible) {
        b.el.style.display = "none";
        return;
      }
      tempV.copy(b.pos);
      tempV.y += fGroup.position.y;
      tempV.project(this.camera);
      b.el.style.display = "block";
      b.el.style.left = `${((tempV.x * 0.5 + 0.5) * w).toFixed(1)}px`;
      b.el.style.top = `${((-tempV.y * 0.5 + 0.5) * h).toFixed(1)}px`;
    });

    // Cập nhật bong bóng thoại 3D
    const nowMs = performance.now();
    for (let i = this.speechBubbles.length - 1; i >= 0; i--) {
      const b = this.speechBubbles[i];
      const fGroup = this.floorGroups[b.floorId];
      if (nowMs >= b.expiresAt) {
        if (b.el.parentNode) b.el.parentNode.removeChild(b.el);
        this.speechBubbles.splice(i, 1);
        continue;
      }
      if (!fGroup || !fGroup.visible) {
        b.el.style.display = "none";
        continue;
      }
      tempV.copy(b.pos);
      tempV.y += fGroup.position.y;
      tempV.project(this.camera);
      const bx = (tempV.x * 0.5 + 0.5) * w;
      const by = (-tempV.y * 0.5 + 0.5) * h;
      b.el.style.display = "block";
      b.el.style.left = `${bx.toFixed(1)}px`;
      b.el.style.top = `${by.toFixed(1)}px`;
    }
  }

  _updateWalkers(now, dt) {
    const f1 = this.floorGroups[1];
    if (!f1 || !f1.visible || !this.walkers.length) return;

    const moveAlong = (wk) => {
      const target = wk.waypoints[wk.wpIndex];
      if (!target) return true;
      const dx = target.x - wk.mesh.position.x;
      const dz = target.z - wk.mesh.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.08) {
        wk.wpIndex++;
        return wk.wpIndex >= wk.waypoints.length;
      }
      const step = Math.min(dist, wk.speed * dt);
      wk.mesh.position.x += (dx / dist) * step;
      wk.mesh.position.z += (dz / dist) * step;
      wk.mesh.rotation.y = Math.atan2(dx, dz);
      wk.mesh.position.y = Math.abs(Math.sin(now * 0.012 + wk.phase)) * 0.055;
      return false;
    };

    // Chỉ đứng dậy đi khi được kích hoạt (giao việc hoặc chat có động từ hoạt động) — KHÔNG tự ý đi dạo ngẫu nhiên!

    this.walkers.forEach((wk) => {
      const seatedMesh = this.seatedAvatars[wk.name];

      if (wk.state === "going") {
        if (moveAlong(wk)) {
          wk.mesh.position.y = 0;
          wk.state = "chatting";
          wk.nextActionAt = now + 4500;
          if (wk.pendingBubble) {
            this._spawnBubble(1, wk.mesh.position.x, 1.95, wk.mesh.position.z, wk.pendingBubble, 6500, wk.name);
            wk.pendingBubble = "";
          }
        }
      } else if (wk.state === "chatting") {
        wk.mesh.position.y = 0;
        if (now >= wk.nextActionAt) {
          wk.waypoints = [
            { x: wk.mesh.position.x, z: 0.25 },
            { x: wk.doorX, z: 0.25 },
            { x: wk.doorX, z: wk.doorZ }
          ];
          wk.wpIndex = 0;
          wk.state = "returning";
        }
      } else if (wk.state === "returning") {
        if (moveAlong(wk)) {
          wk.mesh.visible = false;
          if (seatedMesh) seatedMesh.visible = true;
          wk.state = "seated";
        }
      }
    });
  }

  _animate() {
    requestAnimationFrame(() => this._animate());

    const now = performance.now();
    const dt = Math.min(0.05, (now - (this._lastFrameTime || now)) * 0.001);
    this._lastFrameTime = now;
    const t = now * 0.001;
    this._updateWalkers(now, dt);

    // Camera smooth transition
    if (this.camAnim) {
      const p = Math.min(1, (now - this.camAnim.startTime) / this.camAnim.duration);
      const ease = 1 - Math.pow(1 - p, 3);
      this.camera.position.lerpVectors(this.camAnim.fromPos, this.camAnim.toPos, ease);
      this.controls.target.lerpVectors(this.camAnim.fromTarget, this.camAnim.toTarget, ease);
      this.camera.zoom = this.camAnim.fromZoom + (this.camAnim.toZoom - this.camAnim.fromZoom) * ease;
      this.camera.updateProjectionMatrix();
      if (p >= 1) this.camAnim = null;
    }

    // Trượt mượt tâm 3D khi mở/đóng bảng bên phải
    if (Math.abs(this.drawerOffsetCurrent - this.drawerOffsetTarget) > 0.2) {
      this.drawerOffsetCurrent += (this.drawerOffsetTarget - this.drawerOffsetCurrent) * 0.16;
      if (Math.abs(this.drawerOffsetCurrent - this.drawerOffsetTarget) <= 0.25) {
        this.drawerOffsetCurrent = this.drawerOffsetTarget;
      }
      this._applyViewOffset();
    }

    // Hoạt ảnh nhẹ cho nhân sự và vòng AI
    for (let i = 0; i < this.animatedAvatars.length; i++) {
      const av = this.animatedAvatars[i];
      av.mesh.position.y = av.baseY + Math.sin(t * 2.2 + av.phase) * (av.isAI ? 0.045 : 0.015);
    }
    for (let i = 0; i < this.animatedRings.length; i++) {
      this.animatedRings[i].rotation.z = t * 1.4;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this._updatePillsPosition();
  }

  _escape(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
}

window.VirtualOffice3D = VirtualOffice3D;
