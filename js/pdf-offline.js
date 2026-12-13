window.KandilPdf = (function () {
  const PDF_JS_BASE = new URL("js/", document.baseURI);

  function pdfAssetUrl(path) {
    return new URL(path, PDF_JS_BASE).href;
  }

  function createLoadingTask(buffer) {
    if (!window.pdfjsLib) {
      throw new Error("PDF okuyucu yüklenemedi. Uygulama dosyalarını yeniden yükleyin.");
    }

    window.pdfjsLib.GlobalWorkerOptions.workerSrc = pdfAssetUrl("pdf.worker.min.js");
    const data =
      buffer instanceof Uint8Array
        ? buffer.slice()
        : new Uint8Array(buffer.slice(0));
    return window.pdfjsLib.getDocument({
      data,
      cMapUrl: pdfAssetUrl("cmaps/"),
      cMapPacked: true,
      standardFontDataUrl: pdfAssetUrl("standard_fonts/"),
      useSystemFonts: true,
      isEvalSupported: false
    });
  }

  function userFacingError(error, fallback) {
    if (error && error.name === "PasswordException") {
      return new Error("Bu PDF şifreyle korunuyor ve Kandil şu anda şifreli PDF'leri açamıyor.");
    }
    if (error && error.name === "InvalidPDFException") {
      return new Error("Bu PDF bozuk veya desteklenmeyen bir biçimde; sayfaları açılamadı.");
    }
    if (error && error.name === "MissingPDFException") {
      return new Error("PDF dosyası okunamadı. Dosyanın geçerli olduğundan emin olun.");
    }
    return new Error(fallback);
  }

  async function openPdf(buffer, fallbackTitle) {
    const loadingTask = createLoadingTask(buffer);
    try {
      const pdfDocument = await loadingTask.promise;
      const metadata = await pdfDocument.getMetadata();
      const info = metadata.info || {};
      return {
        loadingTask,
        pdfDocument,
        title: typeof info.Title === "string" && info.Title.trim() ? info.Title.trim() : fallbackTitle || "PDF Belgesi",
        author: typeof info.Author === "string" && info.Author.trim() ? info.Author.trim() : "PDF Arşivi",
        totalPages: pdfDocument.numPages
      };
    } catch (error) {
      await loadingTask.destroy();
      throw userFacingError(error, "PDF açılamadı. Dosya bozuk veya desteklenmeyen özellikler içeriyor olabilir.");
    }
  }

  async function parsePdf(buffer, fallbackTitle) {
    const pdf = await openPdf(buffer, fallbackTitle);
    try {
      return {
        title: pdf.title,
        author: pdf.author,
        totalPages: pdf.totalPages
      };
    } finally {
      await pdf.loadingTask.destroy();
    }
  }

  async function renderPage(pdfDocument, pageNumber, container) {
    const page = await pdfDocument.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    const availableWidth = Math.max(240, container.clientWidth);
    const scale = Math.min(availableWidth / baseViewport.width, 2);
    const viewport = page.getViewport({ scale });
    const outputScale = Math.min(window.devicePixelRatio || 1, 2);
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: false });

    if (!context) {
      throw new Error("PDF sayfası bu cihazda görüntülenemedi.");
    }

    canvas.className = "pdf-page-canvas";
    canvas.width = Math.floor(viewport.width * outputScale);
    canvas.height = Math.floor(viewport.height * outputScale);
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", `PDF sayfa ${pageNumber}`);

    const textLayer = document.createElement("div");
    textLayer.className = "pdf-text-layer";
    textLayer.style.width = `${viewport.width}px`;
    textLayer.style.height = `${viewport.height}px`;
    textLayer.style.setProperty("--scale-factor", String(viewport.scale));
    container.className = "pdf-canvas-wrap";
    container.style.width = `${viewport.width}px`;
    container.style.height = `${viewport.height}px`;
    container.style.setProperty("--scale-factor", String(viewport.scale));
    container.replaceChildren(canvas, textLayer);

    try {
      await page.render({
        canvasContext: context,
        viewport,
        transform: outputScale === 1 ? null : [outputScale, 0, 0, outputScale, 0, 0]
      }).promise;

      const textContent = await page.getTextContent();
      await window.pdfjsLib.renderTextLayer({
        textContent,
        container: textLayer,
        viewport,
        textDivs: []
      }).promise;
      page.cleanup();
    } catch (error) {
      page.cleanup();
      throw userFacingError(error, "Bu PDF sayfası görüntülenemedi. Dosya desteklenmeyen içerik taşıyor olabilir.");
    }
  }

  return {
    openPdf,
    parsePdf,
    renderPage
  };
})();
