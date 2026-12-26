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
    },
    onClickMonitor: (staffName, roomId, floorId) => {
      // Bấm trực tiếp vào máy tính 3D của nhân sự -> mở khung Chat kiểu Zalo & tự tag @Tên nếu là đồng nghiệp!
      const fcWidget = document.getElementById("floor-chat-widget");
      const fcToggle = document.getElementById("fc-toggle");
      const fcInput = document.getElementById("fc-input");
      if (!fcWidget || !fcInput) return;

      if (floorId && office3d.activeFloor !== floorId && office3d.activeFloor !== "all") {
        office3d.setFloor(floorId, false);
        syncFloorButtons(floorId);
        renderFloorChatWidget();
      }
      fcWidget.classList.remove("collapsed");
      if (fcToggle) fcToggle.textContent = "—";

      const me = getMyChatName().toLowerCase();
      if (staffName && staffName.toLowerCase() !== me) {
        const tag = `@${staffName} `;
        if (!fcInput.value.startsWith(tag)) {
          fcInput.value = tag + fcInput.value;
        }
        showToast(`💻 Đang nhắn tới ${staffName} từ máy tính 3D!`);
      } else {
        showToast("💻 Đã mở khung Chat từ máy tính 3D của bạn!");
      }
      fcInput.focus();
      fcInput.setSelectionRange(fcInput.value.length, fcInput.value.length);
    }
  });

  // Khởi tạo cổng đăng nhập & đồng bộ Cloud trước để không bao giờ bị kẹt màn hình đăng nhập
  initCloudSync();

  office3d.setTheme(isDark);
  try {
    office3d.build(officeData);
  } catch (e) {
    console.error("3D build error:", e);
  }

  // Khởi tạo giao diện
  try {
    renderBrand();
    renderProjectFilter();
    renderTopKPIs();
    renderFloorSwitcher();
    renderFloorChatWidget();
    bindEvents();
  } catch (e) {
    console.error("UI init error:", e);
  }

  function initCloudSync() {
    if (!window.CloudSync) return;

    // Xử lý form đăng nhập, nút 👁️ Hiện mật khẩu & Quên mật khẩu
    const authForm = document.getElementById("auth-form");
    const authErr = document.getElementById("auth-err");
    const authBtn = document.getElementById("btn-auth-submit");
    const authPass = document.getElementById("auth-pass");
    const btnTogglePass = document.getElementById("btn-toggle-pass");
    const btnResetPass = document.getElementById("btn-auth-reset");

    if (btnTogglePass && authPass) {
      btnTogglePass.addEventListener("click", () => {
        const isHidden = authPass.type === "password";
        authPass.type = isHidden ? "text" : "password";
        btnTogglePass.textContent = isHidden ? "🙈" : "👁️";
      });
    }

    if (btnResetPass) {
      btnResetPass.addEventListener("click", async () => {
        const email = (document.getElementById("auth-email").value || "").trim();
        authErr.style.background = "#fee2e2";
        authErr.style.color = "#b91c1c";
        if (!email || !email.includes("@")) {
          authErr.textContent = "Hãy nhập Email công ty của bạn vào ô phía trên trước rồi bấm Quên mật khẩu!";
          authErr.classList.add("show");
          document.getElementById("auth-email").focus();
          return;
        }
        try {
          await window.CloudSync.resetPassword(email);
          authErr.style.background = "#dcfce7";
          authErr.style.color = "#15803d";
          authErr.textContent = `✅ Đã gửi link đặt lại mật khẩu tới ${email}! (Kiểm tra hộp thư đến hoặc thư rác Spam).`;
          authErr.classList.add("show");
        } catch (err) {
          authErr.textContent = "Không gửi được email đặt lại mật khẩu: " + ((err && err.message) || "Kiểm tra lại email hoặc báo Admin QLTK cấp lại.");
          authErr.classList.add("show");
        }
      });
    }

    if (authForm) {
      authForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        authErr.style.background = "#fee2e2";
        authErr.style.color = "#b91c1c";
        authErr.classList.remove("show");
        const email = (document.getElementById("auth-email").value || "").trim();
        const pass = authPass ? authPass.value : "";
        if (!email || !pass) {
          authErr.textContent = "Vui lòng nhập đầy đủ Email và Mật khẩu!";
          authErr.classList.add("show");
          return;
        }
        authBtn.disabled = true;
        authBtn.textContent = "Đang đăng nhập...";
        try {
          await window.CloudSync.signIn(email, pass);
        } catch (err) {
          const detail = (err && err.message) ? ` (${err.message})` : "";
          authErr.textContent = "Không đăng nhập được: Sai email/mật khẩu hoặc lỗi kết nối" + detail;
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
        if (officeData.life && officeData.life.profiles) {
          office3d.applyLifePersonalization(officeData.life.profiles);
        }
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
        triggerChatVisualAndAction(c.sender, parsed.text);
        if (!/^\[REACT:/.test(parsed.text || "")) {
          const preview = String(parsed.text || "").replace(/^\[REP:[^\]]*\]\s*/, "").replace(/\[IMG:[^\]]*\]/, "🖼️ [Hình ảnh]");
          showToast(`💬 [${channelLabel(parsed.channel)}] ${c.sender}: ${preview.slice(0, 44)}`);
        }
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
      if (currentRoomRef.floorId === 1 && (!curProf || curProf.roomId !== room.id)) {
        office3d.sendPersonToSpot(getMyChatName(), room.id, `Giao việc: ${title.slice(0, 36)}`);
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

    // Hộp thoại Chat nhóm chuẩn Zalo PC theo tầng (góc dưới trái)
    const fcWidget = document.getElementById("floor-chat-widget");
    const fcToggle = document.getElementById("fc-toggle");
    const fcExpand = document.getElementById("fc-expand");
    const fcInput = document.getElementById("fc-input");
    const fcMentionPop = document.getElementById("fc-mention-pop");
    const fcEmojiPop = document.getElementById("fc-emoji-pop");
    const fcImgFile = document.getElementById("fc-img-file");

    if (window.innerWidth <= 768) {
      fcWidget.classList.add("collapsed");
      fcToggle.textContent = "💬";
    }
    document.getElementById("fc-head").addEventListener("click", () => {
      const col = fcWidget.classList.toggle("collapsed");
      fcToggle.textContent = col ? "💬" : "—";
    });
    if (fcExpand) {
      fcExpand.addEventListener("click", (e) => {
        e.stopPropagation();
        fcWidget.classList.remove("collapsed");
        fcToggle.textContent = "—";
        const isExp = fcWidget.classList.toggle("expanded");
        fcExpand.textContent = isExp ? "🗗" : "⛶";
      });
    }

    document.getElementById("fc-reply-cancel").addEventListener("click", () => {
      fcReplyCtx = null;
      document.getElementById("fc-reply-bar").style.display = "none";
    });

    // Bảng Emoji nhanh
    const FC_EMOJIS = ["👍", "❤️", "✅", "😂", "👌", "🙏", "🔥", "📌", "📁", "☕", "🎉", "👏", "😅", "🤝", "⚡", "👀"];
    if (fcEmojiPop) {
      fcEmojiPop.innerHTML = FC_EMOJIS.map((em) => `<button type="button" class="fc-emoji-btn" data-em="${em}">${em}</button>`).join("");
      fcEmojiPop.querySelectorAll(".fc-emoji-btn").forEach((b) => {
        b.addEventListener("click", () => {
          fcInput.value += b.dataset.em;
          fcEmojiPop.style.display = "none";
          fcInput.focus();
        });
      });
    }
    document.getElementById("fc-btn-emoji").addEventListener("click", () => {
      fcMentionPop.style.display = "none";
      fcEmojiPop.style.display = fcEmojiPop.style.display === "none" ? "flex" : "none";
    });

    // Tag @đồng nghiệp
    const openMentionPopup = (filterStr) => {
      const q = (filterStr || "").toLowerCase();
      const names = getAllStaffNames().filter((n) => !q || n.toLowerCase().includes(q));
      if (!names.length) {
        fcMentionPop.style.display = "none";
        return;
      }
      fcEmojiPop.style.display = "none";
      fcMentionPop.innerHTML = names
        .slice(0, 8)
        .map((n) => {
          const col = getStaffAvatarColor(n);
          return `<button type="button" class="fc-mention-item" data-name="${escapeHTML(n)}"><span class="fc-avatar" style="width:20px;height:20px;font-size:9px;background:${col}">${escapeHTML(getAvatarInitials(n))}</span>@${escapeHTML(n)}</button>`;
        })
        .join("");
      fcMentionPop.style.display = "flex";
      fcMentionPop.querySelectorAll(".fc-mention-item").forEach((b) => {
        b.addEventListener("click", () => {
          const val = fcInput.value;
          const atIdx = val.lastIndexOf("@");
          fcInput.value = (atIdx >= 0 ? val.slice(0, atIdx) : val) + `@${b.dataset.name} `;
          fcMentionPop.style.display = "none";
          fcInput.focus();
        });
      });
    };

    document.getElementById("fc-btn-mention").addEventListener("click", () => {
      if (fcMentionPop.style.display !== "none") {
        fcMentionPop.style.display = "none";
        return;
      }
      if (!fcInput.value.endsWith("@")) fcInput.value += (fcInput.value && !fcInput.value.endsWith(" ") ? " @" : "@");
      openMentionPopup("");
      fcInput.focus();
    });

    fcInput.addEventListener("input", () => {
      const m = fcInput.value.match(/@([^\s@]*)$/);
      if (m) openMentionPopup(m[1]);
      else fcMentionPop.style.display = "none";
    });

    // Gửi ảnh qua nút 🖼️ hoặc Ctrl+V trực tiếp trong ô chat
    const sendCompressedChatImage = (file) => {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxW = 520;
          const scale = img.width > maxW ? maxW / img.width : 1;
          const c = document.createElement("canvas");
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          const dataUrl = c.toDataURL("image/jpeg", 0.72);
          sendFloorChatPayload(`[IMG:${dataUrl}]`);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    };

    document.getElementById("fc-btn-img").addEventListener("click", () => fcImgFile.click());
    fcImgFile.addEventListener("change", (e) => {
      if (e.target.files && e.target.files[0]) sendCompressedChatImage(e.target.files[0]);
      fcImgFile.value = "";
    });
    fcInput.addEventListener("paste", (e) => {
      const items = (e.clipboardData && e.clipboardData.items) || [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.startsWith("image/")) {
          e.preventDefault();
          const f = items[i].getAsFile();
          if (f) sendCompressedChatImage(f);
          break;
        }
      }
    });

    const sendFloorChat = async () => {
      const text = fcInput.value.trim();
      if (!text) return;
      fcInput.value = "";
      fcMentionPop.style.display = "none";
      fcEmojiPop.style.display = "none";
      let payload = text;
      if (fcReplyCtx) {
        const safeWho = fcReplyCtx.sender.replace(/[\|\]]/g, "");
        const safeSnip = fcReplyCtx.snippet.replace(/[\|\]]/g, "").slice(0, 80);
        payload = `[REP:${safeWho}|${safeSnip}] ${text}`;
        fcReplyCtx = null;
        document.getElementById("fc-reply-bar").style.display = "none";
      }
      await sendFloorChatPayload(payload);
    };
    document.getElementById("fc-send").addEventListener("click", sendFloorChat);
    fcInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendFloorChat();
      }
      if (e.key === "Escape") {
        fcMentionPop.style.display = "none";
        fcEmojiPop.style.display = "none";
      }
    });

    // Modal Góc Cà phê · Order nước, Chia tiền & Chat vui
    const cafeModal = document.getElementById("cafe-modal");
    document.getElementById("btn-cafe").addEventListener("click", () => openCafeModal("order"));
    document.getElementById("btn-close-cafe").addEventListener("click", () => cafeModal.classList.remove("open"));
    cafeModal.addEventListener("click", (e) => {
      if (e.target === cafeModal) cafeModal.classList.remove("open");
    });

    const tabOrder = document.getElementById("tab-cafe-order");
    const tabWheel = document.getElementById("tab-cafe-wheel");
    const tabGB = document.getElementById("tab-cafe-groupbuy");
    const tabChat = document.getElementById("tab-cafe-chat");
    const paneOrder = document.getElementById("pane-cafe-order");
    const paneWheel = document.getElementById("pane-cafe-wheel");
    const paneGB = document.getElementById("pane-cafe-groupbuy");
    const paneChat = document.getElementById("pane-cafe-chat");
    const switchCafeTab = (which) => {
      [
        [tabOrder, paneOrder, "order"],
        [tabWheel, paneWheel, "wheel"],
        [tabGB, paneGB, "groupbuy"],
        [tabChat, paneChat, "chat"]
      ].forEach(([t, p, key]) => {
        if (t) t.classList.toggle("on", key === which);
        if (p) p.style.display = key === which ? "flex" : "none";
      });
      if (which === "chat") renderCafeChat();
      if (which === "wheel") drawLuckyWheel();
      if (which === "groupbuy") renderGroupBuyList();
    };
    tabOrder.addEventListener("click", () => switchCafeTab("order"));
    if (tabWheel) tabWheel.addEventListener("click", () => switchCafeTab("wheel"));
    if (tabGB) tabGB.addEventListener("click", () => switchCafeTab("groupbuy"));
    tabChat.addEventListener("click", () => switchCafeTab("chat"));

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
      if (entry.floorId === 1) {
        office3d.sendPersonToSpot(getMyChatName(), room.id, `Giao việc: ${title.slice(0, 36)}`);
      }

      autoUpdateRoomStatusText(room);
      office3d.refreshRoomPill(room.id);
      saveData(true);
      closeZalo();
      office3d.setFloor(entry.floorId, false);
      syncFloorButtons(entry.floorId);
      office3d.selectRoom(room.id);
      showToast(`Đã thêm việc vào phòng ${room.shortName || room.name}!`);
    });

    // Modal Nhận & Tự động Sắp xếp Thư mục Hồ sơ
    initDocSortFeature();

    // Tính năng Đời sống Văn phòng 3D (VietQR, Vòng quay, Mua chung, Trang trí 3D, Bắn tim, Họp, Nhắc uống nước, AI Soạn VB)
    initOfficeLifeFeature();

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
      const gdApiEl = document.getElementById("cfg-gdrive-api");
      const gdMasterEl = document.getElementById("cfg-gdrive-master");
      if (gdApiEl) gdApiEl.value = localStorage.getItem("glabim_gdrive_api_url") || "";
      if (gdMasterEl) gdMasterEl.value = localStorage.getItem("glabim_gdrive_master_dst") || "";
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
      const gdApi = (document.getElementById("cfg-gdrive-api") && document.getElementById("cfg-gdrive-api").value.trim()) || "";
      const gdMaster = (document.getElementById("cfg-gdrive-master") && document.getElementById("cfg-gdrive-master").value.trim()) || "";
      if (gdApi) localStorage.setItem("glabim_gdrive_api_url", gdApi);
      else localStorage.removeItem("glabim_gdrive_api_url");
      if (gdMaster) localStorage.setItem("glabim_gdrive_master_dst", gdMaster);
      else localStorage.removeItem("glabim_gdrive_master_dst");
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
        <td style="font-weight:700;color:var(--accent);white-space:nowrap">
          ${formatVND(o.finalPrice)}
          <button class="preset-chip cafe-qr-btn" data-person="${escapeHTML(o.person)}" data-drink="${escapeHTML(o.drink)}" data-amount="${o.finalPrice}" style="padding:2px 6px;font-size:10px;margin-left:4px" title="Hiện mã VietQR chuyển khoản đúng số tiền">📱 QR</button>
        </td>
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
    tbody.querySelectorAll(".cafe-qr-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        showVietQRForOrder(btn.dataset.person, btn.dataset.drink, Number(btn.dataset.amount) || 0);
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

  let fcReplyCtx = null;

  function getMyChatName() {
    if (window.CloudSync && window.CloudSync.user) {
      return window.CloudSync.getProfile().displayName.replace(" (Admin)", "").trim();
    }
    return "Thiên";
  }

  function getStaffAvatarColor(name) {
    const low = String(name || "").toLowerCase();
    for (const f of officeData.floors || []) {
      for (const r of f.rooms || []) {
        for (const s of r.staff || []) {
          if (s.name && (s.name.toLowerCase() === low || low.includes(s.name.toLowerCase()))) {
            return s.color || "#2563eb";
          }
        }
      }
    }
    const palette = ["#2563eb", "#059669", "#d97706", "#7c3aed", "#0891b2", "#e11d48", "#4f46e5"];
    let h = 0;
    for (let i = 0; i < low.length; i++) h = (h * 31 + low.charCodeAt(i)) % palette.length;
    return palette[Math.abs(h) % palette.length];
  }

  function getAvatarInitials(name) {
    const parts = String(name || "U").trim().split(/\s+/);
    return (parts[parts.length - 1] || "U").charAt(0).toUpperCase();
  }

  function findRoomIdByStaffName(name) {
    const low = String(name || "").toLowerCase();
    for (const f of officeData.floors || []) {
      for (const r of f.rooms || []) {
        for (const s of r.staff || []) {
          if (s.name && (s.name.toLowerCase() === low || low.includes(s.name.toLowerCase()))) {
            return r.id;
          }
        }
      }
    }
    return null;
  }

  function triggerChatVisualAndAction(sender, rawText) {
    if (!rawText || /^\[REACT:/.test(rawText)) return;
    const clean = String(rawText)
      .replace(/^\[REP:[^\]]*\]\s*/, "")
      .replace(/\[IMG:[^\]]*\]/, "🖼️ [Hình ảnh]")
      .trim();
    if (!clean) return;

    const norm = stripVN(clean);
    const padded = " " + norm.replace(/[^a-z0-9]+/g, " ") + " ";
    // Động từ hoạt động kích hoạt đứng dậy đi:
    const actionVerbs = [
      "qua", "sang", "lay", "dua", "gui", "mang", "gap", "hop", "xem",
      "kiem tra", "di", "chay", "ky", "trinh", "nop", "ban giao",
      "uong", "cafe", "ca phe", "tra sua", "xuong", "len", "den", "mo keo"
    ];
    const hasActionVerb = actionVerbs.some((v) =>
      v.includes(" ") ? norm.includes(v) : padded.includes(" " + v + " ")
    );

    if (!hasActionVerb) {
      // Không có động từ hoạt động -> ngồi yên tại bàn, chỉ hiện bong bóng chat trên đầu người nhắn!
      office3d.triggerStaffSpeech(sender, clean, { shouldWalk: false });
      return;
    }

    // Xác định ai sẽ đi và đi tới phòng nào
    const staffNames = getAllStaffNames();
    const senderLow = stripVN(sender);
    let mentionedStaff = null;
    for (const n of staffNames) {
      const nl = stripVN(n);
      const shortN = nl.split(" ").pop();
      if (nl === senderLow) continue;
      if (norm.includes(nl) || (shortN.length >= 2 && padded.includes(" " + shortN + " "))) {
        mentionedStaff = n;
        break;
      }
    }

    let walkerName = sender;
    let targetRoomId = null;

    if (norm.includes("cafe") || norm.includes("ca phe") || norm.includes("tra sua") || norm.includes("uong") || norm.includes("mo keo")) {
      targetRoomId = "p1_cafe";
    } else if (norm.includes("hop")) {
      targetRoomId = "p1_hop";
    } else if (mentionedStaff) {
      // Nếu người gửi gọi người khác "qua chị / qua anh / qua em / sang đây" -> người ĐƯỢC GỌI đứng dậy đi sang phòng người gửi!
      if (/(qua|sang|den|lai)\s+(chi|anh|em|phong|ban|day)/.test(norm)) {
        walkerName = mentionedStaff;
        targetRoomId = findRoomIdByStaffName(sender) || "p1_qltk";
      } else {
        // Ngược lại (VD: "em qua chị Diệu gửi hồ sơ") -> người gửi đứng dậy đi sang phòng người được nhắc!
        walkerName = sender;
        targetRoomId = findRoomIdByStaffName(mentionedStaff) || "p1_cafe";
      }
    } else {
      targetRoomId = "p1_cafe";
    }

    office3d.triggerStaffSpeech(sender, clean, {
      shouldWalk: true,
      walkerName,
      targetRoomId,
      walkBubble: walkerName === sender ? clean : `${walkerName} đang qua ${sender}!`
    });
  }

  async function sendFloorChatPayload(rawText) {
    const ch = getCurrentFloorChannel();
    const sender = getMyChatName();
    const encoded = `[${ch}] ${rawText}`;
    if (window.CloudSync && window.CloudSync.isReady && window.CloudSync.user) {
      const ok = await window.CloudSync.sendChatMessage(sender, encoded);
      if (ok) return;
    }
    ensureCafeData();
    officeData.cafe.chat.push({
      id: "c_" + Date.now(),
      channel: ch,
      sender,
      text: rawText,
      time: new Date().toISOString()
    });
    saveData(false);
    renderFloorChatWidget();
    triggerChatVisualAndAction(sender, rawText);
  }

  function parseZaloBubbleContent(rawText) {
    let txt = String(rawText || "");
    let reply = null;
    let imgSrc = "";
    const repM = txt.match(/^\[REP:([^|\]]+)\|([^\]]*)\]\s*/);
    if (repM) {
      reply = { who: repM[1], snippet: repM[2] };
      txt = txt.slice(repM[0].length);
    }
    const imgM = txt.match(/\[IMG:(data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+)\]/);
    if (imgM) {
      imgSrc = imgM[1];
      txt = txt.replace(imgM[0], "").trim();
    }
    return { reply, imgSrc, text: txt };
  }

  function formatChatTextHTML(txt) {
    const safe = escapeHTML(txt);
    // Tô đậm xanh các tag @Tên giống Zalo
    return safe.replace(/(@[\p{L}\d_]+(?:\s+[\p{L}\d_]+)?)/gu, '<span class="fc-mention-tag">$1</span>').replace(/\n/g, "<br/>");
  }

  function renderFloorChatWidget() {
    const titleEl = document.getElementById("fc-title-text");
    const bodyEl = document.getElementById("fc-body");
    if (!titleEl || !bodyEl) return;

    const ch = getCurrentFloorChannel();
    titleEl.textContent = "Chat " + channelLabel(ch);

    ensureCafeData();
    const rawList = (officeData.cafe.chat || []).filter((m) => {
      const mCh = m.channel || "cafe";
      if (ch === "ALL") return true;
      if (ch === "F1") return mCh === "F1" || mCh === "cafe";
      return mCh === ch;
    });

    // Gom các tin nhắn cảm xúc [REACT:msgId|emoji] riêng, không hiện thành bong bóng
    const reactionsByMsg = {};
    const messages = [];
    rawList.forEach((m) => {
      const rM = String(m.text || "").match(/^\[REACT:([^|\]]+)\|([^\]]+)\]$/);
      if (rM) {
        const targetId = rM[1];
        const em = rM[2];
        if (!reactionsByMsg[targetId]) reactionsByMsg[targetId] = {};
        reactionsByMsg[targetId][em] = (reactionsByMsg[targetId][em] || 0) + 1;
      } else {
        messages.push(m);
      }
    });

    if (!messages.length) {
      bodyEl.innerHTML = `<div style="margin:auto;text-align:center;font-size:11.5px;color:var(--text-muted);padding:14px">Chưa có tin nhắn ở <b>${escapeHTML(
        channelLabel(ch)
      )}</b>.<br/>Nhắn 1 câu hoặc gõ <b>@</b> để tag đồng nghiệp! 💬</div>`;
      return;
    }

    const meLower = getMyChatName().toLowerCase();
    const visible = messages.slice(-40);

    bodyEl.innerHTML = visible
      .map((m) => {
        const isMe = String(m.sender || "").trim().toLowerCase() === meLower;
        const tm = m.time ? formatDateTimeVN(m.time).split(" ")[1] || "" : "";
        const parsed = parseZaloBubbleContent(m.text);
        const avColor = getStaffAvatarColor(m.sender);
        const avInit = getAvatarInitials(m.sender);
        const msgId = String(m.id || "");
        const reacts = reactionsByMsg[msgId] || {};
        const reactHtml = Object.keys(reacts).length
          ? `<div class="fc-reacts">${Object.keys(reacts)
              .map((em) => `<span class="fc-react-pill" data-react-id="${escapeHTML(msgId)}" data-em="${escapeHTML(em)}">${em} ${reacts[em]}</span>`)
              .join("")}</div>`
          : "";
        const quoteHtml = parsed.reply
          ? `<div class="fc-quote"><b>${escapeHTML(parsed.reply.who)}</b>${escapeHTML(parsed.reply.snippet)}</div>`
          : "";
        const imgHtml = parsed.imgSrc
          ? `<img class="fc-msg-img" src="${parsed.imgSrc}" alt="Ảnh gửi trong chat" />`
          : "";
        const plainForActions = parsed.text || (parsed.imgSrc ? "[Hình ảnh]" : "");

        return `
          <div class="fc-row ${isMe ? "me" : "other"}" data-msg-id="${escapeHTML(msgId)}">
            ${isMe ? "" : `<div class="fc-avatar" style="background:${avColor}" title="${escapeHTML(m.sender)}">${escapeHTML(avInit)}</div>`}
            <div class="fc-bubble-wrap">
              ${isMe ? "" : `<div class="fc-sender-name">${escapeHTML(m.sender)}</div>`}
              <div class="fc-bubble">
                <div class="fc-actions">
                  <button class="fc-act-btn fc-act-reply" data-who="${escapeHTML(m.sender)}" data-txt="${escapeHTML(plainForActions)}" title="Trả lời trích dẫn">↩</button>
                  <button class="fc-act-btn fc-act-react" data-id="${escapeHTML(msgId)}" data-em="👍" title="Thích">👍</button>
                  <button class="fc-act-btn fc-act-react" data-id="${escapeHTML(msgId)}" data-em="❤️" title="Yêu thích">❤️</button>
                  <button class="fc-act-btn fc-act-react" data-id="${escapeHTML(msgId)}" data-em="✅" title="Đã rõ / Xong">✅</button>
                  <button class="fc-act-btn fc-act-task" data-who="${escapeHTML(m.sender)}" data-txt="${escapeHTML(plainForActions)}" title="Chuyển tin nhắn thành đầu việc trong Office 3D">📌</button>
                </div>
                ${quoteHtml}
                ${parsed.text ? `<div>${formatChatTextHTML(parsed.text)}</div>` : ""}
                ${imgHtml}
                <div class="fc-bubble-foot"><span>${escapeHTML(tm)}</span></div>
              </div>
              ${reactHtml}
            </div>
          </div>
        `;
      })
      .join("");

    // Gắn sự kiện click ảnh phóng to, trả lời, thả cảm xúc & tạo việc từ tin nhắn
    bodyEl.querySelectorAll(".fc-msg-img").forEach((imgEl) => {
      imgEl.addEventListener("click", () => {
        const w = window.open("");
        if (w) w.document.write(`<title>Ảnh Chat</title><body style="margin:0;background:#111;display:flex;justify-content:center;align-items:center;min-height:100vh"><img src="${imgEl.src}" style="max-width:100%;max-height:100vh"/></body>`);
      });
    });
    bodyEl.querySelectorAll(".fc-act-reply").forEach((b) => {
      b.addEventListener("click", () => {
        fcReplyCtx = { sender: b.dataset.who, snippet: b.dataset.txt };
        document.getElementById("fc-reply-who").textContent = `Trả lời ${b.dataset.who}`;
        document.getElementById("fc-reply-txt").textContent = b.dataset.txt;
        document.getElementById("fc-reply-bar").style.display = "flex";
        document.getElementById("fc-input").focus();
      });
    });
    bodyEl.querySelectorAll(".fc-act-react, .fc-react-pill").forEach((b) => {
      b.addEventListener("click", () => {
        const targetId = b.dataset.id || b.dataset.reactId;
        const em = b.dataset.em;
        if (targetId && em) sendFloorChatPayload(`[REACT:${targetId}|${em}]`);
      });
    });
    bodyEl.querySelectorAll(".fc-act-task").forEach((b) => {
      b.addEventListener("click", () => {
        openZaloModal();
        document.getElementById("z-input").value = b.dataset.txt || "";
        parseZaloTextToForm(b.dataset.txt || "");
        if (b.dataset.who) document.getElementById("z-assigner").value = b.dataset.who;
        showToast("Đã chuyển tin nhắn sang form Giao việc 3D!");
      });
    });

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

  // =========================================================================
  // TÍNH NĂNG NHẬN THƯ MỤC & SẮP XẾP HỒ SƠ CHUẨN CDE 3 CẤP (ISO 19650 · QLTK)
  // Cấu trúc: [Giai đoạn] -> [Bộ môn] -> [YYYY-MM-DD_TênGói] + [99_BanCu]
  // =========================================================================
  const DOC_STAGES = [
    { id: "01_ThietKe_TKCS", short: "TKCS", label: "01_ThietKe_TKCS" },
    { id: "02_ThietKe_TKKT", short: "TKKT", label: "02_ThietKe_TKKT" },
    { id: "03_ThietKe_BVTC", short: "BVTC", label: "03_ThietKe_BVTC" }
  ];

  const DOC_DISCIPLINES = [
    { id: "01_KienTruc", label: "01_KienTruc (KT/ARC)" },
    { id: "02_KetCau", label: "02_KetCau (KC/STR)" },
    { id: "03_MEP", label: "03_MEP (Cơ điện)" },
    { id: "04_PCCC", label: "04_PCCC (PCCC)" },
    { id: "05_NoiThat_CanhQuan", label: "05_NoiThat_CanhQuan (NT/CQ)" },
    { id: "00_TongHop_ThuyetMinh", label: "00_TongHop_ThuyetMinh" }
  ];

  const DOC_CDE_TARGETS = [
    { id: "00_PhapLy_HopDong_Chung", group: "Hồ sơ Dự án chung", label: "00_PhapLy_HopDong_Chung · GPXD / 1-500 / HĐ tổng" },
    ...DOC_STAGES.flatMap((st) =>
      DOC_DISCIPLINES.map((d) => ({
        id: `01_CongTrinhChinh/${st.id}/${d.id}`,
        group: `Khối chính · ${st.label}`,
        label: `Khối chính / ${st.short} / ${d.label}`
      }))
    ),
    { id: "01_CongTrinhChinh/04_ThamDinh_ThamTra_PCCC", group: "Khối chính · Quản lý & HS khác", label: "Khối chính / 04_ThamDinh_ThamTra_PCCC" },
    { id: "01_CongTrinhChinh/05_DuToan_QS_ThanhToan", group: "Khối chính · Quản lý & HS khác", label: "Khối chính / 05_DuToan_QS_ThanhToan (BOQ/TT/BL)" },
    { id: "01_CongTrinhChinh/06_QuanLy_RFI_BienBan", group: "Khối chính · Quản lý & HS khác", label: "Khối chính / 06_QuanLy_RFI_BienBan" },
    { id: "02_NhaMau_SalesGallery/01_ThietKe_BanVe", group: "Hạng mục Nhà mẫu (Sales Gallery)", label: "Nhà mẫu / 01_ThietKe_BanVe" },
    { id: "02_NhaMau_SalesGallery/02_ThiCong_NhaThau", group: "Hạng mục Nhà mẫu (Sales Gallery)", label: "Nhà mẫu / 02_ThiCong_NhaThau" },
    { id: "02_NhaMau_SalesGallery/03_HopDong_ThanhToan_BaoLanh", group: "Hạng mục Nhà mẫu (Sales Gallery)", label: "Nhà mẫu / 03_HopDong_ThanhToan_BaoLanh" },
    { id: "98_ChuaPhanLoai", group: "Khác", label: "98_ChuaPhanLoai · Khác / Cần kiểm tra" }
  ];

  const DOC_CDE_IDS = new Set(DOC_CDE_TARGETS.map((t) => t.id));
  const DOC_ROOT_MASTER_NAMES = new Set([
    "00_PhapLy_HopDong_Chung",
    "01_CongTrinhChinh",
    "02_NhaMau_SalesGallery",
    "98_ChuaPhanLoai"
  ]);

  const DOC_TEXT_EXTS = new Set([".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".msg", ".eml", ".txt", ".rtf", ".csv", ".rar", ".zip", ".7z"]);
  const DOC_DRAWING_EXTS = new Set([".dwg", ".dxf", ".dgn", ".rvt", ".rfa", ".rte", ".skp", ".ifc", ".nwd", ".nwc", ".nwf", ".3dm", ".max", ".fbx", ".edb", ".f2k", ".plt", ".ctb"]);

  let dsState = {
    srcHandle: null,
    dstHandle: null,
    srcName: "",
    dstName: "",
    items: [], // { id, kind, name, relPath, size, fileHandle, dirHandle, parentHandle, fileObj, targetPath, itemDate, stageLocked, reason, isAI, checked, alreadySorted }
    filterKey: "ALL",
    isRunning: false
  };

  function stripVN(str) {
    return String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase();
  }

  function formatBytes(bytes) {
    if (!bytes || bytes < 0) return "0 B";
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + " GB";
  }

  function getFileExt(name) {
    const low = String(name || "").toLowerCase();
    return low.includes(".") ? "." + low.split(".").pop() : "";
  }

  function extractDateFromText(text) {
    const s = String(text || "");
    // YYYY-MM-DD hoặc YYYY.MM.DD hoặc YYYY/MM/DD
    let m = s.match(/(20\d{2})[\-._\/](\d{2})[\-._\/](\d{2})/);
    if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12 && Number(m[3]) >= 1 && Number(m[3]) <= 31) {
      return `${m[1]}-${m[2]}-${m[3]}`;
    }
    // YYYYMMDD liền nhau (VD: 20260930-TSC-HUNI-DD)
    m = s.match(/(?:^|[^\d])(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?:[^\d]|$)/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    // DD-MM-YYYY hoặc DD.MM.YYYY
    m = s.match(/(?:^|[^\d])(0[1-9]|[12]\d|3[01])[\-._\/](0[1-9]|1[0-2])[\-._\/](20\d{2})(?:[^\d]|$)/);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    return "";
  }

  function buildDatedDestName(originalName, itemDate, parentTag) {
    const clean = originalName.trim();
    const withParent = parentTag && !stripVN(clean).includes(stripVN(parentTag)) ? `${parentTag} - ${clean}` : clean;
    const prefixCb = document.getElementById("ds-prefix-date");
    const shouldPrefix = !!(prefixCb && prefixCb.checked);
    if (!shouldPrefix) return withParent;

    const batchDateEl = document.getElementById("ds-batch-date");
    const dateStr = itemDate || (batchDateEl && batchDateEl.value) || new Date().toISOString().slice(0, 10);
    if (/^(20\d{2})[\-._]?(\d{2})[\-._]?(\d{2})/.test(withParent)) {
      return withParent;
    }
    return `${dateStr}_${withParent}`;
  }

  function isSalesGalleryContext(text) {
    const t = stripVN(text);
    return ["nha mau", "nhamau", "sales gallery", "salegallery", "sale gallery", "can ho mau", "nha ban hang"].some((k) => t.includes(k));
  }

  function isPaymentOrFinanceText(text) {
    const t = stripVN(text);
    return ["thanh toan", "thanhtoan", "quyet toan", "bao lanh", "chung thu", "tam ung", "nghiem thu", "hoa don", "gia tri hop dong"].some((k) => t.includes(k));
  }

  function extractContractorTag(name, relDir) {
    const tName = stripVN(name);
    const isGeneric = /^(dot\s*\d+|ho so thanh toan|\d+\.\s*ho so thanh toan|thanh toan|hop dong|ban ve)$/i.test(tName.trim());
    if (!isGeneric || !relDir) return "";
    const segs = relDir.split("/").filter(Boolean);
    for (let i = segs.length - 1; i >= 0; i--) {
      const s = segs[i];
      const st = stripVN(s);
      if (isSalesGalleryContext(s) || st.includes("thiet ke") || st.includes("thanh toan") || st.includes("phe duyet")) continue;
      return s;
    }
    return "";
  }

  function detectStageSignal(text) {
    const t = stripVN(text);
    const padded = " " + t.replace(/[^a-z0-9]+/g, " ") + " ";
    const hasWord = (arr) => arr.some((w) => padded.includes(" " + w + " "));
    if (t.includes("bvtc") || t.includes("thi cong") || t.includes("shopdrawing") || hasWord(["tktc", "cd"])) {
      return "03_ThietKe_BVTC";
    }
    if (t.includes("tkkt") || t.includes("ky thuat") || hasWord(["dd"])) {
      return "02_ThietKe_TKKT";
    }
    if (t.includes("tkcs") || t.includes("co so") || t.includes("concept") || hasWord(["sd", "cs"])) {
      return "01_ThietKe_TKCS";
    }
    return null;
  }

  function getDefaultStageId() {
    const el = document.getElementById("ds-default-stage");
    return (el && el.value) || "02_ThietKe_TKKT";
  }

  function detectDisciplineOnly(text) {
    const t = stripVN(text);
    const padded = " " + t.replace(/[^a-z0-9]+/g, " ") + " ";
    const hasAny = (arr) => arr.some((k) => t.includes(k));
    const hasWord = (arr) => arr.some((w) => padded.includes(" " + w + " "));
    const hasCode = (re) => re.test(t);

    if (
      hasAny(["pccc", "phong chay", "chua chay", "bao chay", "sprinkler", "tang ap", "hut khoi", "fire fighting", "fire protection"]) ||
      hasWord(["fp", "ff", "fa"]) ||
      hasCode(/(^|[\-_\/\s])(fp|ff|fa)([\-_\/\s.]|$)/)
    ) {
      return { disc: "04_PCCC", reason: "Bộ môn PCCC" };
    }
    if (
      hasAny(["ket cau", "ketcau", "etabs", "safe", "sap2000", "plaxis", "geo5", "tuong vay", "coc khoan", "ep coc", "struct", "thep san", "dam san", "tang chuyen"]) ||
      hasWord(["kc", "st", "str", "tktc", "mong", "coc", "dam", "cot", "vach"]) ||
      hasCode(/(^|[\-_\/\s])(dd[\-_]s|sd[\-_]s|cd[\-_]s|s)([\-_\/\s.]|$)/)
    ) {
      return { disc: "02_KetCau", reason: "Bộ môn Kết cấu" };
    }
    if (
      hasAny(["mep", "co dien", "codien", "cap thoat nuoc", "cap nuoc", "thoat nuoc", "dhkk", "dieu hoa", "thong gio", "hvac", "dien nhe", "chong set", "chieu sang", "plumbing", "electrical", "mechanical", "tram bien ap", "may phat"]) ||
      hasWord(["me", "el", "ee", "ws", "pl", "ac", "hv", "elv", "bms", "mv", "lv"]) ||
      hasCode(/(^|[\-_\/\s])(dd[\-_](m|e|p|mep)|mep)([\-_\/\s.]|$)/)
    ) {
      return { disc: "03_MEP", reason: "Bộ môn MEP" };
    }
    if (
      hasAny(["noi that", "noithat", "canh quan", "canhquan", "san vuon", "interior", "landscape", "ha tang", "cay xanh", "ngoai that"]) ||
      hasWord(["nt", "id", "cq", "la"]) ||
      hasCode(/(^|[\-_\/\s])(dd[\-_](id|la)|id|la)([\-_\/\s.]|$)/)
    ) {
      return { disc: "05_NoiThat_CanhQuan", reason: "Nội thất / CQ" };
    }
    if (
      hasAny(["kien truc", "kientruc", "mat bang", "mat dung", "mat cat", "phoi canh", "facade", "arch", "floor plan", "elevation", "section", "thang bo", "ve sinh"]) ||
      hasWord(["kt", "ar", "arc", "mb", "md", "mc"]) ||
      hasCode(/(^|[\-_\/\s])(dd[\-_]a|sd[\-_]a|cd[\-_]a|arc)([\-_\/\s.]|$)/) ||
      hasCode(/[\-_]a[\-_]/)
    ) {
      return { disc: "01_KienTruc", reason: "Bộ môn Kiến trúc" };
    }
    return null;
  }

  function classifyCDEEntry(name, relDir, isDirectory) {
    const fullContext = (relDir ? relDir + " / " : "") + name;
    const tName = stripVN(name);
    const nearText = stripVN((relDir ? relDir.split("/").slice(-2).join(" / ") + " / " : "") + name);
    const nearPadded = " " + nearText.replace(/[^a-z0-9]+/g, " ") + " ";
    const ext = isDirectory ? "" : getFileExt(name);

    // 0. TÁCH RIÊNG HẠNG MỤC NHÀ MẪU (Sales Gallery) — không bao giờ lẫn với Khối công trình chính!
    if (isSalesGalleryContext(fullContext)) {
      if (isPaymentOrFinanceText(nearText) || ["hop dong", "phu luc", "hsmt", "du toan", "boq"].some((k) => nearText.includes(k))) {
        return { targetPath: "02_NhaMau_SalesGallery/03_HopDong_ThanhToan_BaoLanh", reason: "Nhà mẫu · Thanh toán/HĐ", confident: true, stageLocked: true };
      }
      if (["thi cong", "cung cap", "lap dat", "nha thau", "ttcp", "ma luong", "bien ban"].some((k) => nearText.includes(k))) {
        return { targetPath: "02_NhaMau_SalesGallery/02_ThiCong_NhaThau", reason: "Nhà mẫu · Thi công/NT", confident: true, stageLocked: true };
      }
      if (detectDisciplineOnly(nearText) || isDrawingFolderName(name) || ["thiet ke", "concept", "3d", "render"].some((k) => nearText.includes(k))) {
        return { targetPath: "02_NhaMau_SalesGallery/01_ThietKe_BanVe", reason: "Nhà mẫu · Thiết kế", confident: true, stageLocked: true };
      }
      return { targetPath: "02_NhaMau_SalesGallery/02_ThiCong_NhaThau", reason: "Hạng mục Nhà mẫu", confident: !isDirectory, stageLocked: true };
    }

    const stageFromSelf = detectStageSignal(name);
    const stageFromDir = detectStageSignal(relDir);
    const stageId = stageFromSelf || stageFromDir || getDefaultStageId();
    const stageLocked = !!(stageFromSelf || stageFromDir);

    // 1. Thẩm định / Thẩm tra / Thẩm duyệt PCCC
    if (["tham tra", "tham dinh", "tham duyet", "gop y sxd", "so xd", "sxd"].some((k) => tName.includes(k))) {
      return { targetPath: "01_CongTrinhChinh/04_ThamDinh_ThamTra_PCCC", reason: "Thẩm tra / Thẩm định", confident: true, stageLocked: true };
    }

    // 2. Hồ sơ Thanh toán / Bảo lãnh / Dự toán / QS / BOQ / Đấu thầu
    if (
      [".g8", ".eta", ".f1"].includes(ext) ||
      isPaymentOrFinanceText(nearText) ||
      ["du toan", "dutoan", "boq", "khoi luong", "bkl", "hsmt", "hsdt", "dau thau", "moi thau", "don gia", "chao gia"].some((k) => nearText.includes(k)) ||
      ["qs", "dt"].some((w) => nearPadded.includes(" " + w + " "))
    ) {
      return { targetPath: "01_CongTrinhChinh/05_DuToan_QS_ThanhToan", reason: isPaymentOrFinanceText(nearText) ? "Thanh toán / Bảo lãnh" : "Dự toán / QS / BOQ", confident: true, stageLocked: true };
    }

    // 3. Bộ môn thiết kế cụ thể
    const discFromName = detectDisciplineOnly(name);
    if (discFromName) {
      return { targetPath: `01_CongTrinhChinh/${stageId}/${discFromName.disc}`, reason: discFromName.reason, confident: true, stageLocked };
    }
    if (!isDirectory && relDir) {
      const segs = relDir.split("/").filter(Boolean);
      for (let i = segs.length - 1; i >= 0; i--) {
        const discFromSeg = detectDisciplineOnly(segs[i]);
        if (discFromSeg) {
          return { targetPath: `01_CongTrinhChinh/${stageId}/${discFromSeg.disc}`, reason: `${discFromSeg.reason} (thư mục)`, confident: true, stageLocked };
        }
      }
    }

    // 4. Pháp lý / Hợp đồng / GPXD / Quy hoạch chung dự án
    if (
      ["phap ly", "phaply", "gpxd", "giay phep", "hop dong", "phu luc", "quyet dinh", "quy hoach", "1/500", "1_500", "chung chi"].some((k) => nearText.includes(k)) ||
      ["hd", "qd"].some((w) => nearPadded.includes(" " + w + " "))
    ) {
      return { targetPath: "00_PhapLy_HopDong_Chung", reason: "Pháp lý / Hợp đồng", confident: true, stageLocked: true };
    }

    // 5. Quản lý / RFI / Công văn / Biên bản họp / Danh mục
    if (
      ["rfi", "cong van", "bien ban", "minutes", "mom", "danh muc", "kiem ke", "tien do", "schedule", "submittal", "transmittal"].some((k) => nearText.includes(k)) ||
      ["cv", "bb", "dm"].some((w) => nearPadded.includes(" " + w + " "))
    ) {
      return { targetPath: "01_CongTrinhChinh/06_QuanLy_RFI_BienBan", reason: "RFI / Công văn / BB", confident: true, stageLocked: true };
    }

    // 6. Thuyết minh / Báo cáo tổng hợp hoặc thư mục lá trùng tên Giai đoạn (VD: TKCS)
    if (
      ["thuyet minh", "bao cao", "tong hop", "spec", "specification"].some((k) => nearText.includes(k)) ||
      [".pptx", ".ppt"].includes(ext)
    ) {
      return { targetPath: `01_CongTrinhChinh/${stageId}/00_TongHop_ThuyetMinh`, reason: "Thuyết minh tổng hợp", confident: true, stageLocked };
    }
    if (isDirectory && stageFromSelf && !discFromName) {
      return { targetPath: `01_CongTrinhChinh/${stageFromSelf}/00_TongHop_ThuyetMinh`, reason: `Tổng hợp ${stageFromSelf.slice(-4)}`, confident: false, stageLocked: true };
    }

    // 7. Fallback theo đuôi file lẻ
    if ([".xlsx", ".xls", ".csv"].includes(ext)) {
      return { targetPath: "01_CongTrinhChinh/05_DuToan_QS_ThanhToan", reason: `Bảng tính ${ext}`, confident: false, stageLocked: true };
    }
    if ([".docx", ".doc", ".msg", ".eml"].includes(ext)) {
      return { targetPath: "01_CongTrinhChinh/06_QuanLy_RFI_BienBan", reason: `Văn bản / Email ${ext}`, confident: false, stageLocked: true };
    }

    return { targetPath: "98_ChuaPhanLoai", reason: "Cần xác nhận", confident: false, stageLocked: false };
  }

  function initDocSortFeature() {
    const modal = document.getElementById("doc-sort-modal");
    if (!modal) return;

    const closeModal = () => {
      if (dsState.isRunning) return;
      modal.classList.remove("open");
    };

    document.getElementById("btn-doc-sort").addEventListener("click", () => openDocSortModal(null));
    const drawerBtn = document.getElementById("btn-drawer-doc-sort");
    if (drawerBtn) {
      drawerBtn.addEventListener("click", () => {
        openDocSortModal(currentRoomRef ? currentRoomRef.room.id : null);
      });
    }
    document.getElementById("btn-close-doc-sort").addEventListener("click", closeModal);
    document.getElementById("btn-ds-cancel").addEventListener("click", closeModal);
    const expandBtn = document.getElementById("btn-ds-expand");
    if (expandBtn) {
      expandBtn.addEventListener("click", () => {
        const card = modal.querySelector(".modal-card");
        if (!card) return;
        const isExp = card.classList.toggle("ds-expanded");
        expandBtn.textContent = isExp ? "🗗" : "⛶";
        expandBtn.title = isExp ? "Thu gọn khung nhìn" : "Mở rộng toàn màn hình";
      });
    }
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal();
    });

    const fallbackInp = document.getElementById("ds-fallback-input");
    document.getElementById("btn-ds-pick-src").addEventListener("click", async () => {
      if (window.showDirectoryPicker) {
        try {
          const dirHandle = await window.showDirectoryPicker({ mode: "readwrite" });
          await loadFromDirectoryHandle(dirHandle);
        } catch (err) {
          if (err && err.name !== "AbortError") showToast("Không mở được thư mục: " + err.message);
        }
      } else {
        fallbackInp.click();
      }
    });

    fallbackInp.addEventListener("change", (e) => {
      const files = Array.from(e.target.files || []);
      if (files.length) loadFromFallbackFileList(files);
      fallbackInp.value = "";
    });

    document.getElementById("btn-ds-pick-dst").addEventListener("click", async () => {
      if (window.showDirectoryPicker) {
        try {
          const dstHandle = await window.showDirectoryPicker({ mode: "readwrite" });
          dsState.dstHandle = dstHandle;
          dsState.dstName = dstHandle.name;
          dsState.dstPathText = "";
          dsState.items.forEach((it) => {
            it.alreadySorted = false;
            it.checked = true;
          });
          renderDocSortUI();
          showToast(`✅ Đã chọn Thư mục Master đích: ${dstHandle.name}`);
          return;
        } catch (err) {
          if (err && err.name === "AbortError") return;
          // Nếu trình duyệt chặn thư mục hệ thống (Desktop/Downloads/ổ gốc) -> báo rõ và cho nhập đường dẫn cho script .ps1
          showToast("⚠️ Trình duyệt chặn ghi trực tiếp thư mục này (VD: Desktop/ổ gốc). Hãy chọn thư mục con khác hoặc dán đường dẫn!");
        }
      }
      // Fallback cho trình duyệt không hỗ trợ showDirectoryPicker (Firefox/Brave/Webview...)
      const manual = prompt(
        "Trình duyệt này chưa hỗ trợ mở cửa sổ chọn thư mục ghi trực tiếp.\nHãy dán đường dẫn Thư mục Master đích trên máy bạn (VD: D:\\HoSo_70TS_Master) để gắn sẵn vào script tự động (.ps1):",
        dsState.dstPathText || ""
      );
      if (manual !== null) {
        dsState.dstPathText = manual.trim();
        dsState.dstHandle = null;
        dsState.dstName = dsState.dstPathText;
        renderDocSortUI();
        if (dsState.dstPathText) showToast(`Đã gán Thư mục Master đích cho script: ${dsState.dstPathText}`);
      }
    });

    // Kéo thả thư mục vào bảng
    const dropzone = document.getElementById("ds-dropzone");
    dropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropzone.classList.add("drag-over");
    });
    dropzone.addEventListener("dragleave", () => dropzone.classList.remove("drag-over"));
    dropzone.addEventListener("drop", async (e) => {
      e.preventDefault();
      dropzone.classList.remove("drag-over");
      const items = Array.from((e.dataTransfer && e.dataTransfer.items) || []);
      if (!items.length) return;

      if (items[0].getAsFileSystemHandle) {
        try {
          const handle = await items[0].getAsFileSystemHandle();
          if (handle && handle.kind === "directory") {
            await loadFromDirectoryHandle(handle);
            return;
          }
        } catch (_) {}
      }

      const collected = [];
      async function traverseEntry(entry, prefix) {
        if (!entry) return;
        if (entry.isFile) {
          await new Promise((res) => {
            entry.file((f) => {
              collected.push({ file: f, relPath: prefix ? prefix + "/" + f.name : f.name });
              res();
            }, () => res());
          });
        } else if (entry.isDirectory) {
          const reader = entry.createReader();
          const readBatch = () => new Promise((res) => reader.readEntries((es) => res(es || []), () => res([])));
          let batch = await readBatch();
          while (batch.length) {
            for (const ent of batch) await traverseEntry(ent, prefix ? prefix + "/" + entry.name : entry.name);
            batch = await readBatch();
          }
        }
      }
      for (const it of items) {
        const entry = it.webkitGetAsEntry && it.webkitGetAsEntry();
        if (entry) await traverseEntry(entry, "");
      }
      if (collected.length) loadFromCollectedFiles(collected, collected[0].relPath.split("/")[0] || "ThuMuc_KeoTha");
      else showToast("Hãy kéo thả cả 1 thư mục hồ sơ vào khung nhé!");
    });

    // Đổi Giai đoạn mặc định -> tự cập nhật các mục chưa khóa giai đoạn
    const defStageEl = document.getElementById("ds-default-stage");
    if (defStageEl) {
      defStageEl.addEventListener("change", () => {
        const newStage = defStageEl.value;
        dsState.items.forEach((it) => {
          if (!it.stageLocked && it.targetPath.startsWith("01_CongTrinhChinh/0") && it.targetPath.split("/").length === 3) {
            const disc = it.targetPath.split("/")[2];
            it.targetPath = `01_CongTrinhChinh/${newStage}/${disc}`;
          }
        });
        const officeStage = document.getElementById("ds-stage");
        if (officeStage) {
          if (newStage.includes("TKCS")) officeStage.value = "TKCS";
          else if (newStage.includes("BVTC")) officeStage.value = "BVTC";
          else officeStage.value = "TKKT";
        }
        renderDocSortUI();
      });
    }

    // Bật/tắt gắn tiền tố ngày & đổi ngày phát hành
    const prefixCb = document.getElementById("ds-prefix-date");
    if (prefixCb) prefixCb.addEventListener("change", () => renderDocSortUI());
    const batchDateEl = document.getElementById("ds-batch-date");
    if (batchDateEl) {
      batchDateEl.addEventListener("change", () => renderDocSortUI());
    }

    // Đổi chế độ quét -> quét lại ngay nếu đã chọn thư mục
    const scanModeSel = document.getElementById("ds-scan-mode");
    if (scanModeSel) {
      scanModeSel.addEventListener("change", () => {
        if (dsState.srcHandle) loadFromDirectoryHandle(dsState.srcHandle);
        else if (dsState.lastCollected && dsState.lastCollected.length) loadFromCollectedFiles(dsState.lastCollected, dsState.srcName);
      });
    }

    document.getElementById("ds-check-all").addEventListener("change", (e) => {
      const val = e.target.checked;
      getFilteredDocItems().forEach((it) => {
        it.checked = val;
      });
      renderDocSortUI();
    });

    document.getElementById("btn-ds-ai").addEventListener("click", classifyDocFilesWithAI);
    document.getElementById("btn-ds-export-list").addEventListener("click", exportDocSortExcel);
    document.getElementById("btn-ds-download-script").addEventListener("click", downloadDocSortScript);
    document.getElementById("btn-ds-run").addEventListener("click", runDocSort);

    const btnScanGDrive = document.getElementById("btn-ds-scan-gdrive");
    if (btnScanGDrive) btnScanGDrive.addEventListener("click", scanFromGoogleDriveLink);
    const gdriveUrlInp = document.getElementById("ds-gdrive-url");
    if (gdriveUrlInp) {
      gdriveUrlInp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") scanFromGoogleDriveLink();
      });
    }
    const btnGDriveHelp = document.getElementById("btn-ds-gdrive-help");
    if (btnGDriveHelp) {
      btnGDriveHelp.addEventListener("click", () => {
        window.open("google_drive_sorter.gs", "_blank");
        document.getElementById("btn-sync").click();
        showToast("Đã mở mã Google Apps Script ở tab mới & mở ⚙️ Cấu hình để bạn dán Web App URL!");
      });
    }
  }

  function openDocSortModal(preferredRoomId) {
    const roomSel = document.getElementById("ds-room");
    const roomOpts = [];
    officeData.floors.forEach((f) => {
      f.rooms.forEach((r) => {
        roomOpts.push(`<option value="${escapeHTML(r.id)}">${escapeHTML(f.shortName)} · ${escapeHTML(r.shortName || r.name)}</option>`);
      });
    });
    roomSel.innerHTML = roomOpts.join("");
    if (preferredRoomId && office3d.roomEntries[preferredRoomId]) roomSel.value = preferredRoomId;
    else if (office3d.roomEntries["p1_qltk"]) roomSel.value = "p1_qltk";

    const projSel = document.getElementById("ds-project");
    projSel.innerHTML = (officeData.projects || [])
      .map((p) => `<option value="${escapeHTML(p.id)}">${escapeHTML(p.name)}</option>`)
      .join("");
    if (activeProjectFilter !== "ALL") projSel.value = activeProjectFilter;

    const batchDateEl = document.getElementById("ds-batch-date");
    if (batchDateEl && !batchDateEl.value) {
      batchDateEl.value = new Date().toISOString().slice(0, 10);
    }

    document.getElementById("ds-progress-wrap").style.display = "none";
    renderDocSortUI();
    document.getElementById("doc-sort-modal").classList.add("open");
  }

  function autoDetectBatchMeta(rootName, samplePaths) {
    const combined = [rootName, ...(samplePaths || []).slice(0, 20)].join(" / ");
    const low = stripVN(combined);
    const projSel = document.getElementById("ds-project");
    if (projSel) {
      if (low.includes("70ts")) projSel.value = "DA1";
      else if (low.includes("cctm")) projSel.value = "DA2";
    }
    const detectedStage = detectStageSignal(rootName) || detectStageSignal(combined);
    const defStageEl = document.getElementById("ds-default-stage");
    const officeStageEl = document.getElementById("ds-stage");
    if (detectedStage && defStageEl) {
      defStageEl.value = detectedStage;
      if (officeStageEl) {
        if (detectedStage.includes("TKCS")) officeStageEl.value = "TKCS";
        else if (detectedStage.includes("BVTC")) officeStageEl.value = "BVTC";
        else officeStageEl.value = "TKKT";
      }
    }
    const dtRoot = extractDateFromText(rootName);
    const dt = dtRoot || extractDateFromText(combined);
    const batchDateEl = document.getElementById("ds-batch-date");
    if (dt && batchDateEl) batchDateEl.value = dt;
    // Chỉ tự bật "Gắn ngày" nếu chính tên thư mục gốc là 1 đợt bàn giao có ngày; nếu là kho tổng nhiều năm -> tự tắt!
    const prefixCb = document.getElementById("ds-prefix-date");
    if (prefixCb) prefixCb.checked = !!dtRoot;
  }

  function isDrawingFolderName(name) {
    const t = stripVN(name);
    const padded = " " + t.replace(/[^a-z0-9]+/g, " ") + " ";
    return (
      ["ban ve", "banve", "drawing", "drawings", "ho so thiet ke", "hstk"].some((k) => t.includes(k)) ||
      ["bv", "cad", "dwg", "pdf"].some((w) => padded.includes(" " + w + " "))
    );
  }

  async function loadFromDirectoryHandle(dirHandle) {
    dsState.isGDrive = false;
    dsState.gdriveSourceUrl = "";
    dsState.srcHandle = dirHandle;
    dsState.srcName = dirHandle.name;
    dsState.dstHandle = null;
    dsState.dstName = "";
    dsState.items = [];
    dsState.filterKey = "ALL";

    autoDetectBatchMeta(dirHandle.name, []);
    const scanMode = (document.getElementById("ds-scan-mode") && document.getElementById("ds-scan-mode").value) || "smart";
    const SKIP_FILES = new Set(["desktop.ini", "thumbs.db", ".ds_store"]);
    let idx = 0;

    async function walkDeep(handle, relDir) {
      for await (const entry of handle.values()) {
        if (entry.kind === "directory") {
          if (relDir === "" && DOC_ROOT_MASTER_NAMES.has(entry.name)) continue;
          if (entry.name === "99_BanCu") continue;
          await walkDeep(entry, relDir ? relDir + "/" + entry.name : entry.name);
        } else if (entry.kind === "file") {
          if (SKIP_FILES.has(entry.name.toLowerCase())) continue;
          let size = 0;
          try {
            const f = await entry.getFile();
            size = f.size;
          } catch (_) {}
          const relPath = relDir ? relDir + "/" + entry.name : entry.name;
          const cls = classifyCDEEntry(entry.name, relDir, false);
          dsState.items.push({
            id: "f_" + (++idx),
            kind: "file",
            name: entry.name,
            relPath,
            size,
            fileHandle: entry,
            dirHandle: null,
            parentHandle: handle,
            fileObj: null,
            targetPath: cls.targetPath,
            itemDate: extractDateFromText(entry.name) || extractDateFromText(relDir),
            stageLocked: cls.stageLocked,
            reason: cls.reason,
            isAI: false,
            checked: true,
            alreadySorted: false
          });
        }
      }
    }

    // Chế độ Chuẩn QLTK 3 cấp: giữ nguyên gói thư mục bộ môn (không xé lẻ bản vẽ/email trong gói), chỉ đọc văn bản lẻ bên ngoài
    async function walkSmart(handle, relDir, depth) {
      const subDirs = [];
      const files = [];
      for await (const entry of handle.values()) {
        if (entry.kind === "directory") {
          if (relDir === "" && DOC_ROOT_MASTER_NAMES.has(entry.name)) continue;
          if (entry.name === "99_BanCu") continue;
          subDirs.push(entry);
        } else if (entry.kind === "file") {
          if (SKIP_FILES.has(entry.name.toLowerCase())) continue;
          files.push(entry);
        }
      }

      for (const dirEntry of subDirs) {
        const subRelPath = relDir ? relDir + "/" + dirEntry.name : dirEntry.name;
        const cls = classifyCDEEntry(dirEntry.name, relDir, true);

        // Nếu tên thư mục đã rõ bộ môn, thư mục bản vẽ, hoặc nhóm dự án -> DỪNG NGAY, giữ trọn gói!
        if (cls.confident || isDrawingFolderName(dirEntry.name) || depth >= 4) {
          dsState.items.push({
            id: "d_" + (++idx),
            kind: "directory",
            name: dirEntry.name,
            relPath: subRelPath,
            size: 0,
            fileHandle: null,
            dirHandle: dirEntry,
            parentHandle: handle,
            fileObj: null,
            targetPath: cls.targetPath,
            itemDate: extractDateFromText(dirEntry.name) || extractDateFromText(relDir),
            parentTag: extractContractorTag(dirEntry.name, relDir),
            stageLocked: cls.stageLocked,
            reason: cls.reason,
            isAI: false,
            checked: true,
            alreadySorted: false
          });
          continue;
        }

        // Nhìn nhanh 1 cấp xem là thư mục vỏ bọc (VD: TKKT, 20260930-TSC-HUNI-DD) hay thư mục lá/bản vẽ
        let childSubDirCount = 0;
        let childFileCount = 0;
        let hasDrawings = false;
        for await (const ch of dirEntry.values()) {
          if (ch.kind === "directory") childSubDirCount++;
          else if (ch.kind === "file") {
            if (SKIP_FILES.has(ch.name.toLowerCase())) continue;
            childFileCount++;
            if (DOC_DRAWING_EXTS.has(getFileExt(ch.name))) hasDrawings = true;
          }
        }

        if (hasDrawings || (childSubDirCount === 0 && childFileCount > 0)) {
          dsState.items.push({
            id: "d_" + (++idx),
            kind: "directory",
            name: dirEntry.name,
            relPath: subRelPath,
            size: 0,
            fileHandle: null,
            dirHandle: dirEntry,
            parentHandle: handle,
            fileObj: null,
            targetPath: cls.targetPath,
            itemDate: extractDateFromText(dirEntry.name) || extractDateFromText(relDir),
            parentTag: extractContractorTag(dirEntry.name, relDir),
            stageLocked: cls.stageLocked,
            reason: hasDrawings ? "Gói bản vẽ" : cls.reason,
            isAI: false,
            checked: true,
            alreadySorted: false
          });
        } else if (childSubDirCount > 0) {
          await walkSmart(dirEntry, subRelPath, depth + 1);
        }
      }

      // Văn bản lẻ nằm ngoài các gói thư mục bộ môn
      for (const fileEntry of files) {
        if (!DOC_TEXT_EXTS.has(getFileExt(fileEntry.name))) continue;
        let size = 0;
        try {
          const f = await fileEntry.getFile();
          size = f.size;
        } catch (_) {}
        const relPath = relDir ? relDir + "/" + fileEntry.name : fileEntry.name;
        const cls = classifyCDEEntry(fileEntry.name, relDir, false);
        dsState.items.push({
          id: "f_" + (++idx),
          kind: "file",
          name: fileEntry.name,
          relPath,
          size,
          fileHandle: fileEntry,
          dirHandle: null,
          parentHandle: handle,
          fileObj: null,
          targetPath: cls.targetPath,
          itemDate: extractDateFromText(fileEntry.name) || extractDateFromText(relDir),
          stageLocked: cls.stageLocked,
          reason: cls.reason,
          isAI: false,
          checked: true,
          alreadySorted: false
        });
      }
    }

    showToast(`Đang quét cấu trúc hồ sơ "${dirHandle.name}"...`);
    if (scanMode === "deep") await walkDeep(dirHandle, "");
    else await walkSmart(dirHandle, "", 0);

    autoDetectBatchMeta(dirHandle.name, dsState.items.map((i) => i.relPath));
    renderDocSortUI();
    const dirCnt = dsState.items.filter((i) => i.kind === "directory").length;
    const fileCnt = dsState.items.length - dirCnt;
    showToast(`Đã quét: ${dirCnt} gói thư mục & ${fileCnt} văn bản lẻ!`);
  }

  function loadFromFallbackFileList(files) {
    const collected = files
      .filter((f) => !["desktop.ini", "thumbs.db", ".ds_store"].includes(f.name.toLowerCase()))
      .map((f) => ({ file: f, relPath: f.webkitRelativePath || f.name }));
    const rootName = (collected[0] && collected[0].relPath.split("/")[0]) || "ThuMuc_HoSo";
    loadFromCollectedFiles(collected, rootName);
  }

  function loadFromCollectedFiles(collected, rootName) {
    dsState.isGDrive = false;
    dsState.gdriveSourceUrl = "";
    dsState.srcHandle = null;
    dsState.dstHandle = null;
    dsState.srcName = rootName;
    dsState.dstName = "";
    dsState.filterKey = "ALL";
    dsState.lastCollected = collected;
    autoDetectBatchMeta(rootName, collected.map((c) => c.relPath));

    const scanMode = (document.getElementById("ds-scan-mode") && document.getElementById("ds-scan-mode").value) || "smart";

    if (scanMode === "deep") {
      dsState.items = collected
        .filter((c) => DOC_TEXT_EXTS.has(getFileExt(c.file.name)))
        .map((c, idx) => {
          const parts = c.relPath.split("/");
          const relWithoutRoot = parts.length > 1 ? parts.slice(1).join("/") : c.relPath;
          const relDir = relWithoutRoot.includes("/") ? relWithoutRoot.slice(0, relWithoutRoot.lastIndexOf("/")) : "";
          const cls = classifyCDEEntry(c.file.name, relDir, false);
          return {
            id: "f_" + (idx + 1),
            kind: "file",
            name: c.file.name,
            relPath: relWithoutRoot,
            size: c.file.size || 0,
            fileCount: 0,
            fileHandle: null,
            dirHandle: null,
            parentHandle: null,
            fileObj: c.file,
            targetPath: cls.targetPath,
            itemDate: extractDateFromText(c.file.name) || extractDateFromText(relDir),
            stageLocked: cls.stageLocked,
            reason: cls.reason,
            isAI: false,
            checked: true,
            alreadySorted: false
          };
        });
      renderDocSortUI();
      showToast(`Đã quét sâu ${dsState.items.length} file (chế độ xem trước & xuất script .ps1)!`);
      return;
    }

    // Dựng cây thư mục ảo từ danh sách đường dẫn để gom ĐÚNG THEO GÓI THƯ MỤC (không bung hàng trăm file bản vẽ!)
    const treeRoot = { name: rootName, dirs: new Map(), files: [] };
    collected.forEach((c) => {
      const parts = c.relPath.split("/").filter(Boolean);
      const relParts = parts.length > 1 && parts[0] === rootName ? parts.slice(1) : parts;
      if (!relParts.length) return;
      let cur = treeRoot;
      for (let i = 0; i < relParts.length - 1; i++) {
        const seg = relParts[i];
        if (!cur.dirs.has(seg)) cur.dirs.set(seg, { name: seg, dirs: new Map(), files: [] });
        cur = cur.dirs.get(seg);
      }
      cur.files.push({ file: c.file, name: relParts[relParts.length - 1], relPath: relParts.join("/") });
    });

    function countNodeFiles(node) {
      let total = node.files.length;
      node.dirs.forEach((sub) => {
        total += countNodeFiles(sub);
      });
      return total;
    }

    function nodeHasDirectDrawings(node) {
      return node.files.some((f) => DOC_DRAWING_EXTS.has(getFileExt(f.name)));
    }

    dsState.items = [];
    let idx = 0;

    function walkVirtualSmart(node, relDir, depth) {
      node.dirs.forEach((subNode, dirName) => {
        if (relDir === "" && DOC_ROOT_MASTER_NAMES.has(dirName)) return;
        if (dirName === "99_BanCu") return;

        const subRelPath = relDir ? relDir + "/" + dirName : dirName;
        const cls = classifyCDEEntry(dirName, relDir, true);
        const totalInside = countNodeFiles(subNode);
        if (totalInside === 0) return;

        // DỪNG NGAY nếu tên thư mục đã rõ bộ môn, thư mục bản vẽ, thư mục lá hoặc chứa file bản vẽ!
        if (
          cls.confident ||
          isDrawingFolderName(dirName) ||
          depth >= 4 ||
          nodeHasDirectDrawings(subNode) ||
          (subNode.dirs.size === 0 && subNode.files.length > 0)
        ) {
          dsState.items.push({
            id: "d_" + (++idx),
            kind: "directory",
            name: dirName,
            relPath: subRelPath,
            size: 0,
            fileCount: totalInside,
            fileHandle: null,
            dirHandle: null,
            virtualNode: subNode,
            parentHandle: null,
            fileObj: null,
            targetPath: cls.targetPath,
            itemDate: extractDateFromText(dirName) || extractDateFromText(relDir),
            parentTag: extractContractorTag(dirName, relDir),
            stageLocked: cls.stageLocked,
            reason: cls.confident ? cls.reason : (isDrawingFolderName(dirName) || nodeHasDirectDrawings(subNode) ? "Gói bản vẽ" : cls.reason),
            isAI: false,
            checked: true,
            alreadySorted: false
          });
        } else {
          walkVirtualSmart(subNode, subRelPath, depth + 1);
        }
      });

      // Văn bản lẻ nằm ngoài thư mục bộ môn
      node.files.forEach((fObj) => {
        if (!DOC_TEXT_EXTS.has(getFileExt(fObj.name))) return;
        const cls = classifyCDEEntry(fObj.name, relDir, false);
        dsState.items.push({
          id: "f_" + (++idx),
          kind: "file",
          name: fObj.name,
          relPath: fObj.relPath,
          size: fObj.file.size || 0,
          fileCount: 0,
          fileHandle: null,
          dirHandle: null,
          parentHandle: null,
          fileObj: fObj.file,
          targetPath: cls.targetPath,
          itemDate: extractDateFromText(fObj.name) || extractDateFromText(relDir),
          stageLocked: cls.stageLocked,
          reason: cls.reason,
          isAI: false,
          checked: true,
          alreadySorted: false
        });
      });
    }

    walkVirtualSmart(treeRoot, "", 0);
    renderDocSortUI();
    const dirCnt = dsState.items.filter((i) => i.kind === "directory").length;
    const fileCnt = dsState.items.length - dirCnt;
    showToast(`Đã gom gọn: ${dirCnt} gói thư mục & ${fileCnt} văn bản lẻ!`);
  }

  async function scanFromGoogleDriveLink() {
    const urlInp = document.getElementById("ds-gdrive-url");
    const sourceUrl = (urlInp && urlInp.value.trim()) || "";
    if (!sourceUrl) {
      showToast("Hãy dán Link Google Drive của TVTK/đối tác vào ô trống trước nhé!");
      if (urlInp) urlInp.focus();
      return;
    }
    const apiUrl = (localStorage.getItem("glabim_gdrive_api_url") || "").trim();
    if (!apiUrl) {
      showToast("⚠️ Chưa cài Google Apps Script URL! Bấm ⚙️ Cài Drive (hoặc ⚙️ Cấu hình) để dán link Web App.");
      document.getElementById("btn-sync").click();
      return;
    }

    const btn = document.getElementById("btn-ds-scan-gdrive");
    const scanMode = (document.getElementById("ds-scan-mode") && document.getElementById("ds-scan-mode").value) || "smart";
    btn.disabled = true;
    btn.textContent = "☁️ Đang quét Drive...";

    try {
      const resp = await fetch(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "scan", sourceUrl, scanMode })
      });
      const data = await resp.json();
      if (!data || !data.ok) {
        throw new Error((data && data.error) || "Apps Script không phản hồi hợp lệ");
      }

      dsState.isGDrive = true;
      dsState.gdriveSourceUrl = sourceUrl;
      dsState.srcHandle = null;
      dsState.dstHandle = null;
      dsState.srcName = data.rootName || "GoogleDrive_Link";
      dsState.dstPathText = localStorage.getItem("glabim_gdrive_master_dst") || dsState.dstPathText || "HUD405/HoSo_QLTK_Master";
      dsState.dstName = dsState.dstPathText;
      dsState.filterKey = "ALL";

      const rawItems = data.items || [];
      autoDetectBatchMeta(dsState.srcName, rawItems.map((r) => r.relPath));

      const hasSubDirs = rawItems.some((r) => r.kind === "directory");
      const filteredRaw = rawItems.filter((r) => {
        if (r.kind === "directory" || scanMode === "deep") return true;
        if (DOC_TEXT_EXTS.has(getFileExt(r.name))) return true;
        // Nếu thư mục link Drive không có thư mục con (chứa thẳng các file .ifc/.rvt/.dwg/bản vẽ ở cấp gốc) -> giữ nguyên để phân loại theo bộ môn!
        if (!hasSubDirs) return true;
        return false;
      });

      dsState.items = (filteredRaw.length ? filteredRaw : rawItems)
        .map((r, idx) => {
          const relDir = r.relPath.includes("/") ? r.relPath.slice(0, r.relPath.lastIndexOf("/")) : "";
          const cls = classifyCDEEntry(r.name, relDir, r.kind === "directory");
          return {
            id: (r.kind === "directory" ? "d_" : "f_") + (idx + 1),
            kind: r.kind,
            driveId: r.driveId,
            name: r.name,
            relPath: r.relPath,
            size: r.size || 0,
            fileCount: 0,
            fileHandle: null,
            dirHandle: null,
            parentHandle: null,
            fileObj: null,
            targetPath: cls.targetPath,
            itemDate: extractDateFromText(r.name) || extractDateFromText(relDir),
            parentTag: r.kind === "directory" ? extractContractorTag(r.name, relDir) : "",
            stageLocked: cls.stageLocked,
            reason: cls.reason,
            isAI: false,
            checked: true,
            alreadySorted: false
          };
        });

      const driveTaskInp = document.getElementById("ds-drive");
      if (driveTaskInp) driveTaskInp.value = sourceUrl;

      renderDocSortUI();
      const dirCnt = dsState.items.filter((i) => i.kind === "directory").length;
      showToast(`☁️ Đã quét xong link Drive "${dsState.srcName}": ${dirCnt} gói thư mục & ${dsState.items.length - dirCnt} văn bản!`);
    } catch (err) {
      showToast("Lỗi quét link Drive: " + ((err && err.message) || "Kiểm tra lại Web App URL & quyền chia sẻ link").slice(0, 95));
    } finally {
      btn.disabled = false;
      btn.textContent = "☁️ Quét link Drive";
    }
  }

  function getFilteredDocItems() {
    if (dsState.filterKey === "ALL") return dsState.items;
    return dsState.items.filter((it) => it.targetPath === dsState.filterKey);
  }

  function renderDocSortUI() {
    const srcLabel = document.getElementById("ds-src-label");
    const dstLabel = document.getElementById("ds-dst-label");
    const chipsEl = document.getElementById("ds-chips");
    const tbody = document.getElementById("ds-tbody");
    const btnRun = document.getElementById("btn-ds-run");
    const btnAI = document.getElementById("btn-ds-ai");
    const btnExp = document.getElementById("btn-ds-export-list");
    const btnScript = document.getElementById("btn-ds-download-script");
    const hintEl = document.getElementById("ds-status-hint");

    const total = dsState.items.length;
    const selectedCount = dsState.items.filter((i) => i.checked).length;

    if (!total) {
      srcLabel.innerHTML = `Chưa chọn thư mục nào. Bấm <b>📂 Chọn thư mục hồ sơ</b> (hoặc kéo thả thư mục vào bảng bên dưới).`;
      dstLabel.textContent = "";
      chipsEl.innerHTML = "";
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:34px 16px;color:var(--text-muted)">📂 Bấm <b>Chọn thư mục hồ sơ</b> ở trên (khuyên dùng Chrome/Edge) để quét &amp; xếp theo chuẩn CDE 3 cấp.</td></tr>`;
      btnRun.disabled = true;
      btnAI.disabled = true;
      btnExp.disabled = true;
      btnScript.style.display = "none";
      return;
    }

    const dirCount = dsState.items.filter((i) => i.kind === "directory").length;
    const fileCount = total - dirCount;
    srcLabel.innerHTML = `${dsState.isGDrive ? "☁️ Link Drive" : "📂 Nguồn"}: <b>${escapeHTML(dsState.srcName)}</b> · <b>${dirCount}</b> gói thư mục · <b>${fileCount}</b> file · Chọn: <b>${selectedCount}</b>`;
    dstLabel.textContent = dsState.isGDrive
      ? `→ Lưu thẳng lên Drive Master: ${dsState.dstPathText || "HUD405/HoSo_QLTK_Master"}`
      : dsState.dstHandle
        ? `→ Master đích (ghi trực tiếp): ${dsState.dstName}`
        : dsState.dstPathText
          ? `→ Master đích (.ps1): ${dsState.dstPathText}`
          : dsState.srcHandle
            ? `→ Tạo cây 3 cấp trong "${dsState.srcName}"`
            : "→ Chế độ xem trước (tải script .ps1)";

    btnAI.disabled = false;
    btnExp.disabled = false;
    btnScript.style.display = dsState.isGDrive ? "none" : "inline-flex";
    const canWriteDirect = !!(dsState.isGDrive || dsState.dstHandle || dsState.srcHandle);
    if (dsState.isGDrive) {
      btnRun.disabled = selectedCount === 0 || dsState.isRunning;
      btnRun.textContent = `☁️ Lưu & Sắp xếp trên Drive (${selectedCount} mục)`;
      hintEl.textContent = "Sao chép Cloud-to-Cloud trực tiếp trên Google Drive (không tốn băng thông tải về máy) · Tự đồng bộ xuống ổ G:";
    } else if (canWriteDirect) {
      btnRun.disabled = selectedCount === 0 || dsState.isRunning;
      btnRun.textContent = `🚀 Bắt đầu sắp xếp (${selectedCount} mục)`;
      hintEl.textContent = dsState.dstHandle && !dsState.srcHandle
        ? `Sao chép trực tiếp vào Thư mục Master "${dsState.dstName}" · Chuẩn CDE 3 cấp`
        : "Chuẩn 3 cấp Giai đoạn → Bộ môn → YYYY-MM-DD · Giữ trọn gói bản vẽ · Tự đẩy đợt cũ vào 99_BanCu";
    } else {
      btnRun.disabled = !document.getElementById("ds-create-task").checked || dsState.isRunning;
      btnRun.textContent = "📋 Ghi nhận vào Office 3D";
      hintEl.textContent = "Trình duyệt không cho ghi ổ đĩa trực tiếp — bấm 📜 Tải script (.ps1) để tự sắp xếp 1 click trên Windows";
    }

    // Thống kê chips theo nhánh đích
    const counts = {};
    dsState.items.forEach((it) => {
      counts[it.targetPath] = (counts[it.targetPath] || 0) + 1;
    });
    const chipHtml = [
      `<button class="ds-chip ${dsState.filterKey === "ALL" ? "on" : ""}" data-key="ALL">Tất cả <b>${total}</b></button>`
    ];
    Object.keys(counts)
      .sort()
      .forEach((k) => {
        const shortK = k
          .replace("01_CongTrinhChinh/01_ThietKe_", "Chính/")
          .replace("01_CongTrinhChinh/02_ThietKe_", "Chính/")
          .replace("01_CongTrinhChinh/03_ThietKe_", "Chính/")
          .replace("01_CongTrinhChinh/", "Chính/")
          .replace("02_NhaMau_SalesGallery/", "Nhà mẫu/");
        chipHtml.push(
          `<button class="ds-chip ${dsState.filterKey === k ? "on" : ""}" data-key="${escapeHTML(k)}">${escapeHTML(shortK)} <b>${counts[k]}</b></button>`
        );
      });
    chipsEl.innerHTML = chipHtml.join("");
    chipsEl.querySelectorAll(".ds-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        dsState.filterKey = btn.dataset.key;
        renderDocSortUI();
      });
    });

    const visible = getFilteredDocItems();
    const checkAllEl = document.getElementById("ds-check-all");
    if (checkAllEl) checkAllEl.checked = visible.length > 0 && visible.every((it) => it.checked);

    // Nhóm <optgroup> cho dropdown chọn nhánh đích 3 cấp
    const groups = {};
    DOC_CDE_TARGETS.forEach((t) => {
      if (!groups[t.group]) groups[t.group] = [];
      groups[t.group].push(t);
    });
    const buildSelectOptions = (selectedPath) =>
      Object.keys(groups)
        .map(
          (g) =>
            `<optgroup label="${escapeHTML(g)}">` +
            groups[g]
              .map((t) => `<option value="${escapeHTML(t.id)}" ${t.id === selectedPath ? "selected" : ""}>${escapeHTML(t.label)}</option>`)
              .join("") +
            `</optgroup>`
        )
        .join("");

    tbody.innerHTML = visible
      .map((it) => {
        const datedName = buildDatedDestName(it.name, it.itemDate, it.parentTag);
        const destPreview = `${it.targetPath}/${datedName}${it.kind === "directory" ? "/" : ""}`;
        return `
      <tr style="${it.checked ? "" : "opacity:0.55"}">
        <td style="text-align:center">
          <input type="checkbox" class="ds-row-cb" data-id="${it.id}" ${it.checked ? "checked" : ""} style="accent-color:var(--accent)" />
        </td>
        <td>
          <div class="ds-file-name">${it.kind === "directory" ? "📁 " : "📄 "}${escapeHTML(it.name)}</div>
          <div class="ds-file-path">Gốc: ${escapeHTML(it.relPath)}</div>
          <div class="ds-dest-preview">→ ${escapeHTML(destPreview)}</div>
        </td>
        <td style="white-space:nowrap">${it.kind === "directory" ? `<span style="color:var(--accent);font-weight:600">Gói thư mục${it.fileCount ? ` (${it.fileCount})` : ""}</span>` : (it.size ? formatBytes(it.size) : "Văn bản")}</td>
        <td>
          <select class="field-input ds-row-sel" data-id="${it.id}" style="padding:4px 6px;font-size:11px">
            ${buildSelectOptions(it.targetPath)}
          </select>
        </td>
        <td>
          <span class="ds-reason-tag ${it.isAI ? "ai" : ""}">${escapeHTML(it.reason)}</span>
        </td>
      </tr>`;
      })
      .join("");

    tbody.querySelectorAll(".ds-row-cb").forEach((cb) => {
      cb.addEventListener("change", () => {
        const item = dsState.items.find((x) => x.id === cb.dataset.id);
        if (item) {
          item.checked = cb.checked;
          renderDocSortUI();
        }
      });
    });
    tbody.querySelectorAll(".ds-row-sel").forEach((sel) => {
      sel.addEventListener("change", () => {
        const item = dsState.items.find((x) => x.id === sel.dataset.id);
        if (item) {
          item.targetPath = sel.value;
          item.stageLocked = true;
          item.reason = "Chỉnh thủ công";
          item.isAI = false;
          item.checked = true;
          renderDocSortUI();
        }
      });
    });
  }

  async function classifyDocFilesWithAI() {
    if (!dsState.items.length) return;
    const apiKey = (localStorage.getItem("glabim_gemini_key") || "").trim();
    if (!apiKey) {
      showToast("Chưa có Gemini API Key! Vào nút ⚙️ Cấu hình để dán key miễn phí.");
      return;
    }
    const btnAI = document.getElementById("btn-ds-ai");
    btnAI.disabled = true;
    btnAI.textContent = "🤖 Đang phân loại...";
    try {
      let modelNames = ["gemini-flash-latest", "gemini-2.5-flash-lite", "gemini-2.5-flash"];
      try {
        const listResp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
        );
        if (listResp.ok) {
          const listJson = await listResp.json();
          const flashes = (listJson.models || [])
            .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
            .map((m) => (m.name || "").replace(/^models\//, ""))
            .filter((n) => n && n.includes("flash") && !n.includes("tts") && !n.includes("audio"));
          if (flashes.length) {
            flashes.sort().reverse();
            modelNames = [...new Set(flashes.slice(0, 4))];
          }
        }
      } catch (_) {}

      const targetListDesc = DOC_CDE_TARGETS.map((t) => `- ${t.id}`).join("\n");
      const defaultStage = getDefaultStageId();
      const BATCH_SIZE = 100;
      let updated = 0;
      let activeModel = null;

      for (let start = 0; start < dsState.items.length; start += BATCH_SIZE) {
        const batch = dsState.items.slice(start, start + BATCH_SIZE);
        btnAI.textContent = `🤖 AI (${Math.min(start + BATCH_SIZE, dsState.items.length)}/${dsState.items.length})...`;

        const listPayload = batch.map((i) => ({ id: i.id, type: i.kind === "directory" ? "folder" : "document", name: i.name, path: i.relPath }));
        const promptText =
          `Bạn là Trưởng phòng Quản lý Thiết kế xây dựng (QLTK) theo chuẩn CDE 3 cấp (Giai đoạn -> Bộ môn -> Đợt).\n` +
          `Giai đoạn mặc định của đợt này là: ${defaultStage}.\n` +
          `Hãy ánh xạ mỗi mục dưới đây vào ĐÚNG 1 đường dẫn đích hợp lệ trong danh sách sau:\n${targetListDesc}\n\n` +
          `NGUYÊN TẮC BẮT BUỘC:\n` +
          `1. TÁCH RIÊNG NHÀ MẪU (Sales Gallery): Mọi mục nằm trong đường dẫn hoặc tên có chữ "Sales Gallery", "Nha mau", "Nhà mẫu" PHẢI vào 1 trong 3 nhánh "02_NhaMau_SalesGallery/..." (01_ThietKe_BanVe, 02_ThiCong_NhaThau, hoặc 03_HopDong_ThanhToan_BaoLanh nếu là thanh toán/bảo lãnh/hợp đồng).\n` +
          `2. BỘ MÔN LUÔN THẮNG ĐỊNH DẠNG FILE (Khối chính): Nếu tên hoặc đường dẫn ghi rõ bộ môn (KẾT CẤU / DD-S / -S- / TKTC -> 02_KetCau; KIẾN TRÚC / DD-A -> 01_KienTruc; MEP / -M- / -E- / -P- -> 03_MEP; PCCC / -FP- -> 04_PCCC; NỘI THẤT / CẢNH QUAN -> 05_NoiThat_CanhQuan), thì mọi gói thư mục hoặc file (kể cả .msg, .docx, .rar, .pdf) đều phải về đúng nhánh 01_CongTrinhChinh/[Giai đoạn]/[Bộ môn].\n` +
          `3. Hồ sơ Thanh toán, Quyết toán, Chứng thư bảo lãnh, Tạm ứng, Dự toán, BOQ, HSMT -> 01_CongTrinhChinh/05_DuToan_QS_ThanhToan (hoặc 02_NhaMau_SalesGallery/03_HopDong_ThanhToan_BaoLanh nếu thuộc Nhà mẫu).\n` +
          `4. Pháp lý / GPXD / 1-500 / Hợp đồng tổng -> 00_PhapLy_HopDong_Chung. Thẩm tra / Thẩm định SXD / Thẩm duyệt PCCC -> 01_CongTrinhChinh/04_ThamDinh_ThamTra_PCCC. RFI / Công văn / Biên bản họp -> 01_CongTrinhChinh/06_QuanLy_RFI_BienBan.\n\n` +
          `Danh sách mục (JSON):\n${JSON.stringify(listPayload)}\n\n` +
          `Trả về duy nhất 1 JSON object không markdown dạng {"d_1":"01_CongTrinhChinh/02_ThietKe_TKKT/02_KetCau","f_2":"02_NhaMau_SalesGallery/03_HopDong_ThanhToan_BaoLanh",...}.`;

        const tryModels = activeModel ? [activeModel, ...modelNames.filter((m) => m !== activeModel)] : modelNames;
        let outText = "";
        let lastErr = "";
        for (const m of tryModels) {
          try {
            const resp = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${encodeURIComponent(apiKey)}`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  contents: [{ role: "user", parts: [{ text: promptText }] }],
                  generationConfig: { temperature: 0.1 }
                })
              }
            );
            const json = await resp.json();
            if (resp.ok && json && json.candidates && json.candidates[0]) {
              outText =
                (json.candidates[0].content &&
                  json.candidates[0].content.parts &&
                  json.candidates[0].content.parts[0] &&
                  json.candidates[0].content.parts[0].text) ||
                "";
              activeModel = m;
              break;
            }
            lastErr = (json && json.error && json.error.message) || `HTTP ${resp.status}`;
          } catch (e) {
            lastErr = e.message || "Network error";
          }
        }

        if (!outText) throw new Error(lastErr || "AI không phản hồi");
        const match = outText.match(/\{[\s\S]*\}/);
        if (!match) throw new Error("AI không trả về đúng JSON");
        const mapping = JSON.parse(match[0]);

        batch.forEach((it) => {
          let suggested = mapping[it.id];
          if (suggested && DOC_CDE_IDS.has(suggested)) {
            // Hậu kiểm bảo vệ: giữ tách biệt Nhà mẫu & không đẩy nhầm mục có bộ môn rõ ràng sang Chưa phân loại
            if (isSalesGalleryContext(it.relPath) && !suggested.startsWith("02_NhaMau_SalesGallery/")) {
              suggested = isPaymentOrFinanceText(it.relPath)
                ? "02_NhaMau_SalesGallery/03_HopDong_ThanhToan_BaoLanh"
                : "02_NhaMau_SalesGallery/02_ThiCong_NhaThau";
            } else if (suggested === "98_ChuaPhanLoai" || suggested === "01_CongTrinhChinh/06_QuanLy_RFI_BienBan" || suggested.endsWith("/00_TongHop_ThuyetMinh")) {
              const disc = detectDisciplineOnly(it.name) || detectDisciplineOnly(it.relPath);
              if (disc) {
                const st = detectStageSignal(it.relPath) || defaultStage;
                suggested = `01_CongTrinhChinh/${st}/${disc.disc}`;
              }
            }
            it.targetPath = suggested;
            it.reason = "AI Gemini";
            it.isAI = true;
            updated++;
          }
        });
      }

      renderDocSortUI();
      showToast(`🤖 AI đã rà soát chuẩn CDE cho ${updated} mục!`);
    } catch (err) {
      showToast("Lỗi AI phân loại: " + ((err && err.message) || "Kiểm tra API Key").slice(0, 80));
    } finally {
      btnAI.disabled = false;
      btnAI.textContent = "🤖 AI phân loại";
    }
  }

  async function ensureNestedDirHandle(rootHandle, slashPath) {
    let cur = rootHandle;
    const parts = String(slashPath || "").split("/").filter(Boolean);
    for (const part of parts) {
      cur = await cur.getDirectoryHandle(part, { create: true });
    }
    return cur;
  }

  async function getUniqueFileName(dirHandle, originalName) {
    const dot = originalName.lastIndexOf(".");
    const base = dot > 0 ? originalName.slice(0, dot) : originalName;
    const ext = dot > 0 ? originalName.slice(dot) : "";
    let candidate = originalName;
    let counter = 1;
    while (true) {
      try {
        await dirHandle.getFileHandle(candidate, { create: false });
        candidate = `${base} (${counter++})${ext}`;
      } catch (_) {
        return candidate;
      }
    }
  }

  async function copyDirectoryRecursive(srcDir, dstParent, targetName) {
    const targetDir = await dstParent.getDirectoryHandle(targetName, { create: true });
    for await (const entry of srcDir.values()) {
      if (entry.kind === "directory") {
        await copyDirectoryRecursive(entry, targetDir, entry.name);
      } else if (entry.kind === "file") {
        const finalName = await getUniqueFileName(targetDir, entry.name);
        const destFileHandle = await targetDir.getFileHandle(finalName, { create: true });
        const srcFile = await entry.getFile();
        const writable = await destFileHandle.createWritable();
        await writable.write(srcFile);
        await writable.close();
      }
    }
  }

  async function copyVirtualNodeRecursive(vNode, dstParent, targetName) {
    const targetDir = await dstParent.getDirectoryHandle(targetName, { create: true });
    for (const fObj of vNode.files) {
      const finalName = await getUniqueFileName(targetDir, fObj.name);
      const destFileHandle = await targetDir.getFileHandle(finalName, { create: true });
      const writable = await destFileHandle.createWritable();
      await writable.write(fObj.file);
      await writable.close();
    }
    for (const [subName, subNode] of vNode.dirs.entries()) {
      await copyVirtualNodeRecursive(subNode, targetDir, subName);
    }
  }

  async function archiveOldSubdirsToBanCu(destDirHandle, incomingNamesSet) {
    const oldDirs = [];
    for await (const entry of destDirHandle.values()) {
      if (entry.kind === "directory" && entry.name !== "99_BanCu" && !incomingNamesSet.has(entry.name)) {
        oldDirs.push(entry);
      }
    }
    if (!oldDirs.length) return 0;
    const archiveDir = await destDirHandle.getDirectoryHandle("99_BanCu", { create: true });
    let moved = 0;
    for (const oldDir of oldDirs) {
      try {
        await copyDirectoryRecursive(oldDir, archiveDir, oldDir.name);
        await destDirHandle.removeEntry(oldDir.name, { recursive: true });
        moved++;
      } catch (err) {
        console.warn("Archive old dir warning:", oldDir.name, err);
      }
    }
    return moved;
  }

  async function runGDriveCloudSort(selected, createTask) {
    const apiUrl = (localStorage.getItem("glabim_gdrive_api_url") || "").trim();
    if (!apiUrl) {
      showToast("⚠️ Chưa có Google Apps Script URL trong ⚙️ Cấu hình!");
      return;
    }
    const masterUrlOrPath = dsState.dstPathText || localStorage.getItem("glabim_gdrive_master_dst") || "HUD405/HoSo_QLTK_Master";
    const archiveOld = !!(document.getElementById("ds-archive-old") && document.getElementById("ds-archive-old").checked);

    dsState.isRunning = true;
    const progWrap = document.getElementById("ds-progress-wrap");
    const progFill = document.getElementById("ds-progress-fill");
    const progText = document.getElementById("ds-progress-text");
    const btnRun = document.getElementById("btn-ds-run");
    progWrap.style.display = "block";
    btnRun.disabled = true;

    const BATCH = 6;
    let totalOk = 0;
    let totalErr = 0;
    let totalArch = 0;
    let masterUrl = "";

    try {
      for (let i = 0; i < selected.length; i += BATCH) {
        const chunk = selected.slice(i, i + BATCH);
        const pct = Math.round((Math.min(i + BATCH, selected.length) / selected.length) * 100);
        progFill.style.width = pct + "%";
        progText.textContent = `☁️ Đang lưu Cloud-to-Cloud (${Math.min(i + BATCH, selected.length)}/${selected.length}) vào "${masterUrlOrPath}"...`;

        const payloadItems = chunk.map((it) => ({
          driveId: it.driveId,
          kind: it.kind,
          name: it.name,
          targetPath: it.targetPath,
          destName: buildDatedDestName(it.name, it.itemDate, it.parentTag)
        }));

        const resp = await fetch(apiUrl, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({
            action: "sort",
            masterUrlOrPath,
            archiveOld,
            items: payloadItems
          })
        });
        const data = await resp.json();
        if (!data || !data.ok) {
          throw new Error((data && data.error) || "Lỗi Apps Script khi sao chép trên Drive");
        }
        totalOk += data.okCount || 0;
        totalErr += data.errCount || 0;
        totalArch += data.archivedCount || 0;
        if (data.masterUrl) masterUrl = data.masterUrl;

        chunk.forEach((it) => {
          it.alreadySorted = true;
          it.checked = false;
          it.reason = "Đã lưu trên Drive";
        });
      }

      if (masterUrl) {
        const driveInp = document.getElementById("ds-drive");
        if (driveInp) driveInp.value = masterUrl;
      }
      const archMsg = totalArch ? ` · Đã cất ${totalArch} đợt cũ vào 99_BanCu` : "";
      progText.textContent = `✅ Hoàn tất Cloud-to-Cloud! Đã lưu ${totalOk}/${selected.length} mục lên Google Drive${archMsg}${totalErr ? ` · Lỗi: ${totalErr}` : ""}.`;
      if (createTask && totalOk > 0) createDocSortOfficeTask(selected);
      showToast(`☁️ Đã lưu & sắp xếp xong ${totalOk} mục thẳng lên Google Drive!`);
    } catch (err) {
      progText.textContent = `⚠️ Lỗi: ${(err && err.message) || "Kiểm tra lại Apps Script"}`;
      showToast("Lỗi lưu lên Drive: " + ((err && err.message) || "").slice(0, 90));
    } finally {
      dsState.isRunning = false;
      renderDocSortUI();
    }
  }

  async function runDocSort() {
    const selected = dsState.items.filter((i) => i.checked);
    const createTask = document.getElementById("ds-create-task").checked;

    if (dsState.isGDrive) {
      if (!selected.length) return;
      await runGDriveCloudSort(selected, createTask);
      return;
    }

    const targetRoot = dsState.dstHandle || dsState.srcHandle;
    if (!targetRoot) {
      if (createTask) {
        createDocSortOfficeTask(dsState.items);
        document.getElementById("doc-sort-modal").classList.remove("open");
      }
      return;
    }

    if (!selected.length) return;
    const mode = dsState.srcHandle ? document.getElementById("ds-mode").value : "copy";
    const archiveOld = !!(document.getElementById("ds-archive-old") && document.getElementById("ds-archive-old").checked);

    if (mode === "move") {
      if (!confirm(`Bạn chọn DI CHUYỂN ${selected.length} mục vào cây chuẩn 3 cấp và xóa ở vị trí cũ. Tiếp tục?`)) {
        return;
      }
    }

    try {
      if (targetRoot.requestPermission) {
        const perm = await targetRoot.requestPermission({ mode: "readwrite" });
        if (perm !== "granted") {
          showToast("Chưa được cấp quyền ghi vào thư mục đích!");
          return;
        }
      }
      if (mode === "move" && dsState.srcHandle !== targetRoot && dsState.srcHandle.requestPermission) {
        const permSrc = await dsState.srcHandle.requestPermission({ mode: "readwrite" });
        if (permSrc !== "granted") {
          showToast("Chưa được cấp quyền xóa bản gốc ở chế độ Di chuyển!");
          return;
        }
      }
    } catch (err) {
      showToast("Lỗi xin quyền thư mục: " + err.message);
      return;
    }

    dsState.isRunning = true;
    const progWrap = document.getElementById("ds-progress-wrap");
    const progFill = document.getElementById("ds-progress-fill");
    const progText = document.getElementById("ds-progress-text");
    const btnRun = document.getElementById("btn-ds-run");
    progWrap.style.display = "block";
    btnRun.disabled = true;

    // Gom danh sách tên thư mục đợt mới theo từng nhánh đích để tự động đẩy đợt cũ vào 99_BanCu (chỉ làm 1 lần mỗi nhánh)
    const incomingByPath = {};
    selected.forEach((it) => {
      if (it.kind === "directory") {
        if (!incomingByPath[it.targetPath]) incomingByPath[it.targetPath] = new Set();
        incomingByPath[it.targetPath].add(buildDatedDestName(it.name, it.itemDate, it.parentTag));
      }
    });

    const dirCache = {};
    const archivedPaths = new Set();
    let okCount = 0;
    let errCount = 0;
    let archivedCount = 0;

    for (let i = 0; i < selected.length; i++) {
      const it = selected[i];
      const datedName = buildDatedDestName(it.name, it.itemDate, it.parentTag);
      const pct = Math.round(((i + 1) / selected.length) * 100);
      progFill.style.width = pct + "%";
      progText.textContent = `(${i + 1}/${selected.length}) Đang ${mode === "move" ? "di chuyển" : "sao chép"}: ${datedName} → ${it.targetPath}/`;

      try {
        if (!dirCache[it.targetPath]) {
          dirCache[it.targetPath] = await ensureNestedDirHandle(targetRoot, it.targetPath);
        }
        const destDir = dirCache[it.targetPath];

        // Tự động đẩy các gói đợt cũ hơn trong cùng bộ môn vào 99_BanCu
        if (archiveOld && it.kind === "directory" && it.targetPath.includes("/") && !archivedPaths.has(it.targetPath)) {
          archivedPaths.add(it.targetPath);
          archivedCount += await archiveOldSubdirsToBanCu(destDir, incomingByPath[it.targetPath] || new Set());
        }

        if (it.kind === "directory" && it.dirHandle) {
          await copyDirectoryRecursive(it.dirHandle, destDir, datedName);
          if (mode === "move" && it.parentHandle && it.parentHandle.removeEntry) {
            try {
              await it.parentHandle.removeEntry(it.name, { recursive: true });
            } catch (_) {}
          }
        } else if (it.kind === "directory" && it.virtualNode) {
          await copyVirtualNodeRecursive(it.virtualNode, destDir, datedName);
        } else {
          const finalName = await getUniqueFileName(destDir, datedName);
          const destFileHandle = await destDir.getFileHandle(finalName, { create: true });
          const srcFile = it.fileHandle ? await it.fileHandle.getFile() : it.fileObj;
          const writable = await destFileHandle.createWritable();
          await writable.write(srcFile);
          await writable.close();
          if (mode === "move" && it.parentHandle && it.parentHandle.removeEntry) {
            try {
              await it.parentHandle.removeEntry(it.name);
            } catch (_) {}
          }
        }

        it.alreadySorted = true;
        it.checked = false;
        it.reason = mode === "move" ? "Đã di chuyển" : "Đã sao chép";
        okCount++;
      } catch (err) {
        console.error("Sort error:", it.name, err);
        it.reason = "Lỗi ghi";
        errCount++;
      }
    }

    dsState.isRunning = false;
    const archMsg = archivedCount ? ` · Đã cất ${archivedCount} đợt cũ vào 99_BanCu` : "";
    progText.textContent = `✅ Hoàn tất! Thành công ${okCount}/${selected.length} mục${archMsg}${errCount ? ` · Lỗi: ${errCount}` : ""}.`;
    renderDocSortUI();

    if (createTask && okCount > 0) {
      createDocSortOfficeTask(selected);
    }
    showToast(`✅ Đã sắp xếp chuẩn 3 cấp ${okCount} mục${archMsg}!`);
  }

  function createDocSortOfficeTask(items) {
    const roomId = document.getElementById("ds-room").value;
    const entry = office3d.roomEntries[roomId];
    if (!entry) return;
    const room = entry.room;
    room.tasks = room.tasks || [];

    const counts = {};
    items.forEach((it) => {
      counts[it.targetPath] = (counts[it.targetPath] || 0) + 1;
    });
    const summaryParts = Object.keys(counts)
      .sort()
      .map((k) => `${k}: ${counts[k]}`);

    const batchDate = (document.getElementById("ds-batch-date") && document.getElementById("ds-batch-date").value) || new Date().toISOString().slice(0, 10);
    const task = {
      id: "t_" + Date.now(),
      title: `Tiếp nhận & sắp xếp hồ sơ đợt ${batchDate} · "${dsState.srcName}" (${items.length} mục)`,
      project: document.getElementById("ds-project").value || "CHUNG",
      stage: document.getElementById("ds-stage").value || "TKKT",
      category: "Hồ sơ trình duyệt",
      party: "Tư vấn TK",
      assignee: room.lead || "QLTK",
      assigner: (window.CloudSync && window.CloudSync.user) ? window.CloudSync.getDisplayName() : "QLTK",
      due: new Date().toISOString().slice(0, 10),
      priority: "normal",
      driveUrl: document.getElementById("ds-drive").value.trim(),
      note: `Đã phân loại chuẩn CDE 3 cấp: ${summaryParts.join(" · ")}`,
      createdAt: new Date().toISOString(),
      done: false
    };

    room.tasks.unshift(task);
    recordHistory("add", entry.floorId, room, task);
    autoUpdateRoomStatusText(room);
    office3d.refreshRoomPill(room.id);
    saveData(true);
    office3d.setFloor(entry.floorId, false);
    syncFloorButtons(entry.floorId);
    office3d.selectRoom(room.id);
  }

  function exportDocSortExcel() {
    if (!dsState.items.length) return;
    const rowsHtml = dsState.items
      .map((it, i) => {
        const destPreview = `${it.targetPath}/${buildDatedDestName(it.name, it.itemDate, it.parentTag)}`;
        return `
      <tr>
        <td style="text-align:center">${i + 1}</td>
        <td>${it.kind === "directory" ? "Gói thư mục" : "Văn bản"}</td>
        <td>${escapeHTML(it.name)}</td>
        <td>${escapeHTML(it.relPath)}</td>
        <td><b>${escapeHTML(destPreview)}</b></td>
        <td>${escapeHTML(it.reason)}</td>
      </tr>`;
      })
      .join("");

    const html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
      <head><meta charset="UTF-8"><style>
        table { border-collapse: collapse; font-family: Arial; font-size: 10pt; }
        th, td { border: 1px solid #cbd5e1; padding: 6px 8px; }
        th { background: #1e3a8a; color: #fff; }
      </style></head>
      <body><table>
        <tr><td colspan="6" style="border:none;font-size:13pt;font-weight:bold;padding:8px">DANH MỤC KIỂM KÊ HỒ SƠ CHUẨN CDE 3 CẤP: ${escapeHTML(dsState.srcName)}</td></tr>
        <tr><th>STT</th><th>Loại</th><th>Tên gói / Văn bản</th><th>Đường dẫn gốc</th><th>Đường dẫn đích chuẩn (3 cấp)</th><th>Ghi chú</th></tr>
        ${rowsHtml}
      </table></body></html>`;

    const blob = new Blob(["\uFEFF" + html], { type: "application/vnd.ms-excel;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `DanhMuc_HoSo_CDE_${dsState.srcName.replace(/[^\w\-]+/g, "_")}_${new Date().toISOString().slice(0, 10)}.xls`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Đã xuất file Excel Danh mục Hồ sơ chuẩn CDE!");
  }

  function downloadDocSortScript() {
    const selected = dsState.items.filter((i) => i.checked);
    if (!selected.length) return;
    const mode = document.getElementById("ds-mode").value;
    const cmd = mode === "move" ? "Move-Item" : "Copy-Item";
    const dstRootPs = dsState.dstPathText ? `'${dsState.dstPathText.replace(/'/g, "''")}'` : "$PSScriptRoot";
    const lines = [
      "# Script tu dong sap xep ho so chuan CDE 3 cap - Tao boi Virtual Office 3D",
      "# Cach dung: Dat file .ps1 nay ben trong thu muc ho so nguon, chuot phai -> Run with PowerShell",
      '$ErrorActionPreference = "Continue"',
      "$root = $PSScriptRoot",
      `$dstRoot = ${dstRootPs}`,
      ""
    ];
    selected.forEach((it) => {
      const safeRel = it.relPath.replace(/\//g, "\\").replace(/'/g, "''");
      const safeDstDir = it.targetPath.replace(/\//g, "\\").replace(/'/g, "''");
      const datedName = buildDatedDestName(it.name, it.itemDate, it.parentTag).replace(/'/g, "''");
      const recFlag = (mode === "copy" && it.kind === "directory") ? " -Recurse" : "";
      lines.push(`$src = Join-Path $root '${safeRel}'`);
      lines.push(`$dstDir = Join-Path $dstRoot '${safeDstDir}'`);
      lines.push(`$dstFull = Join-Path $dstDir '${datedName}'`);
      lines.push(`if (Test-Path -LiteralPath $src) { New-Item -ItemType Directory -Force -Path $dstDir | Out-Null; ${cmd} -LiteralPath $src -Destination $dstFull${recFlag} -Force }`);
    });
    lines.push('Write-Host "Hoan tat sap xep ho so chuan CDE 3 cap!" -ForegroundColor Green');
    lines.push("Pause");

    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/plain;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `SapXep_CDE_${dsState.srcName.replace(/[^\w\-]+/g, "_")}.ps1`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Đã tải script PowerShell (.ps1) chuẩn CDE 3 cấp!");
  }

  // =========================================================================
  // ĐỜI SỐNG VĂN PHÒNG THÔNG MINH · VIETQR · VÒNG QUAY · MUA CHUNG · 3D · AI
  // =========================================================================
  let wheelAngle = 0;
  let wheelSpinning = false;
  let wheelLastWinner = "";
  let wheelMode = "food";
  let waterRemindTimer = null;

  function ensureLifeData() {
    ensureCafeData();
    if (!officeData.cafe.bank) officeData.cafe.bank = { bankId: "MB", acc: "", name: "" };
    if (!Array.isArray(officeData.cafe.groupBuys)) officeData.cafe.groupBuys = [];
    if (!officeData.life) officeData.life = { profiles: {}, kudos: [], meetings: [] };
    if (!officeData.life.profiles) officeData.life.profiles = {};
    if (!Array.isArray(officeData.life.kudos)) officeData.life.kudos = [];
    if (!Array.isArray(officeData.life.meetings)) officeData.life.meetings = [];
  }

  function showVietQRForOrder(person, drink, amount) {
    ensureLifeData();
    const bankId = (document.getElementById("cafe-bank-id") && document.getElementById("cafe-bank-id").value) || officeData.cafe.bank.bankId || "MB";
    const acc = (document.getElementById("cafe-bank-acc") && document.getElementById("cafe-bank-acc").value.trim()) || officeData.cafe.bank.acc || "";
    const accName = (document.getElementById("cafe-bank-name") && document.getElementById("cafe-bank-name").value.trim()) || officeData.cafe.bank.name || "";
    if (!acc) {
      showToast("⚠️ Nhập Số tài khoản nhận tiền ở thanh xanh bên dưới để tạo mã VietQR nhé!");
      const inp = document.getElementById("cafe-bank-acc");
      if (inp) inp.focus();
      return;
    }
    const info = `${stripVN(person).toUpperCase()} CK ${stripVN(drink).slice(0, 22).toUpperCase()}`;
    const url = `https://img.vietqr.io/image/${encodeURIComponent(bankId)}-${encodeURIComponent(acc)}-compact2.png?amount=${Math.round(amount)}&addInfo=${encodeURIComponent(info)}&accountName=${encodeURIComponent(accName)}`;
    const box = document.getElementById("vietqr-popup");
    document.getElementById("vietqr-img").src = url;
    document.getElementById("vietqr-title").textContent = `💸 ${person} · ${formatVND(amount)} (${drink})`;
    document.getElementById("vietqr-sub").textContent = `Quét bằng bất kỳ App Ngân hàng nào — tự điền sẵn ${formatVND(amount)} & nội dung "${info}"`;
    box.style.display = "flex";
  }

  function getWheelItems() {
    const ta = document.getElementById("wheel-items-input");
    return String((ta && ta.value) || "")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function drawLuckyWheel() {
    const canvas = document.getElementById("wheel-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const items = getWheelItems();
    const W = canvas.width;
    const H = canvas.height;
    const cx = W / 2;
    const cy = H / 2;
    const r = Math.min(cx, cy) - 6;

    ctx.clearRect(0, 0, W, H);
    if (!items.length) return;

    const palette = ["#f43f5e", "#f59e0b", "#10b981", "#3b82f6", "#8b5cf6", "#ec4899", "#06b6d4", "#84cc16", "#f97316", "#6366f1"];
    const step = (Math.PI * 2) / items.length;

    items.forEach((label, i) => {
      const start = wheelAngle + i * step;
      const end = start + step;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, start, end);
      ctx.closePath();
      ctx.fillStyle = palette[i % palette.length];
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(start + step / 2);
      ctx.textAlign = "right";
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 12px Inter, Arial, sans-serif";
      const txt = label.length > 15 ? label.slice(0, 14) + "…" : label;
      ctx.fillText(txt, r - 12, 4);
      ctx.restore();
    });

    // Tâm vòng quay
    ctx.beginPath();
    ctx.arc(cx, cy, 20, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#1e293b";
    ctx.stroke();
    ctx.fillStyle = "#1e293b";
    ctx.font = "bold 11px Inter, Arial";
    ctx.textAlign = "center";
    ctx.fillText("GO", cx, cy + 4);
  }

  function spinLuckyWheel() {
    if (wheelSpinning) return;
    const items = getWheelItems();
    if (items.length < 2) {
      showToast("Nhập ít nhất 2 lựa chọn để quay nhé!");
      return;
    }
    wheelSpinning = true;
    const btnSpin = document.getElementById("btn-wheel-spin");
    const btnAnn = document.getElementById("btn-wheel-announce");
    const resEl = document.getElementById("wheel-result");
    btnSpin.disabled = true;
    btnAnn.disabled = true;
    resEl.innerHTML = "🎡 Đang quay...";

    const startAngle = wheelAngle;
    const extraTurns = (5 + Math.random() * 4) * Math.PI * 2;
    const duration = 3600;
    const t0 = performance.now();

    function frame(now) {
      const p = Math.min(1, (now - t0) / duration);
      const ease = 1 - Math.pow(1 - p, 3.2);
      wheelAngle = startAngle + extraTurns * ease;
      drawLuckyWheel();
      if (p < 1) {
        requestAnimationFrame(frame);
      } else {
        wheelSpinning = false;
        btnSpin.disabled = false;
        btnAnn.disabled = false;
        // Kim chỉ ở góc -PI/2 (phía trên cùng)
        const step = (Math.PI * 2) / items.length;
        const norm = (((-Math.PI / 2 - wheelAngle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const winIdx = Math.floor(norm / step) % items.length;
        wheelLastWinner = items[winIdx];
        resEl.innerHTML =
          wheelMode === "food"
            ? `🎉 Trưa nay chốt món: <b style="color:var(--accent);font-size:14px">${escapeHTML(wheelLastWinner)}</b>!`
            : `🎉 Người may mắn đặt nước hôm nay: <b style="color:var(--accent);font-size:14px">${escapeHTML(wheelLastWinner)}</b>!`;
        showToast(`🎡 Kết quả vòng quay: ${wheelLastWinner}!`);
      }
    }
    requestAnimationFrame(frame);
  }

  function renderGroupBuyList() {
    ensureLifeData();
    const listEl = document.getElementById("gb-list");
    if (!listEl) return;
    const list = officeData.cafe.groupBuys || [];
    if (!list.length) {
      listEl.innerHTML = `<div style="text-align:center;color:var(--text-muted);font-size:12px;padding:24px">Chưa có kèo mua chung nào — rủ chị em gom đơn trái cây, đặc sản quê share phí ship đi nào! 🛍️</div>`;
      return;
    }
    const me = getMyChatName();
    listEl.innerHTML = list
      .map((g) => {
        const joined = (g.members || []).includes(me);
        return `
        <div class="gb-card">
          <div style="min-width:0;flex:1">
            <div style="font-weight:700">🛍️ ${escapeHTML(g.title)} ${g.price ? `<span style="color:var(--accent)">· ${escapeHTML(g.price)}</span>` : ""}</div>
            <div style="font-size:11px;color:var(--text-muted);margin-top:2px">
              Chủ kèo: <b>${escapeHTML(g.host)}</b> ${g.deadline ? `· Chốt: ${escapeHTML(g.deadline)}` : ""} · Đã tham gia (${(g.members || []).length}): ${escapeHTML((g.members || []).join(", "))}
            </div>
          </div>
          <div style="display:flex;gap:5px;flex-shrink:0">
            <button class="preset-chip gb-join-btn ${joined ? "on" : ""}" data-id="${escapeHTML(g.id)}">${joined ? "✅ Đã ké" : "+ Ké đơn"}</button>
            <button class="task-del gb-del-btn" data-id="${escapeHTML(g.id)}" title="Xóa">&times;</button>
          </div>
        </div>`;
      })
      .join("");

    listEl.querySelectorAll(".gb-join-btn").forEach((b) => {
      b.addEventListener("click", () => {
        const g = officeData.cafe.groupBuys.find((x) => x.id === b.dataset.id);
        if (!g) return;
        g.members = g.members || [];
        if (g.members.includes(me)) g.members = g.members.filter((x) => x !== me);
        else g.members.push(me);
        saveData(false);
        renderGroupBuyList();
      });
    });
    listEl.querySelectorAll(".gb-del-btn").forEach((b) => {
      b.addEventListener("click", () => {
        officeData.cafe.groupBuys = officeData.cafe.groupBuys.filter((x) => x.id !== b.dataset.id);
        saveData(false);
        renderGroupBuyList();
      });
    });
  }

  function renderKudosUI() {
    ensureLifeData();
    const kudos = officeData.life.kudos || [];
    const boardEl = document.getElementById("kudos-board");
    const feedEl = document.getElementById("kudos-feed");
    if (!boardEl || !feedEl) return;

    const scores = {};
    kudos.forEach((k) => {
      scores[k.to] = (scores[k.to] || 0) + 1;
    });
    const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
    if (!ranked.length) {
      boardEl.innerHTML = `<div style="font-size:11.5px;color:var(--text-muted)">Chưa có ai được tặng tim — hãy gửi tim cảm ơn đồng nghiệp đầu tiên nhé! 💖</div>`;
    } else {
      const medals = ["🥇", "🥈", "🥉"];
      boardEl.innerHTML = ranked
        .slice(0, 6)
        .map(
          ([name, cnt], idx) => `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 8px;border-radius:8px;background:var(--surface-solid);border:1px solid var(--border);font-size:12px">
            <span>${medals[idx] || "⭐"} <b>${escapeHTML(name)}</b></span>
            <span style="color:#ec4899;font-weight:700">${cnt} 💖</span>
          </div>`
        )
        .join("");
    }

    if (!kudos.length) {
      feedEl.innerHTML = `<div style="font-size:11.5px;color:var(--text-muted)">Lời cảm ơn &amp; chúc mừng sinh nhật sẽ hiện ở đây.</div>`;
    } else {
      feedEl.innerHTML = kudos
        .slice(0, 20)
        .map(
          (k) => `
          <div style="padding:6px 8px;border-radius:8px;background:var(--surface-solid);border:1px solid var(--border);font-size:11.5px">
            <div><b>${escapeHTML(k.from)}</b> ${escapeHTML(k.emoji)} <b>${escapeHTML(k.to)}</b> <span style="font-size:10px;color:var(--text-muted);float:right">${escapeHTML(formatDateTimeVN(k.time))}</span></div>
            <div style="margin-top:2px">${escapeHTML(k.msg)}</div>
          </div>`
        )
        .join("");
    }
  }

  function renderMeetingsUI() {
    ensureLifeData();
    const listEl = document.getElementById("mt-list");
    if (!listEl) return;
    const list = officeData.life.meetings || [];
    if (!list.length) {
      listEl.innerHTML = `<div style="text-align:center;color:var(--text-muted);font-size:12px;padding:18px">Chưa có lịch đặt phòng họp nào.</div>`;
      return;
    }
    listEl.innerHTML = list
      .map(
        (m) => `
        <div class="gb-card">
          <div>
            <div style="font-weight:700">📅 ${escapeHTML(m.room)} · <span style="color:var(--accent)">${escapeHTML(m.date)} (${escapeHTML(m.time)})</span></div>
            <div style="font-size:11.5px;color:var(--text-muted);margin-top:2px">${escapeHTML(m.title)} · Người đặt: <b>${escapeHTML(m.by)}</b></div>
          </div>
          <button class="task-del mt-del-btn" data-id="${escapeHTML(m.id)}" title="Hủy lịch">&times;</button>
        </div>`
      )
      .join("");
    listEl.querySelectorAll(".mt-del-btn").forEach((b) => {
      b.addEventListener("click", () => {
        officeData.life.meetings = officeData.life.meetings.filter((x) => x.id !== b.dataset.id);
        saveData(false);
        renderMeetingsUI();
      });
    });
  }

  function startOrStopWaterReminder(enabled) {
    if (waterRemindTimer) {
      clearInterval(waterRemindTimer);
      waterRemindTimer = null;
    }
    localStorage.setItem("glabim_water_remind", enabled ? "1" : "0");
    if (!enabled) return;
    const tips = [
      "💧 Đến giờ uống 1 ngụm nước cho đẹp da nào chị em ơi!",
      "🧘‍♀️ Đứng dậy vươn vai 30 giây thả lỏng cổ vai gáy nhé cả nhà!",
      "💧 Uống một ly nước ấm để tỉnh táo chạy tiếp công việc nào!",
      "👀 Nghỉ mắt 20 giây nhìn ra xa để đỡ mỏi mắt nhé!"
    ];
    waterRemindTimer = setInterval(() => {
      const tip = tips[Math.floor(Math.random() * tips.length)];
      showToast(tip);
      office3d.triggerStaffSpeech(getMyChatName(), tip, { shouldWalk: false });
    }, 90 * 60 * 1000); // 90 phút
  }

  async function generateAIWriterDraft() {
    const apiKey = (localStorage.getItem("glabim_gemini_key") || "").trim();
    if (!apiKey) {
      showToast("Chưa có Gemini API Key! Vào ⚙️ Cấu hình để dán key miễn phí.");
      return;
    }
    const type = document.getElementById("aiw-type").value;
    const prompt = document.getElementById("aiw-prompt").value.trim();
    if (!prompt) {
      showToast("Nhập vài ý chính để AI soạn giúp bạn nhé!");
      return;
    }
    const btn = document.getElementById("btn-aiw-gen");
    const out = document.getElementById("aiw-output");
    btn.disabled = true;
    btn.textContent = "🤖 Đang viết...";
    out.value = "🤖 Trợ lý AI đang soạn thảo văn bản chuẩn công sở cho bạn...";
    try {
      let modelNames = ["gemini-flash-latest", "gemini-2.5-flash-lite", "gemini-2.5-flash"];
      try {
        const lr = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
        if (lr.ok) {
          const lj = await lr.json();
          const fl = (lj.models || [])
            .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
            .map((m) => (m.name || "").replace(/^models\//, ""))
            .filter((n) => n && n.includes("flash") && !n.includes("tts") && !n.includes("audio"))
            .sort()
            .reverse();
          if (fl.length) modelNames = [...new Set(fl.slice(0, 4))];
        }
      } catch (_) {}

      const fullPrompt =
        `Bạn là trợ lý hành chính & quản lý thiết kế xây dựng chuyên nghiệp tại Việt Nam.\n` +
        `Hãy soạn một "${type}" hoàn chỉnh, lịch sự, rõ ràng, dễ hiểu bằng tiếng Việt từ ý chính sau:\n"${prompt}"\n` +
        `Trả về trực tiếp nội dung văn bản sẵn sàng copy gửi đi (không thêm lời giải thích thừa).`;

      let text = "";
      let lastErr = "";
      for (const m of modelNames) {
        try {
          const resp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${encodeURIComponent(apiKey)}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: fullPrompt }] }] })
            }
          );
          const json = await resp.json();
          if (resp.ok && json && json.candidates && json.candidates[0]) {
            text = (json.candidates[0].content.parts[0] && json.candidates[0].content.parts[0].text) || "";
            break;
          }
          lastErr = (json && json.error && json.error.message) || `HTTP ${resp.status}`;
        } catch (e) {
          lastErr = e.message;
        }
      }
      if (!text) throw new Error(lastErr || "AI không phản hồi");
      out.value = text.trim();
      showToast("✅ AI đã soạn xong văn bản!");
    } catch (err) {
      out.value = "";
      showToast("Lỗi AI soạn văn bản: " + ((err && err.message) || "").slice(0, 80));
    } finally {
      btn.disabled = false;
      btn.textContent = "✨ AI Viết ngay";
    }
  }

  function initOfficeLifeFeature() {
    ensureLifeData();

    // 1. VietQR bank config
    const bankIdEl = document.getElementById("cafe-bank-id");
    const bankAccEl = document.getElementById("cafe-bank-acc");
    const bankNameEl = document.getElementById("cafe-bank-name");
    if (bankIdEl && bankAccEl && bankNameEl) {
      bankIdEl.value = officeData.cafe.bank.bankId || "MB";
      bankAccEl.value = officeData.cafe.bank.acc || "";
      bankNameEl.value = officeData.cafe.bank.name || "";
      const saveBank = () => {
        ensureLifeData();
        officeData.cafe.bank = {
          bankId: bankIdEl.value,
          acc: bankAccEl.value.trim(),
          name: bankNameEl.value.trim()
        };
        saveData(false);
      };
      bankIdEl.addEventListener("change", saveBank);
      bankAccEl.addEventListener("input", saveBank);
      bankNameEl.addEventListener("input", saveBank);
    }
    const btnQrClose = document.getElementById("btn-vietqr-close");
    if (btnQrClose) {
      btnQrClose.addEventListener("click", () => {
        document.getElementById("vietqr-popup").style.display = "none";
      });
    }

    // 2. Vòng quay may mắn "Trưa nay ăn gì / Ai đặt nước?"
    const DEFAULT_FOODS = ["Bún đậu mắm tôm", "Cơm tấm sườn bì", "Bún chả Hà Nội", "Phở bò tái chín", "Bún bò Huế", "Mì Quảng", "Cơm văn phòng", "Gà rán / Burger"];
    const wheelInp = document.getElementById("wheel-items-input");
    const btnFood = document.getElementById("btn-wheel-food");
    const btnStaff = document.getElementById("btn-wheel-staff");
    if (wheelInp) {
      wheelInp.value = DEFAULT_FOODS.join("\n");
      wheelInp.addEventListener("input", drawLuckyWheel);
    }
    if (btnFood && btnStaff) {
      btnFood.addEventListener("click", () => {
        wheelMode = "food";
        btnFood.classList.add("on");
        btnStaff.classList.remove("on");
        wheelInp.value = DEFAULT_FOODS.join("\n");
        drawLuckyWheel();
      });
      btnStaff.addEventListener("click", () => {
        wheelMode = "staff";
        btnStaff.classList.add("on");
        btnFood.classList.remove("on");
        wheelInp.value = getAllStaffNames().join("\n");
        drawLuckyWheel();
      });
    }
    const btnSpin = document.getElementById("btn-wheel-spin");
    if (btnSpin) btnSpin.addEventListener("click", spinLuckyWheel);
    const btnAnn = document.getElementById("btn-wheel-announce");
    if (btnAnn) {
      btnAnn.addEventListener("click", () => {
        if (!wheelLastWinner) return;
        const msg =
          wheelMode === "food"
            ? `🎡 Vòng quay chốt trưa nay ăn: ${wheelLastWinner}! Ai đi cùng nào? 🍜`
            : `🎡 Vòng quay gọi tên @${wheelLastWinner} đặt nước cho cả phòng hôm nay nha! 🧋`;
        sendFloorChatPayload(msg);
        showToast("Đã chốt kết quả vòng quay lên Chat tầng!");
      });
    }

    // 3. Bảng tin Mua chung
    const btnGbAdd = document.getElementById("btn-gb-add");
    if (btnGbAdd) {
      btnGbAdd.addEventListener("click", () => {
        const title = document.getElementById("gb-title").value.trim();
        if (!title) return;
        ensureLifeData();
        const me = getMyChatName();
        officeData.cafe.groupBuys.unshift({
          id: "gb_" + Date.now(),
          title,
          price: document.getElementById("gb-price").value.trim(),
          deadline: document.getElementById("gb-deadline").value.trim(),
          host: me,
          members: [me]
        });
        document.getElementById("gb-title").value = "";
        document.getElementById("gb-price").value = "";
        document.getElementById("gb-deadline").value = "";
        saveData(false);
        renderGroupBuyList();
        showToast("Đã đăng kèo mua chung! 🛍️");
      });
    }

    // 4. Modal Đời sống Văn phòng 3D (#life-modal)
    const lifeModal = document.getElementById("life-modal");
    if (!lifeModal) return;

    let selectedOutfit = "#ec4899";
    let selectedDecor = "none";

    const syncDecorFormForPerson = (name) => {
      ensureLifeData();
      const prof = officeData.life.profiles[name] || {};
      selectedOutfit = prof.outfitColor || getStaffAvatarColor(name);
      selectedDecor = prof.decor || "none";
      document.getElementById("life-mood").value = prof.mood || "";
      document.querySelectorAll("#life-outfit-swatches .swatch-btn").forEach((b) => {
        b.classList.toggle("on", b.dataset.color.toLowerCase() === selectedOutfit.toLowerCase());
      });
      document.querySelectorAll("#life-decor-grid .decor-card").forEach((b) => {
        b.classList.toggle("on", b.dataset.decor === selectedDecor);
      });
    };

    const switchLifeTab = (which) => {
      [
        ["tab-life-decor", "pane-life-decor", "decor"],
        ["tab-life-kudos", "pane-life-kudos", "kudos"],
        ["tab-life-meeting", "pane-life-meeting", "meeting"],
        ["tab-life-ai", "pane-life-ai", "ai"]
      ].forEach(([tid, pid, key]) => {
        const t = document.getElementById(tid);
        const p = document.getElementById(pid);
        if (t) t.classList.toggle("on", key === which);
        if (p) p.style.display = key === which ? "flex" : "none";
      });
      if (which === "kudos") renderKudosUI();
      if (which === "meeting") renderMeetingsUI();
    };

    document.getElementById("tab-life-decor").addEventListener("click", () => switchLifeTab("decor"));
    document.getElementById("tab-life-kudos").addEventListener("click", () => switchLifeTab("kudos"));
    document.getElementById("tab-life-meeting").addEventListener("click", () => switchLifeTab("meeting"));
    document.getElementById("tab-life-ai").addEventListener("click", () => switchLifeTab("ai"));

    document.getElementById("btn-life").addEventListener("click", () => {
      const names = getAllStaffNames();
      const opts = names.map((n) => `<option value="${escapeHTML(n)}">${escapeHTML(n)}</option>`).join("");
      const pSel = document.getElementById("life-person");
      const kSel = document.getElementById("kudos-to");
      pSel.innerHTML = opts;
      kSel.innerHTML = opts;
      const me = getMyChatName();
      const matched = names.find((n) => n.toLowerCase() === me.toLowerCase());
      if (matched) pSel.value = matched;
      const other = names.find((n) => n.toLowerCase() !== me.toLowerCase());
      if (other) kSel.value = other;

      syncDecorFormForPerson(pSel.value);
      document.getElementById("mt-date").value = new Date().toISOString().slice(0, 10);
      document.getElementById("cb-water-remind").checked = localStorage.getItem("glabim_water_remind") === "1";
      switchLifeTab("decor");
      lifeModal.classList.add("open");
    });

    document.getElementById("life-person").addEventListener("change", (e) => syncDecorFormForPerson(e.target.value));
    document.getElementById("btn-close-life").addEventListener("click", () => lifeModal.classList.remove("open"));
    lifeModal.addEventListener("click", (e) => {
      if (e.target === lifeModal) lifeModal.classList.remove("open");
    });

    document.querySelectorAll("#life-outfit-swatches .swatch-btn").forEach((b) => {
      b.addEventListener("click", () => {
        selectedOutfit = b.dataset.color;
        document.querySelectorAll("#life-outfit-swatches .swatch-btn").forEach((x) => x.classList.remove("on"));
        b.classList.add("on");
      });
    });
    document.querySelectorAll("#life-decor-grid .decor-card").forEach((b) => {
      b.addEventListener("click", () => {
        selectedDecor = b.dataset.decor;
        document.querySelectorAll("#life-decor-grid .decor-card").forEach((x) => x.classList.remove("on"));
        b.classList.add("on");
      });
    });

    document.getElementById("btn-life-save-decor").addEventListener("click", () => {
      ensureLifeData();
      const name = document.getElementById("life-person").value;
      const mood = document.getElementById("life-mood").value;
      officeData.life.profiles[name] = {
        outfitColor: selectedOutfit,
        decor: selectedDecor,
        mood
      };
      office3d.applyLifePersonalization(officeData.life.profiles);
      saveData(false);
      lifeModal.classList.remove("open");
      showToast(`✨ Đã cập nhật góc làm việc 3D cho ${name}!`);
    });

    // Bắn tim / Tặng hoa cảm ơn 3D
    document.getElementById("btn-kudos-send").addEventListener("click", () => {
      ensureLifeData();
      const from = getMyChatName();
      const to = document.getElementById("kudos-to").value;
      const emoji = document.getElementById("kudos-type").value;
      const msg = document.getElementById("kudos-msg").value.trim() || "Cảm ơn bạn rất nhiều! 💖";
      officeData.life.kudos.unshift({
        id: "k_" + Date.now(),
        from,
        to,
        emoji,
        msg,
        time: new Date().toISOString()
      });
      if (officeData.life.kudos.length > 60) officeData.life.kudos.pop();
      document.getElementById("kudos-msg").value = "";
      saveData(false);
      renderKudosUI();
      lifeModal.classList.remove("open");
      office3d.triggerKudosEffect(from, to, emoji, msg);
      sendFloorChatPayload(`${emoji} Gửi @${to}: ${msg}`);
      showToast(`Đã gửi ${emoji} tới ${to}!`);
    });

    // Đặt lịch phòng họp
    document.getElementById("btn-mt-add").addEventListener("click", () => {
      ensureLifeData();
      const title = document.getElementById("mt-title").value.trim();
      const date = document.getElementById("mt-date").value;
      const time = document.getElementById("mt-time").value.trim() || "09:00 - 10:00";
      const room = document.getElementById("mt-room").value;
      if (!title) {
        showToast("Nhập nội dung cuộc họp nhé!");
        return;
      }
      officeData.life.meetings.unshift({
        id: "mt_" + Date.now(),
        room,
        date,
        time,
        title,
        by: getMyChatName()
      });
      document.getElementById("mt-title").value = "";
      saveData(false);
      renderMeetingsUI();
      showToast(`📅 Đã đặt lịch ${room} (${date} · ${time})!`);
    });

    // Nhắc uống nước & giãn cơ
    const cbWater = document.getElementById("cb-water-remind");
    cbWater.addEventListener("change", () => {
      startOrStopWaterReminder(cbWater.checked);
      showToast(cbWater.checked ? "💧 Đã bật nhắc uống nước & giãn cơ mỗi 90 phút!" : "Đã tắt nhắc uống nước.");
    });
    document.getElementById("btn-water-test").addEventListener("click", () => {
      const tip = "💧 Uống 1 ngụm nước cho đẹp da & thả lỏng cổ vai gáy nào chị em ơi!";
      showToast(tip);
      office3d.triggerStaffSpeech(getMyChatName(), tip, { shouldWalk: false });
    });
    if (localStorage.getItem("glabim_water_remind") === "1") {
      startOrStopWaterReminder(true);
    }

    // AI Soạn Văn bản
    document.getElementById("btn-aiw-gen").addEventListener("click", generateAIWriterDraft);
    document.getElementById("btn-aiw-copy").addEventListener("click", () => {
      const val = document.getElementById("aiw-output").value.trim();
      if (!val) return;
      navigator.clipboard.writeText(val).then(() => showToast("📋 Đã copy văn bản!"));
    });
  }
})();
