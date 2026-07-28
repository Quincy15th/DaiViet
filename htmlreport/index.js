import {
  w2ui,
  w2layout,
  w2utils,
  w2popup,
  w2prompt,
  w2sidebar,
  w2confirm,
  w2form,
} from "../../lib/w2ui.es6.src.js";
import { SqlREST } from "../js/sqlrest.js";

// Khởi tạo các biến môi trường
NUT.ds = SqlREST;
NUT.w2ui = w2ui;
NUT.w2utils = w2utils;
NUT.w2confirm = w2confirm;
NUT.w2popup = w2popup;
NUT.w2prompt = w2prompt;

// --- QUẢN LÝ TRẠNG THÁI ---
let _selectedAppId = null;
let _selectedServiceUrl = null;
let _currentReportId = null;
let _currentReportName = "";
let _currentTemplateString = null;

let stiViewer = null;
let stiDesigner = null;

// --- KHỞI TẠO ỨNG DỤNG ---
window.onload = function () {
  window.n$ = window.n$ || {};
  const urlParams = new URLSearchParams(window.location.search);
  for (const [key, value] of urlParams.entries()) {
    n$[key.toLowerCase()] = value;
  }

  // 1. FIX LỖI TOKEN
  let rawToken =
    n$.token ||
    (window.parent &&
      window.parent.NUT &&
      window.parent.NUT.ds &&
      window.parent.NUT.ds.token);
  if (rawToken) {
    let cleanToken = String(rawToken)
      .replace(/ /g, "+")
      .replace("Bearer ", "")
      .trim();
    SqlREST.token = "Bearer " + cleanToken;
    n$.token = cleanToken;
  }

  // 2. NHẬN SITE ID
  let siteId =
    n$.siteid ||
    (window.parent && window.parent.NUT && window.parent.NUT.siteid) ||
    (window.parent && window.parent.n$ && window.parent.n$.siteid) ||
    localStorage.getItem("siteid") ||
    "";

  if (siteId && siteId !== "undefined" && siteId !== "null") {
    n$.siteid = siteId;
    NUT.siteid = siteId;
  } else {
    delete n$.siteid;
    if (typeof NUT !== "undefined") delete NUT.siteid;
  }

  // 3. ĐỒNG BỘ ĐƯỜNG DẪN API
  let serviceUrl =
    n$.serviceurl ||
    (window.parent && window.parent.NUT && window.parent.NUT.URL);
  if (serviceUrl) {
    if (!serviceUrl.endsWith("/")) serviceUrl += "/";
    NUT.URL = serviceUrl;
  }

  // Cấu hình Theme theo chuẩn DataRock
  if (n$.theme && n$.theme !== "w2ui.min") {
    let cssEl = document.getElementById("cssMain");
    if (cssEl) cssEl.href = "../lib/" + n$.theme + ".css";
    document.body.className = document.body.className
      .replace(/\btheme-\S+/g, "")
      .trim();
    document.body.classList.add("theme-" + n$.theme);
  }

  if (!n$.locale) n$.locale = "en-US";

  stiViewer = new Stimulsoft.Viewer.StiViewer(null, "StiViewer", false);
  stiDesigner = new Stimulsoft.Designer.StiDesigner(null, "StiDesigner", false);

  stiDesigner.onSaveReport = function (args) {
    _currentTemplateString = args.report.saveToJsonString();
    executeSaveReportToZilcode();
  };

  try {
    new w2layout({
      name: "layMain",
      style: "width:100%;height:100%;top:0;margin:0",
      panels: [
        {
          type: "top",
          size: 38,
          style:
            "background-color: #1e293b; color: white; display:flex; align-items:center; padding-left:10px;",
          html: '<i class="nut-link" style="font-weight:bold; font-size:14px;"><img id="imgLogo" width="20" height="20" src="favicon.ico" style="vertical-align:middle; margin-right:5px;"/> Stimulsoft Analyst Workspace</i>',
        },
        {
          type: "left",
          size: 280,
          resizable: true,
          style: "border-right: 1px solid #dfdfdf",
          html: '<div id="divLeft" class="nut-full" style="height:100%;"></div>',
        },
        {
          type: "main",
          style: "background-color: #ffffff; overflow: hidden;",
          html: '<div id="divMainWorkspace" class="nut-full" style="height:100%;"></div>',
        },
      ],
    }).render(document.getElementById("divApp"));

    new w2layout({
      name: "layWorkspace",
      box: "#divMainWorkspace",
      panels: [
        {
          type: "top",
          size: 50,
          style:
            "background-color: #f8fafc; border-bottom:1px solid #e2e8f0; display:flex; align-items:center; padding: 0 10px;",
          // Chuyển nút về mặc định w2ui-btn
          html: `
            <div style="display:flex; gap:12px; align-items:center; height:100%; font-family:sans-serif;">
              <button class="w2ui-btn" onclick="openStimulsoftDesigner()"><img src="../img/edit.png" width="14" style="vertical-align:middle; margin-right:4px;"/> Design Report</button>
              <button class="w2ui-btn" onclick="openStimulsoftViewer()"><img src="../img/view.png" width="14" style="vertical-align:middle; margin-right:4px;"/> View Report</button>
              <div style="width: 1px; height: 20px; background-color: #cbd5e1; margin: 0 5px;"></div>
              <button class="w2ui-btn" onclick="forceSaveReport()"><img src="../img/drive_disk.png" width="14" style="vertical-align:middle; margin-right:4px;"/> Lưu Thiết Kế</button>
              <span id="lblStatusInfo" style="color: #64748b; font-size:12px; font-style:italic; margin-left:15px; border-left: 2px solid #cbd5e1; padding-left:15px;">Vui lòng chọn ứng dụng hoặc báo cáo...</span>
            </div>
          `,
        },
        {
          type: "main",
          style: "background-color: #ffffff;",
          html: `
            <div id="stiViewerContainer" class="sti-container" style="display:none; height:100%; width:100%;"></div>
            <div id="stiDesignerContainer" class="sti-container" style="display:none; height:100%; width:100%;"></div>
          `,
        },
      ],
    });
  } catch (err) {
    console.error("Lỗi khởi tạo Layout:", err);
  }

  w2utils
    .locale(n$.locale)
    .then(() => checkViewModeOrInit())
    .catch(() => checkViewModeOrInit());
};

// --- HÀM: PHÂN LUỒNG ADMIN & USER ---
function checkViewModeOrInit() {
  const urlParams = new URLSearchParams(window.location.search);
  const viewmodeParam = urlParams.get("viewmode") || urlParams.get("VIEWMODE");
  const isViewMode = viewmodeParam === "true";
  const reqReportId = urlParams.get("reportid") || urlParams.get("REPORTID");
  const reqAppId = urlParams.get("appid") || urlParams.get("APPID");
  const reqReportType =
    urlParams.get("reporttype") || urlParams.get("REPORTTYPE");

  if (isViewMode && (reqReportId || (reqAppId && reqReportType))) {
    if (w2ui.layMain) {
      w2ui.layMain.hide("left");
      w2ui.layMain.hide("top");
    }
    if (w2ui.layWorkspace) {
      w2ui.layWorkspace.hide("top");
    }

    document.getElementById("lblStatusInfo").innerText =
      "Đang tải mẫu báo cáo...";

    if (reqReportId) {
      loadAndRenderReport(reqReportId);
    } else {
      resolveReportIdByAppAndType(
        reqAppId,
        reqReportType,
        function (resolvedId) {
          if (resolvedId) {
            loadAndRenderReport(resolvedId);
          } else {
            console.error(
              "🛑 Không tìm thấy báo cáo phù hợp cho appid=" +
                reqAppId +
                ", reporttype=" +
                reqReportType,
            );
          }
        },
      );
    }
  } else {
    initSidebar();
  }
}

// Tra cứu reportid động theo appid + reporttype
function resolveReportIdByAppAndType(appId, reportType, callback) {
  NUT.ds.select(
    {
      url: NUT.URL + "n_report",
      select: "reportid,reportname,appid,reporttype",
      where: [
        ["appid", "=", appId],
        ["reporttype", "=", reportType],
      ],
    },
    function (res) {
      if (res.success && Array.isArray(res.result) && res.result.length > 0) {
        const best =
          res.result.find(
            (r) => r.reportname && String(r.reportname).trim() !== "",
          ) || res.result[0];
        return callback(best.reportid);
      }
      callback(null);
    },
  );
}

// Tải mẫu báo cáo theo reportid và render lên viewer
function loadAndRenderReport(reportId) {
  NUT.ds.select(
    { url: NUT.URL + "n_report", where: ["reportid", "=", reportId] },
    function (res) {
      if (res.success && res.result.length > 0) {
        const rpt = res.result[0];
        _selectedAppId = rpt.appid;
        _currentReportName = rpt.reportname;
        _currentReportId = rpt.reportid;

        if (rpt.contentjson) {
          try {
            const cJson = JSON.parse(rpt.contentjson);
            _selectedServiceUrl = cJson.u || NUT.URL;
            if (cJson.z && cJson.t) {
              _currentTemplateString = JSON.stringify(zipson.parse(cJson.t));
            } else {
              _currentTemplateString = cJson.t;
            }
            openStimulsoftViewer();
          } catch (e) {
            console.error("🛑 Lỗi giải nén JSON mẫu báo cáo!", e);
          }
        }
      } else {
        console.error("🛑 Không tìm thấy mã báo cáo: " + reportId);
      }
    },
  );
}

// --- 1. SIDEBAR & LOAD DATA ---
function initSidebar() {
  new w2sidebar({
    name: "mnuMain",
    box: "#divLeft",
    flatButton: true,
    topHTML: `<input class='w2ui-input' style='width:100%; padding:5px;' placeholder='Tìm kiếm mẫu...'/>`,
    nodes: [],
    onClick: function (evt) {
      const node = evt.object || evt.node;
      if (!node || !node.isReportNode) {
        if (node && node.id.startsWith("app-")) {
          _selectedAppId = node.id.replace("app-", "");
          document.getElementById("lblStatusInfo").innerText =
            `Đã chọn App: ${node.text.replace(/<[^>]*>?/gm, "")}`;
        }
        return;
      }
      _selectedAppId = node.parent.id.replace("app-", "");
      _currentReportName = node.text;
      _currentReportId = node.reportId;

      _selectedServiceUrl = node.serviceUrl || NUT.URL;
      _currentTemplateString = node.templateData;

      document.getElementById("lblStatusInfo").innerText =
        `Đang xem: ${node.text}`;
      openStimulsoftViewer();
    },
    onFlat: function (evt) {
      w2ui.layMain.sizeTo("left", this.flat ? 280 : 45);
      document.getElementById("divLeft").style.width = this.flat
        ? "280px"
        : "45px";
    },
  });

  NUT.ds.select(
    {
      url: NUT.URL + "n_app",
      order: "orderno",
      where: ["apptype", "<>", "engine"],
    },
    function (res) {
      if (!res.success) {
        NUT.notify("Lỗi tải danh sách App: " + res.result, "red");
        return;
      }

      const apps = res.result || res.data || [];

      if (Array.isArray(apps) && apps.length > 0) {
        const nodes = apps.map((app) => ({
          id: "app-" + (app.appid || app.id),
          text:
            String(app.appname || app.name).toUpperCase() +
            `<span></span><a class='nut-badge' onclick='event.stopPropagation();createNewReport("${app.appid || app.id}")' title='New Report' style='cursor:pointer; margin-left:8px; font-size:14px;'>➕</a>`,
          expanded: true,
          group: true,
          nodes: [],
        }));
        w2ui.mnuMain.add(nodes);
        apps.forEach((app) => loadReportsForApp(app.appid || app.id));
      } else {
        NUT.notify("⚠️ Site chưa có Application nào", "yellow");
      }
    },
  );
}

function loadReportsForApp(appId) {
  NUT.ds.select(
    {
      url: NUT.URL + "n_report",
      select: "reportid,reportname,appid,tableid,contentjson",
      where: [
        ["appid", "=", appId],
        ["reporttype", "=", "rpt"],
      ],
      order: "reportname",
    },
    function (rRes) {
      if (!rRes.success) return;
      const reports = rRes.result || rRes.data || [];

      if (Array.isArray(reports) && reports.length > 0) {
        const reportNodes = reports.map((rpt) => {
          let savedServiceUrl = NUT.URL;
          let templateStr = null;
          if (rpt.contentjson) {
            try {
              const cJson = JSON.parse(rpt.contentjson);
              savedServiceUrl = cJson.u || NUT.URL;
              if (cJson.z && cJson.t) {
                templateStr = JSON.stringify(zipson.parse(cJson.t));
              } else {
                templateStr = cJson.t;
              }
            } catch (e) {
              console.warn("Lỗi đọc JSON:", e);
            }
          }
          return {
            id: "rpt-" + rpt.reportid,
            text: rpt.reportname,
            icon: "nut-img-analyst",
            count: `<a onclick='event.stopPropagation();deleteReport("${rpt.reportid}")' title='Delete' style='cursor:pointer;'>➖</a>`,
            isReportNode: true,
            reportId: rpt.reportid,
            serviceUrl: savedServiceUrl,
            templateData: templateStr,
          };
        });
        w2ui.mnuMain.add("app-" + appId, reportNodes);
      }
    },
  );
}

// --- 2. THÊM / XÓA BÁO CÁO (Đã sử dụng cấu trúc Dialog chuẩn của NUT) ---
window.createNewReport = function (appId) {
  _selectedAppId = appId;
  _currentReportId = null;
  _currentTemplateString = null;

  NUT.openDialog({
    title: "Tạo Báo Cáo",
    width: 360,
    height: 180,
    div: "<table style='margin:auto; width: 100%; padding: 10px;'><tr><td>Tên báo cáo<sup style='color:red'>*</sup> </td><td><input id='txtName' value='BC Doanh Thu' class='w2ui-input' style='width: 100%;'/></td></tr></table>",
    onOpen: function (evt) {
      evt.onComplete = function () {
        let ipt = document.getElementById("txtName");
        if (ipt) ipt.focus();
      };
    },
    actions: {
      _Close: function () {
        NUT.closeDialog();
      },
      _Tạo: function () {
        let nameField = document.getElementById("txtName");
        if (nameField && nameField.value.trim() !== "") {
          _currentReportName = nameField.value.trim().substring(0, 30);
          document.getElementById("lblStatusInfo").innerText =
            `Đang tạo: ${_currentReportName}`;
          document.getElementById("stiViewerContainer").style.display = "none";
          document.getElementById("stiDesignerContainer").style.display =
            "none";
          NUT.closeDialog();
          openStimulsoftDesigner();
        } else {
          NUT.notify("⚠️ Tên báo cáo không được để trống!", "yellow");
        }
      },
    },
  });
};

window.deleteReport = function (reportId) {
  NUT.confirm("Xóa mẫu báo cáo này?", function (evt) {
    if (evt == "yes") {
      NUT.ds.delete(
        { url: NUT.URL + "n_report", where: ["reportid", "=", reportId] },
        function (res) {
          if (res.success) {
            w2ui.mnuMain.remove("rpt-" + reportId);
            document.getElementById("stiViewerContainer").style.display =
              "none";
            document.getElementById("stiDesignerContainer").style.display =
              "none";
            _currentReportId = null;
            NUT.notify("✔️ Đã xóa thành công.", "lime");
          } else {
            NUT.notify("🛑 ERROR: " + res.result, "red");
          }
        },
      );
    }
  });
};

// --- 3. FETCH DỮ LIỆU ---
function fetchReportData(isDesignMode, callback) {
  if (!_selectedAppId) {
    return callback({});
  }

  // Đã xóa dòng set chữ "Đang kiểm tra kết nối dịch vụ..." ở đây

  NUT.ds.select(
    {
      url: NUT.URL + "nv_appservice_service",
      where: ["appid", "=", _selectedAppId],
    },
    function (resService) {
      if (!resService.success || !resService.result.length) return;
      let realServiceUrl = resService.result[0].url;
      if (realServiceUrl.endsWith("data/"))
        realServiceUrl = realServiceUrl.slice(0, -5);
      if (realServiceUrl.endsWith("/"))
        realServiceUrl = realServiceUrl.slice(0, -1);
      _selectedServiceUrl = realServiceUrl;

      NUT.ds.select(
        {
          url: NUT.URL + "nv_appservice_table",
          where: ["appid", "=", _selectedAppId],
        },
        function (resTables) {
          if (!resTables.success || !resTables.result.length) return;
          const tables = resTables.result;
          const fetchPromises = tables.map((t) => {
            const tName = t.tablename || t.name;
            let dataUrl = realServiceUrl + "/data/" + tName;
            if (isDesignMode) dataUrl += "?limit=20";

            return fetch(dataUrl, {
              method: "GET",
              headers: { Authorization: "Bearer " + n$.token },
            })
              .then((r) => r.json())
              .then((res) => ({
                name: tName,
                data: res.result || res.data || [],
              }))
              .catch(() => ({ name: tName, data: [] }));
          });

          Promise.all(fetchPromises).then((results) => {
            const combinedData = {};
            results.forEach((r) => {
              combinedData[r.name] = r.data;
            });
            callback(combinedData);
          });
        },
      );
    },
  );
}

// --- 4. STIMULSOFT RENDER ---
window.openStimulsoftDesigner = function () {
  if (!_selectedAppId) return;
  fetchReportData(true, function (combinedData) {
    const report = new Stimulsoft.Report.StiReport();
    if (_currentTemplateString) report.load(_currentTemplateString);
    for (const tableName in combinedData) {
      report.regData(tableName, tableName, combinedData[tableName]);
    }
    report.dictionary.synchronize();
    stiDesigner.report = report;
    document.getElementById("stiViewerContainer").style.display = "none";
    document.getElementById("stiDesignerContainer").style.display = "block";
    stiDesigner.renderHtml("stiDesignerContainer");
  });
};

window.openStimulsoftViewer = function () {
  if (!_currentTemplateString) return;

  fetchReportData(false, function (combinedData) {
    const report = new Stimulsoft.Report.StiReport();
    report.load(_currentTemplateString);
    for (const tableName in combinedData) {
      report.regData(tableName, tableName, combinedData[tableName]);
    }

    report.dictionary.synchronize();
    const urlParams = new URLSearchParams(window.location.search);

    report.dictionary.variables.list.forEach(function (variable) {
      var varName = variable.name.toLowerCase();
      var paramValue = urlParams.get(variable.name) || urlParams.get(varName);

      if (paramValue !== null) {
        variable.valueObject = decodeURIComponent(paramValue);
      }
    });

    stiViewer.report = report;
    document.getElementById("stiDesignerContainer").style.display = "none";
    document.getElementById("stiViewerContainer").style.display = "block";
    stiViewer.renderHtml("stiViewerContainer");
  });
};

// --- 5. LƯU THIẾT KẾ ---
window.forceSaveReport = function () {
  const isDesignerHidden =
    document.getElementById("stiDesignerContainer").style.display === "none";
  if (isDesignerHidden) {
    NUT.notify("⚠️ Vui lòng mở chế độ Design Report trước khi lưu!", "yellow");
    return;
  }
  _currentTemplateString = stiDesigner.report.saveToJsonString();
  executeSaveReportToZilcode();
};

function executeSaveReportToZilcode() {
  let reportObject = JSON.parse(_currentTemplateString);
  if (reportObject.ReportInfo) delete reportObject.ReportInfo;
  if (reportObject.Styles) delete reportObject.Styles;

  const compressedTemplate = zipson.stringify(reportObject);
  const contentObject = {
    u: _selectedServiceUrl,
    t: compressedTemplate,
    z: true,
  };
  const payload = {
    reportname: String(_currentReportName).substring(0, 30),
    reporttype: "rpt",
    tableid: 1,
    contentjson: JSON.stringify(contentObject),
    appid: _selectedAppId,
  };

  if (_currentReportId) {
    NUT.ds.update(
      {
        url: NUT.URL + "n_report",
        data: payload,
        where: ["reportid", "=", _currentReportId],
      },
      function (res) {
        if (res.success)
          NUT.notify("🎉 Đã cập nhật thiết kế báo cáo thành công!", "lime");
        else NUT.notify("🛑 Lỗi cập nhật: " + res.result, "red");
      },
    );
  } else {
    NUT.ds.insert(
      { url: NUT.URL + "n_report", data: payload, returnid: true },
      function (res) {
        if (res.success && res.result.length > 0) {
          _currentReportId = res.result[0];
          NUT.notify("🎉 Đã tạo mới và lưu báo cáo thành công!", "lime");
          initSidebar();
        } else {
          NUT.notify("🛑 Lỗi lưu mới: " + res.result, "red");
        }
      },
    );
  }
}
