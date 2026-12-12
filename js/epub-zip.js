window.KandilEpub = (function () {
  const td = new TextDecoder("utf-8", { fatal: false });
  const xmlParser = new DOMParser();

  function parseXml(str) {
    return xmlParser.parseFromString(str, "application/xml");
  }

  function parseHtml(str) {
    return xmlParser.parseFromString(str, "text/html");
  }

  function resolvePath(base, rel) {
    if (!rel) return "";
    if (rel.startsWith("/")) return rel.slice(1);
    const parts = base ? base.split("/").slice(0, -1) : [];
    for (const seg of rel.split("/")) {
      if (!seg || seg === ".") continue;
      if (seg === "..") parts.pop();
      else parts.push(seg);
    }
    return parts.join("/");
  }

  function mimeFromPath(path) {
    const ext = (path.split(".").pop() || "").toLowerCase();
    const map = {
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      gif: "image/gif",
      webp: "image/webp",
      svg: "image/svg+xml",
      css: "text/css",
      xhtml: "application/xhtml+xml",
      html: "text/html"
    };
    return map[ext] || "application/octet-stream";
  }

  class ZipArchive {
    constructor(buffer) {
      this.buf = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
      this.view = new DataView(this.buf.buffer, this.buf.byteOffset, this.buf.byteLength);
      this.entries = new Map();
      this._parseCentralDirectory();
    }

    _parseCentralDirectory() {
      const b = this.buf;
      const v = this.view;
      let eocd = -1;
      const minPos = Math.max(0, b.length - 65558);

      for (let i = b.length - 22; i >= minPos; i--) {
        if (v.getUint32(i, true) === 0x06054b50) {
          eocd = i;
          break;
        }
      }
      if (eocd < 0) throw new Error("Geçersiz ZIP/EPUB arşivi (EOCD bulunamadı).");

      const totalEntries = v.getUint16(eocd + 10, true);
      let cdOffset = v.getUint32(eocd + 16, true);

      for (let n = 0; n < totalEntries; n++) {
        if (cdOffset + 46 > b.length || v.getUint32(cdOffset, true) !== 0x02014b50) break;
        const method = v.getUint16(cdOffset + 10, true);
        const compSize = v.getUint32(cdOffset + 20, true);
        const uncompSize = v.getUint32(cdOffset + 24, true);
        const nameLen = v.getUint16(cdOffset + 28, true);
        const extraLen = v.getUint16(cdOffset + 30, true);
        const commentLen = v.getUint16(cdOffset + 32, true);
        const localOffset = v.getUint32(cdOffset + 42, true);

        const rawName = b.subarray(cdOffset + 46, cdOffset + 46 + nameLen);
        const name = td.decode(rawName);
        this.entries.set(name, { name, method, compSize, uncompSize, localOffset });
        this.entries.set(name.toLowerCase(), { name, method, compSize, uncompSize, localOffset });

        cdOffset += 46 + nameLen + extraLen + commentLen;
      }
    }

    getEntry(path) {
      if (!path) return null;
      const clean = decodeURIComponent(path.split("#")[0]);
      return this.entries.get(clean) || this.entries.get(clean.toLowerCase()) || null;
    }

    async readBytes(path) {
      const entry = typeof path === "string" ? this.getEntry(path) : path;
      if (!entry) return null;

      const v = this.view;
      const off = entry.localOffset;
      if (v.getUint32(off, true) !== 0x04034b50) {
        throw new Error("Bozuk yerel ZIP başlığı: " + entry.name);
      }

      const nameLen = v.getUint16(off + 26, true);
      const extraLen = v.getUint16(off + 28, true);
      const dataStart = off + 30 + nameLen + extraLen;
      const compressed = this.buf.subarray(dataStart, dataStart + entry.compSize);

      if (entry.method === 0) {
        return new Uint8Array(compressed);
      }
      if (entry.method === 8) {
        if (typeof DecompressionStream === "undefined") {
          throw new Error("Tarayıcı DecompressionStream (deflate-raw) desteklemiyor.");
        }
        const ds = new DecompressionStream("deflate-raw");
        const writer = ds.writable.getWriter();
        writer.write(compressed);
        writer.close();
        const ab = await new Response(ds.readable).arrayBuffer();
        return new Uint8Array(ab);
      }
      throw new Error("Desteklenmeyen sıkıştırma yöntemi: " + entry.method);
    }

    async readText(path) {
      const bytes = await this.readBytes(path);
      return bytes ? td.decode(bytes) : "";
    }

    async readDataUrl(path) {
      const bytes = await this.readBytes(path);
      if (!bytes) return "";
      const mime = mimeFromPath(path);
      let bin = "";
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
      }
      return `data:${mime};base64,${btoa(bin)}`;
    }
  }

  async function parseEpub(buffer, fallbackTitle) {
    const zip = new ZipArchive(buffer);

    const containerXml = await zip.readText("META-INF/container.xml");
    if (!containerXml) throw new Error("META-INF/container.xml bulunamadı.");

    const containerDoc = parseXml(containerXml);
    const rootfileEl = containerDoc.querySelector("rootfile");
    const opfPath = rootfileEl ? rootfileEl.getAttribute("full-path") : "";
    if (!opfPath) throw new Error("OPF kök dosyası bulunamadı.");

    const opfXml = await zip.readText(opfPath);
    const opfDoc = parseXml(opfXml);

    const titleEl = opfDoc.getElementsByTagNameNS("*", "title")[0] || opfDoc.querySelector("title");
    const creatorEl = opfDoc.getElementsByTagNameNS("*", "creator")[0] || opfDoc.querySelector("creator");

    const title = (titleEl && titleEl.textContent.trim()) || fallbackTitle || "İsimsiz Eser";
    const author = (creatorEl && creatorEl.textContent.trim()) || "Bilinmeyen Yazar";

    const manifest = new Map();
    let coverId = "";
    let ncxPath = "";
    let navPath = "";

    const metaCover = opfDoc.querySelector('meta[name="cover"]');
    if (metaCover) coverId = metaCover.getAttribute("content") || "";

    for (const item of opfDoc.querySelectorAll("manifest > item")) {
      const id = item.getAttribute("id") || "";
      const href = item.getAttribute("href") || "";
      const mediaType = item.getAttribute("media-type") || "";
      const props = item.getAttribute("properties") || "";
      const fullPath = resolvePath(opfPath, href);

      manifest.set(id, { id, href, fullPath, mediaType, props });

      if (props.split(/\s+/).includes("cover-image") && !coverId) {
        coverId = id;
      }
      if (props.split(/\s+/).includes("nav")) {
        navPath = fullPath;
      }
      if (mediaType === "application/x-dtbncx+xml") {
        ncxPath = fullPath;
      }
    }

    // Kapak görseli
    let coverDataUrl = "";
    if (coverId && manifest.has(coverId)) {
      coverDataUrl = await zip.readDataUrl(manifest.get(coverId).fullPath);
    } else {
      for (const m of manifest.values()) {
        if (m.mediaType.startsWith("image/") && /cover|kapak/i.test(m.fullPath)) {
          coverDataUrl = await zip.readDataUrl(m.fullPath);
          if (coverDataUrl) break;
        }
      }
    }

    // Spine (okuma sırası)
    const spine = [];
    for (const itemref of opfDoc.querySelectorAll("spine > itemref")) {
      const idref = itemref.getAttribute("idref");
      if (!idref || !manifest.has(idref)) continue;
      const m = manifest.get(idref);
      spine.push({
        id: idref,
        path: m.fullPath,
        mediaType: m.mediaType
      });
    }

    // İçindekiler (NAV veya NCX)
    let toc = [];
    if (navPath) {
      const navHtml = await zip.readText(navPath);
      const navDoc = parseHtml(navHtml);
      const navEl = navDoc.querySelector('nav[epub\\:type="toc"], nav[*|type="toc"], nav');
      if (navEl) {
        for (const a of navEl.querySelectorAll("a[href]")) {
          const href = a.getAttribute("href");
          const label = a.textContent.replace(/\s+/g, " ").trim();
          if (label && href) {
            toc.push({
              label,
              path: resolvePath(navPath, href.split("#")[0]),
              hash: href.includes("#") ? href.split("#")[1] : ""
            });
          }
        }
      }
    } else if (ncxPath) {
      const ncxXml = await zip.readText(ncxPath);
      const ncxDoc = parseXml(ncxXml);
      for (const np of ncxDoc.querySelectorAll("navPoint")) {
        const lbl = np.querySelector("navLabel > text");
        const cnt = np.querySelector("content");
        if (lbl && cnt) {
          const src = cnt.getAttribute("src") || "";
          toc.push({
            label: lbl.textContent.replace(/\s+/g, " ").trim(),
            path: resolvePath(ncxPath, src.split("#")[0]),
            hash: src.includes("#") ? src.split("#")[1] : ""
          });
        }
      }
    }

    if (!toc.length) {
      toc = spine.map((s, i) => ({
        label: `Bölüm ${i + 1}`,
        path: s.path,
        hash: ""
      }));
    }

    return {
      zip,
      title,
      author,
      coverDataUrl,
      spine,
      toc
    };
  }

  async function renderChapter(book, index) {
    const item = book.spine[index];
    if (!item) return { html: "<p>Bölüm bulunamadı.</p>", isImageHeavy: false };

    const raw = await book.zip.readText(item.path);
    const doc = parseHtml(raw);
    const body = doc.body || doc.documentElement;

    // Güvenlik: script/style/link temizliği
    body.querySelectorAll("script, iframe, object, embed, link, meta").forEach((el) => el.remove());

    // Görselleri gömülü data URL yap
    const imgs = Array.from(body.querySelectorAll("img, image"));
    for (const img of imgs) {
      const src = img.getAttribute("src") || img.getAttribute("xlink:href") || img.getAttribute("href");
      if (!src || src.startsWith("data:") || src.startsWith("http")) continue;
      const imgPath = resolvePath(item.path, src);
      const dataUrl = await book.zip.readDataUrl(imgPath);
      if (dataUrl) {
        if (img.tagName.toLowerCase() === "image") {
          img.setAttribute("href", dataUrl);
        } else {
          img.setAttribute("src", dataUrl);
        }
      }
    }

    const textLen = (body.textContent || "").trim().length;
    const isImageHeavy = imgs.length > 0 && textLen < 80;

    return {
      html: body.innerHTML,
      isImageHeavy
    };
  }

  return {
    ZipArchive,
    parseEpub,
    renderChapter,
    resolvePath
  };
})();
