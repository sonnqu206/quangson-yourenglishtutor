/**
 * Quang Son - Your English Tutor
 * Gemini AI Service (@google/generative-ai integration)
 */

import { CONFIG } from '../config.js';
import { SupabaseService } from './supabaseService.js';

let cachedApiKey = "";
let cachedWorkingModel = "";

export const GeminiService = {
  /**
   * Làm mới API Key trong cache khi Host cập nhật cấu hình
   */
  setApiKey(apiKey) {
    cachedApiKey = String(apiKey || "").trim();
    cachedWorkingModel = "";
    CONFIG.GEMINI.API_KEY = cachedApiKey;
  },

  /**
   * Lấy API Key động từ Database chung (Supabase Cloud) hoặc cấu hình
   */
  async getEffectiveApiKey() {
    if (cachedApiKey && cachedApiKey.length > 5) return cachedApiKey;
    if (CONFIG.GEMINI.API_KEY && CONFIG.GEMINI.API_KEY.length > 5) {
      cachedApiKey = CONFIG.GEMINI.API_KEY;
      return cachedApiKey;
    }
    // Lấy API key dùng chung trực tiếp từ CSDL Supabase
    try {
      const dbKey = await SupabaseService.getSystemConfig('GEMINI_API_KEY');
      if (dbKey && dbKey.length > 5) {
        cachedApiKey = dbKey;
        CONFIG.GEMINI.API_KEY = dbKey;
        return cachedApiKey;
      }
    } catch (e) {
      console.warn("Lỗi đọc GEMINI API Key từ Database:", e);
    }
    return "";
  },

  /**
   * Tự động dò model Gemini Flash hỗ trợ generateContent từ API ListModels nếu các model mặc định đều báo 404
   */
  async discoverAvailableModel(apiKey) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
      if (!res.ok) return null;
      const data = await res.json();
      const models = (data?.models || []).filter(m =>
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes('generateContent') &&
        /gemini/i.test(m.name || '')
      );
      if (models.length === 0) return null;
      // Ưu tiên dòng Flash mới nhất (không lấy bản thinking/tts/image chuyên biệt)
      const preferred =
        models.find(m => /models\/gemini-[23].*flash(?!.*(image|tts|audio|live))/i.test(m.name)) ||
        models.find(m => /flash/i.test(m.name)) ||
        models[0];
      return preferred ? preferred.name.replace(/^models\//, '') : null;
    } catch (e) {
      console.warn("Không thể tự dò danh sách model Gemini:", e);
      return null;
    }
  },

  /**
   * Helper to call Gemini API via REST endpoint (with automatic fallback for retired models)
   */
  async generateContent(prompt, systemInstruction = "") {
    const apiKey = await this.getEffectiveApiKey();
    if (!apiKey || apiKey.length < 5) {
      throw new Error("Chưa cấu hình GEMINI_API_KEY trong Cài đặt hệ thống!");
    }

    const requestBody = {
      contents: [
        {
          parts: [
            { text: prompt }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.2,
        topK: 40,
        topP: 0.95,
        maxOutputTokens: 4096,
      }
    };

    if (systemInstruction) {
      requestBody.systemInstruction = {
        parts: [{ text: systemInstruction }]
      };
    }

    const callModel = async (modelName) => {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(requestBody)
      });

      if (!response.ok) {
        const errorDetails = await response.text();
        let parsedMsg = errorDetails;
        try {
          const parsed = JSON.parse(errorDetails);
          if (parsed?.error?.message) parsedMsg = parsed.error.message;
        } catch (e) {}
        const err = new Error(`Gemini API (${modelName}) lỗi ${response.status}: ${parsedMsg}`);
        err.status = response.status;
        throw err;
      }

      const data = await response.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const visibleParts = parts.filter(p => !p.thought);
      const text = (visibleParts.length > 0 ? visibleParts : parts).map(p => p.text || "").join("").trim();
      if (!text) {
        throw new Error("Không nhận được phản hồi văn bản từ Gemini API");
      }
      return text;
    };

    const candidateModels = Array.from(new Set([
      cachedWorkingModel,
      CONFIG.GEMINI.MODEL,
      ...(CONFIG.GEMINI.FALLBACK_MODELS || []),
      "gemini-2.5-flash",
      "gemini-2.5-flash-lite",
      "gemini-2.0-flash",
      "gemini-3.5-flash-lite"
    ].filter(Boolean)));

    let lastError = null;
    for (const modelName of candidateModels) {
      try {
        const text = await callModel(modelName);
        cachedWorkingModel = modelName;
        CONFIG.GEMINI.MODEL = modelName;
        return text;
      } catch (err) {
        lastError = err;
        console.warn(`Gemini model "${modelName}" failed:`, err.message);
        // Nếu model không tồn tại (404), tự động thử model dự phòng tiếp theo
        if (err.status === 404) {
          if (cachedWorkingModel === modelName) cachedWorkingModel = "";
          continue;
        }
        // Lỗi khóa API / hết hạn mức / mạng: dừng và báo rõ cho người dùng
        if (err.status === 429) {
          throw new Error("Gemini API tạm hết hạn mức miễn phí (429). Vui lòng đợi 1 phút rồi thử lại hoặc kiểm tra quota trên Google AI Studio.");
        }
        if (err.status === 400 || err.status === 401 || err.status === 403) {
          throw new Error(`API Key Gemini không hợp lệ hoặc bị giới hạn (${err.status}): ${err.message}`);
        }
        throw err;
      }
    }

    // Nếu toàn bộ danh sách mặc định đều trả 404, tự dò danh sách model khả dụng từ API Key hiện tại
    if (lastError?.status === 404) {
      const discovered = await this.discoverAvailableModel(apiKey);
      if (discovered && !candidateModels.includes(discovered)) {
        const text = await callModel(discovered);
        cachedWorkingModel = discovered;
        CONFIG.GEMINI.MODEL = discovered;
        return text;
      }
    }

    console.error("Gemini API Call Failed:", lastError);
    throw lastError || new Error("Không thể kết nối tới Gemini API");
  },

  /**
   * Tự động tra cứu và bổ sung thông tin từ vựng tiếng Anh (IPA, Nghĩa tiếng Việt, Ví dụ, Ngữ pháp)
   */
  async enrichVocabulary(word, customContext = "") {
    const cleanWord = word.trim();
    const systemPrompt = `Bạn là một gia sư Tiếng Anh nhiệt tình, chuyên giảng giải ngữ pháp và từ vựng một cách chi tiết, dễ hiểu, có ví dụ minh họa sinh động. Luôn dùng tiếng Việt chuẩn sư phạm để giải thích.
Nhiệm vụ: Phân tích từ hoặc cụm từ/cấu trúc ngữ pháp tiếng Anh và trả về ĐÚNG 1 ĐỐI TƯỢNG JSON thuần túy (không kèm markdown hay chữ thừa).

Cấu trúc JSON:
{
  "word": "từ hoặc cụm từ gốc",
  "ipa": "phiên âm quốc tế IPA chuẩn Anh-Mỹ hoặc Anh-Anh, kẹp giữa dấu //",
  "meaning": "định nghĩa tiếng Việt súc tích, chuẩn học thuật",
  "example": "1 câu ví dụ tiếng Anh tự nhiên chứa từ này",
  "example_vi": "bản dịch tiếng Việt của câu ví dụ",
  "part_of_speech": "Loại từ (n, v, adj, adv, phr v, grammar)",
  "is_grammar": boolean (true nếu là cấu trúc ngữ pháp/mẫu câu có dấu +, false nếu là từ vựng đơn)
}`;

    const userPrompt = `Hãy phân tích chi tiết cho từ/cụm từ tiếng Anh sau: "${cleanWord}"${customContext ? ` (Nghĩa gợi ý: ${customContext})` : ''}. Chỉ trả về JSON duy nhất.`;

    try {
      const responseText = await this.generateContent(userPrompt, systemPrompt);
      const cleanJson = responseText.replace(/```json/gi, '').replace(/```/gi, '').trim();
      const parsed = JSON.parse(cleanJson);
      return {
        word: parsed.word || cleanWord,
        ipa: parsed.ipa || "",
        meaning: parsed.meaning || customContext || "",
        example: parsed.example || "",
        example_vi: parsed.example_vi || "",
        part_of_speech: parsed.part_of_speech || "Từ vựng",
        is_grammar: Boolean(parsed.is_grammar || cleanWord.includes('+') || cleanWord.toLowerCase().startsWith('used to'))
      };
    } catch (e) {
      console.warn("AI enrich parsing fallback for:", cleanWord, e);
      return {
        word: cleanWord,
        ipa: cleanWord.includes(" ") ? "/—/" : `/${cleanWord.toLowerCase()}/`,
        meaning: customContext || "Từ vựng tiếng Anh",
        example: `Students should practice using '${cleanWord}' in their daily English exercises.`,
        example_vi: `Học sinh nên luyện tập sử dụng từ '${cleanWord}' trong các bài tập tiếng Anh hàng ngày.`,
        part_of_speech: "Từ vựng",
        is_grammar: cleanWord.includes("+") || cleanWord.toLowerCase().startsWith("used to")
      };
    }
  },

  /**
   * Tự động tạo IPA và Ví dụ cho toàn bộ danh sách trong Bảng Nhập Liệu
   */
  async enrichTableVocabularyBatch(rowsList, onProgress = null) {
    if (!rowsList || rowsList.length === 0) return [];
    
    const validRows = rowsList.filter(r => r.word && r.word.trim() !== "");
    const systemPrompt = `Bạn là một gia sư Tiếng Anh nhiệt tình, chuyên giảng giải ngữ pháp và từ vựng một cách chi tiết, dễ hiểu, có ví dụ minh họa sinh động. Luôn dùng tiếng Việt chuẩn sư phạm để giải thích.
Nhiệm vụ: Điền phiên âm IPA chuẩn quốc tế và 1 câu ví dụ tiếng Anh tự nhiên cho danh sách từ vựng/nghĩa được cung cấp.
Trả về DUY NHẤT 1 mảng JSON các object theo đúng thứ tự (không kèm markdown):
[
  {
    "word": "từ gốc",
    "meaning": "nghĩa tiếng Việt đã cung cấp hoặc dịch chuẩn",
    "ipa": "/phiên_âm_IPA/",
    "example": "Câu ví dụ tiếng Anh chuẩn ngữ pháp có chứa từ này",
    "is_grammar": boolean
  }
]`;

    const userPrompt = `Danh sách từ vựng:\n${JSON.stringify(validRows.map(r => ({ word: r.word.trim(), meaning: r.meaning.trim() })))}`;

    try {
      if (onProgress) onProgress("Đang phân tích và tạo phiên âm IPA cùng câu ví dụ qua Gemini AI...");
      const responseText = await this.generateContent(userPrompt, systemPrompt);
      const cleanJson = responseText.replace(/```json/gi, '').replace(/```/gi, '').trim();
      const parsed = JSON.parse(cleanJson);
      if (Array.isArray(parsed) && parsed.length === validRows.length) {
        return parsed.map((item, idx) => ({
          word: validRows[idx].word.trim(),
          meaning: validRows[idx].meaning.trim() || item.meaning,
          ipa: item.ipa || `/${validRows[idx].word.toLowerCase()}/`,
          example: item.example || `Example sentence for ${validRows[idx].word}.`,
          is_grammar: Boolean(item.is_grammar || validRows[idx].word.includes('+') || validRows[idx].word.toLowerCase().startsWith('used to'))
        }));
      }
    } catch (err) {
      console.warn("Fast batch enrich fallback to sequential:", err);
    }

    // Fallback sequential
    const enrichedResults = [];
    for (let i = 0; i < validRows.length; i++) {
      const r = validRows[i];
      if (onProgress) onProgress(`Đang xử lý từ ${i + 1}/${validRows.length}: ${r.word}`);
      const res = await this.enrichVocabulary(r.word, r.meaning);
      enrichedResults.push({
        word: r.word.trim(),
        meaning: r.meaning.trim() || res.meaning,
        ipa: res.ipa,
        example: res.example,
        is_grammar: res.is_grammar
      });
    }
    return enrichedResults;
  },

  /**
   * Sinh bài kiểm tra đa dạng và NGẪU NHIÊN 100% về cả thứ tự từ vựng lẫn dạng bài
   * Các dạng bài hỗ trợ:
   * 1. 'multiple_choice_meaning': Trắc nghiệm - Cho từ tiếng Anh, chọn nghĩa tiếng Việt đúng (A, B, C, D)
   * 2. 'multiple_choice_word': Trắc nghiệm - Cho nghĩa tiếng Việt, chọn từ tiếng Anh đúng (A, B, C, D)
   * 3. 'type_en': Tự luận - Nhập từ tiếng Anh theo nghĩa tiếng Việt
   * 4. 'type_vi': Tự luận - Nhập nghĩa tiếng Việt theo từ tiếng Anh
   * Cấu trúc ngữ pháp (is_grammar: true) xuất hiện linh hoạt dưới các dạng Trắc nghiệm chuẩn cấu trúc.
   */
  async generateMultiFormatQuiz(vocabList, numQuestions = 10, fallbackDistractorPool = []) {
    if (!vocabList || vocabList.length === 0) return [];
    
    // 1. Trộn ngẫu nhiên danh sách từ vựng theo thuật toán Fisher-Yates
    const shuffledVocab = [...vocabList];
    for (let i = shuffledVocab.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffledVocab[i], shuffledVocab[j]] = [shuffledVocab[j], shuffledVocab[i]];
    }

    // Pool dùng để tạo đáp án nhiễu (ưu tiên vocabList, bổ sung thêm từ cùng lớp nếu bài học ít hơn 4 từ)
    const distractorSource = [...vocabList];
    const seenIds = new Set(vocabList.map(v => v.id));
    (fallbackDistractorPool || []).forEach(v => {
      if (v && !seenIds.has(v.id)) {
        seenIds.add(v.id);
        distractorSource.push(v);
      }
    });

    const selectedSubset = shuffledVocab.slice(0, Math.min(vocabList.length, numQuestions));
    const availableFormats = ['multiple_choice_meaning', 'multiple_choice_word', 'type_en', 'type_vi'];

    return selectedSubset.map((item, idx) => {
      const isGrammar = Boolean(item.is_grammar || item.word.includes('+') || item.word.toLowerCase().startsWith('used to'));
      const distinctOtherMeanings = Array.from(new Set(
        distractorSource
          .filter(v => v.id !== item.id && v.meaning && v.meaning.trim().toLowerCase() !== String(item.meaning || '').trim().toLowerCase())
          .map(v => v.meaning)
      ));
      const distinctOtherWords = Array.from(new Set(
        distractorSource
          .filter(v => v.id !== item.id && v.word && v.word.trim().toLowerCase() !== String(item.word || '').trim().toLowerCase())
          .map(v => v.word)
      ));
      
      // Bốc ngẫu nhiên dạng bài cho từng câu hỏi (tránh tạo câu trắc nghiệm chỉ có 1 đáp án)
      let questionType;
      if (isGrammar) {
        if (distinctOtherMeanings.length >= 1 && distinctOtherWords.length >= 1) {
          questionType = Math.random() < 0.5 ? 'multiple_choice_meaning' : 'multiple_choice_word';
        } else if (distinctOtherMeanings.length >= 1) {
          questionType = 'multiple_choice_meaning';
        } else if (distinctOtherWords.length >= 1) {
          questionType = 'multiple_choice_word';
        } else {
          questionType = 'type_vi';
        }
      } else {
        const validFormats = availableFormats.filter(fmt => {
          if (fmt === 'multiple_choice_meaning') return distinctOtherMeanings.length >= 1;
          if (fmt === 'multiple_choice_word') return distinctOtherWords.length >= 1;
          return true;
        });
        questionType = validFormats[Math.floor(Math.random() * validFormats.length)];
      }

      let questionTitle = "";
      let allOptions = [];
      let correctOptionIdx = -1;
      let correctAnswer = "";

      if (questionType === 'multiple_choice_meaning') {
        questionTitle = isGrammar 
          ? `Cấu trúc ngữ pháp "${item.word}" có ý nghĩa và cách dùng nào sau đây?`
          : `Từ vựng "${item.word}" ${item.ipa ? `(${item.ipa})` : ''} có nghĩa tiếng Việt chính xác là gì?`;

        const otherMeanings = [...distinctOtherMeanings];
        for (let i = otherMeanings.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [otherMeanings[i], otherMeanings[j]] = [otherMeanings[j], otherMeanings[i]];
        }
        const distractors = otherMeanings.slice(0, 3);
        
        allOptions = [item.meaning, ...distractors];
        for (let i = allOptions.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [allOptions[i], allOptions[j]] = [allOptions[j], allOptions[i]];
        }
        correctOptionIdx = allOptions.indexOf(item.meaning);
        correctAnswer = item.meaning;

      } else if (questionType === 'multiple_choice_word') {
        questionTitle = `Từ tiếng Anh nào sau đây mang ý nghĩa: "${item.meaning}"?`;

        const otherWords = [...distinctOtherWords];
        for (let i = otherWords.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [otherWords[i], otherWords[j]] = [otherWords[j], otherWords[i]];
        }
        const distractors = otherWords.slice(0, 3);

        allOptions = [item.word, ...distractors];
        for (let i = allOptions.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [allOptions[i], allOptions[j]] = [allOptions[j], allOptions[i]];
        }
        correctOptionIdx = allOptions.indexOf(item.word);
        correctAnswer = item.word;

      } else if (questionType === 'type_en') {
        questionTitle = `Hãy viết từ tiếng Anh có nghĩa là: "${item.meaning}"`;
        correctAnswer = item.word;

      } else if (questionType === 'type_vi') {
        questionTitle = `Hãy nhập nghĩa tiếng Việt của từ: "${item.word}" ${item.ipa ? `(${item.ipa})` : ''}`;
        correctAnswer = item.meaning;
      }

      const exampleText = String(item.example || "").trim();
      const explanationParts = [`"${item.word}" ${item.ipa ? `(${item.ipa})` : ''}: ${item.meaning}.`];
      if (exampleText) {
        explanationParts.push(`Ví dụ: "${exampleText}"`);
      }

      return {
        id: idx + 1,
        word_id: item.id,
        word: item.word,
        meaning: item.meaning,
        ipa: item.ipa || "",
        example: exampleText,
        is_grammar: isGrammar,
        type: questionType,
        question: questionTitle,
        options: allOptions,
        correct_index: correctOptionIdx,
        correct_answer: correctAnswer,
        explanation: explanationParts.join(' ')
      };
    });
  },

  /**
   * Gia sư AI Quang Son (Gemini API Integration với System Prompt chuẩn sư phạm)
   */
  async askTutor(userQuestion, chatHistory = []) {
    const systemPrompt = `Bạn là một gia sư Tiếng Anh nhiệt tình, chuyên giảng giải ngữ pháp và từ vựng một cách chi tiết, dễ hiểu, có ví dụ minh họa sinh động. Luôn dùng tiếng Việt chuẩn sư phạm để giải thích.`;

    const formattedHistory = chatHistory.slice(-6).map(m => 
      `${m.sender === 'user' ? 'Người học' : 'Quang Sơn (Gia sư AI)'}: ${m.text}`
    ).join('\n\n');

    const prompt = `${formattedHistory ? `Lịch sử trao đổi trước đó:\n${formattedHistory}\n\n` : ''}Câu hỏi hiện tại của người học: "${userQuestion}"

Hãy giải thích chi tiết, ân cần, chỉ rõ bản chất ngữ pháp/từ vựng, đưa ra các câu ví dụ minh họa sinh động kèm bản dịch tiếng Việt và dặn dò mẹo ghi nhớ, áp dụng tự nhiên.`;

    return await this.generateContent(prompt, systemPrompt);
  },

  /**
   * Trích xuất danh sách từ vựng thông minh từ nội dung file PDF hoặc Excel
   */
  async extractVocabularyFromText(rawText, customInstruction = "") {
    if (!rawText || rawText.trim().length === 0) {
      throw new Error("Nội dung tài liệu trống!");
    }

    // Limit text to ~20,000 characters to fit context window smoothly
    const truncatedText = rawText.slice(0, 25000);

    const systemPrompt = `Bạn là một chuyên gia ngôn ngữ học AI cao cấp.
Nhiệm vụ của bạn là đọc và phân tích toàn bộ văn bản hoặc bảng dữ liệu được trích xuất từ file (PDF, Excel, Word).
Hãy tìm kiếm, nhận diện và trích xuất TOÀN BỘ các từ vựng tiếng Anh (English Vocabulary) hoặc thuật ngữ chuyên ngành (Technical/Academic Terms) có trong tài liệu.

Định dạng trả về: DUY NHẤT một mảng JSON thuần túy (Array of Objects), không được có markdown \`\`\`json hay bất kỳ chữ nào bên ngoài mảng:
[
  {
    "word": "từ hoặc thuật ngữ tiếng Anh gốc (bắt buộc)",
    "meaning": "nghĩa tiếng Việt chính xác và ngắn gọn (bắt buộc)",
    "ipa": "phiên âm quốc tế IPA chuẩn dạng /.../ (nếu không có thì tự suy luận chuẩn)",
    "example": "câu ví dụ tiếng Anh tự nhiên chứa từ đó (nếu trong tài liệu có sẵn thì lấy, nếu không thì tự đặt 1 câu)",
    "definition": "định nghĩa bằng tiếng Anh (nếu là thuật ngữ chuyên ngành hoặc thuật ngữ định nghĩa)",
    "is_grammar": false
  }
]`;

    const userPrompt = `Dưới đây là nội dung văn bản trích xuất từ tài liệu người dùng vừa tải lên:
----------------------------------------
${truncatedText}
----------------------------------------
${customInstruction ? `Yêu cầu thêm từ người dùng: ${customInstruction}\n` : ''}
Hãy trích xuất danh sách từ vựng/thuật ngữ đầy đủ nhất có thể và trả về đúng mảng JSON.`;

    const responseText = await this.generateContent(userPrompt, systemPrompt);
    const cleanJson = responseText.replace(/```json/gi, '').replace(/```/gi, '').trim();
    
    try {
      const parsed = JSON.parse(cleanJson);
      if (Array.isArray(parsed)) {
        return parsed.map((item, idx) => ({
          id: Date.now() + idx,
          word: String(item.word || '').trim(),
          meaning: String(item.meaning || '').trim(),
          ipa: String(item.ipa || '').trim(),
          example: String(item.example || '').trim(),
          definition: String(item.definition || '').trim(),
          is_grammar: Boolean(item.is_grammar)
        })).filter(item => item.word.length > 0);
      }
      throw new Error("Dữ liệu phản hồi từ AI không phải dạng danh sách mảng JSON!");
    } catch (parseErr) {
      console.error("Lỗi parse JSON từ Gemini:", cleanJson, parseErr);
      throw new Error("Không thể chuyển đổi dữ liệu AI thành danh sách từ vựng: " + parseErr.message);
    }
  }
};
