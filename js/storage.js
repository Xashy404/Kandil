window.KandilStorage = (function () {
  const DB_NAME = "KandilOfflineDB";
  const DB_VER = 2;
  const STORE_BOOKS = "books";
  const STORE_BLOBS = "blobs";
  const STORE_ANNOTATIONS = "annotations";

  const KEY_SET = "kandil_ayar_v1";
  const KEY_NOTES = "kandil_notlar_v1";
  const KEY_GOALS = "kandil_hedefler_v1";

  const DEFAULT_SET = {
    theme: "bahce",
    flow: true,
    font: "Georgia, 'Noto Serif', 'Times New Roman', serif",
    fontLabel: "Georgia",
    size: 20,
    lh: 1.8,
    measure: "36em",
    hiza: "left",
    tirnak: true,
    italik: false,
    tire: false,
    harf: false,
    serit: false,
    pdfInvert: true,
    collapsed: false
  };

  const DEFAULT_GOALS = [
    { id: "g1", text: "Günlük 25 sayfa veya 2 bölüm oku", done: false },
    { id: "g2", text: "Okunan kitaptan en az 2 alıntı kaydet", done: false },
    { id: "g3", text: "Çevrimdışı PDF arşivini gözden geçir", done: false }
  ];

  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_BOOKS)) {
          db.createObjectStore(STORE_BOOKS, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_BLOBS)) {
          db.createObjectStore(STORE_BLOBS, { keyPath: "id" });
        }
        const annotations = db.objectStoreNames.contains(STORE_ANNOTATIONS)
          ? e.target.transaction.objectStore(STORE_ANNOTATIONS)
          : db.createObjectStore(STORE_ANNOTATIONS, { keyPath: "id" });
        if (!annotations.indexNames.contains("bookId")) {
          annotations.createIndex("bookId", "bookId", { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function withStore(storeName, mode, fn) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const st = tx.objectStore(storeName);
      let req;
      try {
        req = fn(st);
      } catch (err) {
        reject(err);
        return;
      }
      if (req && "onsuccess" in req) {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      } else {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }
    });
  }

  function getAllBooks() {
    return withStore(STORE_BOOKS, "readonly", (st) => st.getAll());
  }

  function getBookMeta(id) {
    return withStore(STORE_BOOKS, "readonly", (st) => st.get(id));
  }

  function putBookMeta(meta) {
    return withStore(STORE_BOOKS, "readwrite", (st) => st.put(meta));
  }

  function deleteBookMeta(id) {
    return withStore(STORE_BOOKS, "readwrite", (st) => st.delete(id));
  }

  function getBlobBuffer(id) {
    return withStore(STORE_BLOBS, "readonly", (st) => st.get(id));
  }

  function putBlobBuffer(record) {
    return withStore(STORE_BLOBS, "readwrite", (st) => st.put(record));
  }

  function deleteBlobBuffer(id) {
    return withStore(STORE_BLOBS, "readwrite", (st) => st.delete(id));
  }

  function getAllAnnotations() {
    return withStore(STORE_ANNOTATIONS, "readonly", (st) => st.getAll());
  }

  function getAnnotationsForBook(bookId) {
    return withStore(STORE_ANNOTATIONS, "readonly", (st) => st.index("bookId").getAll(bookId));
  }

  function putAnnotation(annotation) {
    return withStore(STORE_ANNOTATIONS, "readwrite", (st) => st.put(annotation));
  }

  function deleteAnnotation(id) {
    return withStore(STORE_ANNOTATIONS, "readwrite", (st) => st.delete(id));
  }

  function deleteAnnotations(ids) {
    return withStore(STORE_ANNOTATIONS, "readwrite", (st) => {
      ids.forEach((id) => st.delete(id));
    });
  }

  async function deleteAnnotationsForBook(bookId) {
    const annotations = await getAnnotationsForBook(bookId);
    await deleteAnnotations(annotations.map((annotation) => annotation.id));
  }

  async function deleteBookComplete(id) {
    await deleteBookMeta(id);
    await deleteBlobBuffer(id);
    await deleteAnnotationsForBook(id);
  }

  function loadSettings() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY_SET) || "{}");
      return Object.assign({}, DEFAULT_SET, raw);
    } catch (_) {
      return Object.assign({}, DEFAULT_SET);
    }
  }

  function saveSettings(set) {
    try {
      localStorage.setItem(KEY_SET, JSON.stringify(set));
    } catch (_) {}
  }

  function loadNotes() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY_NOTES) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch (_) {
      return [];
    }
  }

  function saveNotes(notes) {
    try {
      localStorage.setItem(KEY_NOTES, JSON.stringify(notes));
    } catch (_) {}
  }

  function loadGoals() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY_GOALS) || "null");
      return Array.isArray(raw) && raw.length ? raw : DEFAULT_GOALS.slice();
    } catch (_) {
      return DEFAULT_GOALS.slice();
    }
  }

  function saveGoals(goals) {
    try {
      localStorage.setItem(KEY_GOALS, JSON.stringify(goals));
    } catch (_) {}
  }

  return {
    DEFAULT_SET,
    DEFAULT_GOALS,
    openDB,
    getAllBooks,
    getBookMeta,
    putBookMeta,
    deleteBookMeta,
    getBlobBuffer,
    putBlobBuffer,
    deleteBlobBuffer,
    getAllAnnotations,
    getAnnotationsForBook,
    putAnnotation,
    deleteAnnotation,
    deleteAnnotations,
    deleteBookComplete,
    loadSettings,
    saveSettings,
    loadNotes,
    saveNotes,
    loadGoals,
    saveGoals
  };
})();
