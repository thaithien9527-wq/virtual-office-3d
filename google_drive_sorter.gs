/**
 * ============================================================================
 * VIRTUAL OFFICE 3D · GOOGLE DRIVE CLOUD-TO-CLOUD SORTER (CHUẨN CDE 3 CẤP)
 * ============================================================================
 * Cách cài đặt (1 lần duy nhất, mất ~3 phút, miễn phí vĩnh viễn):
 *   1. Mở https://script.google.com/ -> bấm "Dự án mới" (New project).
 *   2. Xóa hết code mẫu, dán toàn bộ file này vào và bấm Lưu (Ctrl+S).
 *   3. Bấm "Triển khai" (Deploy) -> "Tùy chọn triển khai mới" (New deployment):
 *      - Loại (Select type): "Ứng dụng web" (Web app)
 *      - Thực thi với tư cách (Execute as): "Tôi" (Me)
 *      - Người có quyền truy cập (Who has access): "Bất kỳ ai" (Anyone)
 *   4. Bấm "Triển khai" -> Cấp quyền Google Drive cho chính tài khoản của bạn.
 *   5. Copy đường link Web App (dạng https://script.google.com/macros/s/.../exec)
 *      rồi dán vào mục ⚙️ Cấu hình trong VirtualOffice3D!
 * ============================================================================
 */

function doGet(e) {
  return jsonOut({
    ok: true,
    service: "VirtualOffice3D Google Drive CDE Sorter",
    version: "1.0"
  });
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : "{}";
    var req = JSON.parse(raw);
    var action = req.action || "";

    if (action === "scan") {
      return jsonOut(handleScan(req));
    }
    if (action === "sort") {
      return jsonOut(handleSort(req));
    }
    return jsonOut({ ok: false, error: "Hành động không hợp lệ: " + action });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function extractDriveId(urlOrId) {
  var s = String(urlOrId || "").trim();
  if (!s) return "";
  var m = s.match(/\/folders\/([a-zA-Z0-9_-]{15,})/);
  if (m) return m[1];
  m = s.match(/\/file\/d\/([a-zA-Z0-9_-]{15,})/);
  if (m) return m[1];
  m = s.match(/[?&]id=([a-zA-Z0-9_-]{15,})/);
  if (m) return m[1];
  if (/^[a-zA-Z0-9_-]{15,}$/.test(s)) return s;
  return "";
}

function stripVN(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function isStopFolderName(name) {
  var t = stripVN(name);
  var keys = [
    "kien truc", "kientruc", "ket cau", "ketcau", "mep", "co dien", "pccc",
    "phong chay", "noi that", "canh quan", "ban ve", "drawing", "cad", "dwg",
    "thanh toan", "bao lanh", "du toan", "boq", "hsmt", "phap ly", "hop dong",
    "tham tra", "tham dinh", "thuyet minh", "dd-a", "dd-s", "dd-m", "dd-e", "dd-p"
  ];
  for (var i = 0; i < keys.length; i++) {
    if (t.indexOf(keys[i]) !== -1) return true;
  }
  return false;
}

function handleScan(req) {
  var id = extractDriveId(req.sourceUrl);
  if (!id) return { ok: false, error: "Không nhận diện được ID Google Drive từ đường link." };

  var scanMode = req.scanMode || "smart";
  var items = [];
  var rootName = "";

  // Thử mở như Thư mục trước; nếu không phải thì mở như File lẻ
  var rootFolder = null;
  try {
    rootFolder = DriveApp.getFolderById(id);
    rootName = rootFolder.getName();
  } catch (eFolder) {
    try {
      var singleFile = DriveApp.getFileById(id);
      return {
        ok: true,
        rootName: singleFile.getName(),
        rootId: id,
        items: [{
          driveId: singleFile.getId(),
          kind: "file",
          name: singleFile.getName(),
          relPath: singleFile.getName(),
          size: singleFile.getSize()
        }]
      };
    } catch (eFile) {
      return { ok: false, error: "Không truy cập được link Drive (kiểm tra quyền chia sẻ của link)." };
    }
  }

  var MAX_ITEMS = 300;
  var ROOT_SKIP = {
    "00_PhapLy_HopDong_Chung": true,
    "01_CongTrinhChinh": true,
    "02_NhaMau_SalesGallery": true,
    "98_ChuaPhanLoai": true,
    "99_BanCu": true
  };

  function walkDrive(folder, relDir, depth) {
    if (items.length >= MAX_ITEMS) return;

    var subFolders = [];
    var fIt = folder.getFolders();
    while (fIt.hasNext()) {
      var sf = fIt.next();
      if (relDir === "" && ROOT_SKIP[sf.getName()]) continue;
      if (sf.getName() === "99_BanCu") continue;
      subFolders.push(sf);
    }

    for (var i = 0; i < subFolders.length; i++) {
      if (items.length >= MAX_ITEMS) break;
      var sf = subFolders[i];
      var sName = sf.getName();
      var sRel = relDir ? relDir + "/" + sName : sName;

      if (scanMode === "smart") {
        // Nếu tên thư mục đã rõ bộ môn/gói hồ sơ hoặc sâu >= 3 cấp hoặc không còn thư mục con -> dừng ngay, giữ trọn gói!
        var hasSub = sf.getFolders().hasNext();
        if (isStopFolderName(sName) || depth >= 3 || !hasSub) {
          items.push({
            driveId: sf.getId(),
            kind: "directory",
            name: sName,
            relPath: sRel,
            size: 0
          });
          continue;
        }
        walkDrive(sf, sRel, depth + 1);
      } else {
        walkDrive(sf, sRel, depth + 1);
      }
    }

    var fileIt = folder.getFiles();
    while (fileIt.hasNext() && items.length < MAX_ITEMS) {
      var fl = fileIt.next();
      var flName = fl.getName();
      items.push({
        driveId: fl.getId(),
        kind: "file",
        name: flName,
        relPath: relDir ? relDir + "/" + flName : flName,
        size: fl.getSize()
      });
    }
  }

  walkDrive(rootFolder, "", 0);
  return {
    ok: true,
    rootName: rootName,
    rootId: id,
    items: items
  };
}

function resolveMasterFolder(masterUrlOrPath) {
  var raw = String(masterUrlOrPath || "").trim();
  if (!raw) raw = "HoSo_QLTK_Master";

  // 1. Nếu là Link Google Drive hoặc Folder ID
  var id = extractDriveId(raw);
  if (id && (raw.indexOf("drive.google.com") !== -1 || /^[a-zA-Z0-9_-]{20,}$/.test(raw))) {
    return DriveApp.getFolderById(id);
  }

  // 2. Nếu là đường dẫn dạng G:\My Drive\HUD405\HoSo_QLTK_Master hoặc HUD405/HoSo_QLTK_Master
  var norm = raw.replace(/\\/g, "/").replace(/^[a-zA-Z]:\//, "");
  norm = norm.replace(/^my drive\//i, "").replace(/^drive cua toi\//i, "").replace(/^\/+|\/+$/g, "");
  return ensureNestedDriveFolder(DriveApp.getRootFolder(), norm || "HoSo_QLTK_Master");
}

function getOrCreateSubFolder(parent, name) {
  var it = parent.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return parent.createFolder(name);
}

function ensureNestedDriveFolder(rootFolder, slashPath) {
  var cur = rootFolder;
  var parts = String(slashPath || "").split("/");
  for (var i = 0; i < parts.length; i++) {
    var seg = parts[i].trim();
    if (!seg) continue;
    cur = getOrCreateSubFolder(cur, seg);
  }
  return cur;
}

function copyDriveFolderRecursive(srcFolder, dstParent, targetName) {
  var dstFolder = getOrCreateSubFolder(dstParent, targetName);
  var files = srcFolder.getFiles();
  while (files.hasNext()) {
    var f = files.next();
    f.makeCopy(f.getName(), dstFolder);
  }
  var subs = srcFolder.getFolders();
  while (subs.hasNext()) {
    var sf = subs.next();
    copyDriveFolderRecursive(sf, dstFolder, sf.getName());
  }
  return dstFolder;
}

function archiveOldDriveFolders(destDir, incomingNamesMap) {
  var oldList = [];
  var it = destDir.getFolders();
  while (it.hasNext()) {
    var sf = it.next();
    var nm = sf.getName();
    if (nm !== "99_BanCu" && !incomingNamesMap[nm]) {
      oldList.push(sf);
    }
  }
  if (!oldList.length) return 0;
  var banCu = getOrCreateSubFolder(destDir, "99_BanCu");
  var moved = 0;
  for (var i = 0; i < oldList.length; i++) {
    try {
      oldList[i].moveTo(banCu);
      moved++;
    } catch (_) {}
  }
  return moved;
}

function handleSort(req) {
  var masterFolder = resolveMasterFolder(req.masterUrlOrPath);
  var items = req.items || [];
  var archiveOld = !!req.archiveOld;

  var incomingByPath = {};
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    if (it.kind === "directory") {
      if (!incomingByPath[it.targetPath]) incomingByPath[it.targetPath] = {};
      incomingByPath[it.targetPath][it.destName] = true;
    }
  }

  var archivedPaths = {};
  var okCount = 0;
  var errCount = 0;
  var archivedCount = 0;
  var errors = [];

  for (var j = 0; j < items.length; j++) {
    var item = items[j];
    try {
      var destDir = ensureNestedDriveFolder(masterFolder, item.targetPath);
      if (archiveOld && item.kind === "directory" && item.targetPath.indexOf("/") !== -1 && !archivedPaths[item.targetPath]) {
        archivedPaths[item.targetPath] = true;
        archivedCount += archiveOldDriveFolders(destDir, incomingByPath[item.targetPath] || {});
      }

      if (item.kind === "directory") {
        var srcDir = DriveApp.getFolderById(item.driveId);
        copyDriveFolderRecursive(srcDir, destDir, item.destName);
      } else {
        var srcFile = DriveApp.getFileById(item.driveId);
        srcFile.makeCopy(item.destName, destDir);
      }
      okCount++;
    } catch (err) {
      errCount++;
      errors.push(item.name + ": " + String(err && err.message ? err.message : err));
    }
  }

  return {
    ok: true,
    okCount: okCount,
    errCount: errCount,
    archivedCount: archivedCount,
    masterUrl: masterFolder.getUrl(),
    masterName: masterFolder.getName(),
    errors: errors
  };
}
