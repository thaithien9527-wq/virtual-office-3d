// Điều khiển Live Dashboard QLTK, lọc theo Dự án, Floor Switcher & đồng bộ dữ liệu

(function () {
  const STORAGE_KEY = "glabim_virtual_office_3d_v7";

  let officeData = loadData();
  let currentRoomRef = null; // { room, floorId }
  let editingTaskCtx = null; // { room, floorId, taskId }
  let zaloPastedImageBase64 = null; // { mimeType, data }
  let activeProjectFilter = "ALL"; // ALL | DA1 | DA2 | CHUNG
  let hideDoneInDrawer = false;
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
      // Nhấp trực tiếp vào Góc Cà phê (Tầng 1) -> mở ngay khu Order nước & Chat vui!
      if (room.id === "p1_cafe") {
        openCafeModal("order");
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
  renderFloorChatWidget();
  bindEvents();
  initCloudSync();

  function initCloudSync() {
    if (!window.CloudSync) return;

    // Xử lý form đăng nhập
    const authForm = document.getElementById("auth-form");
    const authErr = document.getElementById("auth-err");
    const authBtn = document.getElementById("btn-auth-submit");
    if (authForm) {
      authForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        authErr.classList.remove("show");
        authBtn.disabled = true;
        authBtn.textContent = "Đang đăng nhập...";
        try {
          const email = document.getElementById("auth-email").value.trim();
          const pass = document.getElementById("auth-pass").value;
          await window.CloudSync.signIn(email, pass);
        } catch (err) {
          authErr.textContent = "Sai email hoặc mật khẩu (hoặc chưa tạo tài khoản trên Supabase).";
          authErr.classList.add("show");
        } finally {
          authBtn.disabled = false;
          authBtn.textContent = "Đăng nhập vào Văn phòng 3D";
        }
      });
    }

    const userBadge = document.getElementById("user-badge");
    if (userBadge) {
      userBadge.addEventListener("click", () => {
        if (confirm(`Đăng xuất tài khoản ${window.CloudSync.getDisplayName()}?`)) {
          window.CloudSync.signOut();
        }
      });
    }

    window.CloudSync.init({
      getLocalData: () => officeData,
      onSyncError: (msg) => {
        showToast("⚠️ Chưa chạy SQL tạo bảng trên Supabase: " + msg);
      },
      onRemoteData: (remoteData) => {
        if (!remoteData || !Array.isArray(remoteData.floors)) return;
        const prevRoomId = currentRoomRef ? currentRoomRef.room.id : null;
        const prevFloorId = currentRoomRef ? currentRoomRef.floorId : null;
        // Giữ lại chat hiện có nếu remoteData chưa gộp
        const existingChat = officeData.cafe && officeData.cafe.chat ? officeData.cafe.chat : [];
        officeData = remoteData;
        if (!officeData.userMap) officeData.userMap = {};
        window.CloudSync.setUserMap(officeData.userMap);
        if (!officeData.cafe) officeData.cafe = { ship: 15000, discount: 0, orders: [], chat: existingChat };
        if (!Array.isArray(officeData.cafe.chat) || !officeData.cafe.chat.length) officeData.cafe.chat = existingChat;
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(officeData));
        } catch (_) {}

        // Cập nhật đồng bộ lại các room reference trong 3D mà không reset góc camera
        officeData.floors.forEach((f) => {
          f.rooms.forEach((r) => {
            const entry = office3d.roomEntries[r.id];
            if (entry) {
              entry.room = r;
              office3d.refreshRoomPill(r.id);
            }
          });
        });
        renderBrand();
        renderProjectFilter();
        renderTopKPIs();
        applyProjectFilterVisuals();
        if (prevRoomId && office3d.roomEntries[prevRoomId]) {
          currentRoomRef = { room: office3d.roomEntries[prevRoomId].room, floorId: prevFloorId };
          renderDrawer(currentRoomRef.room, prevFloorId);
        }
        if (document.getElementById("cafe-modal").classList.contains("open")) {
          renderCafeMenuUI();
          renderCafeOrders();
        }
        renderCafeInviteBanner();
        if (document.getElementById("summary-modal").classList.contains("open")) {
          renderSummaryTable();
          renderHistoryTable();
        }
      },
      onRemoteChatHistory: (chats) => {
        ensureCafeData();
        officeData.cafe.chat = chats.map((c) => {
          const parsed = decodeChannelMessage(c.message);
          return {
            id: "db_" + c.id,
            channel: parsed.channel,
            sender: c.sender,
            text: parsed.text,
            time: c.created_at
          };
        });
        renderCafeChat();
        renderFloorChatWidget();
      },
      onNewChatMessage: (c) => {
        ensureCafeData();
        const cid = "db_" + c.id;
        if (officeData.cafe.chat.some((x) => x.id === cid)) return;
        const parsed = decodeChannelMessage(c.message);
        officeData.cafe.chat.push({
          id: cid,
          channel: parsed.channel,
          sender: c.sender,
          text: parsed.text,
          time: c.created_at
        });
        if (officeData.cafe.chat.length > 120) officeData.cafe.chat.shift();
        renderCafeChat();
        renderFloorChatWidget();
        if (parsed.channel === "cafe" || parsed.channel === "F1" || parsed.channel === "ALL") {
          office3d.triggerCafeSpeech(c.sender, parsed.text);
        }
        showToast(`💬 [${channelLabel(parsed.channel)}] ${c.sender}: ${parsed.text.slice(0, 44)}`);
      }
    });
  }

  function loadData() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.floors) && parsed.floors.length) {
          if (!parsed.projects) parsed.projects = JSON.parse(JSON.stringify(window.OFFICE_DEFAULT_DATA.projects));
          if (!Array.isArray(parsed.history)) parsed.history = [];
          if (!parsed.cafe) parsed.cafe = { ship: 15000, discount: 0, orders: [], chat: [] };
          // Tự động bổ sung tầng mới và đồng bộ gender cho nhân sự từ mẫu mới nhất
          window.OFFICE_DEFAULT_DATA.floors.forEach((defFloor) => {
            const existingFloor = parsed.floors.find((f) => f.id === defFloor.id);
            if (!existingFloor) {
              parsed.floors.push(JSON.parse(JSON.stringify(defFloor)));
            } else {
              defFloor.rooms.forEach((defRoom) => {
                const exRoom = (existingFloor.rooms || []).find((r) => r.id === defRoom.id);
                if (exRoom) {
                  // Cập nhật tên Giám đốc Anh Hoàn (Hoannq) nếu bản lưu cũ còn để tên chung "Giám đốc"
                  if (defRoom.id === "p3_giamdoc" && exRoom.shortName === "Giám đốc") {
                    exRoom.name = defRoom.name;
                    exRoom.shortName = defRoom.shortName;
                    exRoom.lead = defRoom.lead;
                    exRoom.staff = JSON.parse(JSON.stringify(defRoom.staff));
                  }
                  if (exRoom.staff && defRoom.staff) {
                    exRoom.staff.forEach((s) => {
                      const ds = defRoom.staff.find((x) => x.name === s.name);
                      if (ds && ds.gender && !s.gender) s.gender = ds.gender;
                    });
                  }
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
    if (window.CloudSync && window.CloudSync.isReady) {
      window.CloudSync.schedulePushState(officeData);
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

  function formatDateTimeVN(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function recordHistory(action, floorId, room, task) {
    officeData.history = officeData.history || [];
    const floor = officeData.floors.find((f) => f.id === floorId);
    officeData.history.unshift({
      id: "h_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      time: new Date().toISOString(),
      action, // add | done | reopen | edit | del
      floorName: floor ? floor.shortName : `Tầng ${floorId || ""}`,
      roomName: room ? room.shortName || room.name : "",
      project: task ? getProjectName(task.project) : "",
      title: task ? task.title : "",
      assigner: task ? task.assigner || "" : "",
      assignee: task ? task.assignee || (room && room.lead) || "" : ""
    });
    if (officeData.history.length > 500) {
      officeData.history.length = 500;
    }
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
    renderFloorChatWidget();
  }

  function hasRoomEditPermission(roomId) {
    if (!window.CloudSync || !window.CloudSync.user) return true;
    return window.CloudSync.canEditRoom(roomId);
  }

  function hasRoomAddPermission(roomId) {
    if (!window.CloudSync || !window.CloudSync.user) return true;
    return window.CloudSync.canEditRoom(roomId) || window.CloudSync.canAssignTask();
  }

  function renderDrawer(room, floorId) {
    const floor = officeData.floors.find((f) => f.id === floorId);
    const canEdit = hasRoomEditPermission(room.id);
    const canAdd = hasRoomAddPermission(room.id);

    document.getElementById("d-room-name").textContent = room.name;
    document.getElementById("d-room-meta").textContent =
      `${floor ? floor.shortName + " · " + floor.name : ""} · Phụ trách: ${room.lead || "Chưa gán"}${
        !canEdit ? " · 🔒 Chỉ xem" : ""
      }`;

    document.querySelectorAll(".st-chip").forEach((chip) => {
      chip.classList.toggle("on", chip.dataset.status === (room.status || "active"));
      chip.disabled = !canEdit;
      chip.style.opacity = canEdit ? "1" : "0.55";
    });

    const stInp = document.getElementById("d-status-text");
    stInp.value = room.statusText || "";
    stInp.disabled = !canEdit;

    const addBox = document.querySelector(".add-task-box");
    if (addBox) addBox.style.display = canAdd ? "flex" : "none";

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
    let tasks =
      activeProjectFilter === "ALL"
        ? allTasks
        : allTasks.filter((t) => (t.project || "CHUNG") === activeProjectFilter);

    const doneCount = tasks.filter((t) => t.done).length;
    document.getElementById("d-task-count").textContent = `${doneCount}/${tasks.length} hoàn thành`;

    if (hideDoneInDrawer) {
      tasks = tasks.filter((t) => !t.done);
    }

    if (tasks.length === 0) {
      listEl.innerHTML = `<div style="font-size:12px;color:var(--text-muted);padding:6px 0">${
        hideDoneInDrawer && doneCount > 0
          ? `Đã ẩn ${doneCount} đầu việc hoàn thành (vẫn lưu trong Báo cáo & Lịch sử).`
          : "Chưa có đầu việc nào khớp bộ lọc trong phòng này."
      }</div>`;
      return;
    }

    const canEdit = hasRoomEditPermission(room.id);
    const isAdmin = !window.CloudSync || !window.CloudSync.user || window.CloudSync.getProfile().role === "admin";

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
        <input type="checkbox" class="task-cb" ${t.done ? "checked" : ""} ${canEdit ? "" : "disabled"} />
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
            ${t.assigner ? `<span>📌 Giao: <b>${escapeHTML(t.assigner)}</b></span>` : ""}
            ${t.party ? `<span>🏢 ${escapeHTML(t.party)}</span>` : ""}
            <span>📅 ${escapeHTML(formatDateVN(t.due))}</span>
            ${t.done && t.completedAt ? `<span style="color:#059669;font-weight:600">✅ ${escapeHTML(formatDateTimeVN(t.completedAt))}</span>` : ""}
            ${t.priority === "high" && !t.done ? `<span class="prio-high">● Gấp</span>` : ""}
            ${driveLink}
          </div>
          ${t.note ? `<div class="task-note">📝 ${escapeHTML(t.note)}</div>` : ""}
        </div>
        <div class="task-actions">
          ${canEdit ? `<button class="task-edit" title="Sửa đầu việc / Dán link Google Drive">✏️</button>` : ""}
          ${isAdmin ? `<button class="task-del" title="Xóa đầu việc">&times;</button>` : ""}
        </div>
      </div>
    `;
      })
      .join("");

    listEl.querySelectorAll(".task-item").forEach((itemEl) => {
      const tid = itemEl.dataset.taskId;
      const cb = itemEl.querySelector(".task-cb");
      if (cb && canEdit) {
        cb.addEventListener("change", (e) => {
          const task = room.tasks.find((x) => x.id === tid);
          if (!task) return;
          task.done = e.target.checked;
          task.completedAt = task.done ? new Date().toISOString() : "";
          recordHistory(task.done ? "done" : "reopen", currentRoomRef.floorId, room, task);
          autoUpdateRoomStatusText(room);
          office3d.refreshRoomPill(room.id);
          renderDrawer(room, currentRoomRef.floorId);
          saveData(true);
          showToast(task.done ? "Đã hoàn thành & lưu lịch sử truy vết!" : "Đã mở lại đầu việc");
        });
      }

      const editBtn = itemEl.querySelector(".task-edit");
      if (editBtn) {
        editBtn.addEventListener("click", () => {
          const task = room.tasks.find((x) => x.id === tid);
          if (!task) return;
          openEditModal(room, currentRoomRef.floorId, task);
        });
      }

      const delBtn = itemEl.querySelector(".task-del");
      if (delBtn) {
        delBtn.addEventListener("click", () => {
          const deleted = room.tasks.find((x) => x.id === tid);
          if (deleted) recordHistory("del", currentRoomRef.floorId, room, deleted);
          room.tasks = room.tasks.filter((x) => x.id !== tid);
          autoUpdateRoomStatusText(room);
          office3d.refreshRoomPill(room.id);
          renderDrawer(room, currentRoomRef.floorId);
          saveData(true);
          showToast("Đã xóa đầu việc (vẫn lưu vết trong Lịch sử)");
        });
      }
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
    document.getElementById("cb-hide-done").addEventListener("change", (e) => {
      hideDoneInDrawer = e.target.checked;
      if (currentRoomRef) renderTasksList(currentRoomRef.room);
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
      const curProf = window.CloudSync && window.CloudSync.user ? window.CloudSync.getProfile() : null;
      const autoAssigner = curProf && curProf.role === "leader" ? curProf.displayName : "";
      const newTask = {
        id: "t_" + Date.now(),
        title,
        project: document.getElementById("new-task-project").value,
        stage: document.getElementById("new-task-stage").value,
        category: document.getElementById("new-task-cat").value,
        party: document.getElementById("new-task-party").value,
        assignee: document.getElementById("new-task-assignee").value.trim() || room.lead || "QLTK",
        assigner: autoAssigner,
        due: document.getElementById("new-task-due").value || "",
        driveUrl: document.getElementById("new-task-drive").value.trim(),
        priority: document.getElementById("new-task-prio").value,
        createdAt: new Date().toISOString(),
        done: false
      };
      room.tasks.unshift(newTask);
      recordHistory("add", currentRoomRef.floorId, room, newTask);
      // Nếu giao việc cho 1 phòng ở Tầng 1, cho người giao đứng dậy đi sang trao đổi nhanh rồi quay về bàn
      if (currentRoomRef.floorId === 1 && curProf && curProf.roomId !== room.id) {
        office3d.sendPersonToSpot(curProf.displayName.replace(" (Admin)", ""), room.id, `Gửi việc: ${title.slice(0, 36)}`);
      }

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
      themeBtn.textContent = isDark ? "☀️" : "🌙";
    });
    themeBtn.textContent = isDark ? "☀️" : "🌙";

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
      const wasDone = !!task.done;
      task.done = document.getElementById("e-done").value === "1";
      if (task.done && !wasDone) task.completedAt = new Date().toISOString();
      if (!task.done) task.completedAt = "";
      task.driveUrl = document.getElementById("e-drive").value.trim();
      task.note = document.getElementById("e-note").value.trim();
      recordHistory(task.done && !wasDone ? "done" : "edit", floorId, room, task);

      autoUpdateRoomStatusText(room);
      office3d.refreshRoomPill(room.id);
      if (currentRoomRef && currentRoomRef.room.id === room.id) {
        renderDrawer(room, floorId);
      }
      saveData(true);
      closeEdit();
      showToast("Đã cập nhật đầu việc thành công!");
    });

    // Hộp thoại Chat nhóm theo tầng (góc dưới trái)
    const fcWidget = document.getElementById("floor-chat-widget");
    const fcToggle = document.getElementById("fc-toggle");
    if (window.innerWidth <= 768) {
      fcWidget.classList.add("collapsed");
      fcToggle.textContent = "💬";
    }
    document.getElementById("fc-head").addEventListener("click", () => {
      const col = fcWidget.classList.toggle("collapsed");
      fcToggle.textContent = col ? "💬" : "—";
    });
    const sendFloorChat = async () => {
      const inp = document.getElementById("fc-input");
      const text = inp.value.trim();
      if (!text) return;
      inp.value = "";
      const ch = getCurrentFloorChannel();
      const sender =
        window.CloudSync && window.CloudSync.user
          ? window.CloudSync.getProfile().displayName.replace(" (Admin)", "")
          : "Thiên";
      const encoded = `[${ch}] ${text}`;
      if (window.CloudSync && window.CloudSync.isReady && window.CloudSync.user) {
        const ok = await window.CloudSync.sendChatMessage(sender, encoded);
        if (ok) return;
      }
      ensureCafeData();
      officeData.cafe.chat.push({
        id: "c_" + Date.now(),
        channel: ch,
        sender,
        text,
        time: new Date().toISOString()
      });
      saveData(false);
      renderFloorChatWidget();
    };
    document.getElementById("fc-send").addEventListener("click", sendFloorChat);
    document.getElementById("fc-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter") sendFloorChat();
    });

    // Modal Góc Cà phê · Order nước, Chia tiền & Chat vui
    const cafeModal = document.getElementById("cafe-modal");
    document.getElementById("btn-cafe").addEventListener("click", () => openCafeModal("order"));
    document.getElementById("btn-close-cafe").addEventListener("click", () => cafeModal.classList.remove("open"));
    cafeModal.addEventListener("click", (e) => {
      if (e.target === cafeModal) cafeModal.classList.remove("open");
    });

    const tabOrder = document.getElementById("tab-cafe-order");
    const tabChat = document.getElementById("tab-cafe-chat");
    const paneOrder = document.getElementById("pane-cafe-order");
    const paneChat = document.getElementById("pane-cafe-chat");
    tabOrder.addEventListener("click", () => {
      tabOrder.classList.add("on");
      tabChat.classList.remove("on");
      paneOrder.style.display = "flex";
      paneChat.style.display = "none";
    });
    tabChat.addEventListener("click", () => {
      tabChat.classList.add("on");
      tabOrder.classList.remove("on");
      paneChat.style.display = "flex";
      paneOrder.style.display = "none";
      renderCafeChat();
    });

    document.querySelectorAll("#drink-presets .preset-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        document.getElementById("cafe-drink").value = chip.dataset.name;
        document.getElementById("cafe-price").value = chip.dataset.price;
        document.getElementById("cafe-note").focus();
      });
    });

    document.getElementById("btn-cafe-add").addEventListener("click", () => {
      const person = document.getElementById("cafe-person").value;
      const drink = document.getElementById("cafe-drink").value.trim();
      const price = Number(document.getElementById("cafe-price").value) || 0;
      const note = document.getElementById("cafe-note").value.trim();
      if (!drink || price <= 0) {
        showToast("Nhập tên món và giá tiền trước nhé!");
        return;
      }
      ensureCafeData();
      officeData.cafe.orders.push({
        id: "o_" + Date.now(),
        person,
        drink,
        price,
        note,
        paid: false
      });
      document.getElementById("cafe-drink").value = "";
      document.getElementById("cafe-note").value = "";
      saveData(false);
      renderCafeOrders();
      office3d.triggerCafeSpeech(person, `Đặt 1 ${drink}${note ? " (" + note + ")" : ""} 🧋`);
      showToast(`${person} vừa đặt 1 ${drink}!`);
    });

    document.getElementById("cafe-ship").addEventListener("input", (e) => {
      ensureCafeData();
      officeData.cafe.ship = Math.max(0, Number(e.target.value) || 0);
      saveData(false);
      renderCafeOrders();
    });
    document.getElementById("cafe-discount").addEventListener("input", (e) => {
      ensureCafeData();
      officeData.cafe.discount = Math.max(0, Number(e.target.value) || 0);
      saveData(false);
      renderCafeOrders();
    });

    document.getElementById("btn-cafe-clear").addEventListener("click", () => {
      ensureCafeData();
      if (!officeData.cafe.orders.length && !officeData.cafe.activeInvite) return;
      if (!confirm("Xóa danh sách nước hiện tại để mở kèo nước mới?")) return;
      officeData.cafe.orders = [];
      officeData.cafe.activeInvite = null;
      saveData(false);
      renderCafeOrders();
      renderCafeInviteBanner();
      showToast("Đã mở kèo nước uống mới!");
    });

    document.getElementById("btn-cafe-invite").addEventListener("click", async () => {
      ensureCafeData();
      const host =
        window.CloudSync && window.CloudSync.user
          ? window.CloudSync.getProfile().displayName.replace(" (Admin)", "")
          : document.getElementById("cafe-person").value || "Thiên";
      const note = prompt("Nhập lời mời ngắn (VD: Tiệm Trà Bebe, chốt đơn lúc 14h30 nhé!):", "Mọi người vào chọn món uống chiều nay nhé!");
      if (note === null) return;
      const inviteId = "inv_" + Date.now();
      officeData.cafe.activeInvite = {
        id: inviteId,
        host,
        note: note.trim() || "Mọi người vào chọn món uống nhé!",
        createdAt: new Date().toISOString()
      };
      // Tự đánh dấu đã thấy trên máy chủ xị (máy người khác sẽ tự hiện banner nổi!)
      localStorage.setItem("glabim_dismissed_invite", inviteId);
      saveData(false);
      office3d.triggerCafeSpeech(host, `📢 ${officeData.cafe.activeInvite.note}`);
      if (window.CloudSync && window.CloudSync.isReady && window.CloudSync.user) {
        await window.CloudSync.sendChatMessage(host, `[F1] 📢 MỞ KÈO NƯỚC UỐNG: ${officeData.cafe.activeInvite.note} (Bấm ☕ để chọn món!)`);
      }
      showToast("📢 Đã phát thông báo mời chọn món tới toàn bộ mọi người!");
    });

    document.getElementById("btn-join-cafe").addEventListener("click", () => {
      ensureCafeData();
      if (officeData.cafe.activeInvite) {
        localStorage.setItem("glabim_dismissed_invite", officeData.cafe.activeInvite.id);
      }
      document.getElementById("cafe-invite-banner").classList.remove("show");
      openCafeModal("order");
    });

    document.getElementById("btn-dismiss-invite").addEventListener("click", () => {
      ensureCafeData();
      if (officeData.cafe.activeInvite) {
        localStorage.setItem("glabim_dismissed_invite", officeData.cafe.activeInvite.id);
      }
      document.getElementById("cafe-invite-banner").classList.remove("show");
    });

    document.getElementById("btn-cafe-copy").addEventListener("click", copyCafeBillToZalo);

    // Dán ảnh Menu quán bằng Ctrl+V hoặc chọn file ảnh
    cafeModal.addEventListener("paste", (e) => {
      const items = (e.clipboardData && e.clipboardData.items) || [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.startsWith("image/")) {
          const f = items[i].getAsFile();
          if (f) handleCafeMenuImageFile(f);
          break;
        }
      }
    });
    const menuFileInp = document.getElementById("cafe-menu-file");
    document.getElementById("btn-cafe-menu-upload").addEventListener("click", () => menuFileInp.click());
    menuFileInp.addEventListener("change", (e) => {
      if (e.target.files && e.target.files[0]) handleCafeMenuImageFile(e.target.files[0]);
      menuFileInp.value = "";
    });
    document.getElementById("cafe-menu-thumb").addEventListener("click", () => {
      ensureCafeData();
      if (!officeData.cafe.menuImage) return;
      const w = window.open("");
      if (w) w.document.write(`<title>Menu Quán</title><body style="margin:0;background:#111;display:flex;justify-content:center;align-items:center;min-height:100vh"><img src="${officeData.cafe.menuImage}" style="max-width:100%;max-height:100vh"/></body>`);
    });
    document.getElementById("btn-cafe-menu-del").addEventListener("click", () => {
      ensureCafeData();
      officeData.cafe.menuImage = "";
      saveData(false);
      renderCafeMenuUI();
    });
    document.getElementById("btn-cafe-menu-ai").addEventListener("click", scanCafeMenuWithAI);

    const sendChat = async () => {
      const sender = document.getElementById("chat-sender").value;
      const inp = document.getElementById("chat-input");
      const text = inp.value.trim();
      if (!text) return;
      inp.value = "";
      if (window.CloudSync && window.CloudSync.isReady && window.CloudSync.user) {
        const ok = await window.CloudSync.sendChatMessage(sender, text);
        if (ok) return; // Realtime tự nhận và hiện bong bóng + tin nhắn cho mọi người!
      }
      ensureCafeData();
      officeData.cafe.chat.push({
        id: "c_" + Date.now(),
        sender,
        text,
        time: new Date().toISOString()
      });
      if (officeData.cafe.chat.length > 80) officeData.cafe.chat.shift();
      saveData(false);
      renderCafeChat();
      office3d.triggerCafeSpeech(sender, text);
    };
    document.getElementById("btn-chat-send").addEventListener("click", sendChat);
    document.getElementById("chat-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter") sendChat();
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
      const assignerVal = document.getElementById("z-assigner").value.trim();
      const zTask = {
        id: "t_" + Date.now(),
        title,
        project: document.getElementById("z-project").value,
        stage: document.getElementById("z-stage").value,
        category: document.getElementById("z-cat").value,
        party: "Nội bộ CĐT",
        assignee: room.lead || "QLTK",
        assigner: assignerVal,
        due: document.getElementById("z-due").value || "",
        priority: document.getElementById("z-prio").value,
        driveUrl: document.getElementById("z-drive").value.trim(),
        note: zInput.value.trim() && zInput.value.trim() !== title ? `Từ Zalo: ${zInput.value.trim().slice(0, 180)}` : "",
        createdAt: new Date().toISOString(),
        done: false
      };
      room.tasks.unshift(zTask);
      recordHistory("add", entry.floorId, room, zTask);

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

    // Chuyển tab Bảng Tổng hợp <-> Lịch sử truy vết
    const tabTasks = document.getElementById("tab-sum-tasks");
    const tabHist = document.getElementById("tab-sum-history");
    const paneTasks = document.getElementById("pane-sum-tasks");
    const paneHist = document.getElementById("pane-sum-history");
    tabTasks.addEventListener("click", () => {
      tabTasks.classList.add("on");
      tabHist.classList.remove("on");
      paneTasks.style.display = "flex";
      paneHist.style.display = "none";
      renderSummaryTable();
    });
    tabHist.addEventListener("click", () => {
      tabHist.classList.add("on");
      tabTasks.classList.remove("on");
      paneHist.style.display = "flex";
      paneTasks.style.display = "none";
      renderHistoryTable();
    });
    document.getElementById("hist-search").addEventListener("input", renderHistoryTable);
    document.getElementById("btn-export-history").addEventListener("click", exportHistoryXLS);

    // Modal Cấu hình Công ty, Tên 2 Dự án & Dữ liệu
    const syncModal = document.getElementById("sync-modal");
    document.getElementById("btn-sync").addEventListener("click", () => {
      document.getElementById("cfg-company").value = officeData.companyName || "";
      document.getElementById("cfg-da1").value = getProjectName("DA1");
      document.getElementById("cfg-da2").value = getProjectName("DA2");
      document.getElementById("cfg-gemini-key").value = localStorage.getItem("glabim_gemini_key") || "";
      document.getElementById("webhook-input").value = officeData.webhookUrl || "";
      renderUserMapUI();
      syncModal.classList.add("open");
    });

    document.getElementById("btn-um-add").addEventListener("click", () => {
      const email = (document.getElementById("um-email").value || "").trim().toLowerCase();
      const roomSel = document.getElementById("um-room");
      const opt = roomSel.options[roomSel.selectedIndex];
      const role = document.getElementById("um-role").value;
      if (!email || !email.includes("@")) {
        showToast("Nhập đúng địa chỉ email cần gán nhé!");
        return;
      }
      if (!officeData.userMap) officeData.userMap = {};
      officeData.userMap[email] = {
        displayName: opt ? opt.dataset.name : email.split("@")[0],
        roomId: opt ? opt.value : null,
        floorId: opt ? Number(opt.dataset.floor) || 1 : 1,
        role
      };
      document.getElementById("um-email").value = "";
      if (window.CloudSync) window.CloudSync.setUserMap(officeData.userMap);
      saveData(false);
      renderUserMapUI();
      showToast(`Đã gán ${email} → ${officeData.userMap[email].displayName}!`);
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

  function ensureCafeData() {
    if (!officeData.cafe) {
      officeData.cafe = { ship: 15000, discount: 0, orders: [], chat: [] };
    }
    if (!Array.isArray(officeData.cafe.orders)) officeData.cafe.orders = [];
    if (!Array.isArray(officeData.cafe.chat)) officeData.cafe.chat = [];
  }

  function getAllStaffNames() {
    const names = [];
    officeData.floors.forEach((f) => {
      f.rooms.forEach((r) => {
        (r.staff || []).forEach((s) => {
          if (s.name && !names.includes(s.name)) names.push(s.name);
        });
      });
    });
    return names.length ? names : ["Thiên", "Chị Diệu", "Chị Mai", "Chị Phượng", "Nga", "Lý", "Nhi"];
  }

  function formatVND(num) {
    return Math.round(num || 0).toLocaleString("vi-VN") + "đ";
  }

  function openCafeModal(tab) {
    ensureCafeData();
    const staffNames = getAllStaffNames();
    const opts = staffNames.map((n) => `<option value="${escapeHTML(n)}">${escapeHTML(n)}</option>`).join("");
    const pSel = document.getElementById("cafe-person");
    const cSel = document.getElementById("chat-sender");
    pSel.innerHTML = opts;
    cSel.innerHTML = opts;
    // Tự chọn đúng tên người đang đăng nhập
    if (window.CloudSync && window.CloudSync.user) {
      const me = window.CloudSync.getProfile().displayName.replace(" (Admin)", "").toLowerCase();
      const matched = staffNames.find((n) => n.toLowerCase().includes(me) || me.includes(n.toLowerCase()));
      if (matched) {
        pSel.value = matched;
        cSel.value = matched;
      }
    }
    document.getElementById("cafe-ship").value = officeData.cafe.ship || 0;
    document.getElementById("cafe-discount").value = officeData.cafe.discount || 0;

    renderCafeMenuUI();
    renderCafeOrders();
    renderCafeChat();
    if (tab === "chat") document.getElementById("tab-cafe-chat").click();
    else document.getElementById("tab-cafe-order").click();

    document.getElementById("cafe-modal").classList.add("open");
  }

  function computeSplitAmounts() {
    ensureCafeData();
    const orders = officeData.cafe.orders;
    const subtotal = orders.reduce((s, o) => s + (Number(o.price) || 0), 0);
    const ship = Number(officeData.cafe.ship) || 0;
    const discount = Number(officeData.cafe.discount) || 0;
    const n = orders.length;
    const grandTotal = n > 0 ? Math.max(0, subtotal + ship - discount) : 0;
    const extraPerCup = n > 0 ? (ship - discount) / n : 0;

    return {
      subtotal,
      ship,
      discount,
      grandTotal,
      items: orders.map((o) => ({
        ...o,
        finalPrice: Math.max(0, Math.round(((Number(o.price) || 0) + extraPerCup) / 500) * 500)
      }))
    };
  }

  function handleCafeMenuImageFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      // Nén nhẹ ảnh Menu để lưu localStorage không bị nặng
      const img = new Image();
      img.onload = () => {
        const maxW = 1400;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        ensureCafeData();
        officeData.cafe.menuImage = c.toDataURL("image/jpeg", 0.85);
        saveData(false);
        renderCafeMenuUI();
        showToast("Đã gắn ảnh Menu quán! Bấm vào ảnh để phóng to hoặc bấm AI đọc Menu.");
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function renderCafeMenuUI() {
    ensureCafeData();
    const thumb = document.getElementById("cafe-menu-thumb");
    const label = document.getElementById("cafe-menu-label");
    const aiBtn = document.getElementById("btn-cafe-menu-ai");
    const delBtn = document.getElementById("btn-cafe-menu-del");
    const hasImg = !!officeData.cafe.menuImage;

    thumb.style.display = hasImg ? "block" : "none";
    if (hasImg) thumb.src = officeData.cafe.menuImage;
    aiBtn.style.display = hasImg ? "inline-flex" : "none";
    delBtn.style.display = hasImg ? "inline-flex" : "none";
    label.textContent = hasImg
      ? "✅ Đã gắn ảnh Menu quán (bấm vào ảnh để xem phóng to)"
      : "📷 Ảnh Menu quán hôm nay (Ctrl + V để dán ảnh menu)";

    // Render các món từ AI đọc menu (nếu có)
    if (Array.isArray(officeData.cafe.customPresets) && officeData.cafe.customPresets.length) {
      const wrap = document.getElementById("drink-presets");
      wrap.innerHTML = officeData.cafe.customPresets
        .map(
          (p) =>
            `<button class="preset-chip" data-name="${escapeHTML(p.name)}" data-price="${Number(p.price) || 0}">🧋 ${escapeHTML(
              p.name
            )} · ${Math.round((Number(p.price) || 0) / 1000)}k</button>`
        )
        .join("");
      wrap.querySelectorAll(".preset-chip").forEach((chip) => {
        chip.addEventListener("click", () => {
          document.getElementById("cafe-drink").value = chip.dataset.name;
          document.getElementById("cafe-price").value = chip.dataset.price;
          document.getElementById("cafe-note").focus();
        });
      });
    }
  }

  async function scanCafeMenuWithAI() {
    ensureCafeData();
    if (!officeData.cafe.menuImage) return;
    const apiKey = (localStorage.getItem("glabim_gemini_key") || "").trim();
    if (!apiKey) {
      showToast("Chưa có Gemini API Key trong ⚙️ Cấu hình!");
      return;
    }
    const label = document.getElementById("cafe-menu-label");
    label.textContent = "🤖 AI đang đọc danh sách món & giá từ ảnh Menu...";
    try {
      const [, b64] = officeData.cafe.menuImage.split(",");
      let modelNames = ["gemini-flash-latest", "gemini-2.5-flash-lite", "gemini-3-flash-preview"];
      try {
        const lr = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
        if (lr.ok) {
          const lj = await lr.json();
          const avail = (lj.models || [])
            .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
            .map((m) => (m.name || "").replace(/^models\//, ""))
            .filter((n) => n && !n.includes("embedding") && !n.includes("imagen") && !n.includes("veo"));
          const fl = avail.filter((n) => n.includes("flash") && !n.includes("tts") && !n.includes("audio")).sort().reverse();
          if (fl.length) modelNames = [...new Set([...fl.slice(0, 4), ...avail.slice(0, 2)])];
        }
      } catch (_) {}

      const payload = {
        contents: [
          {
            role: "user",
            parts: [
              {
                text: 'Hãy đọc tối đa 15 món nước tiêu biểu và giá tiền (VNĐ, số nguyên, VD: 29k -> 29000, 35 -> 35000) từ ảnh Menu quán này. Chỉ trả về đúng 1 mảng JSON hợp lệ không markdown dạng: [{"name":"Tên món","price":35000}]'
              },
              { inlineData: { mimeType: "image/jpeg", data: b64 } }
            ]
          }
        ]
      };

      let data = null;
      let lastErr = "";
      for (const mName of modelNames) {
        try {
          const resp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${mName}:generateContent?key=${encodeURIComponent(apiKey)}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload)
            }
          );
          const json = await resp.json();
          if (resp.ok && json && json.candidates && json.candidates[0]) {
            data = json;
            break;
          }
          lastErr = (json && json.error && json.error.message) || `HTTP ${resp.status}`;
        } catch (e) {
          lastErr = e.message || "Network error";
        }
      }
      if (!data) throw new Error(lastErr || "AI không phản hồi");

      const txt =
        data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0]
          ? data.candidates[0].content.parts[0].text
          : "";
      const match = txt.match(/\[[\s\S]*\]/);
      if (!match) throw new Error("Không thấy danh sách giá món rõ trong ảnh");
      const items = JSON.parse(match[0])
        .map((x) => {
          let pr = Number(String(x.price || "").replace(/[^\d]/g, "")) || 0;
          if (pr > 0 && pr < 500) pr = pr * 1000; // Tự đổi 35 -> 35000đ
          return { name: String(x.name || "").trim(), price: pr };
        })
        .filter((x) => x.name && x.price >= 5000);
      if (!items.length) throw new Error("Không đọc được giá món");
      officeData.cafe.customPresets = items.slice(0, 15);
      saveData(false);
      renderCafeMenuUI();
      showToast(`✅ AI đã đọc xong ${items.length} món từ ảnh Menu!`);
    } catch (err) {
      label.textContent = "⚠️ Lỗi AI đọc Menu: " + (err.message || "").slice(0, 80);
      showToast("Lỗi AI đọc Menu: " + (err.message || ""));
    }
  }

  function renderCafeInviteBanner() {
    ensureCafeData();
    const banner = document.getElementById("cafe-invite-banner");
    if (!banner) return;
    const inv = officeData.cafe.activeInvite;
    const dismissed = localStorage.getItem("glabim_dismissed_invite") || "";
    if (!inv || inv.id === dismissed) {
      banner.classList.remove("show");
      return;
    }
    document.getElementById("cafe-invite-title").textContent = `${inv.host} vừa mở kèo đặt nước uống!`;
    document.getElementById("cafe-invite-sub").textContent = inv.note || "Bấm vào chọn món ngay nhé!";
    banner.classList.add("show");
  }

  function renderCafeOrders() {
    const calc = computeSplitAmounts();
    document.getElementById("cafe-total-text").textContent =
      `Tổng bill: ${formatVND(calc.grandTotal)} (${calc.items.length} ly)`;

    // Cập nhật luôn trạng thái thẻ Cà phê 3D
    const cafeEntry = office3d.roomEntries["p1_cafe"];
    if (cafeEntry) {
      cafeEntry.room.status = calc.items.length ? "active" : "idle";
      cafeEntry.room.statusText = calc.items.length
        ? `Đang gom ${calc.items.length} ly · ${formatVND(calc.grandTotal)} ☕`
        : "Tiếp Tư vấn & Order cà phê T1";
      office3d.refreshRoomPill("p1_cafe");
    }

    const tbody = document.getElementById("cafe-order-tbody");
    if (!calc.items.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:16px">Chưa có ai đặt nước — bấm chọn nhanh món ở trên để mở kèo nhé! 🧋</td></tr>`;
      return;
    }

    tbody.innerHTML = calc.items
      .map(
        (o) => `
      <tr style="${o.paid ? "opacity:.65" : ""}">
        <td><b>${escapeHTML(o.person)}</b></td>
        <td>
          <div>${escapeHTML(o.drink)}</div>
          ${o.note ? `<div style="font-size:10.5px;color:var(--text-muted)">${escapeHTML(o.note)}</div>` : ""}
        </td>
        <td>${formatVND(o.price)}</td>
        <td style="font-weight:700;color:var(--accent)">${formatVND(o.finalPrice)}</td>
        <td style="text-align:center"><input type="checkbox" class="cafe-paid-cb" data-id="${escapeHTML(o.id)}" ${o.paid ? "checked" : ""} style="accent-color:#10b981;width:15px;height:15px;cursor:pointer" /></td>
        <td><button class="task-del cafe-del-btn" data-id="${escapeHTML(o.id)}" title="Xóa">&times;</button></td>
      </tr>
    `
      )
      .join("");

    tbody.querySelectorAll(".cafe-paid-cb").forEach((cb) => {
      cb.addEventListener("change", () => {
        const item = officeData.cafe.orders.find((x) => x.id === cb.dataset.id);
        if (item) {
          item.paid = cb.checked;
          saveData(false);
          renderCafeOrders();
        }
      });
    });
    tbody.querySelectorAll(".cafe-del-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        officeData.cafe.orders = officeData.cafe.orders.filter((x) => x.id !== btn.dataset.id);
        saveData(false);
        renderCafeOrders();
      });
    });
  }

  function copyCafeBillToZalo() {
    const calc = computeSplitAmounts();
    if (!calc.items.length) {
      showToast("Chưa có món nào để copy bill!");
      return;
    }
    const lines = [
      `☕ BILL NƯỚC UỐNG VĂN PHÒNG (${formatDateVN(new Date().toISOString().slice(0, 10))})`,
      ...calc.items.map(
        (o, i) =>
          `${i + 1}. ${o.person}: ${o.drink}${o.note ? " (" + o.note + ")" : ""} → ${formatVND(o.finalPrice)} ${
            o.paid ? "✅ Đã CK" : "⏳ Chưa CK"
          }`
      ),
      `----------------`,
      `Ship: ${formatVND(calc.ship)} | Giảm giá: -${formatVND(calc.discount)}`,
      `👉 TỔNG BILL: ${formatVND(calc.grandTotal)} (${calc.items.length} ly)`
    ];
    navigator.clipboard.writeText(lines.join("\n")).then(
      () => showToast("Đã copy bill chia tiền — Ctrl+V dán thẳng vào Zalo!"),
      () => showToast("Không copy tự động được, bạn thử lại nhé!")
    );
  }

  function getCurrentFloorChannel() {
    return office3d.activeFloor === "all" ? "ALL" : "F" + office3d.activeFloor;
  }

  function decodeChannelMessage(raw) {
    const s = String(raw || "");
    const m = s.match(/^\[(F[1-9]|ALL|cafe)\]\s*([\s\S]*)$/);
    if (m) return { channel: m[1], text: m[2] };
    return { channel: "cafe", text: s };
  }

  function channelLabel(ch) {
    const map = {
      F1: "Tầng 1 · Chuyên môn",
      F2: "Tầng 2 · Ban QLDA",
      F3: "Tầng 3 · Ban Lãnh đạo",
      F4: "Tầng 4 · Đối tác TVTK",
      ALL: "Toàn công ty",
      cafe: "Góc Cà phê"
    };
    return map[ch] || ch;
  }

  function renderFloorChatWidget() {
    const titleEl = document.getElementById("fc-title-text");
    const bodyEl = document.getElementById("fc-body");
    if (!titleEl || !bodyEl) return;

    const ch = getCurrentFloorChannel();
    titleEl.textContent = "Chat " + channelLabel(ch);

    ensureCafeData();
    const list = (officeData.cafe.chat || []).filter((m) => {
      const mCh = m.channel || "cafe";
      if (ch === "ALL") return true;
      if (ch === "F1") return mCh === "F1" || mCh === "cafe";
      return mCh === ch;
    });

    if (!list.length) {
      bodyEl.innerHTML = `<div style="margin:auto;text-align:center;font-size:11px;color:var(--text-muted);padding:12px">Chưa có tin nhắn ở <b>${escapeHTML(
        channelLabel(ch)
      )}</b>.<br/>Nhắn 1 câu để trao đổi nhanh ngay! 💬</div>`;
      return;
    }

    bodyEl.innerHTML = list
      .slice(-30)
      .map((m) => {
        const tm = m.time ? formatDateTimeVN(m.time).split(" ")[1] || "" : "";
        return `
          <div class="fc-msg">
            <div class="fc-msg-meta"><b>${escapeHTML(m.sender)}</b><span>${escapeHTML(tm)}</span></div>
            <div>${escapeHTML(m.text)}</div>
          </div>
        `;
      })
      .join("");
    bodyEl.scrollTop = bodyEl.scrollHeight;
  }

  function renderCafeChat() {
    ensureCafeData();
    const box = document.getElementById("cafe-chat-list");
    const cafeList = officeData.cafe.chat.filter((m) => !m.channel || m.channel === "cafe" || m.channel === "F1");
    if (!cafeList.length) {
      box.innerHTML = `<div style="text-align:center;color:var(--text-muted);font-size:12px;margin:auto">Góc Cà phê đang yên ắng — nhắn 1 câu rủ chị em uống nước nào! ☕</div>`;
      return;
    }
    box.innerHTML = cafeList
      .map(
        (m) => `
      <div class="chat-msg">
        <div class="chat-msg-head"><b>${escapeHTML(m.sender)}</b><span>${escapeHTML(formatDateTimeVN(m.time))}</span></div>
        <div>${escapeHTML(m.text)}</div>
      </div>
    `
      )
      .join("");
    box.scrollTop = box.scrollHeight;
  }

  function openZaloModal() {
    zaloPastedImageBase64 = null;
    document.getElementById("z-img-wrap").classList.remove("show");
    document.getElementById("z-input").value = "";
    document.getElementById("z-assigner").value = "";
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
      { id: "p3_giamdoc", keys: ["giám đốc", "sếp", "hoannq", "anh hoàn", "hoàn"] },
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

    // Tự nhận diện người giao việc nếu thấy tên Hoannq / Giám đốc / Chủ tịch / Anh Thành
    const assignerEl = document.getElementById("z-assigner");
    if (assignerEl && !assignerEl.value) {
      if (low.includes("hoannq") || low.includes("anh hoàn")) assignerEl.value = "Giám đốc · Anh Hoàn (Hoannq)";
      else if (low.includes("chủ tịch")) assignerEl.value = "Chủ tịch";
      else if (low.includes("anh lâm")) assignerEl.value = "PGĐ · Anh Lâm";
      else if (low.includes("anh trường") && !low.includes("@phan trường")) assignerEl.value = "PGĐ · Anh Trường";
      else if (low.includes("anh thành")) assignerEl.value = "GĐ Ban · Anh Thành";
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
        "Hãy đọc các tin nhắn mới nhất ở phần cuối ảnh chụp cửa sổ Zalo này (chú ý tên người gửi ở trên khung chat = người giao việc, tên người được tag @ = người nhận việc, và cả tên file đính kèm/ngữ cảnh liên quan). " +
        "Biết nhân sự công ty: Hoannq = Giám đốc Anh Hoàn, Phan Trường = PGĐ Anh Trường, Anh Lâm = PGĐ Anh Lâm, Thiên = Quản lý Thiết kế, Chị Diệu = Pháp chế, Chị Mai = QS, Chị Phượng = Kế toán, Nga = Thủ quỹ, Lý = Kế toán, Nhi = HR, Anh Thành = GĐ Ban QLDA, Chị Nương = Ban QLDA. " +
        'Trả về đúng 1 JSON hợp lệ không markdown dạng: {"assigner":"tên/chức vụ người giao việc (VD: Giám đốc · Anh Hoàn)","assignee":"tên người nhận việc được tag @ hoặc nhắc tới","title":"tóm tắt việc cần làm rõ nghĩa ngắn gọn tiếng Việt","project":"70TS hoặc CCTM hoặc CHUNG","due":"YYYY-MM-DD nếu thấy ngày hoặc rỗng","urgent":true/false,"rawText":"nội dung tin nhắn đọc được"}';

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

      // Tự động hỏi Google danh sách model Flash mới nhất đang mở cho API Key này (tránh lỗi đổi tên model)
      let modelNames = ["gemini-flash-latest", "gemini-2.5-flash-lite", "gemini-3-flash-preview"];
      try {
        const listResp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
        );
        if (listResp.ok) {
          const listJson = await listResp.json();
          const avail = (listJson.models || [])
            .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
            .map((m) => (m.name || "").replace(/^models\//, ""))
            .filter((n) => n && !n.includes("embedding") && !n.includes("imagen") && !n.includes("veo"));
          const flashes = avail.filter((n) => n.includes("flash") && !n.includes("tts") && !n.includes("audio"));
          if (flashes.length) {
            // Ưu tiên bản mới nhất (số phiên bản cao hơn lên trước)
            flashes.sort().reverse();
            modelNames = [...new Set([...flashes.slice(0, 4), ...avail.slice(0, 2)])];
          } else if (avail.length) {
            modelNames = avail.slice(0, 4);
          }
        }
      } catch (_) {}

      const endpoints = modelNames.map(
        (m) => `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${encodeURIComponent(apiKey)}`
      );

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

      const assigneeTxt = parsed.assignee || parsed.person || "";
      const combined = `${assigneeTxt} ${parsed.title || ""} ${parsed.rawText || ""}`;
      document.getElementById("z-input").value = parsed.rawText || parsed.title || "";
      parseZaloTextToForm(combined);
      if (parsed.assigner) {
        let asg = parsed.assigner;
        if (/hoannq/i.test(asg) && !/hoàn/i.test(asg)) asg = "Giám đốc · Anh Hoàn (Hoannq)";
        document.getElementById("z-assigner").value = asg;
      }
      if (parsed.title) document.getElementById("z-title").value = parsed.title;
      if (parsed.due && /^\d{4}-\d{2}-\d{2}$/.test(parsed.due)) document.getElementById("z-due").value = parsed.due;
      if (parsed.urgent) document.getElementById("z-prio").value = "high";
      statusEl.textContent = "✅ AI đã nhận diện Người giao & Phòng nhận việc!";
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
              ${task.assigner ? `<div style="font-size:10.5px;color:var(--accent)">📌 ${escapeHTML(task.assigner)}</div>` : `<div style="font-size:10.5px;color:var(--text-muted)">${escapeHTML(task.party || "")}</div>`}
            </td>
            <td style="white-space:nowrap">
              <div>${escapeHTML(formatDateVN(task.due))}</div>
              ${task.done && task.completedAt ? `<div style="font-size:10px;color:#059669">✅ ${escapeHTML(formatDateTimeVN(task.completedAt))}</div>` : ""}
            </td>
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

  function renderHistoryTable() {
    const q = (document.getElementById("hist-search").value || "").trim().toLowerCase();
    const list = (officeData.history || []).filter((h) => {
      if (!q) return true;
      return `${h.title} ${h.roomName} ${h.floorName} ${h.project} ${h.assigner} ${h.assignee}`.toLowerCase().includes(q);
    });
    document.getElementById("summary-stats").textContent = `Tổng ${list.length} bản ghi nhật ký truy vết (lưu tự động mọi mốc giao việc & hoàn thành)`;
    const tbody = document.getElementById("history-tbody");
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:18px">Chưa có bản ghi lịch sử nào. Mọi thao tác thêm, sửa, hoàn thành hoặc xóa đầu việc sẽ tự động ghi lại tại đây.</td></tr>`;
      return;
    }
    const actMap = {
      add: { cls: "act-add", label: "+ Giao mới" },
      done: { cls: "act-done", label: "✅ Hoàn thành" },
      reopen: { cls: "act-reopen", label: "↺ Mở lại" },
      edit: { cls: "act-edit", label: "✏️ Chỉnh sửa" },
      del: { cls: "act-del", label: "🗑 Đã xóa" }
    };
    tbody.innerHTML = list
      .map((h) => {
        const a = actMap[h.action] || { cls: "act-edit", label: h.action };
        return `
          <tr>
            <td style="white-space:nowrap;font-size:11px;color:var(--text-muted)">${escapeHTML(formatDateTimeVN(h.time))}</td>
            <td><span class="act-badge ${a.cls}">${a.label}</span></td>
            <td><div style="font-size:10.5px;color:var(--text-muted)">${escapeHTML(h.floorName)}</div><b>${escapeHTML(h.roomName)}</b></td>
            <td>${escapeHTML(h.project || "Chung")}</td>
            <td style="font-weight:600">${escapeHTML(h.title)}</td>
            <td>
              ${h.assigner ? `<div style="font-size:11px;color:var(--accent)">📌 Giao: ${escapeHTML(h.assigner)}</div>` : ""}
              <div style="font-size:11px">👤 Nhận: ${escapeHTML(h.assignee || "—")}</div>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  function exportHistoryXLS() {
    const list = officeData.history || [];
    const actLabels = { add: "Giao mới", done: "Hoàn thành", reopen: "Mở lại", edit: "Chỉnh sửa", del: "Đã xóa" };
    const rowsHtml = list
      .map(
        (h, i) => `
      <tr style="background:${i % 2 === 1 ? "#F8FAFC" : "#FFFFFF"}">
        <td style="text-align:center">${i + 1}</td>
        <td style="text-align:center;mso-number-format:'\\@'">${escapeHTML(formatDateTimeVN(h.time))}</td>
        <td style="text-align:center;font-weight:bold">${escapeHTML(actLabels[h.action] || h.action)}</td>
        <td>${escapeHTML(h.floorName)} · ${escapeHTML(h.roomName)}</td>
        <td style="text-align:center">${escapeHTML(h.project || "Chung")}</td>
        <td style="font-weight:bold">${escapeHTML(h.title)}</td>
        <td>${escapeHTML(h.assigner || "—")}</td>
        <td>${escapeHTML(h.assignee || "—")}</td>
      </tr>`
      )
      .join("");
    const html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="UTF-8" /><style>
        body{font-family:"Segoe UI",Arial,sans-serif;font-size:11pt}
        table{border-collapse:collapse;width:100%}
        th,td{border:.5pt solid #CBD5E1;padding:6px 8px;vertical-align:middle;white-space:normal}
        .hdr th{background:#1E293B;color:#FFF;font-weight:bold;text-align:center;height:26pt}
      </style></head><body><table>
        <colgroup><col width="45"/><col width="140"/><col width="105"/><col width="190"/><col width="120"/><col width="320"/><col width="160"/><col width="130"/></colgroup>
        <tr><td colspan="8" style="border:none;text-align:center;font-size:14pt;font-weight:bold;padding:10px">NHẬT KÝ TRUY VẾT LỊCH SỬ GIAO VIỆC &amp; HOÀN THÀNH</td></tr>
        <tr class="hdr"><th>STT</th><th>Thời gian</th><th>Hành động</th><th>Tầng / Phòng</th><th>Dự án</th><th>Nội dung đầu việc</th><th>Người giao</th><th>Người nhận</th></tr>
        ${rowsHtml}
      </table></body></html>`;
    const blob = new Blob(["\uFEFF" + html], { type: "application/vnd.ms-excel;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `LichSu_TruyVet_QLTK_${new Date().toISOString().slice(0, 10)}.xls`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Đã xuất file Excel Lịch sử truy vết!");
  }

  function renderUserMapUI() {
    const box = document.getElementById("admin-usermap-box");
    const isAdmin = !window.CloudSync || !window.CloudSync.user || window.CloudSync.getProfile().role === "admin";
    if (box) box.style.display = isAdmin ? "block" : "none";
    if (!isAdmin) return;

    const sel = document.getElementById("um-room");
    const opts = [];
    officeData.floors.forEach((f) => {
      f.rooms.forEach((r) => {
        if (r.staff && r.staff.length) {
          r.staff.forEach((s) => {
            opts.push(`<option value="${escapeHTML(r.id)}" data-name="${escapeHTML(s.name)}" data-floor="${f.id}">${escapeHTML(s.name)} (${escapeHTML(f.shortName)})</option>`);
          });
        }
      });
    });
    sel.innerHTML = opts.join("");

    const listEl = document.getElementById("um-list");
    const um = officeData.userMap || {};
    const keys = Object.keys(um);
    if (!keys.length) {
      listEl.innerHTML = `<div style="font-size:11px;color:var(--text-muted)">Chưa gán email ngoài — nhập email bất kỳ ở trên để gán vào đúng nhân vật.</div>`;
      return;
    }
    const roleLabel = { admin: "Admin", leader: "Lãnh đạo", staff: "Nhân sự" };
    listEl.innerHTML = keys
      .map(
        (em) => `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11px;padding:4px 7px;border-radius:7px;background:var(--surface-solid);border:1px solid var(--border)">
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><b>${escapeHTML(em)}</b> → ${escapeHTML(um[em].displayName)} <span style="color:var(--accent)">(${roleLabel[um[em].role] || um[em].role})</span></span>
        <button class="task-del um-del" data-em="${escapeHTML(em)}" title="Gỡ gán">&times;</button>
      </div>
    `
      )
      .join("");

    listEl.querySelectorAll(".um-del").forEach((b) => {
      b.addEventListener("click", () => {
        delete officeData.userMap[b.dataset.em];
        if (window.CloudSync) window.CloudSync.setUserMap(officeData.userMap);
        saveData(false);
        renderUserMapUI();
      });
    });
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
