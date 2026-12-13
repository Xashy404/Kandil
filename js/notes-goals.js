window.KandilNotesGoals = (function () {
  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function getSelectionOffsets(container, range) {
    if (
      !container ||
      !range ||
      !container.contains(range.startContainer) ||
      !container.contains(range.endContainer)
    ) {
      return null;
    }

    const rawText = range.toString();
    const text = rawText.trim();
    if (!text) return null;

    const prefix = document.createRange();
    prefix.selectNodeContents(container);
    prefix.setEnd(range.startContainer, range.startOffset);
    const leadingWhitespace = rawText.length - rawText.trimStart().length;
    const startOffset = prefix.toString().length + leadingWhitespace;

    return {
      text,
      startOffset,
      endOffset: startOffset + text.length
    };
  }

  function annotationColor(style) {
    if (style === "underline") return "#d68576";
    if (style === "note") return "#6d8764";
    return "#f2d675";
  }

  function wrapAnnotation(container, annotation) {
    const start = Number(annotation.startOffset);
    const end = Number(annotation.endOffset);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start) return;
    if (!["highlight", "underline", "note"].includes(annotation.style)) return;

    const segments = [];
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    let node;
    let position = 0;
    while ((node = walker.nextNode())) {
      const nodeStart = position;
      const nodeEnd = nodeStart + node.nodeValue.length;
      if (nodeEnd > start && nodeStart < end) {
        segments.push({
          node,
          start: Math.max(0, start - nodeStart),
          end: Math.min(node.nodeValue.length, end - nodeStart)
        });
      }
      position = nodeEnd;
    }

    for (const segment of segments.reverse()) {
      const mark = document.createElement("mark");
      mark.className = `reader-annotation reader-annotation-${annotation.style}`;
      mark.dataset.annotationId = annotation.id;
      mark.style.setProperty("--annotation-color", annotation.color || annotationColor(annotation.style));
      mark.title = annotation.noteText
        ? `${annotation.noteText} · Dokunarak veya tıklayarak kaldır`
        : "Dokunarak veya tıklayarak kaldır";

      const range = document.createRange();
      range.setStart(segment.node, segment.start);
      range.setEnd(segment.node, segment.end);
      range.surroundContents(mark);
    }
  }

  function applyAnnotations(container, annotations) {
    if (!container || !Array.isArray(annotations)) return;
    annotations
      .slice()
      .sort((a, b) => Number(b.startOffset) - Number(a.startOffset))
      .forEach((annotation) => wrapAnnotation(container, annotation));
  }

  function getAnnotationIdsInRange(container, range) {
    if (!container || !range) return [];
    return Array.from(container.querySelectorAll(".reader-annotation[data-annotation-id]"))
      .filter((mark) => range.intersectsNode(mark))
      .map((mark) => mark.dataset.annotationId)
      .filter((id, index, ids) => ids.indexOf(id) === index);
  }

  function removeAnnotations(container, annotationIds) {
    if (!container || !Array.isArray(annotationIds)) return;
    const ids = new Set(annotationIds);
    const marks = Array.from(container.querySelectorAll(".reader-annotation[data-annotation-id]"))
      .filter((mark) => ids.has(mark.dataset.annotationId))
      .reverse();

    for (const mark of marks) {
      const parent = mark.parentNode;
      if (!parent) continue;
      mark.replaceWith(...Array.from(mark.childNodes));
      parent.normalize();
    }
  }

  function renderNotes(notes, query, containerEl, emptyEl, onDelete) {
    if (!containerEl) return;
    const q = (query || "").trim().toLowerCase();
    const filtered = q
      ? notes.filter(
          (n) =>
            (n.text || "").toLowerCase().includes(q) ||
            (n.noteText || "").toLowerCase().includes(q) ||
            (n.bookTitle || "").toLowerCase().includes(q) ||
            (n.chapterTitle || "").toLowerCase().includes(q) ||
            (n.locationLabel || "").toLowerCase().includes(q)
        )
      : notes;

    containerEl.innerHTML = "";
    if (!filtered.length) {
      if (emptyEl) emptyEl.hidden = false;
      return;
    }
    if (emptyEl) emptyEl.hidden = true;

    for (const item of filtered) {
      const card = document.createElement("div");
      card.className = "note-card";
      if (item.kind === "annotation") {
        card.classList.add("annotation-card", `annotation-${item.style}`);
        card.style.setProperty("--annotation-color", item.color || annotationColor(item.style));
      }

      const left = document.createElement("div");
      left.style.flex = "1";
      const annotationLabel =
        item.style === "underline" ? "Altı çizili" : item.style === "note" ? "Not" : "Vurgulama";
      left.innerHTML = `
        ${item.kind === "annotation" ? `<div class="annotation-type">${annotationLabel}</div>` : ""}
        <div class="note-quote">“${escapeHtml(item.text)}”</div>
        ${item.noteText ? `<div class="annotation-note">${escapeHtml(item.noteText)}</div>` : ""}
        <div class="note-meta">
          <b>${escapeHtml(item.bookTitle || "Genel Not")}</b>
          ${(item.locationLabel || item.chapterTitle) ? " · " + escapeHtml(item.locationLabel || item.chapterTitle) : ""}
          ${item.date ? " · " + escapeHtml(item.date) : ""}
        </div>
      `;

      const delBtn = document.createElement("button");
      delBtn.className = "mini-btn";
      delBtn.title = "Notu sil";
      delBtn.textContent = "Sil";
      delBtn.addEventListener("click", () => onDelete(item.id));

      card.appendChild(left);
      card.appendChild(delBtn);
      containerEl.appendChild(card);
    }
  }

  function renderGoals(goals, containerEl, onToggle, onDelete) {
    if (!containerEl) return;
    containerEl.innerHTML = "";

    for (const g of goals) {
      const row = document.createElement("div");
      row.className = "goal-item" + (g.done ? " done" : "");

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = !!g.done;
      cb.addEventListener("change", () => onToggle(g.id));

      const lbl = document.createElement("span");
      lbl.style.flex = "1";
      lbl.textContent = g.text;

      const del = document.createElement("button");
      del.className = "mini-btn";
      del.style.padding = "2px 7px";
      del.textContent = "×";
      del.title = "Hedefi kaldır";
      del.addEventListener("click", () => onDelete(g.id));

      row.appendChild(cb);
      row.appendChild(lbl);
      row.appendChild(del);
      containerEl.appendChild(row);
    }
  }

  function exportNotesAsMarkdown(notes) {
    if (!notes || !notes.length) return false;
    const lines = [
      "# Kandil · Kaydedilen Alıntılar ve Okuma Notları",
      "",
      `Oluşturulma Tarihi: ${new Date().toLocaleDateString("tr-TR")}`,
      "",
      "---",
      ""
    ];

    const grouped = new Map();
    for (const n of notes) {
      const key = n.bookTitle || "Genel Notlar";
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(n);
    }

    for (const [book, items] of grouped.entries()) {
      lines.push(`## ${book}`);
      lines.push("");
      for (const item of items) {
        lines.push(`> ${item.text.replace(/\n/g, "\n> ")}`);
        if (item.noteText) lines.push(`> Not: ${item.noteText.replace(/\n/g, "\n> ")}`);
        const meta = [item.chapterTitle, item.date].filter(Boolean).join(" · ");
        if (meta) lines.push(`*— ${meta}*`);
        lines.push("");
      }
    }

    const stamp = new Date().toISOString().slice(0, 10);
    downloadFile(`kandil-alintilar-${stamp}.md`, lines.join("\n"), "text/markdown;charset=utf-8");
    return true;
  }

  function exportBackupJson(payload) {
    const stamp = new Date().toISOString().slice(0, 10);
    const data = Object.assign(
      {
        app: "KandilOffline",
        version: 1,
        exportedAt: new Date().toISOString()
      },
      payload
    );
    downloadFile(
      `kandil-yedek-${stamp}.json`,
      JSON.stringify(data, null, 2),
      "application/json;charset=utf-8"
    );
  }

  function parseBackupJson(rawText) {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== "object") {
      throw new Error("Geçersiz JSON yedek dosyası.");
    }
    return {
      settings: parsed.settings && typeof parsed.settings === "object" ? parsed.settings : null,
      notes: Array.isArray(parsed.notes) ? parsed.notes : null,
      goals: Array.isArray(parsed.goals) ? parsed.goals : null
    };
  }

  return {
    getSelectionOffsets,
    applyAnnotations,
    getAnnotationIdsInRange,
    removeAnnotations,
    annotationColor,
    renderNotes,
    renderGoals,
    exportNotesAsMarkdown,
    exportBackupJson,
    parseBackupJson
  };
})();
