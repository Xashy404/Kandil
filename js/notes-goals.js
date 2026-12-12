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

  function renderNotes(notes, query, containerEl, emptyEl, onDelete) {
    if (!containerEl) return;
    const q = (query || "").trim().toLowerCase();
    const filtered = q
      ? notes.filter(
          (n) =>
            (n.text || "").toLowerCase().includes(q) ||
            (n.bookTitle || "").toLowerCase().includes(q) ||
            (n.chapterTitle || "").toLowerCase().includes(q)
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

      const left = document.createElement("div");
      left.style.flex = "1";
      left.innerHTML = `
        <div class="note-quote">“${escapeHtml(item.text)}”</div>
        <div class="note-meta">
          <b>${escapeHtml(item.bookTitle || "Genel Not")}</b>
          ${item.chapterTitle ? " · " + escapeHtml(item.chapterTitle) : ""}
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
    renderNotes,
    renderGoals,
    exportNotesAsMarkdown,
    exportBackupJson,
    parseBackupJson
  };
})();
