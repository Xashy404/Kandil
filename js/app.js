(function () {
  const S = window.KandilStorage;
  const E = window.KandilEpub;
  const P = window.KandilPdf;
  const N = window.KandilNotesGoals;

  const THEMES = [
    { id: "bahce", label: "Bahçe", cls: "" },
    { id: "kandil", label: "Kandil", cls: "t-kandil" },
    { id: "gece", label: "Gece", cls: "t-gece" },
    { id: "siyah", label: "Siyah", cls: "t-siyah" }
  ];

  const FONTS = [
    { label: "Georgia", css: "Georgia, 'Noto Serif', 'Times New Roman', serif" },
    { label: "Serif", css: "Palatino, 'Book Antiqua', Georgia, serif" },
    { label: "Sans", css: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif" },
    { label: "Mono", css: "'DejaVu Sans Mono', 'Liberation Mono', monospace" }
  ];

  let settings = S.loadSettings();
  let notes = S.loadNotes();
  let annotations = [];
  let goals = S.loadGoals();
  let books = [];
  let activeFilter = "library";
  let searchQuery = "";

  // Aktif okuyucu durumu
  let curBook = null;
  let curSpineIdx = 0;
  let loadedChapters = new Set();
  let observer = null;
  let saveTimer = null;
  let pdfRenderToken = 0;
  let activeReaderSelection = null;
  let activeAnnotationIds = [];
  let annotationRemovalOnly = false;
  let pendingNoteSelection = null;
  let selectionActionTimer = null;
  let rsvpTimer = null;
  let rsvpState = null;

  const $ = (id) => document.getElementById(id);

  function showToast(msg) {
    const t = $("toast");
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      t.hidden = true;
    }, 2600);
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getThemeObj(id) {
    return THEMES.find((x) => x.id === id) || THEMES[0];
  }

  function applySettingsToDom() {
    const th = getThemeObj(settings.theme);
    document.body.classList.remove("t-kandil", "t-gece", "t-siyah");
    if (th.cls) document.body.classList.add(th.cls);

    document.body.classList.toggle("koyu", settings.theme === "gece" || settings.theme === "siyah");
    document.body.classList.toggle("italik", !!settings.italik);
    document.body.classList.toggle("tire", !!settings.tire);
    document.body.classList.toggle("harf", !!settings.harf);
    document.body.classList.toggle("serit", !!settings.serit);
    document.body.classList.toggle("pdf-invert", !!settings.pdfInvert);

    const root = document.documentElement;
    root.style.setProperty("--font", settings.font);
    root.style.setProperty("--size", settings.size + "px");
    root.style.setProperty("--lh", String(settings.lh));
    root.style.setProperty("--measure", settings.measure);
    root.style.setProperty("--hiza", settings.hiza);

    $("flowPillBtn").textContent = "Okuma Modu: " + (settings.flow ? "Sonsuz" : "Bölüm");
    $("themePillBtn").textContent = "Tema: " + th.label;
    $("qFontLabel").textContent = settings.fontLabel || "Georgia";
    $("qSizeLabel").textContent = settings.size + "px";

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", getComputedStyle(document.body).getPropertyValue("--side").trim());
    }

    renderQuickToggles();
  }

  function updateSetting(patch) {
    settings = Object.assign({}, settings, patch);
    S.saveSettings(settings);
    applySettingsToDom();
  }

  function cycleTheme() {
    const idx = THEMES.findIndex((t) => t.id === settings.theme);
    const next = THEMES[(idx + 1) % THEMES.length];
    updateSetting({ theme: next.id });
    showToast("Tema: " + next.label);
  }

  function cycleFont() {
    const idx = FONTS.findIndex((f) => f.label === settings.fontLabel);
    const next = FONTS[(idx + 1) % FONTS.length];
    updateSetting({ font: next.css, fontLabel: next.label });
    showToast("Yazı tipi: " + next.label);
  }

  function updateClock() {
    const el = $("clockText");
    if (!el) return;
    const now = new Date();
    el.textContent = now.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
  }

  function renderStats() {
    $("sideCount").textContent = String(books.length);
    $("stBooks").textContent = String(books.length);

    let totalUnits = 0;
    let sumPct = 0;
    for (const b of books) {
      totalUnits += Number(b.totalUnits || 0);
      sumPct += Number(b.pct || 0);
    }
    $("stChapters").textContent = String(totalUnits);
    const avg = books.length ? Math.round(sumPct / books.length) : 0;
    $("stAvg").textContent = "%" + avg;
    $("stNotesCount").textContent = String(notes.length + annotations.length);
  }

  function getFilteredBooks() {
    let list = books.slice();

    if (activeFilter === "recent") {
      list = list.filter((b) => Number(b.lastRead || 0) > 0).sort((a, b) => (b.lastRead || 0) - (a.lastRead || 0));
    } else if (activeFilter === "pdf") {
      list = list.filter((b) => b.format === "pdf");
    } else {
      list.sort((a, b) => (b.lastRead || b.addedAt || 0) - (a.lastRead || a.addedAt || 0));
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (b) =>
          (b.title || "").toLowerCase().includes(q) ||
          (b.author || "").toLowerCase().includes(q) ||
          (b.format || "").toLowerCase().includes(q)
      );
    }
    return list;
  }

  function renderLibrary() {
    const grid = $("libGrid");
    const empty = $("libEmpty");
    const list = getFilteredBooks();

    const titles = {
      library: "Devam Eden Kitaplar & Kütüphane",
      recent: "Son Okunan Eserler",
      pdf: "Çevrimdışı PDF Arşivi",
      notes: "Kütüphane"
    };
    $("shelfTitle").textContent = titles[activeFilter] || titles.library;
    $("resetFilterBtn").hidden = activeFilter === "library" && !searchQuery.trim();

    grid.innerHTML = "";
    if (!list.length) {
      empty.hidden = false;
      return;
    }
    empty.hidden = true;

    for (const b of list) {
      const card = document.createElement("div");
      card.className = "bk-card";

      const pct = Math.max(0, Math.min(100, Number(b.pct || 0)));
      const unitLbl = b.format === "pdf" ? `${b.totalUnits || 1} sayfa` : `${b.totalUnits || 1} bölüm`;

      const coverHtml = b.coverDataUrl
        ? `<img src="${escapeHtml(b.coverDataUrl)}" alt="${escapeHtml(b.title)}"><span class="bk-type">${b.format.toUpperCase()}</span>`
        : `<span class="bk-type">${b.format.toUpperCase()}</span><span class="bk-mini-t">${escapeHtml(b.title)}</span>`;

      card.innerHTML = `
        <button class="bk-del" title="Kitaplıktan kaldır" aria-label="Sil">&times;</button>
        <div class="bk-cover">${coverHtml}</div>
        <div class="bk-body">
          <div>
            <div class="bk-title">${escapeHtml(b.title)}</div>
            <div class="bk-author">${escapeHtml(b.author || "Bilinmeyen Yazar")}</div>
            <div class="bk-tags">
              <span class="bk-tag">${escapeHtml(b.format.toUpperCase())}</span>
              <span class="bk-tag">${escapeHtml(unitLbl)}</span>
            </div>
          </div>
          <div>
            <div class="bk-prog-row">
              <div class="meter"><i style="width:${pct}%"></i></div>
              <span class="bk-pct">%${pct}</span>
            </div>
            <div class="bk-sub">${escapeHtml(b.lastPositionLabel || "Henüz başlanmadı")}</div>
          </div>
        </div>
      `;

      card.querySelector(".bk-del").addEventListener("click", async (ev) => {
        ev.stopPropagation();
        const annotationIds = annotations
          .filter((annotation) => annotation.bookId === b.id)
          .map((annotation) => annotation.id);
        await S.deleteBookComplete(b.id);
        N.removeAnnotations($("reader"), annotationIds);
        annotations = annotations.filter((annotation) => annotation.bookId !== b.id);
        books = await S.getAllBooks();
        renderStats();
        renderNotesSection();
        renderLibrary();
        showToast("Eser kütüphaneden kaldırıldı.");
      });

      card.addEventListener("click", () => {
        openBookById(b.id).catch((error) => showToast("Kitap açılamadı: " + error.message));
      });
      grid.appendChild(card);
    }
  }

  function renderNotesSection() {
    N.renderNotes(
      [...annotations, ...notes],
      searchQuery,
      $("notesList"),
      $("notesEmpty"),
      async (id) => {
        try {
          if (annotations.some((annotation) => annotation.id === id)) {
            await removeSavedAnnotations([id]);
          } else {
            notes = notes.filter((item) => item.id !== id);
            S.saveNotes(notes);
          }
          renderStats();
          renderNotesSection();
          showToast("Not silindi.");
        } catch (error) {
          showToast("Not silinemedi: " + error.message);
        }
      }
    );
  }

  async function removeSavedAnnotations(ids) {
    const uniqueIds = Array.from(new Set(ids));
    await S.deleteAnnotations(uniqueIds);
    annotations = annotations.filter((annotation) => !uniqueIds.includes(annotation.id));
    N.removeAnnotations($("reader"), uniqueIds);
  }

  function renderGoalsSection() {
    N.renderGoals(
      goals,
      $("goalList"),
      (id) => {
        goals = goals.map((g) => (g.id === id ? Object.assign({}, g, { done: !g.done }) : g));
        S.saveGoals(goals);
        renderGoalsSection();
      },
      (id) => {
        goals = goals.filter((g) => g.id !== id);
        S.saveGoals(goals);
        renderGoalsSection();
      }
    );
  }

  function renderQuickToggles() {
    const wrap = $("quickToggles");
    if (!wrap) return;
    const items = [
      { key: "tirnak", label: "Konuşma tırnağı" },
      { key: "italik", label: "İtalik diyalog" },
      { key: "serit", label: "Okuma şeridi" },
      { key: "pdfInvert", label: "Koyu modda PDF tersle" }
    ];
    wrap.innerHTML = "";
    for (const it of items) {
      const row = document.createElement("div");
      row.className = "qt-row";
      const on = !!settings[it.key];
      row.innerHTML = `<span class="qt-label">${escapeHtml(it.label)}</span><button class="switch ${on ? "on" : ""}" aria-label="${escapeHtml(it.label)}"></button>`;
      row.querySelector(".switch").addEventListener("click", () => {
        updateSetting({ [it.key]: !settings[it.key] });
      });
      wrap.appendChild(row);
    }
  }

  // ---------- Dosya Yükleme (EPUB / PDF) ----------
  async function handleFiles(fileList) {
    if (!fileList || !fileList.length) return;
    for (const file of Array.from(fileList)) {
      const lower = file.name.toLowerCase();
      const isEpub = lower.endsWith(".epub") || file.type === "application/epub+zip";
      const isPdf = lower.endsWith(".pdf") || file.type === "application/pdf";
      if (!isEpub && !isPdf) {
        showToast("Desteklenmeyen dosya: " + file.name);
        continue;
      }

      try {
        showToast("Ayrıştırılıyor: " + file.name);
        const buf = await file.arrayBuffer();
        const id = "bk_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
        const fallbackTitle = file.name.replace(/\.(epub|pdf)$/i, "");

        let meta;
        if (isEpub) {
          const parsed = await E.parseEpub(buf, fallbackTitle);
          meta = {
            id,
            format: "epub",
            title: parsed.title,
            author: parsed.author,
            coverDataUrl: parsed.coverDataUrl,
            totalUnits: parsed.spine.length || 1,
            spineIdx: 0,
            pct: 0,
            lastPositionLabel: "Başlamaya hazır",
            addedAt: Date.now(),
            lastRead: 0
          };
        } else {
          const parsedPdf = await P.parsePdf(buf, fallbackTitle);
          meta = {
            id,
            format: "pdf",
            title: parsedPdf.title,
            author: parsedPdf.author,
            coverDataUrl: "",
            totalUnits: parsedPdf.totalPages || 1,
            spineIdx: 0,
            pct: 0,
            lastPositionLabel: `${parsedPdf.totalPages} sayfa`,
            addedAt: Date.now(),
            lastRead: 0
          };
        }

        await S.putBlobBuffer({ id, buffer: buf });
        await S.putBookMeta(meta);
        books = await S.getAllBooks();
        renderStats();
        renderLibrary();
        showToast("Eklendi: " + meta.title);
      } catch (err) {
        showToast("Hata (" + file.name + "): " + (err && err.message ? err.message : "Okunamadı"));
      }
    }
  }

  // ---------- Okuyucu ----------
  function styleDialogue(container) {
    if (!settings.tirnak && !settings.tire) return;
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) {
      if (!node.nodeValue || !node.nodeValue.trim()) continue;
      if (node.parentElement && ["SCRIPT", "STYLE", "CODE", "PRE"].includes(node.parentElement.tagName)) continue;
      textNodes.push(node);
    }

    for (const tn of textNodes) {
      const txt = tn.nodeValue;
      let html = escapeHtml(txt);
      if (settings.tirnak) {
        html = html.replace(/([“"][^”"\n]{1,320}[”"])/g, '<span class="dq">$1</span>');
      }
      if (settings.tire && /^\s*[—–-]\s*/.test(txt)) {
        html = `<span class="dt">${html}</span>`;
      }
      if (html !== escapeHtml(txt)) {
        const span = document.createElement("span");
        span.innerHTML = html;
        tn.parentNode.replaceChild(span, tn);
      }
    }
  }

  function applySavedAnnotations(root, location) {
    if (!curBook || !root) return;
    const saved = annotations.filter((annotation) => {
      if (annotation.bookId !== curBook.meta.id) return false;
      return curBook.format === "pdf"
        ? annotation.pageNumber === location.pageNumber
        : annotation.chapterIndex === location.chapterIndex;
    });
    N.applyAnnotations(root, saved);
  }

  function disconnectObserver() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  function setupInfiniteObserver() {
    disconnectObserver();
    const sentinel = $("sentinel");
    if (!settings.flow || !curBook || curBook.format !== "epub") {
      sentinel.hidden = true;
      return;
    }
    sentinel.hidden = curSpineIdx + 1 >= curBook.spine.length;
    if (sentinel.hidden) return;

    observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          loadNextEpubChapter(true);
        }
      },
      { rootMargin: "220px" }
    );
    observer.observe(sentinel);
  }

  async function loadNextEpubChapter(appendMode) {
    if (!curBook || curBook.format !== "epub") return;
    const nextIdx = appendMode ? curSpineIdx + 1 : curSpineIdx;
    if (nextIdx < 0 || nextIdx >= curBook.spine.length) return;
    if (appendMode && loadedChapters.has(nextIdx)) return;

    if (!appendMode) {
      hideSelectionActions(true);
      if (window.getSelection) window.getSelection().removeAllRanges();
    }
    curSpineIdx = nextIdx;
    loadedChapters.add(nextIdx);

    const chapEl = $("chap");
    if (!appendMode) {
      chapEl.innerHTML = "";
      loadedChapters.clear();
      loadedChapters.add(nextIdx);
      window.scrollTo(0, 0);
    } else {
      const div = document.createElement("div");
      div.className = "chap-divider";
      div.textContent = `Bölüm ${nextIdx + 1} / ${curBook.spine.length}`;
      chapEl.appendChild(div);
    }

    const rendered = await E.renderChapter(curBook, nextIdx);
    const block = document.createElement("div");
    block.className = "chap-block";
    block.dataset.chapterIndex = String(nextIdx);
    block.innerHTML = rendered.html;
    styleDialogue(block);
    chapEl.appendChild(block);
    applySavedAnnotations(block, { chapterIndex: nextIdx });

    $("chapT").textContent = `Bölüm ${nextIdx + 1} / ${curBook.spine.length}`;
    updateProgress();
    setupInfiniteObserver();
  }

  function updateProgress() {
    if (!curBook) return;
    let pct = 0;
    if (curBook.format === "epub") {
      const total = Math.max(1, curBook.spine.length);
      const docH = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const within = Math.max(0, Math.min(1, window.scrollY / docH));
      pct = settings.flow
        ? Math.round(((curSpineIdx + within) / total) * 100)
        : Math.round(((curSpineIdx + 0.5) / total) * 100);
    } else if (curBook.format === "pdf") {
      const total = Math.max(1, curBook.totalPages);
      pct = Math.round(((curSpineIdx + 1) / total) * 100);
    } else {
      const docH = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      pct = Math.round(Math.max(0, Math.min(1, window.scrollY / docH)) * 100);
    }
    pct = Math.max(0, Math.min(100, pct));
    $("pct").textContent = "%" + pct;
    $("prog").style.width = pct + "%";

    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      if (!curBook || !curBook.meta) return;
      curBook.meta.pct = pct;
      curBook.meta.spineIdx = curSpineIdx;
      curBook.meta.lastRead = Date.now();
      curBook.meta.lastPositionLabel =
        curBook.format === "pdf"
          ? `PDF · Sayfa ${curSpineIdx + 1}/${curBook.totalPages} · %${pct}`
          : `Bölüm ${curSpineIdx + 1}/${curBook.spine.length} · %${pct}`;
      await S.putBookMeta(curBook.meta);
      books = await S.getAllBooks();
      renderStats();
    }, 300);
  }

  async function renderPdfPage(pageIndex) {
    if (!curBook || curBook.format !== "pdf") return;
    const book = curBook;
    hideSelectionActions(true);
    if (window.getSelection) window.getSelection().removeAllRanges();
    curSpineIdx = Math.max(0, Math.min(book.totalPages - 1, pageIndex));
    const pageNumber = curSpineIdx + 1;
    const renderToken = ++pdfRenderToken;
    const box = document.createElement("div");
    box.className = "pdf-page-box";
    box.id = "pdf-p-" + pageNumber;

    const head = document.createElement("div");
    head.className = "pdf-page-head";
    head.innerHTML = `<span>Sayfa ${pageNumber} / ${book.totalPages}</span><span>PDF</span>`;
    const canvasWrap = document.createElement("div");
    canvasWrap.className = "pdf-canvas-wrap";
    box.append(head, canvasWrap);
    $("pdfView").replaceChildren(box);
    $("chapT").textContent = `Sayfa ${pageNumber} / ${book.totalPages}`;
    $("prevB").disabled = pageNumber <= 1;
    $("nextB").disabled = pageNumber >= book.totalPages;
    updateProgress();

    try {
      await P.renderPage(book.pdfDocument, pageNumber, canvasWrap);
      applySavedAnnotations(canvasWrap.querySelector(".pdf-text-layer"), { pageNumber });
    } catch (error) {
      if (renderToken !== pdfRenderToken || curBook !== book) return;
      const errorMessage = document.createElement("p");
      errorMessage.className = "pdf-error";
      errorMessage.textContent =
        error && error.message
          ? error.message
          : "Bu PDF sayfası görüntülenemedi. Dosya desteklenmeyen içerik taşıyor olabilir.";
      canvasWrap.replaceChildren(errorMessage);
    }

    if (renderToken === pdfRenderToken && curBook === book) {
      updateProgress();
    }
  }

  async function openBookById(id) {
    const meta = await S.getBookMeta(id);
    const blobRec = await S.getBlobBuffer(id);
    if (!meta || !blobRec || !blobRec.buffer) {
      showToast("Kitap verisi bulunamadı.");
      return;
    }

    if (meta.format === "epub") {
      const parsed = await E.parseEpub(blobRec.buffer, meta.title);
      document.body.classList.add("reading");
      $("bookT").textContent = meta.title;
      curBook = {
        meta,
        format: "epub",
        title: meta.title,
        spine: parsed.spine,
        toc: parsed.toc,
        zip: parsed.zip
      };
      $("chap").hidden = false;
      $("pdfView").hidden = true;
      const startIdx = Math.max(0, Math.min(parsed.spine.length - 1, Number(meta.spineIdx || 0)));
      await loadNextEpubChapter(false);
      if (startIdx !== 0) {
        await loadNextEpubChapter(false);
        curSpineIdx = startIdx;
        $("chap").innerHTML = "";
        const r = await E.renderChapter(curBook, startIdx);
        const blk = document.createElement("div");
        blk.className = "chap-block";
        blk.dataset.chapterIndex = String(startIdx);
        blk.innerHTML = r.html;
        styleDialogue(blk);
        $("chap").appendChild(blk);
        applySavedAnnotations(blk, { chapterIndex: startIdx });
        $("chapT").textContent = `Bölüm ${startIdx + 1} / ${parsed.spine.length}`;
        setupInfiniteObserver();
      }
    } else {
      disconnectObserver();
      $("sentinel").hidden = true;
      let parsedPdf;
      try {
        parsedPdf = await P.openPdf(blobRec.buffer, meta.title);
      } catch (error) {
        showToast(error.message);
        return;
      }

      document.body.classList.add("reading");
      $("bookT").textContent = parsedPdf.title;
      curBook = {
        meta,
        format: "pdf",
        title: parsedPdf.title,
        totalPages: parsedPdf.totalPages,
        pages: Array.from({ length: parsedPdf.totalPages }, (_, index) => ({ pageNum: index + 1 })),
        pdfDocument: parsedPdf.pdfDocument,
        loadingTask: parsedPdf.loadingTask
      };
      $("chap").hidden = true;
      $("pdfView").hidden = false;
      const startPage = Math.max(0, Math.min(parsedPdf.totalPages - 1, Number(meta.spineIdx || 0)));
      window.scrollTo(0, 0);
      await renderPdfPage(startPage);
    }
  }

  function closeReader() {
    const loadingTask = curBook && curBook.loadingTask;
    pdfRenderToken++;
    hideSelectionActions(true);
    pendingNoteSelection = null;
    disconnectObserver();
    curBook = null;
    document.body.classList.remove("reading", "hide-ui");
    renderLibrary();
    renderStats();
    if (loadingTask) {
      loadingTask.destroy().catch((error) => {
        showToast("PDF kaynağı kapatılamadı: " + error.message);
      });
    }
  }

  // ---------- Çekmeceler (İçindekiler, Ayarlar, Alıntı) ----------
  function openSheet(id) {
    $("scrim").classList.add("on");
    $(id).classList.add("on");
  }

  function closeSheets() {
    $("scrim").classList.remove("on");
    document.querySelectorAll(".sheet.on").forEach((s) => s.classList.remove("on"));
    $("quoteTextarea").readOnly = false;
    $("annotationNoteRow").hidden = true;
    $("saveAnnotationNoteBtn").hidden = true;
    $("saveQuoteBtn").hidden = false;
    pendingNoteSelection = null;
    activeReaderSelection = null;
    hideSelectionActions(false);
  }

  function openTocSheet() {
    if (!curBook) return;
    const tocEl = $("toc");
    tocEl.innerHTML = "";

    if (curBook.format === "epub") {
      curBook.toc.forEach((entry, idx) => {
        const a = document.createElement("a");
        a.href = "#";
        a.textContent = entry.label;
        const spineMatch = curBook.spine.findIndex((s) => s.path === entry.path);
        const targetIdx = spineMatch >= 0 ? spineMatch : Math.min(curBook.spine.length - 1, idx);
        if (targetIdx === curSpineIdx) a.classList.add("cur");
        a.addEventListener("click", async (e) => {
          e.preventDefault();
          closeSheets();
          curSpineIdx = targetIdx;
          await loadNextEpubChapter(false);
        });
        tocEl.appendChild(a);
      });
    } else {
      curBook.pages.forEach((pg) => {
        const a = document.createElement("a");
        a.href = "#";
        a.textContent = `Sayfa ${pg.pageNum}`;
        if (pg.pageNum === curSpineIdx + 1) a.classList.add("cur");
        a.addEventListener("click", (e) => {
          e.preventDefault();
          closeSheets();
          renderPdfPage(pg.pageNum - 1);
        });
        tocEl.appendChild(a);
      });
    }
    openSheet("sh-toc");
  }

  function openSettingsSheet() {
    const body = $("setBody");
    body.innerHTML = `
      <div class="s-row">
        <label>Tema</label>
        <div class="seg" id="segTheme">
          ${THEMES.map((t) => `<button data-val="${t.id}" class="${settings.theme === t.id ? "on" : ""}">${t.label}</button>`).join("")}
        </div>
      </div>
      <div class="s-row">
        <label>Yazı Boyutu (${settings.size}px)</label>
        <div class="seg">
          <button id="shSizeDec">A-</button>
          <button id="shSizeInc">A+</button>
        </div>
      </div>
      <div class="s-row">
        <label>Hizalama</label>
        <div class="seg" id="segAlign">
          <button data-val="left" class="${settings.hiza === "left" ? "on" : ""}">Sola</button>
          <button data-val="justify" class="${settings.hiza === "justify" ? "on" : ""}">İki Yana</button>
        </div>
      </div>
      <div class="s-tog">
        <span>Sonsuz Kaydırma</span>
        <button class="switch ${settings.flow ? "on" : ""}" id="shFlowTog"></button>
      </div>
      <div class="s-tog">
        <span>Okuma Şeridi</span>
        <button class="switch ${settings.serit ? "on" : ""}" id="shSeritTog"></button>
      </div>
    `;

    body.querySelectorAll("#segTheme button").forEach((btn) => {
      btn.addEventListener("click", () => {
        updateSetting({ theme: btn.dataset.val });
        openSettingsSheet();
      });
    });
    body.querySelector("#shSizeDec").addEventListener("click", () => {
      updateSetting({ size: Math.max(14, settings.size - 2) });
      openSettingsSheet();
    });
    body.querySelector("#shSizeInc").addEventListener("click", () => {
      updateSetting({ size: Math.min(34, settings.size + 2) });
      openSettingsSheet();
    });
    body.querySelectorAll("#segAlign button").forEach((btn) => {
      btn.addEventListener("click", () => {
        updateSetting({ hiza: btn.dataset.val });
        openSettingsSheet();
      });
    });
    body.querySelector("#shFlowTog").addEventListener("click", () => {
      updateSetting({ flow: !settings.flow });
      if (curBook && curBook.format === "epub") setupInfiniteObserver();
      openSettingsSheet();
    });
    body.querySelector("#shSeritTog").addEventListener("click", () => {
      updateSetting({ serit: !settings.serit });
      openSettingsSheet();
    });

    openSheet("sh-set");
  }

  function openQuoteSheet() {
    pendingNoteSelection = null;
    hideSelectionActions(false);
    $("quoteTextarea").readOnly = false;
    $("annotationNoteRow").hidden = true;
    $("saveAnnotationNoteBtn").hidden = true;
    $("saveQuoteBtn").hidden = false;
    const sel = window.getSelection ? String(window.getSelection().toString() || "").trim() : "";
    $("quoteTextarea").value = sel;
    openSheet("sh-quote");
  }

  function selectionRoot(node) {
    const element = node && node.nodeType === Node.ELEMENT_NODE ? node : node && node.parentElement;
    return element ? element.closest(".pdf-text-layer, .chap-block") : null;
  }

  function getReaderSelection() {
    if (!curBook || !document.body.classList.contains("reading")) return null;
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return null;
    const range = selection.getRangeAt(0);
    const startRoot = selectionRoot(range.startContainer);
    const endRoot = selectionRoot(range.endContainer);
    if (!startRoot || startRoot !== endRoot || !startRoot.closest("#reader")) return null;

    const offsets = N.getSelectionOffsets(startRoot, range);
    if (!offsets) return null;
    const rect = range.getBoundingClientRect();
    const isPdf = startRoot.classList.contains("pdf-text-layer");
    const chapterIndex = isPdf ? null : Number(startRoot.dataset.chapterIndex);
    if (!isPdf && !Number.isInteger(chapterIndex)) return null;

    return {
      book: curBook,
      root: startRoot,
      text: offsets.text,
      startOffset: offsets.startOffset,
      endOffset: offsets.endOffset,
      pageNumber: isPdf ? curSpineIdx + 1 : null,
      chapterIndex,
      locationLabel: isPdf ? `Sayfa ${curSpineIdx + 1}` : `Bölüm ${chapterIndex + 1}`,
      rect
    };
  }

  function hideSelectionActions(clearSelection) {
    $("selectionActions").hidden = true;
    if (clearSelection) {
      activeReaderSelection = null;
      activeAnnotationIds = [];
      annotationRemovalOnly = false;
      setSelectionActionMode([]);
    }
  }

  function setSelectionActionMode(annotationIds) {
    activeAnnotationIds = Array.from(new Set(annotationIds));
    annotationRemovalOnly = activeAnnotationIds.length > 0;
    ["highlightSelectionBtn", "underlineSelectionBtn", "noteSelectionBtn", "rsvpSelectionBtn"]
      .forEach((id) => { $(id).hidden = annotationRemovalOnly; });

    const removeButton = $("removeSelectionAnnotationBtn");
    removeButton.hidden = !annotationRemovalOnly;
    if (!annotationRemovalOnly) return;

    const selectedAnnotations = annotations.filter((annotation) => activeAnnotationIds.includes(annotation.id));
    if (selectedAnnotations.length && selectedAnnotations.every((annotation) => annotation.style === "underline")) {
      removeButton.textContent = "Çizgiyi Kaldır";
    } else if (selectedAnnotations.length && selectedAnnotations.every((annotation) => annotation.style === "highlight")) {
      removeButton.textContent = "Vurguyu Kaldır";
    } else {
      removeButton.textContent = "İşareti Kaldır";
    }
  }

  function positionSelectionActions(rect) {
    const bar = $("selectionActions");
    bar.hidden = false;
    const barBounds = bar.getBoundingClientRect();
    const left = Math.max(8, Math.min(innerWidth - barBounds.width - 8, rect.left + rect.width / 2 - barBounds.width / 2));
    const above = rect.top - barBounds.height - 8;
    const top = above >= 8 ? above : Math.min(innerHeight - barBounds.height - 8, rect.bottom + 8);
    bar.style.left = `${left}px`;
    bar.style.top = `${Math.max(8, top)}px`;
  }

  function updateSelectionActions() {
    if (document.querySelector(".sheet.on")) {
      hideSelectionActions(false);
      return;
    }

    const selected = getReaderSelection();
    if (!selected) {
      if (annotationRemovalOnly && activeAnnotationIds.length) return;
      hideSelectionActions(true);
      return;
    }

    activeReaderSelection = selected;
    const selection = window.getSelection();
    const annotationIds = selection && selection.rangeCount
      ? N.getAnnotationIdsInRange(selected.root, selection.getRangeAt(0))
      : [];
    setSelectionActionMode(annotationIds);
    positionSelectionActions(selected.rect);
  }

  function showAnnotationRemovalActions(mark) {
    activeReaderSelection = null;
    setSelectionActionMode([mark.dataset.annotationId]);
    if (window.getSelection) window.getSelection().removeAllRanges();
    positionSelectionActions(mark.getBoundingClientRect());
  }

  function scheduleSelectionActions() {
    clearTimeout(selectionActionTimer);
    selectionActionTimer = setTimeout(updateSelectionActions, 70);
  }

  function buildRsvpTokens(root, rawStartOffset) {
    const blockTags = new Set(["ADDRESS", "BLOCKQUOTE", "DIV", "H1", "H2", "H3", "H4", "LI", "OL", "P", "PRE", "SECTION", "UL"]);
    const sourceOffsets = [];
    let stream = "";
    let rawOffset = 0;
    let streamStartOffset = null;

    const addBoundary = () => {
      if (stream && !/\s$/u.test(stream)) {
        stream += "\n";
        sourceOffsets.push(rawOffset);
      }
    };

    const visit = (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const value = node.nodeValue || "";
        if (streamStartOffset === null && rawStartOffset >= rawOffset && rawStartOffset <= rawOffset + value.length) {
          streamStartOffset = stream.length + rawStartOffset - rawOffset;
        }
        for (let index = 0; index < value.length; index++) sourceOffsets.push(rawOffset + index);
        stream += value;
        rawOffset += value.length;
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;

      const isBlock = blockTags.has(node.tagName);
      if (isBlock || node.tagName === "BR") addBoundary();
      if (node.tagName !== "BR") {
        for (const child of node.childNodes) visit(child);
      }
      if (isBlock || node.tagName === "BR") addBoundary();
    };

    visit(root);
    const matches = [...stream.matchAll(/\S+/gu)];
    const tokens = [];
    let previousMatch = null;
    for (const match of matches) {
      tokens.push({
        text: match[0],
        rawOffset: sourceOffsets[match.index] ?? rawOffset,
        sentenceStart: !previousMatch ||
          /[\r\n]/u.test(stream.slice(previousMatch.index + previousMatch[0].length, match.index)) ||
          /[.!?…]["'”’)\]]*$/u.test(previousMatch[0])
      });
      previousMatch = match;
    }

    const start = streamStartOffset ?? 0;
    let startIndex = matches.findIndex((match) => match.index + match[0].length > start);
    if (startIndex < 0) startIndex = Math.max(0, tokens.length - 1);
    return { tokens, startIndex };
  }

  function rsvpFocalIndex(word) {
    const chars = Array.from(word);
    if (chars.length < 2) return 0;
    if (chars.length <= 5) return 1;
    if (chars.length <= 9) return 2;
    if (chars.length <= 13) return 3;
    return Math.min(4, chars.length - 1);
  }

  function renderRsvpWord() {
    if (!rsvpState) return;
    const token = rsvpState.tokens[rsvpState.index];
    if (!token) return;
    const chars = Array.from(token.text);
    const focalIndex = rsvpFocalIndex(token.text);
    $("rsvpBefore").textContent = chars.slice(0, focalIndex).join("");
    $("rsvpFocus").textContent = chars[focalIndex] || "";
    $("rsvpAfter").textContent = chars.slice(focalIndex + 1).join("");
    $("rsvpProgress").textContent = `${rsvpState.index + 1} / ${rsvpState.tokens.length} kelime`;
    $("rsvpPlayBtn").textContent = rsvpState.playing ? "Duraklat" : "Oynat";
    $("rsvpSpeed").value = String(rsvpState.wpm);
    $("rsvpWpm").textContent = `${rsvpState.wpm} WPM`;
    $("rsvpOverlay").classList.toggle("no-orp", !$("rsvpOrpToggle").checked);
  }

  function scheduleRsvpTick() {
    clearTimeout(rsvpTimer);
    if (!rsvpState || !rsvpState.playing) return;
    const currentWord = rsvpState.tokens[rsvpState.index].text;
    const punctuationPause = /[.!?…]["'”’)\]]*$/u.test(currentWord) ? 2 : /[,;:]["'”’)\]]*$/u.test(currentWord) ? 1.4 : 1;
    rsvpTimer = setTimeout(() => {
      if (!rsvpState || !rsvpState.playing) return;
      if (rsvpState.index >= rsvpState.tokens.length - 1) {
        rsvpState.playing = false;
        renderRsvpWord();
        return;
      }
      rsvpState.index++;
      renderRsvpWord();
      scheduleRsvpTick();
    }, (60000 / rsvpState.wpm) * punctuationPause);
  }

  function setRsvpPlaying(playing) {
    if (!rsvpState) return;
    if (playing && rsvpState.index === rsvpState.tokens.length - 1) {
      rsvpState.index = rsvpState.startIndex;
    }
    rsvpState.playing = playing;
    renderRsvpWord();
    scheduleRsvpTick();
  }

  function stepRsvpWord(direction) {
    if (!rsvpState) return;
    rsvpState.index = Math.max(0, Math.min(rsvpState.tokens.length - 1, rsvpState.index + direction));
    renderRsvpWord();
    scheduleRsvpTick();
  }

  function stepRsvpSentence(direction) {
    if (!rsvpState) return;
    const starts = rsvpState.tokens
      .map((token, index) => token.sentenceStart ? index : -1)
      .filter((index) => index >= 0);
    const currentSentence = starts.reduce((found, start, index) => start <= rsvpState.index ? index : found, 0);
    const targetSentence = Math.max(0, Math.min(starts.length - 1, currentSentence + direction));
    if (targetSentence !== currentSentence) rsvpState.index = starts[targetSentence];
    else if (direction > 0) rsvpState.index = rsvpState.tokens.length - 1;
    renderRsvpWord();
    scheduleRsvpTick();
  }

  function readerRangeAtOffset(root, offset) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let remaining = Math.max(0, offset);
    let node;
    let lastNode = null;
    while ((node = walker.nextNode())) {
      lastNode = node;
      if (remaining <= node.nodeValue.length) {
        const start = Math.min(remaining, node.nodeValue.length);
        const range = document.createRange();
        range.setStart(node, start);
        range.setEnd(node, Math.min(node.nodeValue.length, start + 1));
        if (range.collapsed && start > 0) range.setStart(node, start - 1);
        return range;
      }
      remaining -= node.nodeValue.length;
    }
    if (!lastNode) return null;
    const range = document.createRange();
    range.selectNodeContents(lastNode);
    range.collapse(false);
    return range;
  }

  function closeRsvp() {
    if (!rsvpState) return;
    clearTimeout(rsvpTimer);
    const { root, tokens, index } = rsvpState;
    const rawOffset = tokens[index].rawOffset;
    rsvpState = null;
    $("rsvpOverlay").hidden = true;
    document.body.classList.remove("rsvp-open");
    hideSelectionActions(true);
    if (window.getSelection) window.getSelection().removeAllRanges();

    if (root.isConnected) {
      const range = readerRangeAtOffset(root, rawOffset);
      const rect = range && range.getBoundingClientRect();
      if (rect && (rect.width || rect.height)) {
        window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - innerHeight * .42), behavior: "smooth" });
      } else {
        root.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    }
  }

  function openRsvp() {
    const selected = activeReaderSelection;
    if (!selected || !selected.root.isConnected) return;
    const { tokens, startIndex } = buildRsvpTokens(selected.root, selected.startOffset);
    if (!tokens.length) {
      showToast("Bu seçim için okunabilir metin bulunamadı.");
      return;
    }

    rsvpState = { root: selected.root, tokens, index: startIndex, startIndex, wpm: 300, playing: true };
    $("rsvpLocation").textContent = `${selected.book.title} · ${selected.locationLabel}`;
    $("rsvpOverlay").hidden = false;
    document.body.classList.add("rsvp-open");
    hideSelectionActions(false);
    if (window.getSelection) window.getSelection().removeAllRanges();
    renderRsvpWord();
    scheduleRsvpTick();
    $("rsvpPlayBtn").focus();
  }

  function openSelectionNoteEditor() {
    if (!activeReaderSelection) return;
    pendingNoteSelection = activeReaderSelection;
    $("quoteTextarea").value = pendingNoteSelection.text;
    $("quoteTextarea").readOnly = true;
    $("annotationNoteTextarea").value = "";
    $("annotationNoteRow").hidden = false;
    $("saveAnnotationNoteBtn").hidden = false;
    $("saveQuoteBtn").hidden = true;
    hideSelectionActions(false);
    openSheet("sh-quote");
  }

  async function saveSelectionAnnotation(style, noteText) {
    const selected = activeReaderSelection;
    if (!selected || !curBook || selected.book !== curBook) {
      showToast("Metin seçimi artık geçerli değil. Yeniden seçip deneyin.");
      closeSheets();
      hideSelectionActions(true);
      return;
    }

    const annotation = {
      id: "an_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8),
      kind: "annotation",
      bookId: selected.book.meta.id,
      bookTitle: selected.book.title,
      chapterTitle: selected.locationLabel,
      locationLabel: selected.locationLabel,
      format: selected.book.format,
      chapterIndex: selected.chapterIndex,
      pageNumber: selected.pageNumber,
      startOffset: selected.startOffset,
      endOffset: selected.endOffset,
      text: selected.text,
      noteText: String(noteText || "").trim(),
      style,
      color: N.annotationColor(style),
      date: new Date().toLocaleDateString("tr-TR"),
      createdAt: Date.now()
    };

    try {
      await S.putAnnotation(annotation);
    } catch (error) {
      showToast("Vurgu kaydedilemedi: " + error.message);
      return;
    }

    annotations.unshift(annotation);
    if (selected.root.isConnected) N.applyAnnotations(selected.root, [annotation]);
    renderStats();
    renderNotesSection();
    if (pendingNoteSelection) closeSheets();
    hideSelectionActions(true);
    if (window.getSelection) window.getSelection().removeAllRanges();
    showToast(style === "note" ? "Not kaydedildi." : style === "underline" ? "Metnin altı çizildi." : "Metin vurgulandı.");
  }

  async function removeSelectedAnnotations() {
    const ids = activeAnnotationIds.slice();
    if (!ids.length) return;
    try {
      await removeSavedAnnotations(ids);
      hideSelectionActions(true);
      if (window.getSelection) window.getSelection().removeAllRanges();
      renderStats();
      renderNotesSection();
      showToast("Vurgu kaldırıldı.");
    } catch (error) {
      showToast("Vurgu kaldırılamadı: " + error.message);
    }
  }

  function saveCurrentQuote() {
    const text = ($("quoteTextarea").value || "").trim();
    if (!text) {
      showToast("Kaydedilecek metin veya not gir.");
      return;
    }
    const entry = {
      id: "nt_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      text,
      bookTitle: curBook ? curBook.title : "Genel Not",
      chapterTitle: curBook ? $("chapT").textContent : "",
      date: new Date().toLocaleDateString("tr-TR")
    };
    notes.unshift(entry);
    S.saveNotes(notes);
    renderStats();
    renderNotesSection();
    closeSheets();
    showToast("Alıntı kaydedildi.");
  }

  // ---------- Olay Bağlantıları ----------
  function bindEvents() {
    const menuButton = $("mobMenuBtn");
    const mainMenu = $("mainMenu");
    const closeMainMenu = () => {
      mainMenu.hidden = true;
      menuButton.setAttribute("aria-expanded", "false");
    };

    menuButton.addEventListener("click", () => {
      mainMenu.hidden = !mainMenu.hidden;
      menuButton.setAttribute("aria-expanded", String(!mainMenu.hidden));
    });

    document.addEventListener("click", (event) => {
      if (!event.target.closest(".main-menu-wrap")) closeMainMenu();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && rsvpState) {
        closeRsvp();
        return;
      }
      if (event.key === "Tab" && rsvpState) {
        const focusable = Array.from($("rsvpOverlay").querySelectorAll("button, input"))
          .filter((element) => !element.disabled);
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && (document.activeElement === first || !$("rsvpOverlay").contains(document.activeElement))) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
        return;
      }
      if (event.key === "Escape" && !mainMenu.hidden) {
        closeMainMenu();
        menuButton.focus();
      }
    });

    document.querySelectorAll(".nav-item[data-nav]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nav = btn.dataset.nav;
        document.querySelectorAll(".nav-item[data-nav]").forEach((x) => x.classList.remove("active"));
        btn.classList.add("active");
        closeMainMenu();

        if (nav === "notes") {
          $("booksPanel").hidden = true;
          $("notesPanel").hidden = false;
          renderNotesSection();
        } else {
          $("booksPanel").hidden = false;
          $("notesPanel").hidden = true;
          activeFilter = nav;
          renderLibrary();
        }
      });
    });

    $("backToLibBtn").addEventListener("click", () => {
      $("booksPanel").hidden = false;
      $("notesPanel").hidden = true;
      activeFilter = "library";
      renderLibrary();
    });

    $("resetFilterBtn").addEventListener("click", () => {
      activeFilter = "library";
      searchQuery = "";
      $("searchInput").value = "";
      renderLibrary();
      renderNotesSection();
    });

    $("searchInput").addEventListener("input", (e) => {
      searchQuery = e.target.value || "";
      renderLibrary();
      renderNotesSection();
    });

    $("openBtn").addEventListener("click", () => $("file").click());
    $("menuAddBtn").addEventListener("click", () => {
      closeMainMenu();
      $("file").click();
    });
    $("file").addEventListener("change", async (e) => {
      await handleFiles(e.target.files);
      e.target.value = "";
    });

    $("menuThemeBtn").addEventListener("click", () => {
      closeMainMenu();
      cycleTheme();
    });
    $("themePillBtn").addEventListener("click", cycleTheme);

    const toggleFlow = () => {
      updateSetting({ flow: !settings.flow });
      if (curBook && curBook.format === "epub") setupInfiniteObserver();
      showToast("Okuma modu: " + (settings.flow ? "Sonsuz Kaydırma" : "Bölüm"));
    };
    $("menuFlowBtn").addEventListener("click", () => {
      closeMainMenu();
      toggleFlow();
    });
    $("flowPillBtn").addEventListener("click", toggleFlow);

    $("fontCycleBtn").addEventListener("click", cycleFont);
    $("sizeMinusBtn").addEventListener("click", () => updateSetting({ size: Math.max(14, settings.size - 2) }));
    $("sizePlusBtn").addEventListener("click", () => updateSetting({ size: Math.min(34, settings.size + 2) }));

    $("goalAddBtn").addEventListener("click", () => {
      const val = ($("goalInput").value || "").trim();
      if (!val) return;
      goals.push({ id: "g_" + Date.now(), text: val, done: false });
      $("goalInput").value = "";
      S.saveGoals(goals);
      renderGoalsSection();
    });

    $("goalInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter") $("goalAddBtn").click();
    });

    // Markdown Alıntı Dışa Aktarma
    $("exportMdBtn").addEventListener("click", () => {
      const ok = N.exportNotesAsMarkdown([...annotations, ...notes]);
      showToast(ok ? "Markdown (.md) dosyası indirildi." : "Dışa aktarılacak alıntı bulunamadı.");
    });

    // JSON Yedekle / Yükle
    $("exportJsonBtn").addEventListener("click", () => {
      N.exportBackupJson({ settings, notes, goals });
      showToast("JSON yedeği indirildi.");
    });

    $("importJsonBtn").addEventListener("click", () => $("importJsonFile").click());
    $("importJsonFile").addEventListener("change", async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        const txt = await f.text();
        const parsed = N.parseBackupJson(txt);
        if (parsed.settings) {
          settings = Object.assign({}, S.DEFAULT_SET, parsed.settings);
          S.saveSettings(settings);
        }
        if (parsed.notes) {
          notes = parsed.notes;
          S.saveNotes(notes);
        }
        if (parsed.goals) {
          goals = parsed.goals;
          S.saveGoals(goals);
        }
        applySettingsToDom();
        renderStats();
        renderNotesSection();
        renderGoalsSection();
        showToast("Yedek başarıyla geri yüklendi.");
      } catch (err) {
        showToast("Yedek yüklenemedi: " + (err && err.message ? err.message : "Hatalı dosya"));
      }
      e.target.value = "";
    });

    // Okuyucu Kontrolleri
    $("homeBtn").addEventListener("click", closeReader);
    $("tocBtn").addEventListener("click", openTocSheet);
    $("setBtn").addEventListener("click", openSettingsSheet);
    $("quoteBtn").addEventListener("click", openQuoteSheet);
    $("saveQuoteBtn").addEventListener("click", saveCurrentQuote);
    $("highlightSelectionBtn").addEventListener("click", () => {
      saveSelectionAnnotation("highlight", "");
    });
    $("underlineSelectionBtn").addEventListener("click", () => {
      saveSelectionAnnotation("underline", "");
    });
    $("noteSelectionBtn").addEventListener("click", openSelectionNoteEditor);
    $("rsvpSelectionBtn").addEventListener("click", openRsvp);
    $("removeSelectionAnnotationBtn").addEventListener("click", removeSelectedAnnotations);
    $("saveAnnotationNoteBtn").addEventListener("click", () => {
      saveSelectionAnnotation("note", $("annotationNoteTextarea").value);
    });
    $("rsvpCloseBtn").addEventListener("click", closeRsvp);
    $("rsvpOverlay").addEventListener("click", (event) => {
      if (event.target === $("rsvpOverlay")) closeRsvp();
    });
    $("rsvpPlayBtn").addEventListener("click", () => setRsvpPlaying(!rsvpState || !rsvpState.playing));
    $("rsvpPrevWordBtn").addEventListener("click", () => stepRsvpWord(-1));
    $("rsvpNextWordBtn").addEventListener("click", () => stepRsvpWord(1));
    $("rsvpPrevSentenceBtn").addEventListener("click", () => stepRsvpSentence(-1));
    $("rsvpNextSentenceBtn").addEventListener("click", () => stepRsvpSentence(1));
    $("rsvpSlowerBtn").addEventListener("click", () => {
      if (!rsvpState) return;
      rsvpState.wpm = Math.max(150, rsvpState.wpm - 25);
      renderRsvpWord();
      scheduleRsvpTick();
    });
    $("rsvpFasterBtn").addEventListener("click", () => {
      if (!rsvpState) return;
      rsvpState.wpm = Math.min(600, rsvpState.wpm + 25);
      renderRsvpWord();
      scheduleRsvpTick();
    });
    $("rsvpSpeed").addEventListener("input", (event) => {
      if (!rsvpState) return;
      rsvpState.wpm = Number(event.target.value);
      renderRsvpWord();
      scheduleRsvpTick();
    });
    $("rsvpOrpToggle").addEventListener("change", renderRsvpWord);

    document.addEventListener("selectionchange", scheduleSelectionActions);
    document.addEventListener("pointerup", scheduleSelectionActions);
    document.addEventListener("touchend", scheduleSelectionActions, { passive: true });
    document.addEventListener("pointerdown", (event) => {
      if (!$("selectionActions").contains(event.target)) {
        activeAnnotationIds = [];
        annotationRemovalOnly = false;
        setSelectionActionMode([]);
        hideSelectionActions(false);
      }
    });
    $("reader").addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const mark = target && target.closest(".reader-annotation[data-annotation-id]");
      if (mark) showAnnotationRemovalActions(mark);
    });
    $("reader").addEventListener("contextmenu", (event) => {
      if (getReaderSelection()) {
        event.preventDefault();
        updateSelectionActions();
      }
    });

    $("prevB").addEventListener("click", async () => {
      if (!curBook) return;
      if (curBook.format === "pdf") {
        if (curSpineIdx > 0) await renderPdfPage(curSpineIdx - 1);
      } else if (curSpineIdx > 0) {
        curSpineIdx--;
        await loadNextEpubChapter(false);
      }
    });

    $("nextB").addEventListener("click", async () => {
      if (!curBook) return;
      if (curBook.format === "pdf") {
        if (curSpineIdx + 1 < curBook.totalPages) await renderPdfPage(curSpineIdx + 1);
      } else if (curSpineIdx + 1 < curBook.spine.length) {
        await loadNextEpubChapter(false);
      }
    });

    $("scrim").addEventListener("click", closeSheets);

    window.addEventListener("scroll", () => {
      if (document.body.classList.contains("reading")) {
        updateProgress();
      }
    }, { passive: true });
  }

  async function init() {
    applySettingsToDom();
    renderGoalsSection();
    renderNotesSection();
    updateClock();
    setInterval(updateClock, 30000);
    bindEvents();

    try {
      await S.openDB();
      books = await S.getAllBooks();
      annotations = await S.getAllAnnotations();
    } catch (_) {
      books = [];
      annotations = [];
    }
    renderStats();
    renderNotesSection();
    renderLibrary();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
