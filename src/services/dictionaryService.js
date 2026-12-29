/**
 * Quang Son - Your English Tutor
 * Free Dictionary API Service (British English / UK IPA)
 * Nguồn miễn phí: https://api.dictionaryapi.dev/api/v2/entries/en/{word}
 */

const API_BASE = "https://api.dictionaryapi.dev/api/v2/entries/en/";
const ipaCache = new Map();

/**
 * Chuẩn hóa chuỗi IPA về định dạng /.../ sạch sẽ
 */
function normalizeIpa(raw) {
  if (!raw || typeof raw !== "string") return "";
  let s = raw.trim().replace(/\s+/g, " ");
  if (!s) return "";
  // Chuyển [ ... ] sang / ... / nếu từ điển trả dấu ngoặc vuông
  if (s.startsWith("[") && s.endsWith("]")) {
    s = "/" + s.slice(1, -1).trim() + "/";
  }
  if (!s.startsWith("/")) s = "/" + s;
  if (!s.endsWith("/")) s = s + "/";
  // Loại bỏ chuỗi rỗng như "//" hoặc "/—/"
  const inner = s.slice(1, -1).trim();
  if (!inner || inner === "—" || inner === "-") return "";
  return `/${inner}/`;
}

/**
 * Làm sạch từ đầu vào trước khi tra từ điển
 * (bỏ phần chú thích từ loại trong ngoặc như "(n)", "(adj)"...)
 */
function cleanWordForLookup(rawWord) {
  if (!rawWord || typeof rawWord !== "string") return "";
  return rawWord
    .replace(/\([^)]*\)/g, " ")
    .replace(/[.,!?;:"“”]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Chọn phiên âm chuẩn Anh-Anh (UK / RP) tốt nhất từ dữ liệu trả về của Free Dictionary API
 */
function pickBestUkIpa(entries) {
  if (!Array.isArray(entries) || entries.length === 0) return "";

  const allPhonetics = [];
  let fallbackTopLevel = "";

  for (const entry of entries) {
    if (!fallbackTopLevel && entry?.phonetic) {
      fallbackTopLevel = normalizeIpa(entry.phonetic);
    }
    if (Array.isArray(entry?.phonetics)) {
      for (const p of entry.phonetics) {
        const text = normalizeIpa(p?.text || "");
        const audio = String(p?.audio || "").toLowerCase();
        if (text) {
          allPhonetics.push({ text, audio });
        }
      }
    }
  }

  if (allPhonetics.length === 0) {
    return fallbackTopLevel;
  }

  // Ưu tiên 1: Có audio gắn nhãn UK rõ ràng (-uk.mp3, _uk., /uk/)
  const explicitUk = allPhonetics.find(p =>
    /[-_/]uk(\.|\/|-|$)/i.test(p.audio)
  );
  if (explicitUk) return explicitUk.text;

  // Hàm nhận diện dấu hiệu rhotic đặc trưng Anh-Mỹ (US) để tránh chọn nhầm
  const looksAmerican = (p) => {
    if (/[-_/]us(\.|\/|-|$)/i.test(p.audio)) return true;
    // Các ký hiệu đặc trưng của phiên âm US: ɚ, ɝ, ɾ, oʊ, ɑr, ɔr, ɛr, ɪr, ʊr
    return /[ɚɝɾ]/.test(p.text) || /oʊ/.test(p.text);
  };

  // Ưu tiên 2: Phiên âm có dấu hiệu đặc trưng UK (əʊ, ɒ, ɪə, eə, ʊə) và không có nhãn US
  const looksBritish = (p) =>
    !looksAmerican(p) && /(əʊ|ɒ|ɪə|eə|ʊə|ɑː|ɔː|ɜː)/.test(p.text);

  const ukStyled = allPhonetics.find(looksBritish);
  if (ukStyled) return ukStyled.text;

  // Ưu tiên 3: Bất kỳ phiên âm nào không gắn nhãn US/AU/CA
  const nonUs = allPhonetics.find(p =>
    !looksAmerican(p) && !/[-_/](au|ca)(\.|\/|-|$)/i.test(p.audio)
  );
  if (nonUs) return nonUs.text;

  // Ưu tiên 4: Trả phiên âm đầu tiên khả dụng
  return allPhonetics[0].text || fallbackTopLevel;
}

/**
 * Gọi trực tiếp Free Dictionary API cho 1 từ/cụm từ chính xác
 */
async function fetchEntryUkIpa(term) {
  const key = term.toLowerCase().trim();
  if (!key) return "";
  if (ipaCache.has(key)) return ipaCache.get(key);

  try {
    const res = await fetch(`${API_BASE}${encodeURIComponent(key)}`, {
      method: "GET",
      headers: { Accept: "application/json" }
    });
    if (!res.ok) {
      // Cache kết quả 404 trong phiên để không gọi lặp vô ích
      if (res.status === 404) ipaCache.set(key, "");
      return "";
    }
    const data = await res.json();
    const ipa = pickBestUkIpa(data);
    ipaCache.set(key, ipa);
    return ipa;
  } catch (err) {
    console.warn(`Dictionary API lookup failed for "${key}":`, err.message || err);
    return "";
  }
}

export const DictionaryService = {
  /**
   * Tra phiên âm IPA chuẩn Anh-Anh (UK) miễn phí từ Free Dictionary API.
   * - Nếu là từ đơn: tra trực tiếp.
   * - Nếu là cụm 2-4 từ không chứa ký hiệu ngữ pháp (+): thử tra cả cụm trước,
   *   nếu từ điển không có nguyên cụm thì tra từng từ rồi ghép IPA lại.
   * - Không bao giờ tự chế IPA giả dạng /word/.
   */
  async lookupUkIpa(rawWord) {
    const cleaned = cleanWordForLookup(rawWord);
    if (!cleaned) return "";

    // Không tra công thức ngữ pháp có dấu "+" hoặc "/" (ví dụ: "Used to + V")
    if (/[+/=]/.test(cleaned)) {
      return "";
    }

    // 1. Thử tra trực tiếp (áp dụng cho cả từ đơn lẫn cụm từ có trong từ điển)
    const directIpa = await fetchEntryUkIpa(cleaned);
    if (directIpa) return directIpa;

    // 2. Nếu là cụm 2-4 từ tiếng Anh thuần (vd: "global warming", "look after"),
    // tra từng từ và ghép thành phiên âm cụm
    const tokens = cleaned.split(/\s+/).filter(Boolean);
    if (tokens.length >= 2 && tokens.length <= 4 && tokens.every(t => /^[a-zA-Z'-]+$/.test(t))) {
      const partIpas = await Promise.all(tokens.map(t => fetchEntryUkIpa(t)));
      if (partIpas.every(Boolean)) {
        const joined = partIpas.map(p => p.replace(/^\/|\/$/g, "").trim()).join(" ");
        return joined ? `/${joined}/` : "";
      }
    }

    return "";
  },

  /**
   * Tra phiên âm IPA UK hàng loạt với giới hạn song song an toàn (mặc định 5 luồng)
   */
  async lookupUkIpaBatch(words, onProgress = null, concurrency = 5) {
    const results = new Array(words.length).fill("");
    let completed = 0;
    let nextIndex = 0;

    const worker = async () => {
      while (nextIndex < words.length) {
        const idx = nextIndex++;
        const word = words[idx];
        results[idx] = await this.lookupUkIpa(word);
        completed++;
        if (onProgress) {
          onProgress(completed, words.length, word);
        }
      }
    };

    const workerCount = Math.min(concurrency, words.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
    return results;
  }
};
