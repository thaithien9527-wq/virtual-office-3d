// Module Đăng nhập & Đồng bộ Online Realtime qua Supabase (Bảo mật Cấp 2)

(function () {
  const SUPABASE_URL = "https://uxegcvcddmgpwmemeepn.supabase.co";
  const SUPABASE_KEY = "sb_publishable_aMskwc95Ha5Xwu1pC56S9A__jjCfHaH";

  let client = null;
  let currentUser = null;
  let clientId = "c_" + Math.random().toString(36).slice(2, 10);
  let saveTimer = null;
  let pollTimer = null;
  let lastUpdatedAt = null;
  let lastChatId = 0;
  let isApplyingRemote = false;

  const CloudSync = {
    isReady: false,
    user: null,
    customUserMap: {}, // email (lowercase) -> { displayName, roomId, role }

    setUserMap(mapObj) {
      this.customUserMap = mapObj || {};
      if (currentUser) {
        const lbl = document.getElementById("user-name-label");
        if (lbl) lbl.textContent = this.getDisplayName();
      }
    },

    init(callbacks) {
      this.cb = callbacks || {};
      if (!window.supabase || !window.supabase.createClient) {
        console.warn("Supabase SDK chưa tải được, chạy chế độ offline.");
        if (this.cb.onOffline) this.cb.onOffline();
        return;
      }

      client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
      this.isReady = true;

      client.auth.getSession().then(({ data }) => {
        if (data && data.session && data.session.user) {
          this._onSignedIn(data.session.user);
        } else {
          this._showLogin(true);
        }
      });

      client.auth.onAuthStateChange((_event, session) => {
        if (session && session.user) {
          if (!currentUser || currentUser.id !== session.user.id) {
            this._onSignedIn(session.user);
          }
        } else {
          currentUser = null;
          this.user = null;
          this._showLogin(true);
        }
      });
    },

    async signIn(email, password) {
      if (!client) throw new Error("Chưa kết nối máy chủ");
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
      return data.user;
    },

    async resetPassword(email) {
      if (!client) throw new Error("Chưa kết nối máy chủ");
      const { error } = await client.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + window.location.pathname
      });
      if (error) throw error;
      return true;
    },

    async signOut() {
      if (!client) return;
      await client.auth.signOut();
      location.reload();
    },

    getProfile() {
      if (!currentUser) {
        return { role: "guest", displayName: "", roomId: null, floorId: 1 };
      }
      const email = (currentUser.email || "").toLowerCase();
      const prefix = email.split("@")[0];
      const meta = currentUser.user_metadata || {};

      // Ưu tiên 1: Bảng gán Email thật -> Nhân vật do Admin cấu hình trong ⚙️
      if (this.customUserMap && this.customUserMap[email]) {
        const cm = this.customUserMap[email];
        return {
          role: cm.role || "staff",
          displayName: cm.displayName || prefix,
          roomId: cm.roomId || null,
          floorId: cm.floorId || 1
        };
      }

      // Bảng ánh xạ tài khoản -> Tên hiển thị, Quyền (admin | leader | staff) & Phòng phụ trách
      const rules = [
        { keys: ["thaithien9527", "thien"], role: "admin", displayName: "Thiên (Admin)", roomId: "p1_qltk", floorId: 1 },
        { keys: ["hoannq", "hoan", "giamdoc"], role: "leader", displayName: "Giám đốc · Anh Hoàn", roomId: "p3_giamdoc", floorId: 3 },
        { keys: ["chutich"], role: "leader", displayName: "Chủ tịch", roomId: "p3_chutich", floorId: 3 },
        { keys: ["lam"], role: "leader", displayName: "PGĐ · Anh Lâm", roomId: "p3_pgd_lam", floorId: 3 },
        { keys: ["truong"], role: "leader", displayName: "PGĐ · Anh Trường", roomId: "p3_pgd_truong", floorId: 3 },
        { keys: ["dieu"], role: "staff", displayName: "Chị Diệu", roomId: "p1_phapche", floorId: 1 },
        { keys: ["mai"], role: "staff", displayName: "Chị Mai", roomId: "p1_qs", floorId: 1 },
        { keys: ["phuong"], role: "staff", displayName: "Chị Phượng", roomId: "p1_ketoan", floorId: 1 },
        { keys: ["nga"], role: "staff", displayName: "Nga", roomId: "p1_thuquy", floorId: 1 },
        { keys: ["ly"], role: "staff", displayName: "Lý", roomId: "p1_thuquy", floorId: 1 },
        { keys: ["nhi"], role: "staff", displayName: "Nhi", roomId: "p1_hr", floorId: 1 },
        { keys: ["thanh"], role: "staff", displayName: "Anh Thành", roomId: "p2_gdban", floorId: 2 },
        { keys: ["nuong"], role: "staff", displayName: "Chị Nương", roomId: "p2_vpban", floorId: 2 }
      ];

      for (const r of rules) {
        if (r.keys.some((k) => prefix === k || prefix.startsWith(k))) {
          return {
            role: meta.role || r.role,
            displayName: meta.full_name || r.displayName,
            roomId: meta.roomId || r.roomId,
            floorId: r.floorId
          };
        }
      }
      return {
        role: meta.role || "staff",
        displayName: meta.full_name || prefix,
        roomId: meta.roomId || null,
        floorId: 1
      };
    },

    canEditRoom(roomId) {
      const p = this.getProfile();
      if (p.role === "admin") return true;
      if (p.role === "staff" && p.roomId && p.roomId === roomId) return true;
      return false;
    },

    canAssignTask() {
      const p = this.getProfile();
      return p.role === "admin" || p.role === "leader";
    },

    getDisplayName() {
      return this.getProfile().displayName;
    },

    _showLogin(show) {
      const gate = document.getElementById("auth-gate");
      if (gate) gate.classList.toggle("open", !!show);
    },

    async _onSignedIn(user) {
      currentUser = user;
      this.user = user;
      this._showLogin(false);

      const badge = document.getElementById("user-badge");
      if (badge) {
        badge.style.display = "inline-flex";
        document.getElementById("user-name-label").textContent = this.getDisplayName();
      }

      // 1. Tải dữ liệu văn phòng từ Supabase
      try {
        const { data: row, error } = await client
          .from("office_state")
          .select("data, updated_by, updated_at")
          .eq("id", "main")
          .maybeSingle();

        if (error) {
          this._setSyncStatus(false, "Chưa chạy SQL tạo bảng trên Supabase!");
          if (this.cb.onSyncError) this.cb.onSyncError(error.message);
          return;
        }
        this._setSyncStatus(true);

        if (row && row.data && Array.isArray(row.data.floors)) {
          lastUpdatedAt = row.updated_at || null;
          isApplyingRemote = true;
          if (this.cb.onRemoteData) this.cb.onRemoteData(row.data);
          isApplyingRemote = false;
        } else if (!row) {
          if (this.cb.getLocalData) {
            await this.pushStateNow(this.cb.getLocalData());
          }
        }
      } catch (err) {
        console.warn("Lỗi tải office_state:", err);
      }

      // 2. Tải lịch sử Chat Góc Cà phê gần nhất
      try {
        const { data: chats } = await client
          .from("cafe_chat")
          .select("id, sender, message, created_at")
          .order("created_at", { ascending: false })
          .limit(50);
        if (Array.isArray(chats)) {
          const ordered = chats.reverse();
          if (ordered.length) lastChatId = ordered[ordered.length - 1].id || 0;
          if (this.cb.onRemoteChatHistory) this.cb.onRemoteChatHistory(ordered);
        }
      } catch (err) {
        console.warn("Lỗi tải cafe_chat:", err);
      }

      // 3. Lắng nghe Realtime + Polling dự phòng mỗi 3.5 giây (đảm bảo 100% đồng bộ kể cả khi mạng chặn WebSocket)
      this._subscribeRealtime();
      this._startPollingFallback();
    },

    _setSyncStatus(ok, tooltip) {
      const dot = document.querySelector("#user-badge .online-dot");
      const badge = document.getElementById("user-badge");
      if (dot) {
        dot.style.background = ok ? "#10b981" : "#f59e0b";
        dot.style.boxShadow = ok ? "0 0 0 2px rgba(16,185,129,0.25)" : "0 0 0 2px rgba(245,158,11,0.35)";
      }
      if (badge && tooltip) badge.title = tooltip;
    },

    _startPollingFallback() {
      clearInterval(pollTimer);
      pollTimer = setInterval(async () => {
        if (!client || !currentUser) return;
        try {
          const { data: row } = await client
            .from("office_state")
            .select("data, updated_by, updated_at")
            .eq("id", "main")
            .maybeSingle();
          if (row && row.data && row.updated_at && row.updated_at !== lastUpdatedAt && row.updated_by !== clientId) {
            lastUpdatedAt = row.updated_at;
            isApplyingRemote = true;
            if (this.cb.onRemoteData) this.cb.onRemoteData(row.data);
            isApplyingRemote = false;
          }
          const { data: newChats } = await client
            .from("cafe_chat")
            .select("id, sender, message, created_at")
            .gt("id", lastChatId)
            .order("id", { ascending: true })
            .limit(20);
          if (Array.isArray(newChats) && newChats.length) {
            newChats.forEach((c) => {
              if (c.id > lastChatId) lastChatId = c.id;
              if (this.cb.onNewChatMessage) this.cb.onNewChatMessage(c);
            });
          }
        } catch (_) {}
      }, 3500);
    },

    _subscribeRealtime() {
      if (!client) return;
      client
        .channel("office-realtime-channel")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "office_state", filter: "id=eq.main" },
          (payload) => {
            const row = payload.new;
            if (!row || !row.data) return;
            if (row.updated_by === clientId) return; // Bỏ qua cập nhật do chính mình vừa đẩy
            isApplyingRemote = true;
            if (this.cb.onRemoteData) this.cb.onRemoteData(row.data);
            isApplyingRemote = false;
          }
        )
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "cafe_chat" },
          (payload) => {
            const msg = payload.new;
            if (!msg) return;
            if (msg.id && msg.id > lastChatId) lastChatId = msg.id;
            if (this.cb.onNewChatMessage) this.cb.onNewChatMessage(msg);
          }
        )
        .subscribe();
    },

    schedulePushState(dataObj) {
      if (!client || !currentUser || isApplyingRemote) return;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        this.pushStateNow(dataObj);
      }, 350);
    },

    async pushStateNow(dataObj) {
      if (!client || !currentUser) return;
      try {
        await client.from("office_state").upsert({
          id: "main",
          data: dataObj,
          updated_by: clientId,
          updated_at: new Date().toISOString()
        });
      } catch (err) {
        console.warn("Lỗi đồng bộ office_state:", err);
      }
    },

    async sendChatMessage(sender, message) {
      if (!client || !currentUser) return false;
      const { error } = await client.from("cafe_chat").insert({ sender, message });
      return !error;
    }
  };

  window.CloudSync = CloudSync;
})();
