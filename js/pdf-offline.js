window.KandilPdf = (function () {
  const latinDecoder = new TextDecoder("latin1");
  const utf8Decoder = new TextDecoder("utf-8", { fatal: false });
  const utf16Decoder = new TextDecoder("utf-16be", { fatal: false });

  function decodePdfLiteral(raw) {
    let out = "";
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (ch === "\\" && i + 1 < raw.length) {
        const nxt = raw[++i];
        if (nxt === "n") out += "\n";
        else if (nxt === "r") out += "\r";
        else if (nxt === "t") out += "\t";
        else if (nxt === "b") out += "\b";
        else if (nxt === "f") out += "\f";
        else if (nxt === "(" || nxt === ")" || nxt === "\\") out += nxt;
        else if (/[0-7]/.test(nxt)) {
          let oct = nxt;
          while (oct.length < 3 && i + 1 < raw.length && /[0-7]/.test(raw[i + 1])) {
            oct += raw[++i];
          }
          out += String.fromCharCode(parseInt(oct, 8));
        } else {
          out += nxt;
        }
      } else {
        out += ch;
      }
    }
    return out;
  }

  function decodePdfHex(hexStr) {
    const clean = hexStr.replace(/\s+/g, "");
    if (!clean) return "";
    const padded = clean.length % 2 ? clean + "0" : clean;
    const bytes = new Uint8Array(padded.length / 2);
    for (let i = 0; i < padded.length; i += 2) {
      bytes[i / 2] = parseInt(padded.substr(i, 2), 16) || 0;
    }
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
      return utf16Decoder.decode(bytes.subarray(2));
    }
    if (bytes.length >= 4 && bytes[0] === 0x00 && bytes[2] === 0x00) {
      return utf16Decoder.decode(bytes);
    }
    const utf = utf8Decoder.decode(bytes);
    if (!utf.includes("\ufffd")) return utf;
    return latinDecoder.decode(bytes);
  }

  function extractTextFromOperators(streamText) {
    const chunks = [];
    const btBlocks = streamText.match(/BT[\s\S]*?ET/g) || [streamText];

    for (const block of btBlocks) {
      let line = "";
      const tokenRegex = /\((?:\\.|[^\\)])*\)\s*(?:Tj|'|"|TJ)|\[(?:[^\[\]]|\((?:\\.|[^\\)])*\)|<[0-9a-fA-F\s]*>)*\]\s*TJ|<[0-9a-fA-F\s]+>\s*Tj|T\*|Td|TD/g;
      let m;
      while ((m = tokenRegex.exec(block)) !== null) {
        const tok = m[0];
        if (tok === "T*" || tok === "Td" || tok === "TD") {
          if (line.trim()) {
            chunks.push(line.trim());
            line = "";
          }
        } else if (tok.endsWith("TJ")) {
          const inner = tok.slice(tok.indexOf("[") + 1, tok.lastIndexOf("]"));
          const parts = inner.match(/\((?:\\.|[^\\)])*\)|<[0-9a-fA-F\s]+>|-?\d+(?:\.\d+)?/g) || [];
          for (const p of parts) {
            if (p.startsWith("(")) {
              line += decodePdfLiteral(p.slice(1, -1));
            } else if (p.startsWith("<")) {
              line += decodePdfHex(p.slice(1, -1));
            } else {
              const kern = parseFloat(p);
              if (!isNaN(kern) && kern < -140 && !line.endsWith(" ")) {
                line += " ";
              }
            }
          }
        } else if (tok.startsWith("(")) {
          const endIdx = tok.lastIndexOf(")");
          line += decodePdfLiteral(tok.slice(1, endIdx));
          if (tok.endsWith("'") || tok.endsWith('"')) line += "\n";
        } else if (tok.startsWith("<")) {
          const endIdx = tok.lastIndexOf(">");
          line += decodePdfHex(tok.slice(1, endIdx));
        }
      }
      if (line.trim()) chunks.push(line.trim());
    }

    return chunks
      .join("\n")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  async function inflateBytes(bytes) {
    if (typeof DecompressionStream === "undefined") return null;
    for (const fmt of ["deflate", "deflate-raw"]) {
      try {
        const ds = new DecompressionStream(fmt);
        const writer = ds.writable.getWriter();
        writer.write(bytes);
        writer.close();
        const ab = await new Response(ds.readable).arrayBuffer();
        return new Uint8Array(ab);
      } catch (_) {}
    }
    return null;
  }

  function bytesToDataUrl(bytes, mime) {
    let bin = "";
    const step = 0x8000;
    for (let i = 0; i < bytes.length; i += step) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    }
    return `data:${mime};base64,${btoa(bin)}`;
  }

  function indexOfBytes(haystack, needle, fromIndex) {
    outer: for (let i = fromIndex; i <= haystack.length - needle.length; i++) {
      for (let j = 0; j < needle.length; j++) {
        if (haystack[i + j] !== needle[j]) continue outer;
      }
      return i;
    }
    return -1;
  }

  async function parsePdf(buffer, fallbackTitle) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const rawStr = latinDecoder.decode(bytes);

    // Başlık & Yazar meta verisi
    let title = fallbackTitle || "PDF Belgesi";
    let author = "PDF Arşivi";
    const tMatch = rawStr.match(/\/Title\s*\(((?:\\.|[^\\)])+)\)/);
    if (tMatch && tMatch[1].trim()) {
      const dec = decodePdfLiteral(tMatch[1]).trim();
      if (dec.length > 1 && !/^\u00fe\u00ff/.test(dec)) title = dec;
    }
    const aMatch = rawStr.match(/\/Author\s*\(((?:\\.|[^\\)])+)\)/);
    if (aMatch && aMatch[1].trim()) {
      const dec = decodePdfLiteral(aMatch[1]).trim();
      if (dec.length > 1 && !/^\u00fe\u00ff/.test(dec)) author = dec;
    }

    const pages = [];
    const streamOpen = new TextEncoder().encode("stream");
    const streamClose = new TextEncoder().encode("endstream");

    let cursor = 0;
    let pageCounter = 0;

    while (cursor < bytes.length) {
      const sIdx = indexOfBytes(bytes, streamOpen, cursor);
      if (sIdx < 0) break;

      // stream öncesi sözlüğü kontrol et
      const dictStart = Math.max(0, sIdx - 600);
      const dictSnippet = latinDecoder.decode(bytes.subarray(dictStart, sIdx));

      let dataStart = sIdx + 6;
      if (bytes[dataStart] === 0x0d && bytes[dataStart + 1] === 0x0a) dataStart += 2;
      else if (bytes[dataStart] === 0x0a || bytes[dataStart] === 0x0d) dataStart += 1;

      const eIdx = indexOfBytes(bytes, streamClose, dataStart);
      if (eIdx < 0) break;

      let dataEnd = eIdx;
      if (bytes[dataEnd - 1] === 0x0a) dataEnd--;
      if (bytes[dataEnd - 1] === 0x0d) dataEnd--;

      const chunk = bytes.subarray(dataStart, dataEnd);
      cursor = eIdx + 9;

      // Gömülü JPEG taraması (taranmış PDF'ler için)
      if (/\/DCTDecode/.test(dictSnippet) && chunk.length > 2000 && chunk[0] === 0xff && chunk[1] === 0xd8) {
        pageCounter++;
        pages.push({
          pageNum: pageCounter,
          text: "",
          imageUrl: bytesToDataUrl(chunk, "image/jpeg")
        });
        continue;
      }

      // İçerik akışı (FlateDecode veya düz)
      let decodedBytes = chunk;
      if (/\/FlateDecode/.test(dictSnippet)) {
        const inf = await inflateBytes(chunk);
        if (!inf) continue;
        decodedBytes = inf;
      }

      const contentStr = latinDecoder.decode(decodedBytes);
      if (contentStr.includes("BT") && (contentStr.includes("Tj") || contentStr.includes("TJ"))) {
        const extracted = extractTextFromOperators(contentStr);
        if (extracted && extracted.length > 15) {
          pageCounter++;
          pages.push({
            pageNum: pageCounter,
            text: extracted,
            imageUrl: ""
          });
        }
      }
    }

    if (!pages.length) {
      pages.push({
        pageNum: 1,
        text: "Bu PDF dosyasında doğrudan çıkarılabilir metin akışı bulunamadı (şifreli veya vektörel çizim olabilir).",
        imageUrl: ""
      });
    }

    return {
      title,
      author,
      pages,
      totalPages: pages.length
    };
  }

  return {
    parsePdf
  };
})();
