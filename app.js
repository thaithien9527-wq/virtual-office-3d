// Điều khiển Live Dashboard QLTK, lọc theo Dự án, Floor Switcher & đồng bộ dữ liệu

(function () {
  const STORAGE_KEY = "glabim_virtual_office_3d_v7";

  let officeData = loadData();
  let currentRoomRef = null; // { room, floorId }
  let editingTaskCtx = null; // { room, floorId, taskId }
  let zaloPastedImageBase64 = null; // { mimeType, data }
  let activeProjectFilter = "ALL"; // ALL | DA1 | DA2 | CHUNG
  let isDark = localStorage.getItem("glabim_vo_theme") === "dark";
  let pillsMode = localStorage.getItem("glabim_vo_pills_mode") || "compact"; // compact | full | hidden

  const canvas = document.getElementById("canvas3d");
  const pillsLayer = document.getElementById("pills-layer");
  const drawer = document.getElementById("drawer");
  const toastEl = document.getElementById("toast");

  if (isDark) document.body.classList.add("dark");
  applyPillsMode(pillsMode);

  const office3d = new window.VirtualOffice3D(canvas, pillsLayer, {
    onSelectRoom: (room, floorId) => {
      if (!room) {
        closeDrawer();
        return;
      }
      currentRoomRef = { room, floorId };
      syncFloorButtons(office3d.activeFloor);
      renderDrawer(room, floorId);
      drawer.classList.add("open");
      office3d.setDrawerOpen(true);
    }
  });

  office3d.setTheme(isDark);
  office3d.build(officeData);

  // Khởi tạo giao diện
  renderBrand();
  renderProjectFilter();
  renderTopKPIs();
  renderFloorSwitcher();
  bindEvents();

  function loadData() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.floors) && parsed.floors.length) {
          if (!parsed.projects) parsed.projects = JSON.parse(JSON.stringify(window.OFFICE_DEFAULT_DATA.projects));
          // Tự động bổ sung tầng mới và đồng bộ gender cho nhân sự từ mẫu mới nhất
          window.OFFICE_DEFAULT_DATA.floors.forEach((defFloor) => {
            const existingFloor = parsed.floors.find((f) => f.id === defFloor.id);
            if (!existingFloor) {
              parsed.floors.push(JSON.parse(JSON.stringify(defFloor)));
            } else {
              defFloor.rooms.forEach((defRoom) => {
                const exRoom = (existingFloor.rooms || []).find((r) => r.id === defRoom.id);
                if (exRoom && exRoom.staff && defRoom.staff) {
                  exRoom.staff.forEach((s) => {
                    const ds = defRoom.staff.find((x) => x.name === s.name);
                    if (ds && ds.gender && !s.gender) s.gender = ds.gender;
                  });
                }
              });
            }
          });
          return parsed;
        }
      }
    } catch (err) {
      console.warn("Không đọc được localStorage, dùng dữ liệu mẫu:", err);
    }
    return JSON.parse(JSON.stringify(window.OFFICE_DEFAULT_DATA));
  }

  function saveData(notifyWebhook) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(officeData));
    } catch (err) {
      console.warn("Lỗi lưu localStorage:", err);
    }
    renderTopKPIs();
    applyProjectFilterVisuals();

    if (notifyWebhook && officeData.webhookUrl) {
      fetch(officeData.webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: "office_updated",
          timestamp: new Date().toISOString(),
          data: officeData
        })
      }).catch(() => {});
    }
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toastEl.classList.remove("show"), 2400);
  }

  function getProjectName(pid) {
    const p = (officeData.projects || []).find((x) => x.id === pid);
    return p ? p.name : pid || "Chung";
  }

  function getShortProjectTag(pid) {
    if (pid === "DA1") return getProjectName("DA1").replace("Dự án ", "");
    if (pid === "DA2") return getProjectName("DA2").replace("Dự án ", "");
    return "Chung";
  }

  function isOverdue(task) {
    if (!task || task.done || !task.due || !/^\d{4}-\d{2}-\d{2}$/.test(task.due)) return false;
    const today = new Date().toISOString().slice(0, 10);
    return task.due < today;
  }

  function formatDateVN(due) {
    if (!due) return "Chưa đặt hạn";
    if (/^\d{4}-\d{2}-\d{2}$/.test(due)) {
      const [y, m, d] = due.split("-");
      return `${d}/${m}/${y}`;
    }
    return due;
  }

  function renderBrand() {
    document.getElementById("brand-title").textContent = officeData.companyName || "Virtual Office 3D";
    document.getElementById("brand-sub").textContent = officeData.subtitle || "";
  }

  function renderProjectFilter() {
    const wrap = document.getElementById("proj-filter");
    const items = [{ id: "ALL", name: "Tất cả" }, ...(officeData.projects || [])];
    wrap.innerHTML = items
      .map(
        (p) =>
          `<button class="pf-btn ${activeProjectFilter === p.id ? "on" : ""}" data-pid="${escapeHTML(p.id)}">${escapeHTML(
            p.id === "CHUNG" ? "Chung" : p.name.replace("Dự án ", "")
          )}</button>`
      )
      .join("");

    wrap.querySelectorAll(".pf-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeProjectFilter = btn.dataset.pid;
        wrap.querySelectorAll(".pf-btn").forEach((b) => b.classList.toggle("on", b === btn));
        renderTopKPIs();
        applyProjectFilterVisuals();
        if (currentRoomRef) renderTasksList(currentRoomRef.room);
      });
    });

    // Cập nhật dropdown chọn dự án trong form thêm đầu việc
    const sel = document.getElementById("new-task-project");
    if (sel) {
      sel.innerHTML = (officeData.projects || [])
        .map((p) => `<option value="${escapeHTML(p.id)}">${escapeHTML(p.name)}</option>`)
        .join("");
    }
  }

  function applyProjectFilterVisuals() {
    const query = (document.getElementById("search-input").value || "").trim().toLowerCase();
    Object.values(office3d.roomEntries).forEach((entry) => {
      const r = entry.room;
      let visibleByProj = true;
      if (activeProjectFilter !== "ALL") {
        visibleByProj = (r.tasks || []).some((t) => (t.project || "CHUNG") === activeProjectFilter);
      }
      let visibleBySearch = true;
      if (query) {
        const hay = [
          r.name,
          r.shortName,
          r.statusText,
          r.lead,
          ...(r.staff || []).map((s) => s.name + " " + s.role),
          ...(r.tasks || []).map((t) => `${t.title} ${t.stage || ""} ${t.category || ""} ${t.party || ""}`)
        ]
          .join(" ")
          .toLowerCase();
        visibleBySearch = hay.includes(query);
      }
      entry.pillEl.classList.toggle("dimmed", !(visibleByProj && visibleBySearch));
    });
  }

  function renderTopKPIs() {
    let openTasks = 0;
    let doneTasks = 0;
    let alertTasks = 0;

    officeData.floors.forEach((f) => {
      f.rooms.forEach((r) => {
        (r.tasks || []).forEach((t) => {
          if (activeProjectFilter !== "ALL" && (t.project || "CHUNG") !== activeProjectFilter) return;
          if (t.done) {
            doneTasks++;
          } else {
            openTasks++;
            if (t.priority === "high" || isOverdue(t)) alertTasks++;
          }
        });
      });
    });

    document.getElementById("kpi-open").textContent = openTasks;
    document.getElementById("kpi-done").textContent = doneTasks;
    document.getElementById("kpi-alert").textContent = alertTasks;
  }

  function renderFloorSwitcher() {
    const container = document.getElementById("floor-tabs");
    container.innerHTML = "";

    officeData.floors.forEach((f) => {
      const btn = document.createElement("button");
      btn.className = "floor-btn" + (office3d.activeFloor === f.id ? " active" : "");
      btn.dataset.floor = String(f.id);
      btn.innerHTML = `
        <span class="f-num">${escapeHTML(f.shortName)}</span>
        <span class="f-desc">${escapeHTML(f.name)}</span>
      `;
      btn.addEventListener("click", () => {
        if (currentRoomRef && currentRoomRef.floorId !== f.id) office3d.selectRoom(null);
        office3d.setFloor(f.id, false);
        syncFloorButtons(f.id);
      });
      container.appendChild(btn);
    });

    const allBtn = document.createElement("button");
    allBtn.className = "floor-btn" + (office3d.activeFloor === "all" ? " active" : "");
    allBtn.dataset.floor = "all";
    allBtn.innerHTML = `
      <span class="f-num">Toàn bộ ${officeData.floors.length} Tầng</span>
      <span class="f-desc">Góc nhìn tổng thể</span>
    `;
    allBtn.addEventListener("click", () => {
      office3d.setFloor("all", false);
      syncFloorButtons("all");
    });
    container.appendChild(allBtn);
  }

  function syncFloorButtons(activeFloor) {
    document.querySelectorAll("#floor-tabs .floor-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.floor === String(activeFloor));
    });
  }

  function renderDrawer(room, floorId) {
    const floor = officeData.floors.find((f) => f.id === floorId);
    document.getElementById("d-room-name").textContent = room.name;
    document.getElementById("d-room-meta").textContent =
      `${floor ? floor.shortName + " · " + floor.name : ""} · Phụ trách: ${room.lead || "Chưa gán"}`;

    document.querySelectorAll(".st-chip").forEach((chip) => {
      chip.classList.toggle("on", chip.dataset.status === (room.status || "active"));
    });

    document.getElementById("d-status-text").value = room.statusText || "";

    // Điền sẵn người phụ trách & ngày mặc định vào form thêm việc
    const assigneeEl = document.getElementById("new-task-assignee");
    if (assigneeEl && !assigneeEl.value) {
      assigneeEl.placeholder = room.lead ? `Phụ trách (${room.lead})` : "Người phụ trách";
    }
    const dueEl = document.getElementById("new-task-due");
    if (dueEl && !dueEl.value) {
      dueEl.value = new Date().toISOString().slice(0, 10);
    }

    const staffWrap = document.getElementById("d-staff-list");
    if (!room.staff || room.staff.length === 0) {
      staffWrap.innerHTML = `<span style="font-size:12px;color:var(--text-muted)">Khu vực dùng chung / Theo dõi dự án</span>`;
    } else {
      staffWrap.innerHTML = room.staff
        .map((s) => {
          const initials = (s.name || "?").trim().split(" ").slice(-1)[0].slice(0, 2).toUpperCase();
          return `
            <div class="staff-chip" title="${escapeHTML(s.role || "")}">
              <span class="staff-avatar" style="background:${escapeHTML(s.color || "#2563EB")}">${escapeHTML(initials)}</span>
              <span>${escapeHTML(s.name)}</span>
              <span style="font-size:10px;color:var(--text-muted)">· ${escapeHTML(s.role || "")}</span>
            </div>
          `;
        })
        .join("");
    }

    renderTasksList(room);
  }

  function renderTasksList(room) {
    const listEl = document.getElementById("d-task-list");
    const allTasks = room.tasks || [];
    const tasks =
      activeProjectFilter === "ALL"
        ? allTasks
        : allTasks.filter((t) => (t.project || "CHUNG") === activeProjectFilter);

    const doneCount = tasks.filter((t) => t.done).length;
    document.getElementById("d-task-count").textContent = `${doneCount}/${tasks.length} hoàn thành`;

    if (tasks.length === 0) {
      listEl.innerHTML = `<div style="font-size:12px;color:var(--text-muted);padding:6px 0">Chưa có đầu việc nào khớp bộ lọc trong phòng này.</div>`;
      return;
    }

    listEl.innerHTML = tasks
      .map((t) => {
        const projClass = t.project === "DA1" ? "da1" : t.project === "DA2" ? "da2" : "";
        const catClass = t.category === "RFI" ? "rfi" : "";
        const overdue = isOverdue(t);
        const driveLink =
          t.driveUrl && /^https?:\/\//i.test(t.driveUrl)
            ? `<a class="t-link" href="${escapeHTML(t.driveUrl)}" target="_blank" rel="noopener">📂 Hồ sơ</a>`
            : "";

        return `
      <div class="task-item ${t.done ? "done" : ""}" data-task-id="${escapeHTML(t.id)}">
        <input type="checkbox" class="task-cb" ${t.done ? "checked" : ""} />
        <div class="task-main">
          <div class="task-title">${escapeHTML(t.title)}</div>
          <div class="task-meta">
            <span class="t-badge ${projClass}">${escapeHTML(getShortProjectTag(t.project))}</span>
            ${t.stage ? `<span class="t-badge stage">${escapeHTML(t.stage)}</span>` : ""}
            ${t.category ? `<span class="t-badge ${catClass}">${escapeHTML(t.category)}</span>` : ""}
            ${overdue ? `<span class="t-badge overdue">⚠ Quá hạn</span>` : ""}
          </div>
          <div class="task-meta">
            <span>👤 ${escapeHTML(t.assignee || room.lead || "Chưa gán")}</span>
            ${t.party ? `<span>🏢 ${escapeHTML(t.party)}</span>` : ""}
            <span>📅 ${escapeHTML(formatDateVN(t.due))}</span>
            ${t.priority === "high" && !t.done ? `<span class="prio-high">● Gấp</span>` : ""}
            ${driveLink}
          </div>
          ${t.note ? `<div class="task-note">📝 ${escapeHTML(t.note)}</div>` : ""}
        </div>
        <div class="task-actions">
          <button class="task-edit" title="Sửa đầu việc / Dán link Google Drive">✏️</button>
          <button class="task-del" title="Xóa đầu việc">&times;</button>
        </div>
      </div>
    `;
      })
      .join("");

    listEl.querySelectorAll(".task-item").forEach((itemEl) => {
      const tid = itemEl.dataset.taskId;
      itemEl.querySelector(".task-cb").addEventListener("change", (e) => {
        const task = room.tasks.find((x) => x.id === tid);
        if (!task) return;
        task.done = e.target.checked;
        autoUpdateRoomStatusText(room);
        office3d.refreshRoomPill(room.id);
        renderDrawer(room, currentRoomRef.floorId);
        saveData(true);
        showToast(task.done ? "Đã hoàn thành đầu việc!" : "Đã mở lại đầu việc");
      });

      itemEl.querySelector(".task-edit").addEventListener("click", () => {
        const task = room.tasks.find((x) => x.id === tid);
        if (!task) return;
        openEditModal(room, currentRoomRef.floorId, task);
      });

      itemEl.querySelector(".task-del").addEventListener("click", () => {
        room.tasks = room.tasks.filter((x) => x.id !== tid);
        autoUpdateRoomStatusText(room);
        office3d.refreshRoomPill(room.id);
        renderDrawer(room, currentRoomRef.floorId);
        saveData(true);
        showToast("Đã xóa đầu việc");
      });
    });
  }

  function autoUpdateRoomStatusText(room) {
    const tasks = room.tasks || [];
    if (!tasks.length) {
      room.status = "idle";
      room.statusText = "Chưa có đầu việc tồn đọng";
      return;
    }
    const open = tasks.filter((t) => !t.done);
    const overdueCount = open.filter((t) => isOverdue(t)).length;
    const highOpen = open.filter((t) => t.priority === "high").length;

    if (open.length === 0) {
      room.status = "active";
      room.statusText = `Hoàn thành ${tasks.length}/${tasks.length} đầu việc ✓`;
    } else if (overdueCount > 0) {
      room.status = "urgent";
      room.statusText = `${overdueCount} quá hạn · Còn ${open.length} việc`;
    } else if (highOpen > 0) {
      room.status = "warning";
      room.statusText = `${highOpen} việc gấp · Còn ${open.length}/${tasks.length}`;
    } else {
      room.status = "active";
      room.statusText = `Đang xử lý ${open.length}/${tasks.length} đầu việc`;
    }
  }

  function closeDrawer() {
    drawer.classList.remove("open");
    currentRoomRef = null;
    office3d.setDrawerOpen(false);
  }

  function bindEvents() {
    document.getElementById("btn-close-drawer").addEventListener("click", () => {
      office3d.selectRoom(null);
    });

    document.querySelectorAll(".st-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        if (!currentRoomRef) return;
        currentRoomRef.room.status = chip.dataset.status;
        document.querySelectorAll(".st-chip").forEach((c) => c.classList.toggle("on", c === chip));
        office3d.refreshRoomPill(currentRoomRef.room.id);
        saveData(true);
        showToast("Đã cập nhật trạng thái phòng");
      });
    });

    document.getElementById("d-status-text").addEventListener("input", (e) => {
      if (!currentRoomRef) return;
      currentRoomRef.room.statusText = e.target.value;
      office3d.refreshRoomPill(currentRoomRef.room.id);
      saveData(false);
    });

    document.getElementById("btn-add-task").addEventListener("click", () => {
      if (!currentRoomRef) return;
      const titleInput = document.getElementById("new-task-title");
      const title = titleInput.value.trim();
      if (!title) {
        titleInput.focus();
        return;
      }

      const room = currentRoomRef.room;
      room.tasks = room.tasks || [];
      room.tasks.unshift({
        id: "t_" + Date.now(),
        title,
        project: document.getElementById("new-task-project").value,
        stage: document.getElementById("new-task-stage").value,
        category: document.getElementById("new-task-cat").value,
        party: document.getElementById("new-task-party").value,
        assignee: document.getElementById("new-task-assignee").value.trim() || room.lead || "QLTK",
        due: document.getElementById("new-task-due").value || "",
        driveUrl: document.getElementById("new-task-drive").value.trim(),
        priority: document.getElementById("new-task-prio").value,
        done: false
      });

      titleInput.value = "";
      document.getElementById("new-task-drive").value = "";
      autoUpdateRoomStatusText(room);
      office3d.refreshRoomPill(room.id);
      renderDrawer(room, currentRoomRef.floorId);
      saveData(true);
      showToast("Đã thêm đầu việc QLTK lên thẻ 3D");
    });

    document.getElementById("new-task-title").addEventListener("keydown", (e) => {
      if (e.key === "Enter") document.getElementById("btn-add-task").click();
    });

    document.getElementById("search-input").addEventListener("input", () => {
      applyProjectFilterVisuals();
    });

    document.getElementById("btn-rotate").addEventListener("click", () => office3d.rotate90());
    document.getElementById("btn-reset-view").addEventListener("click", () => office3d.resetView());

    const themeBtn = document.getElementById("btn-theme");
    themeBtn.addEventListener("click", () => {
      isDark = !isDark;
      document.body.classList.toggle("dark", isDark);
      localStorage.setItem("glabim_vo_theme", isDark ? "dark" : "light");
      office3d.setTheme(isDark);
      themeBtn.textContent = isDark ? "☀️ Sáng" : "🌙 Tối";

    // Nút chuyển chế độ nhãn nổi: Gọn -> Đầy đủ -> Ẩn
    const pillsBtn = document.getElementById("btn-pills-mode");
    pillsBtn.addEventListener("click", () => {
      const order = ["compact", "full", "hidden"];
      pillsMode = order[(order.indexOf(pillsMode) + 1) % order.length];
      localStorage.setItem("glabim_vo_pills_mode", pillsMode);
      applyPillsMode(pillsMode);
    });

    // Modal Sửa đầu việc đẹp
    const editModal = document.getElementById("edit-modal");
    const closeEdit = () => {
      editModal.classList.remove("open");
      editingTaskCtx = null;
    };
    document.getElementById("btn-close-edit").addEventListener("click", closeEdit);
    document.getElementById("btn-cancel-edit").addEventListener("click", closeEdit);
    editModal.addEventListener("click", (e) => {
      if (e.target === editModal) closeEdit();
    });
    document.getElementById("btn-save-edit").addEventListener("click", () => {
      if (!editingTaskCtx) return;
      const { room, floorId, taskId } = editingTaskCtx;
      const task = (room.tasks || []).find((x) => x.id === taskId);
      if (!task) return closeEdit();
      const tTitle = document.getElementById("e-title").value.trim();
      if (tTitle) task.title = tTitle;
      task.project = document.getElementById("e-project").value;
      task.stage = document.getElementById("e-stage").value;
      task.category = document.getElementById("e-cat").value;
      task.party = document.getElementById("e-party").value;
      task.assignee = document.getElementById("e-assignee").value.trim() || room.lead || "QLTK";
      task.due = document.getElementById("e-due").value || "";
      task.priority = document.getElementById("e-prio").value;
      task.done = document.getElementById("e-done").value === "1";
      task.driveUrl = document.getElementById("e-drive").value.trim();
      task.note = document.getElementById("e-note").value.trim();

      autoUpdateRoomStatusText(room);
      office3d.refreshRoomPill(room.id);
      if (currentRoomRef && currentRoomRef.room.id === room.id) {
        renderDrawer(room, floorId);
      }
      saveData(true);
      closeEdit();
      showToast("Đã cập nhật đầu việc thành công!");
    });

    // Modal Nhập nhanh từ Zalo (Text + Ảnh chụp màn hình Ctrl+V + Gemini Vision)
    const zaloModal = document.getElementById("zalo-modal");
    const closeZalo = () => zaloModal.classList.remove("open");
    document.getElementById("btn-zalo").addEventListener("click", openZaloModal);
    document.getElementById("btn-close-zalo").addEventListener("click", closeZalo);
    document.getElementById("btn-cancel-zalo").addEventListener("click", closeZalo);
    zaloModal.addEventListener("click", (e) => {
      if (e.target === zaloModal) closeZalo();
    });

    const zInput = document.getElementById("z-input");
    zInput.addEventListener("input", () => parseZaloTextToForm(zInput.value));
    zaloModal.addEventListener("paste", (e) => {
      const items = (e.clipboardData && e.clipboardData.items) || [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.startsWith("image/")) {
          const file = items[i].getAsFile();
          if (!file) continue;
          const reader = new FileReader();
          reader.onload = () => {
            const dataUrl = reader.result;
            const [meta, b64] = dataUrl.split(",");
            const mime = (meta.match(/data:(.*?);/) || [])[1] || "image/png";
            zaloPastedImageBase64 = { mimeType: mime, data: b64 };
            document.getElementById("z-img-el").src = dataUrl;
            document.getElementById("z-img-wrap").classList.add("show");
            document.getElementById("z-img-status").textContent = "Đã dán ảnh chụp Zalo!";
            // Nếu đã có Gemini API Key -> tự động đọc ảnh luôn
            if (localStorage.getItem("glabim_gemini_key")) {
              readZaloImageWithGemini();
            }
          };
          reader.readAsDataURL(file);
          break;
        }
      }
    });

    document.getElementById("btn-zalo-clear-img").addEventListener("click", () => {
      zaloPastedImageBase64 = null;
      document.getElementById("z-img-wrap").classList.remove("show");
    });
    document.getElementById("btn-zalo-ai").addEventListener("click", readZaloImageWithGemini);
    document.getElementById("btn-zalo-capture").addEventListener("click", captureZaloWindow);

    document.getElementById("btn-add-zalo").addEventListener("click", () => {
      const roomId = document.getElementById("z-room").value;
      const title = document.getElementById("z-title").value.trim() || zInput.value.trim().slice(0, 140);
      if (!title) {
        document.getElementById("z-title").focus();
        return;
      }
      const entry = office3d.roomEntries[roomId];
      if (!entry) return;
      const room = entry.room;
      room.tasks = room.tasks || [];
      room.tasks.unshift({
        id: "t_" + Date.now(),
        title,
        project: document.getElementById("z-project").value,
        stage: document.getElementById("z-stage").value,
        category: document.getElementById("z-cat").value,
        party: "Nội bộ CĐT",
        assignee: room.lead || "QLTK",
        due: document.getElementById("z-due").value || "",
        priority: document.getElementById("z-prio").value,
        driveUrl: document.getElementById("z-drive").value.trim(),
        note: zInput.value.trim() && zInput.value.trim() !== title ? `Từ Zalo: ${zInput.value.trim().slice(0, 180)}` : "",
        done: false
      });

      autoUpdateRoomStatusText(room);
      office3d.refreshRoomPill(room.id);
      saveData(true);
      closeZalo();
      office3d.setFloor(entry.floorId, false);
      syncFloorButtons(entry.floorId);
      office3d.selectRoom(room.id);
      showToast(`Đã thêm việc vào phòng ${room.shortName || room.name}!`);
    });

    // Modal Bảng Tổng hợp & Xuất Excel
    const summaryModal = document.getElementById("summary-modal");
    document.getElementById("btn-summary").addEventListener("click", () => {
      const projSel = document.getElementById("sum-proj");
      projSel.innerHTML =
        `<option value="ALL">Tất cả dự án</option>` +
        (officeData.projects || [])
          .map((p) => `<option value="${escapeHTML(p.id)}">${escapeHTML(p.name)}</option>`)
          .join("");
      projSel.value = activeProjectFilter;
      renderSummaryTable();
      summaryModal.classList.add("open");
    });
    document.getElementById("btn-close-summary").addEventListener("click", () => {
      summaryModal.classList.remove("open");
    });
    summaryModal.addEventListener("click", (e) => {
      if (e.target === summaryModal) summaryModal.classList.remove("open");
    });
    document.getElementById("sum-proj").addEventListener("change", renderSummaryTable);
    document.getElementById("sum-status").addEventListener("change", renderSummaryTable);
    document.getElementById("btn-export-excel").addEventListener("click", exportSummaryCSV);
    });
    themeBtn.textContent = isDark ? "☀️ Sáng" : "🌙 Tối";

    // Nút chuyển chế độ nhãn nổi: Gọn -> Đầy đủ -> Ẩn
    const pillsBtn = document.getElementById("btn-pills-mode");
    pillsBtn.addEventListener("click", () => {
      const order = ["compact", "full", "hidden"];
      pillsMode = order[(order.indexOf(pillsMode) + 1) % order.length];
      localStorage.setItem("glabim_vo_pills_mode", pillsMode);
      applyPillsMode(pillsMode);
    });

    // Modal Sửa đầu việc đẹp
    const editModal = document.getElementById("edit-modal");
    const closeEdit = () => {
      editModal.classList.remove("open");
      editingTaskCtx = null;
    };
    document.getElementById("btn-close-edit").addEventListener("click", closeEdit);
    document.getElementById("btn-cancel-edit").addEventListener("click", closeEdit);
    editModal.addEventListener("click", (e) => {
      if (e.target === editModal) closeEdit();
    });
    document.getElementById("btn-save-edit").addEventListener("click", () => {
      if (!editingTaskCtx) return;
      const { room, floorId, taskId } = editingTaskCtx;
      const task = (room.tasks || []).find((x) => x.id === taskId);
      if (!task) return closeEdit();
      const tTitle = document.getElementById("e-title").value.trim();
      if (tTitle) task.title = tTitle;
      task.project = document.getElementById("e-project").value;
      task.stage = document.getElementById("e-stage").value;
      task.category = document.getElementById("e-cat").value;
      task.party = document.getElementById("e-party").value;
      task.assignee = document.getElementById("e-assignee").value.trim() || room.lead || "QLTK";
      task.due = document.getElementById("e-due").value || "";
      task.priority = document.getElementById("e-prio").value;
      task.done = document.getElementById("e-done").value === "1";
      task.driveUrl = document.getElementById("e-drive").value.trim();
      task.note = document.getElementById("e-note").value.trim();

      autoUpdateRoomStatusText(room);
      office3d.refreshRoomPill(room.id);
      if (currentRoomRef && currentRoomRef.room.id === room.id) {
        renderDrawer(room, floorId);
      }
      saveData(true);
      closeEdit();
      showToast("Đã cập nhật đầu việc thành công!");
    });

    // Modal Nhập nhanh từ Zalo (Text + Ảnh chụp màn hình Ctrl+V + Gemini Vision)
    const zaloModal = document.getElementById("zalo-modal");
    const closeZalo = () => zaloModal.classList.remove("open");
    document.getElementById("btn-zalo").addEventListener("click", openZaloModal);
    document.getElementById("btn-close-zalo").addEventListener("click", closeZalo);
    document.getElementById("btn-cancel-zalo").addEventListener("click", closeZalo);
    zaloModal.addEventListener("click", (e) => {
      if (e.target === zaloModal) closeZalo();
    });

    const zInput = document.getElementById("z-input");
    zInput.addEventListener("input", () => parseZaloTextToForm(zInput.value));
    zaloModal.addEventListener("paste", (e) => {
      const items = (e.clipboardData && e.clipboardData.items) || [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.startsWith("image/")) {
          const file = items[i].getAsFile();
          if (!file) continue;
          const reader = new FileReader();
          reader.onload = () => {
            const dataUrl = reader.result;
            const [meta, b64] = dataUrl.split(",");
            const mime = (meta.match(/data:(.*?);/) || [])[1] || "image/png";
            zaloPastedImageBase64 = { mimeType: mime, data: b64 };
            document.getElementById("z-img-el").src = dataUrl;
            document.getElementById("z-img-wrap").classList.add("show");
            document.getElementById("z-img-status").textContent = "Đã dán ảnh chụp Zalo!";
            // Nếu đã có Gemini API Key -> tự động đọc ảnh luôn
            if (localStorage.getItem("glabim_gemini_key")) {
              readZaloImageWithGemini();
            }
          };
          reader.readAsDataURL(file);
          break;
        }
      }
    });

    document.getElementById("btn-zalo-clear-img").addEventListener("click", () => {
      zaloPastedImageBase64 = null;
      document.getElementById("z-img-wrap").classList.remove("show");
    });
    document.getElementById("btn-zalo-ai").addEventListener("click", readZaloImageWithGemini);
    document.getElementById("btn-zalo-capture").addEventListener("click", captureZaloWindow);

    document.getElementById("btn-add-zalo").addEventListener("click", () => {
      const roomId = document.getElementById("z-room").value;
      const title = document.getElementById("z-title").value.trim() || zInput.value.trim().slice(0, 140);
      if (!title) {
        document.getElementById("z-title").focus();
        return;
      }
      const entry = office3d.roomEntries[roomId];
      if (!entry) return;
      const room = entry.room;
      room.tasks = room.tasks || [];
      room.tasks.unshift({
        id: "t_" + Date.now(),
        title,
        project: document.getElementById("z-project").value,
        stage: document.getElementById("z-stage").value,
        category: document.getElementById("z-cat").value,
        party: "Nội bộ CĐT",
        assignee: room.lead || "QLTK",
        due: document.getElementById("z-due").value || "",
        priority: document.getElementById("z-prio").value,
        driveUrl: document.getElementById("z-drive").value.trim(),
        note: zInput.value.trim() && zInput.value.trim() !== title ? `Từ Zalo: ${zInput.value.trim().slice(0, 180)}` : "",
        done: false
      });

      autoUpdateRoomStatusText(room);
      office3d.refreshRoomPill(room.id);
      saveData(true);
      closeZalo();
      office3d.setFloor(entry.floorId, false);
      syncFloorButtons(entry.floorId);
      office3d.selectRoom(room.id);
      showToast(`Đã thêm việc vào phòng ${room.shortName || room.name}!`);
    });

    // Modal Bảng Tổng hợp & Xuất Excel
    const summaryModal = document.getElementById("summary-modal");
    document.getElementById("btn-summary").addEventListener("click", () => {
      const projSel = document.getElementById("sum-proj");
      projSel.innerHTML =
        `<option value="ALL">Tất cả dự án</option>` +
        (officeData.projects || [])
          .map((p) => `<option value="${escapeHTML(p.id)}">${escapeHTML(p.name)}</option>`)
          .join("");
      projSel.value = activeProjectFilter;
      renderSummaryTable();
      summaryModal.classList.add("open");
    });
    document.getElementById("btn-close-summary").addEventListener("click", () => {
      summaryModal.classList.remove("open");
    });
    summaryModal.addEventListener("click", (e) => {
      if (e.target === summaryModal) summaryModal.classList.remove("open");
    });
    document.getElementById("sum-proj").addEventListener("change", renderSummaryTable);
    document.getElementById("sum-status").addEventListener("change", renderSummaryTable);
    document.getElementById("btn-export-excel").addEventListener("click", exportSummaryCSV);

    // Modal Cấu hình Công ty, Tên 2 Dự án & Dữ liệu
    const syncModal = document.getElementById("sync-modal");
    document.getElementById("btn-sync").addEventListener("click", () => {
      document.getElementById("cfg-company").value = officeData.companyName || "";
      document.getElementById("cfg-da1").value = getProjectName("DA1");
      document.getElementById("cfg-da2").value = getProjectName("DA2");
      document.getElementById("cfg-gemini-key").value = localStorage.getItem("glabim_gemini_key") || "";
      document.getElementById("webhook-input").value = officeData.webhookUrl || "";
      syncModal.classList.add("open");
    });
    document.getElementById("btn-close-sync").addEventListener("click", () => {
      syncModal.classList.remove("open");
    });
    syncModal.addEventListener("click", (e) => {
      if (e.target === syncModal) syncModal.classList.remove("open");
    });

    document.getElementById("btn-save-webhook").addEventListener("click", () => {
      const comp = document.getElementById("cfg-company").value.trim();
      const da1 = document.getElementById("cfg-da1").value.trim();
      const da2 = document.getElementById("cfg-da2").value.trim();
      if (comp) officeData.companyName = comp;
      if (da1 && officeData.projects[0]) officeData.projects[0].name = da1;
      if (da2 && officeData.projects[1]) officeData.projects[1].name = da2;
      const gKey = document.getElementById("cfg-gemini-key").value.trim();
      if (gKey) localStorage.setItem("glabim_gemini_key", gKey);
      else localStorage.removeItem("glabim_gemini_key");
      officeData.webhookUrl = document.getElementById("webhook-input").value.trim();

      saveData(false);
      renderBrand();
      renderProjectFilter();
      if (currentRoomRef) renderTasksList(currentRoomRef.room);
      syncModal.classList.remove("open");
      showToast("Đã lưu cấu hình công ty & dự án!");
    });

    document.getElementById("btn-export-json").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(officeData, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "VirtualOffice3D_QLTK_Backup.json";
      a.click();
      URL.revokeObjectURL(url);
      showToast("Đã xuất file sao lưu JSON");
    });

    const importFile = document.getElementById("import-json-file");
    document.getElementById("btn-import-json").addEventListener("click", () => importFile.click());
    importFile.addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed.floors || !Array.isArray(parsed.floors)) throw new Error("Sai định dạng");
          officeData = parsed;
          saveData(false);
          office3d.build(officeData);
          renderBrand();
          renderProjectFilter();
          renderFloorSwitcher();
          closeDrawer();
          syncModal.classList.remove("open");
          showToast("Đã nạp dữ liệu văn phòng!");
        } catch (err) {
          showToast("File JSON không hợp lệ!");
        }
      };
      reader.readAsText(file);
      importFile.value = "";
    });

    document.getElementById("btn-reset-data").addEventListener("click", () => {
      officeData = JSON.parse(JSON.stringify(window.OFFICE_DEFAULT_DATA));
      localStorage.removeItem(STORAGE_KEY);
      activeProjectFilter = "ALL";
      office3d.build(officeData);
      renderBrand();
      renderProjectFilter();
      renderTopKPIs();
      renderFloorSwitcher();
      closeDrawer();
      syncModal.classList.remove("open");
      showToast("Đã khôi phục dữ liệu mặc định");
    });
  }

  function openZaloModal() {
    zaloPastedImageBase64 = null;
    document.getElementById("z-img-wrap").classList.remove("show");
    document.getElementById("z-input").value = "";
    document.getElementById("z-title").value = "";
    document.getElementById("z-drive").value = "";
    document.getElementById("z-due").value = new Date().toISOString().slice(0, 10);
    document.getElementById("z-prio").value = "normal";

    // Danh sách tất cả các phòng theo tầng
    const rSel = document.getElementById("z-room");
    rSel.innerHTML = officeData.floors
      .map(
        (f) =>
          `<optgroup label="${escapeHTML(f.shortName + " · " + f.name)}">` +
          f.rooms.map((r) => `<option value="${escapeHTML(r.id)}">${escapeHTML(r.shortName || r.name)}</option>`).join("") +
          `</optgroup>`
      )
      .join("");
    rSel.value = "p1_qltk";

    const pSel = document.getElementById("z-project");
    pSel.innerHTML = (officeData.projects || [])
      .map((p) => `<option value="${escapeHTML(p.id)}">${escapeHTML(p.name)}</option>`)
      .join("");
    pSel.value = "CHUNG";

    document.getElementById("zalo-modal").classList.add("open");
    setTimeout(() => document.getElementById("z-input").focus(), 60);
  }

  function parseZaloTextToForm(raw) {
    const txt = (raw || "").trim();
    if (!txt) return;
    const low = txt.toLowerCase();

    // 1. Tự nhận diện phòng theo tên người / bộ phận được nhắc đến
    const roomMatchers = [
      { id: "p3_pgd_truong", keys: ["trường", "phan trường", "anh trường"] },
      { id: "p3_pgd_lam", keys: ["lâm", "anh lâm"] },
      { id: "p3_chutich", keys: ["chủ tịch"] },
      { id: "p3_giamdoc", keys: ["giám đốc", "sếp"] },
      { id: "p2_gdban", keys: ["thành", "anh thành", "gđ ban"] },
      { id: "p2_vpban", keys: ["nương", "chị nương"] },
      { id: "p1_qltk", keys: ["thiên", "qltk", "quản lý thiết kế"] },
      { id: "p1_phapche", keys: ["diệu", "chị diệu", "pháp chế"] },
      { id: "p1_qs", keys: ["mai", "chị mai", "qs", "boq", "dự toán"] },
      { id: "p1_ketoan", keys: ["phượng", "chị phượng", "kế toán"] },
      { id: "p1_thuquy", keys: ["nga", "lý", "thủ quỹ"] },
      { id: "p1_hr", keys: ["nhi", "hr", "nhân sự"] },
      { id: "p4_thamtra", keys: ["thẩm tra"] },
      { id: "p4_pccc", keys: ["pccc"] },
      { id: "p4_tvtk1", keys: ["tvtk 70ts", "tư vấn 70ts"] },
      { id: "p4_tvtk2", keys: ["tvtk cctm", "tư vấn cctm"] }
    ];
    for (const m of roomMatchers) {
      if (m.keys.some((k) => low.includes(k))) {
        document.getElementById("z-room").value = m.id;
        break;
      }
    }

    // 2. Nhận diện dự án
    if (low.includes("70ts")) document.getElementById("z-project").value = "DA1";
    else if (low.includes("cctm")) document.getElementById("z-project").value = "DA2";
    else document.getElementById("z-project").value = "CHUNG";

    // 3. Nhận diện giai đoạn & loại việc
    if (low.includes("tkcs")) document.getElementById("z-stage").value = "TKCS";
    else if (low.includes("tkkt")) document.getElementById("z-stage").value = "TKKT";
    else if (low.includes("bvtc")) document.getElementById("z-stage").value = "BVTC";
    else if (low.includes("shop")) document.getElementById("z-stage").value = "Shopdrawing";

    if (low.includes("rfi")) document.getElementById("z-cat").value = "RFI";
    else if (low.includes("pháp lý") || low.includes("pccc") || low.includes("hợp đồng")) document.getElementById("z-cat").value = "Pháp lý";
    else if (low.includes("hồ sơ") || low.includes("bản vẽ") || low.includes(".pdf") || low.includes(".dwg")) document.getElementById("z-cat").value = "Hồ sơ trình duyệt";

    // 4. Nhận diện mức độ gấp
    if (low.includes("gấp") || low.includes("khẩn") || low.includes("ngay") || low.includes("hôm nay")) {
      document.getElementById("z-prio").value = "high";
    }

    // 5. Nhận diện ngày (YYYY.MM.DD, YYYY-MM-DD, DD/MM/YYYY)
    const mIso = txt.match(/(20\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})/);
    const mVn = txt.match(/(\d{1,2})[.\-/](\d{1,2})[.\-/](20\d{2})/);
    if (mIso) {
      document.getElementById("z-due").value = `${mIso[1]}-${mIso[2].padStart(2, "0")}-${mIso[3].padStart(2, "0")}`;
    } else if (mVn) {
      document.getElementById("z-due").value = `${mVn[3]}-${mVn[2].padStart(2, "0")}-${mVn[1].padStart(2, "0")}`;
    }

    // 6. Tách tiêu đề ngắn gọn
    const cleanTitle = txt.replace(/\s+/g, " ").trim().slice(0, 120);
    document.getElementById("z-title").value = cleanTitle;
  }

  async function captureZaloWindow() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      showToast("Trình duyệt này chưa hỗ trợ chụp cửa sổ trực tiếp — bạn dùng Win+Shift+S rồi Ctrl+V nhé!");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: "never" },
        audio: false
      });
      const video = document.createElement("video");
      video.srcObject = stream;
      video.muted = true;
      await video.play();
      // Đợi 1 nhịp nhỏ cho khung hình đầu tiên render nét hoàn toàn
      await new Promise((res) => setTimeout(res, 180));

      const vw = video.videoWidth || 1280;
      const vh = video.videoHeight || 720;
      const maxW = 1600;
      const scale = vw > maxW ? maxW / vw : 1;
      const c = document.createElement("canvas");
      c.width = Math.round(vw * scale);
      c.height = Math.round(vh * scale);
      c.getContext("2d").drawImage(video, 0, 0, c.width, c.height);

      // Ngắt chia sẻ màn hình ngay lập tức sau khi đã chụp xong 1 khung hình
      stream.getTracks().forEach((t) => t.stop());

      const dataUrl = c.toDataURL("image/jpeg", 0.88);
      const [, b64] = dataUrl.split(",");
      zaloPastedImageBase64 = { mimeType: "image/jpeg", data: b64 };
      document.getElementById("z-img-el").src = dataUrl;
      document.getElementById("z-img-wrap").classList.add("show");
      document.getElementById("z-img-status").textContent = "📸 Đã chụp cửa sổ Zalo!";

      if (localStorage.getItem("glabim_gemini_key")) {
        readZaloImageWithGemini();
      } else {
        showToast("Đã chụp xong! Dán Gemini API Key trong ⚡ Dữ liệu để AI tự đọc chữ.");
      }
    } catch (err) {
      if (err && err.name !== "NotAllowedError") {
        showToast("Không chụp được cửa sổ: " + err.message);
      }
    }
  }

  async function readZaloImageWithGemini() {
    if (!zaloPastedImageBase64) return;
    const apiKey = (localStorage.getItem("glabim_gemini_key") || "").trim();
    if (!apiKey) {
      showToast("Chưa có Gemini API Key! Vào nút ⚡ Dữ liệu để dán key miễn phí.");
      return;
    }
    const statusEl = document.getElementById("z-img-status");
    statusEl.textContent = "🤖 AI đang đọc ảnh chụp Zalo...";
    try {
      const promptText =
        "Hãy đọc tin nhắn mới nhất ở cuối ảnh chụp cửa sổ Zalo này (gồm tên file đính kèm nếu có và nội dung giao việc/người được tag @) rồi trả về đúng 1 JSON hợp lệ không markdown dạng: " +
        '{"title":"tóm tắt việc cần làm ngắn gọn tiếng Việt","person":"tên người được giao việc nếu có","project":"70TS hoặc CCTM hoặc CHUNG","due":"YYYY-MM-DD nếu thấy ngày hoặc rỗng","urgent":true/false,"rawText":"toàn bộ chữ đọc được ở tin nhắn mới nhất"}';

      const payload = {
        contents: [
          {
            role: "user",
            parts: [
              { text: promptText },
              { inlineData: { mimeType: zaloPastedImageBase64.mimeType, data: zaloPastedImageBase64.data } }
            ]
          }
        ]
      };

      const isVertexExpress = apiKey.startsWith("AQ.");
      const endpoints = isVertexExpress
        ? [
            `https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`
          ]
        : [
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`
          ];

      let data = null;
      let lastErr = "";
      for (const ep of endpoints) {
        try {
          const resp = await fetch(ep, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
          });
          const json = await resp.json();
          if (resp.ok && json && json.candidates && json.candidates[0]) {
            data = json;
            break;
          }
          lastErr = (json && json.error && json.error.message) || `HTTP ${resp.status}`;
        } catch (e) {
          lastErr = e.message || "Network/CORS error";
        }
      }

      if (!data) throw new Error(lastErr || "API không phản hồi");

      const outText =
        data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0]
          ? data.candidates[0].content.parts[0].text
          : "";
      const jsonMatch = outText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error("AI không trả về đúng định dạng");
      const parsed = JSON.parse(jsonMatch[0]);

      const combined = `${parsed.person || ""} ${parsed.title || ""} ${parsed.rawText || ""}`;
      document.getElementById("z-input").value = parsed.rawText || parsed.title || "";
      parseZaloTextToForm(combined);
      if (parsed.title) document.getElementById("z-title").value = parsed.title;
      if (parsed.due && /^\d{4}-\d{2}-\d{2}$/.test(parsed.due)) document.getElementById("z-due").value = parsed.due;
      if (parsed.urgent) document.getElementById("z-prio").value = "high";
      statusEl.textContent = "✅ AI đã đọc xong & tự chọn phòng!";
      showToast("AI đã đọc xong ảnh chụp Zalo!");
    } catch (err) {
      const msg = (err && err.message) ? err.message.slice(0, 95) : "Kiểm tra lại API Key";
      statusEl.textContent = `⚠️ Lỗi AI: ${msg}`;
      showToast("Lỗi đọc ảnh AI: " + msg);
    }
  }

  function normalizeDateInput(val) {
    if (!val) return "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
    const m = val.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) {
      let a = Number(m[1]), b = Number(m[2]), y = m[3];
      // Hỗ trợ cả DD/MM/YYYY và MM/DD/YYYY
      let d = a, mo = b;
      if (b > 12) { mo = a; d = b; }
      return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
    return "";
  }

  function openEditModal(room, floorId, task) {
    editingTaskCtx = { room, floorId, taskId: task.id };
    const eProj = document.getElementById("e-project");
    eProj.innerHTML = (officeData.projects || [])
      .map((p) => `<option value="${escapeHTML(p.id)}">${escapeHTML(p.name)}</option>`)
      .join("");

    document.getElementById("e-title").value = task.title || "";
    eProj.value = task.project || "DA1";
    document.getElementById("e-stage").value = task.stage || "Khác";
    document.getElementById("e-cat").value = task.category || "Hồ sơ trình duyệt";
    document.getElementById("e-party").value = task.party || "Nội bộ CĐT";
    document.getElementById("e-assignee").value = task.assignee || room.lead || "";
    document.getElementById("e-due").value = normalizeDateInput(task.due);
    document.getElementById("e-prio").value = task.priority || "normal";
    document.getElementById("e-done").value = task.done ? "1" : "0";
    document.getElementById("e-drive").value = task.driveUrl || "";
    document.getElementById("e-note").value = task.note || "";

    document.getElementById("edit-modal").classList.add("open");
  }

  function getFilteredSummaryRows() {
    const proj = document.getElementById("sum-proj").value;
    const st = document.getElementById("sum-status").value;
    const rows = [];
    officeData.floors.forEach((f) => {
      f.rooms.forEach((r) => {
        (r.tasks || []).forEach((t) => {
          if (proj !== "ALL" && (t.project || "CHUNG") !== proj) return;
          const over = isOverdue(t);
          if (st === "OPEN" && t.done) return;
          if (st === "DONE" && !t.done) return;
          if (st === "ALERT" && (t.done || (t.priority !== "high" && !over))) return;
          rows.push({ floor: f, room: r, task: t, overdue: over });
        });
      });
    });
    return rows;
  }

  function renderSummaryTable() {
    const rows = getFilteredSummaryRows();
    const openCnt = rows.filter((x) => !x.task.done).length;
    const doneCnt = rows.filter((x) => x.task.done).length;
    const alertCnt = rows.filter((x) => !x.task.done && (x.task.priority === "high" || x.overdue)).length;
    document.getElementById("summary-stats").textContent =
      `Tổng: ${rows.length} đầu việc · Đang mở: ${openCnt} · Gấp/Quá hạn: ${alertCnt} · Hoàn thành: ${doneCnt}`;

    const tbody = document.getElementById("summary-tbody");
    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:18px">Không có đầu việc nào khớp bộ lọc.</td></tr>`;
      return;
    }

    tbody.innerHTML = rows
      .map(({ floor, room, task, overdue }) => {
        const projClass = task.project === "DA1" ? "da1" : task.project === "DA2" ? "da2" : "";
        const stBadge = task.done
          ? `<span class="t-badge" style="background:rgba(16,185,129,.16);color:#059669">Hoàn thành</span>`
          : overdue
          ? `<span class="t-badge overdue">Quá hạn</span>`
          : task.priority === "high"
          ? `<span class="t-badge rfi">Gấp</span>`
          : `<span class="t-badge">Đang xử lý</span>`;
        const driveCell =
          task.driveUrl && /^https?:\/\//i.test(task.driveUrl)
            ? `<a class="t-link" href="${escapeHTML(task.driveUrl)}" target="_blank" rel="noopener">📂 Mở</a>`
            : `<span style="color:var(--text-muted)">—</span>`;
        return `
          <tr>
            <td>
              <div style="font-size:10.5px;color:var(--text-muted)">${escapeHTML(floor.shortName)}</div>
              <a class="room-jump" data-room-id="${escapeHTML(room.id)}" data-floor-id="${floor.id}">${escapeHTML(room.shortName || room.name)}</a>
            </td>
            <td><span class="t-badge ${projClass}">${escapeHTML(getShortProjectTag(task.project))}</span></td>
            <td>
              <span class="t-badge stage">${escapeHTML(task.stage || "Khác")}</span>
              <div style="font-size:10.5px;color:var(--text-muted);margin-top:2px">${escapeHTML(task.category || "")}</div>
            </td>
            <td>
              <div style="font-weight:600">${escapeHTML(task.title)}</div>
              ${task.note ? `<div style="font-size:11px;color:var(--text-muted);margin-top:2px">📝 ${escapeHTML(task.note)}</div>` : ""}
            </td>
            <td>
              <div>${escapeHTML(task.assignee || room.lead || "")}</div>
              <div style="font-size:10.5px;color:var(--text-muted)">${escapeHTML(task.party || "")}</div>
            </td>
            <td style="white-space:nowrap">${escapeHTML(formatDateVN(task.due))}</td>
            <td>${stBadge}</td>
            <td>${driveCell}</td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll(".room-jump").forEach((a) => {
      a.addEventListener("click", () => {
        document.getElementById("summary-modal").classList.remove("open");
        const fid = Number(a.dataset.floorId);
        office3d.setFloor(fid, false);
        syncFloorButtons(fid);
        office3d.selectRoom(a.dataset.roomId);
      });
    });
  }

  function exportSummaryCSV() {
    // Xuất báo cáo Excel (.xls) có định dạng chuyên nghiệp: tiêu đề, màu sắc, kẻ khung, độ rộng cột & link bấm được
    const rows = getFilteredSummaryRows();
    const projVal = document.getElementById("sum-proj").value;
    const projLabel = projVal === "ALL" ? "Tất cả dự án (70TS & CCTM & DV)" : getProjectName(projVal);
    const todayStr = formatDateVN(new Date().toISOString().slice(0, 10));
    const openCnt = rows.filter((x) => !x.task.done).length;
    const doneCnt = rows.filter((x) => x.task.done).length;
    const alertCnt = rows.filter((x) => !x.task.done && (x.task.priority === "high" || x.overdue)).length;

    const bodyRows = rows
      .map(({ floor, room, task, overdue }, idx) => {
        const bgRow = idx % 2 === 1 ? "#F8FAFC" : "#FFFFFF";
        const stBg = task.done ? "#DCFCE7" : overdue ? "#FEE2E2" : task.priority === "high" ? "#FEF3C7" : "#EFF6FF";
        const stCol = task.done ? "#166534" : overdue ? "#B91C1C" : task.priority === "high" ? "#B45309" : "#1D4ED8";
        const stText = task.done ? "Hoàn thành" : overdue ? "Quá hạn" : "Đang xử lý";
        const prioCol = task.priority === "high" && !task.done ? "#DC2626" : "#334155";
        const prioText = task.priority === "high" ? "Gấp" : "Bình thường";
        const linkCell =
          task.driveUrl && /^https?:\/\//i.test(task.driveUrl)
            ? `<a href="${escapeHTML(task.driveUrl)}" style="color:#2563EB;text-decoration:underline;font-weight:bold">Mở hồ sơ</a>`
            : "—";

        return `
          <tr style="background:${bgRow}">
            <td style="text-align:center">${idx + 1}</td>
            <td style="text-align:center;font-weight:bold">${escapeHTML(floor.shortName)}</td>
            <td>${escapeHTML(room.name)}</td>
            <td style="text-align:center;font-weight:bold;color:#1E3A8A">${escapeHTML(getProjectName(task.project))}</td>
            <td style="text-align:center">${escapeHTML(task.stage || "")}</td>
            <td style="text-align:center">${escapeHTML(task.category || "")}</td>
            <td style="font-weight:bold;color:#0F172A">${escapeHTML(task.title || "")}</td>
            <td>${escapeHTML(task.assignee || room.lead || "")}</td>
            <td>${escapeHTML(task.party || "")}</td>
            <td style="text-align:center;mso-number-format:'\\@'">${escapeHTML(formatDateVN(task.due))}</td>
            <td style="text-align:center;font-weight:bold;color:${prioCol}">${prioText}</td>
            <td style="text-align:center;font-weight:bold;background:${stBg};color:${stCol}">${stText}</td>
            <td>${escapeHTML(task.note || "")}</td>
            <td style="text-align:center">${linkCell}</td>
          </tr>
        `;
      })
      .join("");

    const html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office"
            xmlns:x="urn:schemas-microsoft-com:office:excel"
            xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="UTF-8" />
        <style>
          body { font-family: "Segoe UI", Arial, sans-serif; font-size: 11pt; }
          table { border-collapse: collapse; width: 100%; }
          th, td { border: 0.5pt solid #CBD5E1; padding: 6px 8px; vertical-align: middle; white-space: normal; word-wrap: break-word; }
          .title-row td { border: none; font-size: 15pt; font-weight: bold; color: #0F172A; text-align: center; padding: 10px 4px 4px; }
          .sub-row td { border: none; font-size: 10.5pt; color: #475569; text-align: center; padding: 2px 4px 10px; }
          .hdr th { background: #1E293B; color: #FFFFFF; font-weight: bold; text-align: center; height: 28pt; font-size: 10.5pt; }
        </style>
      </head>
      <body>
        <table>
          <colgroup>
            <col width="45" />
            <col width="72" />
            <col width="195" />
            <col width="130" />
            <col width="80" />
            <col width="125" />
            <col width="310" />
            <col width="115" />
            <col width="120" />
            <col width="95" />
            <col width="95" />
            <col width="105" />
            <col width="210" />
            <col width="95" />
          </colgroup>
          <tr class="title-row"><td colspan="14">BÁO CÁO TỔNG HỢP ĐẦU VIỆC &amp; RFI QUẢN LÝ THIẾT KẾ</td></tr>
          <tr class="sub-row"><td colspan="14">Phạm vi: ${escapeHTML(projLabel)} &nbsp;|&nbsp; Ngày xuất: ${todayStr} &nbsp;|&nbsp; Tổng: ${rows.length} việc (Đang mở: ${openCnt} · Gấp/Quá hạn: ${alertCnt} · Hoàn thành: ${doneCnt})</td></tr>
          <tr class="hdr">
            <th>STT</th>
            <th>Tầng</th>
            <th>Phòng / Bộ phận</th>
            <th>Dự án</th>
            <th>Giai đoạn</th>
            <th>Phân loại</th>
            <th>Nội dung đầu việc / RFI</th>
            <th>Phụ trách</th>
            <th>Đơn vị liên quan</th>
            <th>Hạn chót</th>
            <th>Mức độ</th>
            <th>Trạng thái</th>
            <th>Ghi chú tiến độ</th>
            <th>Link Hồ sơ</th>
          </tr>
          ${bodyRows}
        </table>
      </body>
      </html>
    `;

    const blob = new Blob(["\uFEFF" + html], { type: "application/vnd.ms-excel;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `BaoCao_QLTK_${new Date().toISOString().slice(0, 10)}.xls`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Đã xuất file Báo cáo Excel (.xls) chuẩn đẹp!");
  }

  function applyPillsMode(mode) {
    document.body.classList.remove("pills-compact", "pills-full", "pills-hidden");
    document.body.classList.add("pills-" + mode);
    const btn = document.getElementById("btn-pills-mode");
    if (btn) {
      const labels = { compact: "🏷 Gọn", full: "🏷 Đầy đủ", hidden: "🏷 Ẩn" };
      btn.textContent = labels[mode] || "🏷 Gọn";
    }
  }

  function escapeHTML(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
})();
