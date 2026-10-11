/* ระบบแจ้งงาน — สคริปต์กลางที่ทุกหน้าใช้ร่วมกัน
   - สร้างหัวเว็บ / เมนู / ส่วนท้าย
   - เติมรายการหน่วยงาน อาคาร ห้อง จาก config.js
   - แสดง/ซ่อนช่องตามตัวเลือก (data-show-when)
   - ย่อรูปก่อนส่ง แล้วส่งข้อมูลไป Google Apps Script */
(function () {
  "use strict";

  var CFG = window.APP_CONFIG || {};
  var OTHER = "อื่น ๆ (ระบุ)";
  var DEMO = !CFG.SCRIPT_URL;

  var PAGES = [
    { key: "home",      href: "index.html",     code: "00", title: "หน้าแรก" },
    { key: "repair",    href: "repair.html",    code: "R1", title: "แจ้งซ่อม" },
    { key: "track",     href: "track.html",     code: "R2", title: "ติดตามงาน" },
    { key: "building",  href: "building.html",  code: "B1", title: "งานอาคาร / แม่บ้าน" },
    { key: "room",      href: "room.html",      code: "B2", title: "ขอใช้ห้อง" },
    { key: "cctv",      href: "cctv.html",      code: "C1", title: "ขอดูกล้องวงจรปิด" },
    { key: "survey",    href: "survey.html",    code: "S1", title: "ประเมินความพึงพอใจ" },
    { key: "complaint", href: "complaint.html", code: "S2", title: "ร้องเรียน / เสนอแนะ" },
  ];

  /* ---------- หัวเว็บ เมนู ส่วนท้าย ---------- */
  function renderShell() {
    var current = document.body.getAttribute("data-page");
    var header = document.createElement("header");
    header.className = "topbar";
    header.innerHTML =
      '<div class="topbar-inner">' +
        '<a class="brand" href="index.html">' +
          '<span class="brand-mark" data-fallback="' + esc(CFG.UNIT_CODE || "GSD") + '"><img src="assets/logo.png" alt=""></span>' +
          '<span class="brand-text"><b>' + esc(CFG.UNIT_NAME || "") + '</b><span>' + esc(CFG.ORG_NAME || "") + '</span></span>' +
        '</a>' +
        '<div class="hotline">งานด่วน โทรภายใน<b>' + esc(CFG.EMERGENCY_PHONE || "-") + '</b></div>' +
        '<button class="menu-btn" type="button" aria-expanded="false" aria-controls="site-nav">เมนู</button>' +
      '</div>';

    var nav = document.createElement("nav");
    nav.className = "nav";
    nav.id = "site-nav";
    nav.setAttribute("aria-label", "เมนูหลัก");
    nav.innerHTML = "<ul>" + PAGES.map(function (p) {
      return '<li><a href="' + p.href + '"' + (p.key === current ? ' aria-current="page"' : "") + ">" + esc(p.title) + "</a></li>";
    }).join("") + "</ul>";

    document.body.insertBefore(nav, document.body.firstChild);
    document.body.insertBefore(header, nav);

    // ยังไม่มีไฟล์โลโก้ → แสดงตัวย่อหน่วยงานแทน
    var mark = header.querySelector(".brand-mark");
    mark.querySelector("img").addEventListener("error", function () { mark.textContent = mark.getAttribute("data-fallback"); });

    var btn = header.querySelector(".menu-btn");
    btn.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });

    var footer = document.createElement("footer");
    footer.innerHTML = "<div>" + esc(CFG.UNIT_NAME || "") + " · " + esc(CFG.ORG_NAME || "") +
      " · งานด่วนโทรภายใน " + esc(CFG.EMERGENCY_PHONE || "-") + "</div>";
    document.body.appendChild(footer);

    var main = document.querySelector("main");
    if (DEMO && main && document.querySelector("form[data-form]")) {
      var b = document.createElement("div");
      b.className = "demo-banner";
      b.textContent = "โหมดสาธิต: ยังไม่ได้เชื่อม Google Sheet — กดส่งได้ แต่ข้อมูลจะไม่ถูกบันทึก";
      var head = main.querySelector(".page-head");
      main.insertBefore(b, head ? head.nextSibling : main.firstChild);
    }
  }

  /* ---------- เติมตัวเลือกจาก config ---------- */
  function fillLists() {
    document.querySelectorAll("select[data-list]").forEach(function (sel) {
      var list = CFG[sel.getAttribute("data-list")] || [];
      var withOther = sel.hasAttribute("data-other");
      var html = '<option value="">— เลือก —</option>';
      list.forEach(function (v) { html += "<option>" + esc(v) + "</option>"; });
      if (withOther) html += "<option>" + OTHER + "</option>";
      sel.innerHTML = html;

      if (withOther) {
        var other = document.createElement("input");
        other.type = "text";
        other.className = "other-input";
        other.placeholder = "โปรดระบุ";
        other.setAttribute("data-other-for", sel.name);
        sel.insertAdjacentElement("afterend", other);
      }
    });
  }

  // เปิดช่อง "โปรดระบุ" เฉพาะเมื่อเลือก "อื่น ๆ (ระบุ)" และช่องนั้นไม่ได้ถูกซ่อนอยู่
  // ใช้ได้ทั้ง <select data-other> และ <input data-other-of="ชื่อกลุ่ม radio/checkbox">
  function syncOthers(form) {
    form.querySelectorAll("[data-other-for], [data-other-of]").forEach(function (txt) {
      var key = txt.getAttribute("data-other-for") || txt.getAttribute("data-other-of");
      var on = Array.prototype.some.call(form.querySelectorAll('[name="' + key + '"]'), function (f) {
        if (f.disabled) return false;
        if (f.tagName === "SELECT") return f.value === OTHER;
        return f.checked && f.value === OTHER;
      });
      if (txt.parentElement.closest("[hidden]")) on = false;
      var was = !txt.hidden;
      txt.hidden = !on; txt.disabled = !on; txt.required = on;
      if (on && !was && document.activeElement && document.activeElement.name === key) txt.focus();
    });
  }

  /* ---------- แสดง/ซ่อนส่วนของฟอร์ม ---------- */
  // <div class="conditional" data-show-when="ประเภทงาน=แม่บ้าน|อื่น ๆ">
  function wireConditionals(form) {
    var blocks = form.querySelectorAll("[data-show-when]");
    function update() {
      blocks.forEach(function (el) {
        var rule = el.getAttribute("data-show-when").split("=");
        var name = rule[0], values = rule[1].split("|");
        var picked = Array.prototype.map.call(
          form.querySelectorAll('[name="' + name + '"]'),
          function (i) { return (i.type === "radio" || i.type === "checkbox") ? (i.checked ? i.value : null) : i.value; }
        ).filter(Boolean);
        var show = picked.some(function (v) { return values.indexOf(v) !== -1; });
        el.hidden = !show;
        el.querySelectorAll("input, select, textarea").forEach(function (f) {
          if (!f.hasAttribute("data-other-for") && !f.hasAttribute("data-other-of")) f.disabled = !show;
        });
      });
      syncOthers(form);
    }
    form.addEventListener("change", update);
    update();
  }

  /* ---------- รูปภาพ: ย่อก่อนส่ง ---------- */
  var MAX_SIDE = 1280, QUALITY = 0.72;

  function compress(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = reject;
      reader.onload = function () {
        var img = new Image();
        img.onerror = reject;
        img.onload = function () {
          var scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
          var c = document.createElement("canvas");
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          var dataUrl = c.toDataURL("image/jpeg", QUALITY);
          resolve({
            name: file.name.replace(/\.[^.]+$/, "") + ".jpg",
            mime: "image/jpeg",
            data: dataUrl.split(",")[1],
            preview: dataUrl,
          });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function wireUploaders(form) {
    form._files = [];
    form.querySelectorAll("input[type=file]").forEach(function (input) {
      var max = parseInt(input.getAttribute("data-max") || "3", 10);
      var thumbs = document.createElement("div");
      thumbs.className = "thumbs";
      input.insertAdjacentElement("afterend", thumbs);

      function draw() {
        thumbs.innerHTML = "";
        form._files.forEach(function (f, i) {
          var fig = document.createElement("figure");
          fig.innerHTML = '<img alt="">' + '<button type="button" aria-label="ลบรูป">×</button>';
          fig.querySelector("img").src = f.preview;
          fig.querySelector("button").onclick = function () { form._files.splice(i, 1); draw(); };
          thumbs.appendChild(fig);
        });
      }

      input.addEventListener("change", function () {
        var files = Array.prototype.slice.call(input.files || []);
        var room = max - form._files.length;
        if (files.length > room) alert("แนบรูปได้สูงสุด " + max + " รูป");
        Promise.all(files.slice(0, Math.max(room, 0)).map(compress)).then(function (list) {
          form._files = form._files.concat(list);
          input.value = "";
          draw();
        }).catch(function () { alert("อ่านไฟล์รูปไม่ได้ ลองเลือกรูปใหม่อีกครั้ง"); });
      });
    });
  }

  /* ---------- อ่านค่าจากฟอร์ม ---------- */
  function collect(form) {
    var data = {};
    var order = [];
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name || el.disabled || el.type === "file" || el.type === "submit" || el.type === "button") return;
      if ((el.type === "radio" || el.type === "checkbox") && !el.checked) {
        if (order.indexOf(el.name) === -1) order.push(el.name);
        return;
      }
      if (order.indexOf(el.name) === -1) order.push(el.name);
      var v = el.value.trim();
      if (!v) return;
      data[el.name] = data[el.name] ? data[el.name] + ", " + v : v;
    });
    // แทน "อื่น ๆ (ระบุ)" ด้วยข้อความที่ผู้ใช้กรอก
    form.querySelectorAll("[data-other-for], [data-other-of]").forEach(function (txt) {
      var key = txt.getAttribute("data-other-for") || txt.getAttribute("data-other-of");
      if (txt.disabled || !data[key]) return;
      data[key] = data[key].replace(OTHER, "อื่น ๆ: " + txt.value.trim());
    });
    var out = {};
    order.forEach(function (k) { out[k] = data[k] || ""; });
    return out;
  }

  /* ---------- ส่งข้อมูล ---------- */
  function api(payload) {
    if (DEMO) {
      return new Promise(function (resolve) {
        setTimeout(function () {
          resolve({ ok: true, demo: true, ticket: payload.form === "survey" ? "" : demoTicket(payload.form) });
        }, 600);
      });
    }
    return fetch(CFG.SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" }, // ไม่ให้เบราว์เซอร์ส่ง preflight
      body: JSON.stringify(payload),
    }).then(function (r) { return r.json(); });
  }

  function demoTicket(form) {
    var prefix = { repair: "GS", building: "BH", room: "RM", cctv: "CC", complaint: "CP" }[form] || "GS";
    var d = new Date();
    var yy = String((d.getFullYear() + 543) % 100).padStart(2, "0");
    var mm = String(d.getMonth() + 1).padStart(2, "0");
    return prefix + "-" + yy + mm + "-" + String(Math.floor(Math.random() * 900) + 100);
  }

  function wireSubmit(form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var errBox = form.querySelector(".alert.err");
      if (errBox) errBox.remove();

      // ตรวจกลุ่ม checkbox ที่บังคับเลือกอย่างน้อย 1 ข้อ
      var missing = Array.prototype.find.call(form.querySelectorAll("[data-require-one]"), function (g) {
        return !g.closest("[hidden]") && !g.querySelector("input:checked");
      });
      if (missing) return showError(form, "กรุณาเลือก \"" + missing.getAttribute("data-require-one") + "\" อย่างน้อย 1 ข้อ");

      var btn = form.querySelector("button[type=submit]");
      var label = btn.textContent;
      btn.disabled = true;
      btn.textContent = form._files && form._files.length ? "กำลังส่ง (อัปโหลดรูป)…" : "กำลังส่ง…";

      var payload = {
        form: form.getAttribute("data-form"),
        data: collect(form),
        files: (form._files || []).map(function (f) { return { name: f.name, mime: f.mime, data: f.data }; }),
      };

      api(payload).then(function (res) {
        if (!res || !res.ok) throw new Error((res && res.error) || "บันทึกไม่สำเร็จ");
        showReceipt(form, res);
      }).catch(function (err) {
        btn.disabled = false;
        btn.textContent = label;
        showError(form, "ส่งไม่สำเร็จ: " + err.message + " — ลองใหม่อีกครั้ง หรือโทรภายใน " + (CFG.EMERGENCY_PHONE || ""));
      });
    });
  }

  function showError(form, msg) {
    var box = document.createElement("div");
    box.className = "alert err";
    box.setAttribute("role", "alert");
    box.textContent = msg;
    form.insertBefore(box, form.firstChild);
    box.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function showReceipt(form, res) {
    var tpl = form.getAttribute("data-done") || "ระบบได้รับเรื่องของท่านแล้ว";
    var wrap = document.createElement("div");
    wrap.className = "receipt";
    wrap.setAttribute("role", "status");
    var html = "<h2>ส่งเรื่องเรียบร้อย</h2><p>" + esc(tpl) + "</p>";
    if (res.ticket) {
      html += '<div class="ticket">' + esc(res.ticket) + "</div>" +
        "<p>จดเลขนี้ไว้ ใช้ติดตามสถานะได้ที่เมนู “ติดตามงาน”</p>";
    }
    if (res.demo) html += '<p class="note">(โหมดสาธิต — เลขนี้ไม่ได้บันทึกจริง)</p>';
    html += '<div class="actions" style="margin-top:18px">' +
      (res.ticket ? '<a class="btn" href="track.html?code=' + encodeURIComponent(res.ticket) + '">ดูสถานะ</a>' : "") +
      '<a class="btn ghost" href="' + location.pathname.split("/").pop() + '">ส่งเรื่องใหม่</a>' +
      '<a class="btn ghost" href="index.html">กลับหน้าแรก</a></div>';
    wrap.innerHTML = html;
    form.replaceWith(wrap);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- ติดตามงาน ---------- */
  var STATUS_CLASS = {
    "รับเรื่อง": "s-new", "กำลังดำเนินการ": "s-doing", "รออะไหล่ / รอดำเนินการ": "s-wait",
    "เสร็จสิ้น": "s-done", "ยกเลิก": "s-cancel",
  };
  var STEPS = ["รับเรื่อง", "กำลังดำเนินการ", "รออะไหล่ / รอดำเนินการ", "เสร็จสิ้น"];

  function wireTrack() {
    var form = document.getElementById("track-form");
    if (!form) return;
    var input = form.querySelector("input");
    var out = document.getElementById("track-result");
    var q = new URLSearchParams(location.search).get("code");
    if (q) { input.value = q; setTimeout(function () { form.requestSubmit(); }, 0); }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var code = input.value.trim().toUpperCase();
      if (!code) return;
      out.innerHTML = '<p class="note">กำลังค้นหา…</p>';
      var p = DEMO
        ? Promise.resolve({ ok: true, demo: true, item: {
            ticket: code, type: "แจ้งซ่อม", status: "กำลังดำเนินการ", created: "ตัวอย่าง",
            summary: "ตัวอย่างข้อมูล (โหมดสาธิต)", location: "-", staff: "-", note: "-", updated: "-" } })
        : fetch(CFG.SCRIPT_URL + "?action=track&code=" + encodeURIComponent(code)).then(function (r) { return r.json(); });
      p.then(function (res) {
        if (!res.ok) throw new Error(res.error || "ค้นหาไม่สำเร็จ");
        if (!res.item) { out.innerHTML = '<div class="alert err">ไม่พบเลขที่ ' + esc(code) + " — ตรวจสอบตัวอักษรและตัวเลขอีกครั้ง</div>"; return; }
        renderTrack(out, res.item, res.demo);
      }).catch(function (err) {
        out.innerHTML = '<div class="alert err">' + esc(err.message) + "</div>";
      });
    });
  }

  function renderTrack(out, it, demo) {
    var idx = STEPS.indexOf(it.status);
    var steps = it.status === "ยกเลิก" ? "" : '<ol class="steps">' + STEPS.map(function (s, i) {
      return '<li class="' + (i <= idx ? "on" : "") + '">' + esc(s) + "</li>";
    }).join("") + "</ol>";
    out.innerHTML =
      '<div class="card"><div class="card-head"><span class="step">' + esc(it.ticket) + "</span><h2>" + esc(it.type || "") + "</h2></div>" +
      '<div class="card-body">' +
        '<p style="margin:0 0 6px">สถานะ: <span class="status-pill ' + (STATUS_CLASS[it.status] || "") + '">' + esc(it.status || "-") + "</span></p>" +
        steps +
        '<table class="info-table" style="margin-top:18px">' +
          row("วันที่แจ้ง", it.created) + row("เรื่อง", it.summary) + row("สถานที่", it.location) +
          row("ผู้รับผิดชอบ", it.staff) + row("หมายเหตุจากเจ้าหน้าที่", it.note) + row("อัปเดตล่าสุด", it.updated) +
        "</table>" +
        (demo ? '<p class="note" style="margin-top:10px">(โหมดสาธิต — ข้อมูลตัวอย่าง)</p>' : "") +
      "</div></div>";
    function row(k, v) { return "<tr><th>" + esc(k) + "</th><td>" + esc(v || "-") + "</td></tr>"; }
  }

  /* ---------- ตัวช่วย ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function setMinDates() {
    var t = new Date();
    var today = t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0");
    document.querySelectorAll("input[type=date][data-future]").forEach(function (d) { d.min = today; });
    document.querySelectorAll("input[type=date][data-past]").forEach(function (d) { d.max = today; });
  }

  function fillLinks() {
    document.querySelectorAll("[data-cfg-link]").forEach(function (a) {
      var url = CFG[a.getAttribute("data-cfg-link")];
      if (url) a.href = url; else a.closest("[data-cfg-wrap]") ? a.closest("[data-cfg-wrap]").remove() : a.remove();
    });
    document.querySelectorAll("[data-cfg-text]").forEach(function (el) {
      el.textContent = CFG[el.getAttribute("data-cfg-text")] || "";
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    renderShell();
    fillLists();
    fillLinks();
    setMinDates();
    document.querySelectorAll("form[data-form]").forEach(function (f) {
      wireConditionals(f);
      wireUploaders(f);
      wireSubmit(f);
    });
    wireTrack();
  });
})();
