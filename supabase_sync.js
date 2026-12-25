// Module Đăng nhập & Đồng bộ Online Realtime qua Supabase (Bảo mật Cấp 2)

(function () {
  const SUPABASE_URL = "https://uxegcvcddmgpwmemeepn.supabase.co";
  const SUPABASE_KEY = "sb_publishable_aMskwc95Ha5Xwu1pC56S9A__jjCfHaH";

  let client = null;
  let currentUser = null;
  let clientId = "c_" + Math.random().toString(36).slice(2, 10);
  let saveTimer = null;
  let isApplyingRemote = false;

  const CloudSync = {
    isReady: false,
    user: null,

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

    async signOut() {
      if (!client) return;
      await client.auth.signOut();
      location.reload();
    },

    getDisplayName() {
      if (!currentUser) return "";
      const meta = currentUser.user_metadata || {};
      if (meta.full_name) return meta.full_name;
      if (meta.name) return meta.name;
      return (currentUser.email || "").split("@")[0];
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
          .select("data, updated_by")
          .eq("id", "main")
          .maybeSingle();

        if (!error && row && row.data && Array.isArray(row.data.floors)) {
          isApplyingRemote = true;
          if (this.cb.onRemoteData) this.cb.onRemoteData(row.data);
          isApplyingRemote = false;
        } else if (!error && !row) {
          // Lần đầu tiên DB còn trống -> đẩy dữ liệu hiện có từ máy bạn lên Cloud!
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
        if (Array.isArray(chats) && this.cb.onRemoteChatHistory) {
          this.cb.onRemoteChatHistory(chats.reverse());
        }
      } catch (err) {
        console.warn("Lỗi tải cafe_chat:", err);
      }

      // 3. Lắng nghe Realtime cho cả office_state và cafe_chat
      this._subscribeRealtime();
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
