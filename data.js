// Dữ liệu Văn phòng ảo 3D Isometric (4 Tầng) — Quản lý Thiết kế Dự án 70TS & CCTM & DV
// Đã nạp sẵn Checklist Thu gom Hồ sơ mới nhất theo yêu cầu Giám đốc.

window.OFFICE_DEFAULT_DATA = {
  schemaVersion: 3,
  companyName: "Virtual Office 3D · QLTK",
  subtitle: "Dự án 70TS & CCTM & DV",
  projects: [
    { id: "DA1", name: "Dự án 70TS" },
    { id: "DA2", name: "Dự án CCTM & DV" },
    { id: "CHUNG", name: "Chung công ty" }
  ],
  webhookUrl: "",
  floors: [
    {
      id: 1,
      shortName: "Tầng 1",
      name: "Khối Chuyên môn & Văn phòng",
      badge: "QLTK · PHÁP CHẾ · QS · KT · HR",
      floorColor: 0xe9e6df,
      accent: "#2563EB",
      rooms: [
        {
          id: "p1_hop",
          name: "Phòng Họp (Bàn họp Tầng 1)",
          shortName: "Bàn họp",
          type: "meeting",
          x: -11, z: -6, w: 5.5, d: 5.5,
          floorTint: 0xe2e6ee,
          status: "idle",
          statusText: "Họp nội bộ & tiếp Tư vấn",
          lead: "Khu họp Tầng 1",
          staff: [],
          tasks: []
        },
        {
          id: "p1_thuquy",
          name: "Thủ quỹ & Kế toán · Nga & Lý",
          shortName: "Thủ quỹ · Nga & Lý",
          type: "office",
          x: -5.5, z: -6, w: 5.5, d: 5.5,
          floorTint: 0xe6efe9,
          status: "idle",
          statusText: "Nga (Thủ quỹ) · Lý (Kế toán)",
          lead: "Nga",
          staff: [
            { name: "Nga", role: "Thủ quỹ", color: "#059669", gender: "female" },
            { name: "Lý", role: "Kế toán", color: "#0891B2", gender: "female" }
          ],
          tasks: []
        },
        {
          id: "p1_phapche",
          name: "Phòng Pháp chế · Chị Diệu",
          shortName: "Chị Diệu · Pháp chế",
          type: "office",
          x: 0, z: -6, w: 5.5, d: 5.5,
          floorTint: 0xe6e4dd,
          status: "warning",
          statusText: "Cần thu gom pháp lý & HĐ Tư vấn (2 DA)",
          lead: "Chị Diệu",
          staff: [
            { name: "Chị Diệu", role: "Pháp chế", color: "#047857", gender: "female" }
          ],
          tasks: [
            {
              id: "t104",
              title: "Thu gom toàn bộ hồ sơ pháp lý & Hợp đồng TVTK dự án 70TS",
              project: "DA1",
              stage: "TKCS",
              category: "Pháp lý",
              party: "Nội bộ CĐT",
              assignee: "Chị Diệu",
              due: "2026-12-27",
              priority: "high",
              driveUrl: "",
              done: false
            },
            {
              id: "t105",
              title: "Thu gom toàn bộ hồ sơ pháp lý & Hợp đồng TVTK dự án CCTM & DV",
              project: "DA2",
              stage: "TKCS",
              category: "Pháp lý",
              party: "Nội bộ CĐT",
              assignee: "Chị Diệu",
              due: "2026-12-27",
              priority: "high",
              driveUrl: "",
              done: false
            }
          ]
        },
        {
          id: "p1_ketoan",
          name: "Phòng Kế toán · Chị Phượng",
          shortName: "Chị Phượng · Kế toán",
          type: "office",
          x: 5.5, z: -6, w: 5.5, d: 5.5,
          floorTint: 0xe8ece9,
          status: "active",
          statusText: "Kiểm tra mốc thanh toán HĐ Tư vấn",
          lead: "Chị Phượng",
          staff: [
            { name: "Chị Phượng", role: "Kế toán", color: "#0D9488", gender: "female" }
          ],
          tasks: [
            {
              id: "t107",
              title: "Đối chiếu các đợt đã thanh toán & sản phẩm bàn giao HĐ Tư vấn (70TS & CCTM & DV)",
              project: "CHUNG",
              stage: "Khác",
              category: "Nội bộ",
              party: "Nội bộ CĐT",
              assignee: "Chị Phượng",
              due: "2026-12-29",
              priority: "normal",
              driveUrl: "",
              done: false
            }
          ]
        },
        {
          id: "p1_hr",
          name: "Phòng Nhân sự (HR) · Nhi",
          shortName: "HR · Nhi",
          type: "office",
          x: -11, z: 1, w: 5.5, d: 5,
          floorTint: 0xf1eaf4,
          status: "idle",
          statusText: "Nhi · Hành chính & Nhân sự",
          lead: "Nhi",
          staff: [
            { name: "Nhi", role: "HR / Nhân sự", color: "#9333EA", gender: "female" }
          ],
          tasks: []
        },
        {
          id: "p1_qs",
          name: "Phòng QS & Dự toán · Chị Mai",
          shortName: "Chị Mai · QS",
          type: "office",
          x: -5.5, z: 1, w: 5.5, d: 5,
          floorTint: 0xf0eae1,
          status: "warning",
          statusText: "Đối chiếu phiên bản bản vẽ BOQ (2 DA)",
          lead: "Chị Mai",
          staff: [
            { name: "Chị Mai", role: "QS / Dự toán", color: "#B45309", gender: "female" }
          ],
          tasks: [
            {
              id: "t106",
              title: "Thu gom & kiểm tra ngày phát hành bộ bản vẽ QS đang dùng cho 70TS",
              project: "DA1",
              stage: "TKKT",
              category: "Hồ sơ trình duyệt",
              party: "Nội bộ CĐT",
              assignee: "Chị Mai",
              due: "2026-12-27",
              priority: "normal",
              driveUrl: "",
              done: false
            },
            {
              id: "t110",
              title: "Thu gom & kiểm tra ngày phát hành bộ bản vẽ QS đang dùng cho CCTM & DV",
              project: "DA2",
              stage: "TKCS",
              category: "Hồ sơ trình duyệt",
              party: "Nội bộ CĐT",
              assignee: "Chị Mai",
              due: "2026-12-27",
              priority: "normal",
              driveUrl: "",
              done: false
            }
          ]
        },
        {
          id: "p1_qltk",
          name: "Quản lý Thiết kế (QLTK) · Thiên",
          shortName: "Thiên · QL Thiết kế",
          type: "office",
          x: 0, z: 1, w: 5.5, d: 5,
          floorTint: 0xe0eaf8,
          status: "urgent",
          statusText: "Thu gom toàn bộ hồ sơ mới nhất 70TS & CCTM & DV",
          lead: "Thiên",
          staff: [
            { name: "Thiên", role: "Quản lý Thiết kế", color: "#2563EB", gender: "male" }
          ],
          tasks: [
            {
              id: "t101",
              title: "Dựng cây thư mục Master chuẩn (00_PhapLy -> 99_BanCu) cho dự án 70TS",
              project: "DA1",
              stage: "Khác",
              category: "Hồ sơ trình duyệt",
              party: "Nội bộ CĐT",
              assignee: "Thiên",
              due: "2026-12-26",
              priority: "high",
              driveUrl: "",
              done: false
            },
            {
              id: "t102",
              title: "Dựng cây thư mục Master chuẩn (00_PhapLy -> 99_BanCu) cho dự án CCTM & DV",
              project: "DA2",
              stage: "Khác",
              category: "Hồ sơ trình duyệt",
              party: "Nội bộ CĐT",
              assignee: "Thiên",
              due: "2026-12-26",
              priority: "high",
              driveUrl: "",
              done: false
            },
            {
              id: "t103",
              title: "Lập Bảng kiểm kê hồ sơ mới nhất (Đủ/Thiếu theo bộ môn) trình Giám đốc",
              project: "CHUNG",
              stage: "Khác",
              category: "Hồ sơ trình duyệt",
              party: "Nội bộ CĐT",
              assignee: "Thiên",
              due: "2026-12-30",
              priority: "high",
              driveUrl: "",
              done: false
            }
          ]
        },
        {
          id: "p1_cafe",
          name: "Góc Cà phê & Phòng khách",
          shortName: "Cà phê",
          type: "cafe",
          x: 5.5, z: 1, w: 5.5, d: 5,
          floorTint: 0xeae1d5,
          status: "idle",
          statusText: "Tiếp Tư vấn & Tiện ích T1",
          lead: "Khu tiện ích chung",
          staff: [],
          tasks: []
        }
      ]
    },
    {
      id: 2,
      shortName: "Tầng 2",
      name: "Ban Quản lý Dự án (Ban QLDA)",
      badge: "BAN QLDA · 70TS & CCTM & DV",
      floorColor: 0xe5e8ed,
      accent: "#0D9488",
      rooms: [
        {
          id: "p2_gdban",
          name: "Giám đốc Ban QLDA · Anh Thành",
          shortName: "GĐ Ban · Anh Thành",
          type: "director",
          x: -9, z: -6, w: 6.5, d: 5.5,
          floorTint: 0xdce4ee,
          status: "warning",
          statusText: "Chốt hiện trạng thiết kế 70TS & CCTM & DV",
          lead: "Anh Thành",
          staff: [
            { name: "Anh Thành", role: "Giám đốc Ban QLDA", color: "#1D4ED8", gender: "male" }
          ],
          tasks: [
            {
              id: "t201",
              title: "Trao đổi chốt mốc giai đoạn hiện tại & danh sách đầu mối TVTK dự án 70TS và CCTM & DV",
              project: "CHUNG",
              stage: "Khác",
              category: "Chốt phương án",
              party: "Ban QLDA",
              assignee: "Anh Thành",
              due: "2026-12-26",
              priority: "high",
              driveUrl: "",
              done: false
            }
          ]
        },
        {
          id: "p2_vpban",
          name: "Điều phối Ban QLDA · Chị Nương",
          shortName: "Ban QLDA · Chị Nương",
          type: "office",
          x: -2.5, z: -6, w: 5.75, d: 5.5,
          floorTint: 0xe4e8ee,
          status: "warning",
          statusText: "Thu gom công văn & biên bản bàn giao",
          lead: "Chị Nương",
          staff: [
            { name: "Chị Nương", role: "Nhân viên Ban QLDA", color: "#0D9488", gender: "female" }
          ],
          tasks: [
            {
              id: "t202",
              title: "Thu gom toàn bộ biên bản giao nhận bản vẽ & công văn TVTK dự án 70TS",
              project: "DA1",
              stage: "TKKT",
              category: "Hồ sơ trình duyệt",
              party: "Ban QLDA",
              assignee: "Chị Nương",
              due: "2026-12-27",
              priority: "high",
              driveUrl: "",
              done: false
            },
            {
              id: "t206",
              title: "Thu gom toàn bộ biên bản giao nhận bản vẽ & công văn TVTK dự án CCTM & DV",
              project: "DA2",
              stage: "TKCS",
              category: "Hồ sơ trình duyệt",
              party: "Ban QLDA",
              assignee: "Chị Nương",
              due: "2026-12-27",
              priority: "high",
              driveUrl: "",
              done: false
            }
          ]
        },
        {
          id: "p2_da1",
          name: "Kho Hồ sơ Dự án 70TS",
          shortName: "Hồ sơ · 70TS",
          type: "studio",
          x: 3.25, z: -6, w: 5.75, d: 5.5,
          floorTint: 0xe0f2fe,
          status: "warning",
          statusText: "Đang kiểm kê đủ bộ môn 70TS",
          lead: "Thiên / Anh Thành",
          staff: [],
          tasks: [
            {
              id: "t203",
              title: "Kiểm kê đủ bộ hồ sơ mới nhất: Kiến trúc · Kết cấu · MEP · PCCC · Thuyết minh (70TS)",
              project: "DA1",
              stage: "TKKT",
              category: "Hồ sơ trình duyệt",
              party: "Nội bộ CĐT",
              assignee: "Thiên",
              due: "2026-12-29",
              priority: "high",
              driveUrl: "",
              done: false
            }
          ]
        },
        {
          id: "p2_da2",
          name: "Kho Hồ sơ Dự án CCTM & DV",
          shortName: "Hồ sơ · CCTM & DV",
          type: "studio",
          x: -9, z: 1, w: 6.5, d: 5,
          floorTint: 0xede9fe,
          status: "warning",
          statusText: "Đang kiểm kê đủ bộ môn CCTM & DV",
          lead: "Thiên / Anh Thành",
          staff: [],
          tasks: [
            {
              id: "t204",
              title: "Kiểm kê đủ bộ hồ sơ mới nhất: Kiến trúc · Kết cấu · MEP · PCCC · Thuyết minh (CCTM & DV)",
              project: "DA2",
              stage: "TKCS",
              category: "Hồ sơ trình duyệt",
              party: "Nội bộ CĐT",
              assignee: "Thiên",
              due: "2026-12-29",
              priority: "high",
              driveUrl: "",
              done: false
            }
          ]
        },
        {
          id: "p2_hop",
          name: "Phòng Họp Giao ban & Review 3D",
          shortName: "Phòng họp kỹ thuật",
          type: "meeting",
          x: -2.5, z: 1, w: 6.5, d: 5,
          floorTint: 0xe2e6ec,
          status: "idle",
          statusText: "Họp QLTK & Tư vấn định kỳ",
          lead: "Ban QLDA & QLTK",
          staff: [],
          tasks: []
        },
        {
          id: "p2_play",
          name: "Góc Thư giãn Tầng 2",
          shortName: "Góc thư giãn",
          type: "play",
          x: 4, z: 1, w: 5, d: 5,
          floorTint: 0xdfe7e1,
          status: "idle",
          statusText: "Khu nghỉ giải lao Ban QLDA",
          lead: "Tiện ích T2",
          staff: [],
          tasks: []
        }
      ]
    },
    {
      id: 3,
      shortName: "Tầng 3",
      name: "Ban Lãnh đạo Công ty",
      badge: "CHỦ TỊCH · GIÁM ĐỐC · PHÓ GIÁM ĐỐC",
      floorColor: 0xedeae4,
      accent: "#7C3AED",
      rooms: [
        {
          id: "p3_chutich",
          name: "Phòng Chủ tịch",
          shortName: "Chủ tịch",
          type: "chairman",
          x: -9, z: -6, w: 6.8, d: 5.5,
          floorTint: 0xddd2c0,
          status: "active",
          statusText: "Phê duyệt chủ trương & PA lớn",
          lead: "Chủ tịch",
          staff: [
            { name: "Chủ tịch", role: "Chủ tịch Công ty", color: "#7C2D12", gender: "male" }
          ],
          tasks: []
        },
        {
          id: "p3_giamdoc",
          name: "Phòng Giám đốc · Anh Hoàn (Hoannq)",
          shortName: "Giám đốc · Anh Hoàn",
          type: "director",
          x: -2.2, z: -6, w: 5.8, d: 5.5,
          floorTint: 0xe3ded4,
          status: "warning",
          statusText: "Chờ báo cáo thu gom hồ sơ 70TS & CCTM & DV",
          lead: "Anh Hoàn (Giám đốc)",
          staff: [
            { name: "Anh Hoàn (Hoannq)", role: "Giám đốc Công ty", color: "#1E3A8A", gender: "male" }
          ],
          tasks: [
            {
              id: "t302",
              title: "Báo cáo Giám đốc kết quả thu gom & hiện trạng hồ sơ mới nhất 70TS & CCTM & DV",
              project: "CHUNG",
              stage: "Khác",
              category: "Hồ sơ trình duyệt",
              party: "Nội bộ CĐT",
              assignee: "Thiên",
              due: "2026-12-30",
              priority: "high",
              driveUrl: "",
              done: false
            }
          ]
        },
        {
          id: "p3_pgd_lam",
          name: "Phòng Phó Giám đốc · Anh Lâm",
          shortName: "PGĐ · Anh Lâm",
          type: "vp",
          x: 3.6, z: -6, w: 5.4, d: 5.5,
          floorTint: 0xe5e6ea,
          status: "active",
          statusText: "Phụ trách điều hành dự án",
          lead: "Anh Lâm",
          staff: [
            { name: "Anh Lâm", role: "Phó Giám đốc", color: "#0F766E", gender: "male" }
          ],
          tasks: []
        },
        {
          id: "p3_pgd_truong",
          name: "Phòng Phó Giám đốc · Anh Trường",
          shortName: "PGĐ · Anh Trường",
          type: "vp",
          x: -9, z: 1, w: 6, d: 5,
          floorTint: 0xe5e6ea,
          status: "active",
          statusText: "Phụ trách kỹ thuật & thiết kế",
          lead: "Anh Trường",
          staff: [
            { name: "Anh Trường", role: "Phó Giám đốc", color: "#4338CA", gender: "male" }
          ],
          tasks: []
        },
        {
          id: "p3_hop_ld",
          name: "Phòng Họp Ban Lãnh đạo",
          shortName: "Phòng họp Lãnh đạo",
          type: "meeting",
          x: -3, z: 1, w: 6.5, d: 5,
          floorTint: 0xe3e5ea,
          status: "idle",
          statusText: "Họp duyệt phương án thiết kế",
          lead: "Ban Lãnh đạo",
          staff: [],
          tasks: []
        },
        {
          id: "p3_vip",
          name: "Phòng Khách VIP",
          shortName: "Phòng khách VIP",
          type: "lounge",
          x: 3.5, z: 1, w: 5.5, d: 5,
          floorTint: 0xefe8dc,
          status: "idle",
          statusText: "Đón tiếp Đối tác & Lãnh đạo",
          lead: "Ban Lãnh đạo",
          staff: [],
          tasks: []
        }
      ]
    },
    {
      id: 4,
      shortName: "Tầng 4",
      name: "Đối tác & Tư vấn Thiết kế",
      badge: "TVTK 70TS · TVTK CCTM & DV · THẨM TRA · PCCC",
      floorColor: 0xe6e8ee,
      accent: "#EA580C",
      rooms: [
        {
          id: "p4_tvtk1",
          name: "Tư vấn Thiết kế · Dự án 70TS",
          shortName: "TVTK · 70TS",
          type: "studio",
          x: -9, z: -6, w: 6, d: 5.5,
          floorTint: 0xfef3e2,
          status: "urgent",
          statusText: "Yêu cầu bàn giao hồ sơ mới nhất 70TS",
          lead: "Đơn vị TVTK 70TS",
          staff: [
            { name: "Chủ nhiệm DA 70TS", role: "Tư vấn Thiết kế", color: "#EA580C", gender: "male" },
            { name: "Chủ trì Kiến trúc", role: "Tư vấn Thiết kế", color: "#F59E0B", gender: "female" }
          ],
          tasks: [
            {
              id: "t401",
              title: "Gửi Email yêu cầu TVTK chốt Danh mục hồ sơ mới nhất + link file gốc (PDF/CAD/Revit) 70TS",
              project: "DA1",
              stage: "TKKT",
              category: "Hồ sơ trình duyệt",
              party: "Tư vấn TK",
              assignee: "TVTK 70TS",
              due: "2026-12-27",
              priority: "high",
              driveUrl: "",
              done: false
            }
          ]
        },
        {
          id: "p4_tvtk2",
          name: "Tư vấn Thiết kế · Dự án CCTM & DV",
          shortName: "TVTK · CCTM & DV",
          type: "studio",
          x: -3, z: -6, w: 6, d: 5.5,
          floorTint: 0xfceee3,
          status: "urgent",
          statusText: "Yêu cầu bàn giao hồ sơ mới nhất CCTM & DV",
          lead: "Đơn vị TVTK CCTM & DV",
          staff: [
            { name: "Chủ nhiệm CCTM & DV", role: "Tư vấn Thiết kế", color: "#D97706", gender: "male" },
            { name: "Chủ trì Kết cấu", role: "Tư vấn Thiết kế", color: "#B45309", gender: "male" }
          ],
          tasks: [
            {
              id: "t403",
              title: "Gửi Email yêu cầu TVTK chốt Danh mục hồ sơ mới nhất + link file gốc (PDF/CAD/Revit) CCTM & DV",
              project: "DA2",
              stage: "TKCS",
              category: "Hồ sơ trình duyệt",
              party: "Tư vấn TK",
              assignee: "TVTK CCTM & DV",
              due: "2026-12-27",
              priority: "high",
              driveUrl: "",
              done: false
            }
          ]
        },
        {
          id: "p4_thamtra",
          name: "Tư vấn Thẩm tra",
          shortName: "Tư vấn Thẩm tra",
          type: "office",
          x: 3, z: -6, w: 6, d: 5.5,
          floorTint: 0xe8edf5,
          status: "warning",
          statusText: "Thu gom báo cáo & bản vẽ đã thẩm tra",
          lead: "Đơn vị Thẩm tra",
          staff: [
            { name: "Chủ trì Thẩm tra", role: "Tư vấn Thẩm tra", color: "#334155", gender: "male" }
          ],
          tasks: [
            {
              id: "t404",
              title: "Thu gom Báo cáo thẩm tra & bản vẽ đóng dấu thẩm tra mới nhất (70TS & CCTM & DV)",
              project: "CHUNG",
              stage: "TKKT",
              category: "Hồ sơ trình duyệt",
              party: "Thẩm tra",
              assignee: "TV Thẩm tra",
              due: "2026-12-28",
              priority: "normal",
              driveUrl: "",
              done: false
            }
          ]
        },
        {
          id: "p4_pccc",
          name: "Tư vấn PCCC & Pháp lý chuyên ngành",
          shortName: "TV PCCC & Pháp lý",
          type: "office",
          x: -9, z: 1, w: 6, d: 5,
          floorTint: 0xfbeae9,
          status: "warning",
          statusText: "Thu gom hồ sơ thẩm duyệt PCCC (2 DA)",
          lead: "Đơn vị Tư vấn PCCC",
          staff: [
            { name: "Kỹ sư PCCC", role: "Tư vấn PCCC", color: "#DC2626", gender: "male" }
          ],
          tasks: [
            {
              id: "t405",
              title: "Thu gom hồ sơ thẩm duyệt PCCC & văn bản góp ý mới nhất (70TS & CCTM & DV)",
              project: "CHUNG",
              stage: "TKCS",
              category: "Pháp lý",
              party: "Cơ quan nhà nước",
              assignee: "TV PCCC",
              due: "2026-12-28",
              priority: "high",
              driveUrl: "",
              done: false
            }
          ]
        },
        {
          id: "p4_ntcq",
          name: "Tư vấn Nội thất & Cảnh quan",
          shortName: "Nội thất & Cảnh quan",
          type: "studio",
          x: -3, z: 1, w: 6, d: 5,
          floorTint: 0xeaf4ee,
          status: "idle",
          statusText: "Thu gom hồ sơ Concept / TK Nội thất",
          lead: "TV Nội thất / Cảnh quan",
          staff: [
            { name: "Thiết kế Nội thất", role: "Tư vấn Nội thất", color: "#059669", gender: "female" }
          ],
          tasks: []
        },
        {
          id: "p4_giaonhan",
          name: "Khu Giao nhận Hồ sơ & Đấu thầu",
          shortName: "Giao nhận Hồ sơ",
          type: "meeting",
          x: 3, z: 1, w: 6, d: 5,
          floorTint: 0xececf2,
          status: "idle",
          statusText: "Bàn giao bản vẽ & Hồ sơ mời thầu",
          lead: "QLTK · Ban QLDA · QS",
          staff: [],
          tasks: []
        }
      ]
    }
  ]
};
