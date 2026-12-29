/**
 * Quang Son - Your English Tutor
 * Master Application Controller & UI Logic
 * (Authentication • Cookies Session • Strict Student Role • User Provisioning • 3 Quiz Formats • AI Tutor)
 */

import { CONFIG } from './config.js';
import { AuthService } from './services/authService.js';
import { SupabaseService } from './services/supabaseService.js';
import { GeminiService } from './services/geminiService.js';
import { DictionaryService } from './services/dictionaryService.js';
import { ExcelService } from './services/excelService.js';
import { audioService } from './services/audioService.js';

// Application State
export const state = {
  currentUser: null, // { id, username, full_name, role: 'host' | 'assistant_teacher' | 'student', class_id, email }
  currentRole: 'host', // 'host' | 'assistant_teacher' | 'student'
  currentTab: 'login', // 'login' | 'dashboard' | 'classes' | 'accounts' | 'vocabulary' | 'table_input' | 'flashcards' | 'quiz' | 'quiz_result' | 'reports' | 'tutor' | 'settings'
  navigationHistory: ['dashboard'],
  
  classes: [],
  lessons: [],
  vocabulary: [],
  profiles: [],
  usersList: [],
  testSessions: [],
  studySessions: [],
  
  // Active Class Scoping & Drilldown
  selectedClassId: 1,
  selectedClassDetailId: null, // If set, renders the class detail view
  classDetailTab: 'units', // 'units' | 'vocabulary' | 'accounts' | 'reports'
  classMemberRoleFilter: 'all', // 'all' | 'student' | 'assistant'
  selectedLessonId: null,
  searchQuery: '',
  filterGrammar: 'all',
  
  // Batch Vocabulary Input Table Rows
  batchTableRows: [
    { id: 1, word: "", meaning: "" },
    { id: 2, word: "", meaning: "" },
    { id: 3, word: "", meaning: "" },
    { id: 4, word: "", meaning: "" },
    { id: 5, word: "", meaning: "" }
  ],
  isSavingBatchTable: false,
  batchSaveProgressText: "",

  // Flashcard state with time tracking
  flashcardIndex: 0,
  flashcardFlipped: false,
  knownWords: new Set(),
  studyList: [],
  flashcardReviewIds: new Set(),
  flashcardStartTime: null,
  flashcardCardsViewed: 0,
  flashcardCardsMastered: 0,
  
  // Quiz state (3 Formats: type_en, type_vi, multiple_choice)
  currentQuiz: [],
  quizIndex: 0,
  quizTimer: 0,
  quizTimerInterval: null,
  isSubmittingQuiz: false,
  lastQuizResult: null,
  pendingTargetTab: null,
  quizLessonId: null,
  quizIsRandom: false,
  quizRequestedCount: null,
  quizSessionCode: "",
  isOfflineMode: false,
  offlineBannerDismissed: false,

  // Tutor Chat state
  isTutorTyping: false,
  chatMessages: [
    {
      sender: 'bot',
      text: 'Chào bạn! Mình là trợ lý học tập AI của Quang Sơn (Host). Bạn có thắc mắc gì về từ vựng, ngữ pháp hay bài tập tiếng Anh không? Hãy nhắn cho mình nhé!'
    }
  ],

  // SEEE Master Study Mode (HUST20261-SƠN Special Terminology Hub)
  seee: {
    mode: 'MENU', // 'MENU' | 'FLASHCARD' | 'QUIZ_UNIT' | 'QUIZ_CUSTOM' | 'QUIZ_ALL' | 'CUSTOM_SETUP' | 'END'
    currentUnitIdx: 0,
    deck: [],
    currentIndex: 0,
    isFlipped: false,
    isShuffle: false,
    score: 0,
    answers: [],
    isAnswerChecked: false,
    wrongTerms: [],
    customSelectedUnits: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    quizTitle: 'SEEE Quiz'
  }
};

const DEFAULT_TUTOR_MESSAGES = [
  {
    sender: 'bot',
    text: 'Chào bạn! Mình là trợ lý học tập AI của Quang Sơn (Host). Bạn có thắc mắc gì về từ vựng, ngữ pháp hay bài tập tiếng Anh không? Hãy nhắn cho mình nhé!'
  }
];

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeJsString(str) {
  return escapeHtml(
    String(str ?? "")
      .replace(/\\/g, "\\\\")
      .replace(/'/g, "\\'")
      .replace(/\r/g, "")
      .replace(/\n/g, " ")
  );
}

// Toast Notification Utility (safe against XSS)
export function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  const bgClass = type === 'success' ? 'bg-primary text-on-primary' : type === 'error' ? 'bg-error text-on-error' : 'bg-secondary-container text-on-secondary-container';
  const icon = type === 'success' ? 'check_circle' : type === 'error' ? 'error' : 'info';

  toast.className = `flex items-center gap-3 px-5 py-3 rounded-lg shadow-lg ${bgClass} font-label-md transition-all duration-300 transform translate-y-2 opacity-0 z-50`;
  const iconEl = document.createElement('span');
  iconEl.className = 'material-symbols-outlined text-xl shrink-0';
  iconEl.textContent = icon;
  const msgEl = document.createElement('span');
  msgEl.textContent = String(message ?? "");
  toast.appendChild(iconEl);
  toast.appendChild(msgEl);

  container.appendChild(toast);
  requestAnimationFrame(() => {
    toast.classList.remove('translate-y-2', 'opacity-0');
  });

  setTimeout(() => {
    toast.classList.add('opacity-0', 'translate-y-2');
    setTimeout(() => toast.remove(), 3500);
  }, 3500);
}

function cleanString(str) {
  return String(str || "")
    .toLowerCase()
    .trim()
    .replace(/[-_/]/g, " ")
    .replace(/[.,#!$%\^&\*;:{}=`~()?"']/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function gradeVietnameseAnswer(userRaw, expectedRaw) {
  const userText = cleanString(userRaw);
  const fullExpected = cleanString(expectedRaw);
  if (!userText || !fullExpected) return false;
  if (userText === fullExpected) return true;

  // Không chấp nhận chuỗi 1 ký tự trừ khi đáp án chuẩn cũng chỉ 1 ký tự
  if (userText.length < 2) return false;

  const rawWithoutParens = String(expectedRaw || "").replace(/\([^)]*\)/g, " ");
  const candidateSet = new Set();
  const addClause = (rawClause) => {
    const c = cleanString(rawClause);
    if (c.length >= 2) {
      candidateSet.add(c);
      const stripped = c.replace(/^(sự|tính|nỗi|việc|người|cái)\s+/i, "").trim();
      if (stripped.length >= 2) candidateSet.add(stripped);
    }
  };

  addClause(expectedRaw);
  addClause(rawWithoutParens);
  String(expectedRaw || "").split(/[,;/]/).forEach(addClause);
  rawWithoutParens.split(/[,;/]/).forEach(addClause);

  if (candidateSet.has(userText)) return true;

  const userWords = Array.from(new Set(userText.split(" ").filter(Boolean)));
  if (userWords.length === 0) return false;

  for (const clause of candidateSet) {
    const clauseWords = Array.from(new Set(clause.split(" ").filter(Boolean)));
    if (clauseWords.length === 0) continue;

    // Yêu cầu khớp từ nguyên vẹn (không khớp chuỗi con 1 ký tự)
    const matchedCount = clauseWords.filter(w => userWords.includes(w)).length;
    const recall = matchedCount / clauseWords.length;
    const precision = matchedCount / userWords.length;

    if (clauseWords.length === 1) {
      if (userText === clause) return true;
    } else if (recall >= 0.75 && precision >= 0.6 && userText.length >= Math.floor(clause.length * 0.6)) {
      return true;
    }
  }
  return false;
}

function formatMarkdown(text) {
  if (!text) return "";
  return escapeHtml(text)
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code class="px-1.5 py-0.5 rounded bg-surface-container font-mono text-xs text-primary">$1</code>')
    .replace(/\n\n/g, '<br/><br/>')
    .replace(/\n/g, '<br/>');
}

window.showToast = showToast;

// Global App Object
window.App = {
  state,
  AuthService,
  audioService,
  ExcelService,
  GeminiService,
  SupabaseService,
  showToast,

  /**
   * Khởi động ứng dụng & kiểm tra phiên đăng nhập từ Cookies
   */
  async init() {
    console.log("Khởi động hệ thống Quang Son - Your English Tutor...");
    
    // 1. Check existing cookie / localStorage session
    const activeUser = AuthService.getCurrentUser();
    if (activeUser) {
      state.currentUser = activeUser;
      state.currentRole = activeUser.role;
      state.selectedClassId = activeUser.class_id || 1;
      state.currentTab = 'dashboard';
      this.loadKnownWords(activeUser.id);
      await this.loadAllData();
      this.setupRealtimeSubscription();
    } else {
      state.currentUser = null;
      state.currentTab = 'login';
    }

    this.render();
    this.bindGlobalEvents();
  },

  setupRealtimeSubscription() {
    SupabaseService.subscribeToRealtimeData(async (event, payload) => {
      if (!state.currentUser) return;
      let shouldRender = false;
      if (event === 'study_sessions_local') {
        state.studySessions = payload;
        shouldRender = true;
      } else if (event === 'test_sessions_local') {
        state.testSessions = payload;
        shouldRender = true;
      } else if (event === 'study_sessions' || event === 'test_sessions') {
        if (event === 'study_sessions') {
          state.studySessions = await SupabaseService.getStudySessions();
        } else {
          state.testSessions = await SupabaseService.getTestSessions();
        }
        shouldRender = true;
      }
      
      if (shouldRender && ['dashboard', 'classes', 'reports'].includes(state.currentTab)) {
        this.render();
      }
    });
  },

  getKnownWordsStorageKey(userId = state.currentUser?.id) {
    return `QUANG_SON_KNOWN_WORDS_V1_${userId || 'guest'}`;
  },

  loadKnownWords(userId = state.currentUser?.id) {
    try {
      const raw = localStorage.getItem(this.getKnownWordsStorageKey(userId));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          state.knownWords = new Set(parsed.map(Number).filter(n => !isNaN(n)));
          return;
        }
      }
    } catch (e) {}
    state.knownWords = new Set();
  },

  saveKnownWords() {
    if (!state.currentUser) return;
    try {
      localStorage.setItem(
        this.getKnownWordsStorageKey(state.currentUser.id),
        JSON.stringify(Array.from(state.knownWords))
      );
    } catch (e) {}
  },

  getEffectiveClassId() {
    const user = state.currentUser;
    const managed = this.getManagedClasses(user);
    const currentId = Number(state.selectedClassId);
    if (currentId && managed.some(c => Number(c.id) === currentId)) {
      return currentId;
    }
    if (managed.length > 0) return Number(managed[0].id);
    return Number(user?.class_id || state.classes[0]?.id || 1);
  },

  handleSearchInput(stateField, value, inputEl) {
    const selStart = inputEl?.selectionStart ?? value.length;
    const selEnd = inputEl?.selectionEnd ?? value.length;
    const inputId = inputEl?.id;
    state[stateField] = value;
    this.render();
    if (inputId) {
      const restored = document.getElementById(inputId);
      if (restored) {
        restored.focus();
        try { restored.setSelectionRange(selStart, selEnd); } catch (e) {}
      }
    }
  },

  exportClassVocabulary(classId = null) {
    const targetClassId = Number(classId || this.getEffectiveClassId());
    const vocab = state.vocabulary.filter(v => Number(v.class_id) === targetClassId);
    if (vocab.length === 0) {
      showToast("Lớp học này chưa có từ vựng nào để xuất Excel!", "warning");
      return;
    }
    const cls = state.classes.find(c => Number(c.id) === targetClassId);
    const safeName = (cls?.class_code || `Lop_${targetClassId}`).replace(/[^a-zA-Z0-9_-]/g, '_');
    ExcelService.exportVocabulary(vocab, `Quang_Son_Tu_Vung_${safeName}.xlsx`);
    showToast(`Đã xuất ${vocab.length} từ vựng ra file Excel!`, "success");
  },

  exportFilteredVocabulary() {
    const targetClassId = this.getEffectiveClassId();
    const filtered = state.vocabulary.filter(v => {
      const matchClass = Number(v.class_id) === targetClassId;
      const matchLesson = !state.selectedLessonId || Number(v.lesson_id) === Number(state.selectedLessonId);
      const matchGrammar = state.filterGrammar === 'all'
        ? true
        : state.filterGrammar === 'grammar'
          ? Boolean(v.is_grammar)
          : !Boolean(v.is_grammar);
      const q = (state.searchQuery || '').toLowerCase().trim();
      const matchSearch = !q ||
        (v.word || '').toLowerCase().includes(q) ||
        (v.meaning || '').toLowerCase().includes(q);
      return matchClass && matchLesson && matchGrammar && matchSearch;
    });
    if (filtered.length === 0) {
      showToast("Không có từ vựng nào khớp bộ lọc để xuất Excel!", "warning");
      return;
    }
    ExcelService.exportVocabulary(filtered);
    showToast(`Đã xuất ${filtered.length} từ vựng ra file Excel!`, "success");
  },

  exportClassTestResults(classId = null) {
    if (state.currentUser?.role === 'student') {
      showToast("Học sinh chỉ được phép xuất báo cáo học tập của chính mình!", "error");
      return;
    }
    const targetClassId = Number(classId || this.getEffectiveClassId());
    const sessions = (state.testSessions || []).filter(s => Number(s.class_id) === targetClassId);
    if (sessions.length === 0) {
      showToast("Lớp học này chưa có bài kiểm tra nào để xuất báo cáo!", "warning");
      return;
    }
    const cls = state.classes.find(c => Number(c.id) === targetClassId);
    const safeName = (cls?.class_code || `Lop_${targetClassId}`).replace(/[^a-zA-Z0-9_-]/g, '_');
    ExcelService.exportTestResults(sessions, `Quang_Son_Bao_Cao_${safeName}.xlsx`);
    showToast(`Đã xuất ${sessions.length} phiên kiểm tra ra file Excel!`, "success");
  },

  /**
   * Lấy danh sách các lớp học mà người dùng có quyền quản lý/truy cập
   */
  getManagedClasses(user = state.currentUser) {
    if (!user) return state.classes;
    if ((user.role === 'host' || user.role === 'teacher')) return state.classes;
    
    // Đối với học sinh: Hiển thị các lớp học sinh được phân công VÀ các lớp con của lớp đó để học sinh vào học
    if (user.role === 'student') {
      const enrolledIds = Array.isArray(user.enrolled_classes) && user.enrolled_classes.length > 0
        ? user.enrolled_classes.map(Number)
        : (user.class_id ? [Number(user.class_id)] : []);
      return state.classes.filter(c => {
        const cId = Number(c.id);
        const pId = Number(c.parent_id);
        if (enrolledIds.includes(cId)) return true;
        if (pId && enrolledIds.includes(pId)) return true;
        // Nếu học sinh thuộc lớp HUST20261 (11), tự động được phép truy cập vào các lớp con HUST
        if (enrolledIds.includes(11) && (c.category === 'HUST_CHILD' || pId === 11 || (c.name && c.name.toUpperCase().startsWith('HUST-')))) {
          return true;
        }
        return false;
      });
    }

    // Trợ giảng / Giáo viên phụ:
    const userAssigned = Number(user.class_id);
    const enrolledIds = Array.isArray(user.enrolled_classes) && user.enrolled_classes.length > 0
      ? user.enrolled_classes.map(Number)
      : (user.class_id ? [Number(user.class_id)] : []);
    const managedList = Array.isArray(user.managed_classes) ? user.managed_classes.map(Number) : [];
    const allAllowedIds = new Set([userAssigned, ...enrolledIds, ...managedList]);

    return state.classes.filter(c => {
      const cId = Number(c.id);
      const pId = Number(c.parent_id);
      if (allAllowedIds.has(cId)) return true;
      if (pId && allAllowedIds.has(pId)) return true;
      if (allAllowedIds.has(11) && (c.category === 'HUST_CHILD' || pId === 11 || (c.name && c.name.toUpperCase().startsWith('HUST-')))) {
        return true;
      }
      return c.creator_id === user.id || c.created_by === user.id;
    });
  },

  /**
   * Nạp toàn bộ dữ liệu từ Supabase & AuthService
   */
  async loadAllData() {
    try {
      const [classes, lessons, vocabulary, testSessions, users, studySessions] = await Promise.all([
        SupabaseService.getClasses(),
        SupabaseService.getLessons(),
        SupabaseService.getVocabulary(),
        SupabaseService.getTestSessions(),
        AuthService.syncUsersFromSupabase(),
        SupabaseService.getStudySessions()
      ]);

      state.classes = classes || [];
      state.lessons = lessons || [];
      state.vocabulary = vocabulary || [];
      state.testSessions = testSessions || [];
      state.usersList = users || AuthService.getAllUsers();
      state.studySessions = studySessions || [];
      state.isOfflineMode = Boolean(SupabaseService.isCloudOffline);

      // Luôn đồng bộ lại thông tin mới nhất của currentUser từ usersList
      if (state.currentUser) {
        const freshUser = state.usersList.find(u => u.id === state.currentUser.id || u.username === state.currentUser.username);
        if (freshUser) {
          state.currentUser = { ...state.currentUser, ...freshUser };
        }
      }

      // Đảm bảo selectedClassId nằm trong phạm vi lớp được phép truy cập
      if (state.currentUser && state.currentUser.role === 'student') {
        const myClasses = this.getManagedClasses(state.currentUser);
        if (!state.selectedClassId || !myClasses.some(c => Number(c.id) === Number(state.selectedClassId))) {
          state.selectedClassId = myClasses[0]?.id || Number(state.currentUser.class_id) || 1;
          state.selectedClassDetailId = state.selectedClassId;
        }
      } else if (state.currentUser && state.currentUser.role === 'assistant_teacher') {
        const myClasses = this.getManagedClasses(state.currentUser);
        if (!state.selectedClassId || !myClasses.some(c => Number(c.id) === Number(state.selectedClassId))) {
          state.selectedClassId = myClasses[0]?.id || Number(state.currentUser.class_id) || 1;
        }
      } else if (!state.selectedClassId && state.classes.length > 0) {
        state.selectedClassId = state.classes[0].id;
      }

      // Giữ lại selectedLessonId nếu bài học vẫn tồn tại thuộc lớp đang chọn
      if (state.selectedLessonId) {
        const stillValid = state.lessons.some(
          l => Number(l.id) === Number(state.selectedLessonId) && Number(l.class_id) === Number(state.selectedClassId)
        );
        if (!stillValid) state.selectedLessonId = null;
      }

      this.updateStudyList();
    } catch (err) {
      console.error("Lỗi khi tải dữ liệu:", err);
      state.isOfflineMode = true;
      showToast("Đang dùng dữ liệu cục bộ.", "info");
    }
  },

  /**
   * Cập nhật danh sách từ vựng ôn tập (Hỗ trợ cách ly theo Lớp và Chuyên đề bài học)
   */
  updateStudyList() {
    const targetClassId = this.getEffectiveClassId();
    const classVocab = state.vocabulary.filter(v => Number(v.class_id) === targetClassId);
    if (state.selectedLessonId) {
      state.studyList = classVocab.filter(v => Number(v.lesson_id) === Number(state.selectedLessonId));
    } else {
      state.studyList = [...classVocab];
    }
    state.flashcardReviewIds = new Set();
  },

  // =========================================================================
  // AUTHENTICATION & SESSION HANDLING (COOKIES)
  // =========================================================================

  async handleLogin(e) {
    if (e) e.preventDefault();
    const usernameInput = document.getElementById('login-username')?.value.trim();
    const passwordInput = document.getElementById('login-password')?.value.trim();
    const rememberMe = document.getElementById('login-remember')?.checked ?? true;

    if (!usernameInput || !passwordInput) {
      showToast("Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu!", "error");
      return;
    }

    try {
      const user = await AuthService.login(usernameInput, passwordInput, rememberMe);
      state.currentUser = user;
      state.currentRole = user.role;
      state.selectedClassId = user.class_id || 1;
      state.selectedClassDetailId = null;
      state.selectedLessonId = null;
      state.selectedReportStudentId = null;
      state.searchQuery = '';
      state.studentSearchQuery = '';
      state.chatMessages = DEFAULT_TUTOR_MESSAGES.map(m => ({ ...m }));
      state.navigationHistory = ['dashboard'];
      state.currentTab = 'dashboard';
      this.loadKnownWords(user.id);

      showToast(`Đăng nhập thành công! Chào mừng ${user.full_name} 🎉`, "success");
      await this.loadAllData();
      this.setupRealtimeSubscription();
      this.render();
    } catch (err) {
      showToast(err.message, "error");
    }
  },

  fillQuickLogin(username, password) {
    const uInput = document.getElementById('login-username');
    const pInput = document.getElementById('login-password');
    if (uInput) uInput.value = username;
    if (pInput) pInput.value = password;
  },

  togglePasswordVisibility(inputId, iconId) {
    const input = document.getElementById(inputId);
    const icon = document.getElementById(iconId);
    if (!input) return;
    if (input.type === 'password') {
      input.type = 'text';
      if (icon) icon.textContent = 'visibility';
    } else {
      input.type = 'password';
      if (icon) icon.textContent = 'visibility_off';
    }
  },

  handleLogout() {
    if (!confirm("Bạn có chắc chắn muốn đăng xuất khỏi hệ thống?")) return;
    if (state.quizTimerInterval) {
      clearInterval(state.quizTimerInterval);
      state.quizTimerInterval = null;
    }
    AuthService.logout();
    state.currentUser = null;
    state.currentRole = 'student';
    state.currentTab = 'login';
    state.navigationHistory = ['dashboard'];
    state.selectedClassDetailId = null;
    state.selectedLessonId = null;
    state.selectedReportStudentId = null;
    state.searchQuery = '';
    state.studentSearchQuery = '';
    state.currentQuiz = [];
    state.lastQuizResult = null;
    state.isSubmittingQuiz = false;
    state.pendingTargetTab = null;
    state.flashcardStartTime = null;
    state.flashcardCardsViewed = 0;
    state.flashcardCardsMastered = 0;
    state.knownWords = new Set();
    state.flashcardReviewIds = new Set();
    state.chatMessages = DEFAULT_TUTOR_MESSAGES.map(m => ({ ...m }));
    showToast("Đã đăng xuất thành công!", "info");
    this.render();
  },

  // =========================================================================
  // HỌC SINH / GIÁO VIÊN TỰ ĐỔI MẬT KHẨU CỦA BẢN THÂN
  // =========================================================================

  openChangeMyPasswordModal() {
    const modal = document.getElementById('change-my-password-modal');
    if (modal) {
      const curInput = document.getElementById('input-my-current-password');
      const newInput = document.getElementById('input-my-new-password');
      const confirmInput = document.getElementById('input-my-confirm-password');
      if (curInput) curInput.value = "";
      if (newInput) newInput.value = "";
      if (confirmInput) confirmInput.value = "";
      modal.classList.remove('hidden');
    }
  },

  async handleChangeMyPassword(e) {
    if (e) e.preventDefault();
    const curPass = document.getElementById('input-my-current-password')?.value;
    const newPass = document.getElementById('input-my-new-password')?.value;
    const confirmPass = document.getElementById('input-my-confirm-password')?.value;

    if (!curPass || !newPass || !confirmPass) {
      showToast("Vui lòng nhập đầy đủ các trường mật khẩu!", "error");
      return;
    }

    if (newPass !== confirmPass) {
      showToast("Mật khẩu mới và xác nhận mật khẩu không khớp!", "error");
      return;
    }

    if (newPass.length < 4) {
      showToast("Mật khẩu mới phải có ít nhất 4 ký tự!", "error");
      return;
    }

    try {
      await AuthService.changeMyPassword(state.currentUser.id, curPass, newPass);
      showToast("Đổi mật khẩu thành công! Hãy ghi nhớ mật khẩu mới nhé.", "success");
      this.closeModal('change-my-password-modal');
    } catch (err) {
      showToast(err.message, "error");
    }
  },

  // =========================================================================
  // USER PROVISIONING & ACCOUNT MANAGEMENT (HOST / TEACHER)
  // =========================================================================

  openCreateUserModal(prefilledClassId = null) {
    const modal = document.getElementById('create-user-modal');
    if (!modal) return;

    const isAssistant = state.currentUser?.role === 'assistant_teacher';
    const targetClassId = Number(prefilledClassId || state.selectedClassDetailId || state.selectedClassId || state.currentUser?.class_id || 1);

    const classSelect = document.getElementById('modal-user-class');
    if (classSelect) {
      if (isAssistant) {
        const managedClasses = this.getManagedClasses(state.currentUser);
        classSelect.innerHTML = managedClasses.map(c => 
          `<option value="${c.id}" ${Number(c.id) === targetClassId ? 'selected' : ''}>${c.name}</option>`
        ).join('');
        classSelect.disabled = false;
      } else {
        classSelect.disabled = false;
        classSelect.innerHTML = state.classes.map(c => 
          `<option value="${c.id}" ${Number(c.id) === targetClassId ? 'selected' : ''}>${c.name}</option>`
        ).join('');
      }
    }

    const roleSelect = document.getElementById('input-user-role');
    if (roleSelect) {
      if (isAssistant) {
        roleSelect.innerHTML = `<option value="student" selected>🎓 Học sinh</option>`;
        roleSelect.disabled = true;
      } else {
        roleSelect.disabled = false;
        roleSelect.innerHTML = `
          <option value="student" selected>🎓 Học sinh</option>
          <option value="assistant_teacher">👩‍🏫 Giáo viên phụ (Trợ giảng)</option>
          <option value="teacher">👨‍🏫 Giáo viên chính (Teacher)</option>
        `;
      }
    }

    // Reset inputs
    const fullNameInput = document.getElementById('input-user-fullname');
    if (fullNameInput) fullNameInput.value = '';
    const usernameInput = document.getElementById('input-user-username');
    if (usernameInput) usernameInput.value = '';
    const passwordInput = document.getElementById('input-user-password');
    if (passwordInput) passwordInput.value = '123456';

    modal.classList.remove('hidden');
  },

  async handleCreateUser(e) {
    if (e) e.preventDefault();
    const isAssistant = state.currentUser?.role === 'assistant_teacher';

    const fullName = document.getElementById('input-user-fullname')?.value.trim();
    const username = document.getElementById('input-user-username')?.value.trim();
    const password = document.getElementById('input-user-password')?.value.trim();
    const role = isAssistant ? 'student' : (document.getElementById('input-user-role')?.value || 'student');
    const classId = Number(document.getElementById('modal-user-class')?.value || state.selectedClassDetailId || state.currentUser?.class_id || 1);

    if (!fullName || !username || !password) {
      showToast("Vui lòng điền đầy đủ các thông tin bắt buộc!", "error");
      return;
    }

    try {
      const created = await AuthService.createUser({
        full_name: fullName,
        username: username,
        password: password,
        role: role,
        class_id: classId
      });

      showToast(`Đã cấp tài khoản thành công cho "${created.full_name}" [${created.username}]!`, "success");
      this.closeModal('create-user-modal');
      await this.loadAllData();
      this.render();
    } catch (err) {
      showToast("Lỗi khi cấp tài khoản: " + err.message, "error");
    }
  },

  async handleDeleteUser(userId, name) {
    if (state.currentUser && (String(state.currentUser.id) === String(userId) || state.currentUser.username === String(userId))) {
      showToast("Không thể tự xóa tài khoản đang đăng nhập!", "error");
      return;
    }
    if (!confirm(`Bạn có chắc muốn xóa vĩnh viễn tài khoản "${name}"?`)) return;
    try {
      await AuthService.deleteUser(userId);
      state.usersList = (state.usersList || []).filter(u => u.id !== userId && u.username !== userId);
      showToast(`Đã xóa vĩnh viễn tài khoản "${name}" thành công!`, "success");
      await this.loadAllData();
      this.render();
    } catch (e) {
      showToast(e.message, "error");
    }
  },

  async handleChangePassword(userId, name) {
    const newPass = prompt(`Nhập mật khẩu mới cho tài khoản "${name}":`);
    if (!newPass) return;
    try {
      await AuthService.changePassword(userId, newPass);
      showToast(`Đã đổi mật khẩu cho "${name}" thành công!`, "success");
      await this.loadAllData();
      this.render();
    } catch (e) {
      showToast(e.message, "error");
    }
  },

  async changeUserRole(userId, newRole) {
    if (state.currentUser?.role !== 'host') {
      showToast("Chỉ có Quản trị viên (Host) mới có quyền thay đổi vai trò thành viên!", "error");
      return;
    }

    const user = (state.usersList || []).find(u => String(u.id) === String(userId) || u.username === String(userId));
    if (!user) {
      showToast("Không tìm thấy tài khoản người dùng!", "error");
      return;
    }

    if (user.role === 'host' && newRole !== 'host') {
      showToast("Không thể thay đổi vai trò của Quản trị viên (Host) cấp cao nhất!", "warning");
      this.render();
      return;
    }

    const roleLabels = {
      student: '🎓 Học sinh',
      assistant_teacher: '👩‍🏫 Giáo viên phụ (Trợ giảng)',
      teacher: '👨‍🏫 Giáo viên chính',
      host: '👑 Host (Quản trị viên)'
    };

    if (!confirm(`Bạn có chắc chắn muốn chuyển vai trò của "${user.full_name}" thành "${roleLabels[newRole] || newRole}"?`)) {
      this.render();
      return;
    }

    try {
      await AuthService.updateUserRole(userId, newRole);
      user.role = newRole;
      if (state.currentUser && (state.currentUser.id === userId || state.currentUser.username === userId)) {
        state.currentUser.role = newRole;
      }
      showToast(`Đã chuyển vai trò của "${user.full_name}" thành "${roleLabels[newRole] || newRole}" thành công!`, "success");
      await this.loadAllData();
      this.render();
    } catch (e) {
      showToast("Lỗi khi cập nhật vai trò: " + e.message, "error");
      this.render();
    }
  },

  setClassMemberRoleFilter(filter) {
    state.classMemberRoleFilter = filter;
    this.render();
  },

  // =========================================================================
  // MULTI-CLASS ASSIGNMENT (HOST / TEACHER)
  // =========================================================================

  openAssignClassesModal(userId) {
    const modal = document.getElementById('assign-classes-modal');
    if (!modal) return;

    const user = (state.usersList || []).find(u => String(u.id) === String(userId) || u.username === String(userId)) ||
                 AuthService.getAllUsers().find(u => String(u.id) === String(userId) || u.username === String(userId));
    if (!user) {
      showToast("Không tìm thấy thông tin học sinh!", "error");
      return;
    }

    const targetInput = document.getElementById('assign-target-user-id');
    if (targetInput) targetInput.value = user.id;

    const subtitle = document.getElementById('assign-classes-subtitle');
    if (subtitle) {
      subtitle.textContent = `Học sinh: ${user.full_name} (@${user.username})`;
    }

    let enrolledIds = [];
    if (Array.isArray(user.enrolled_classes) && user.enrolled_classes.length > 0) {
      enrolledIds = user.enrolled_classes.map(Number);
    } else if (user.class_id) {
      enrolledIds = [Number(user.class_id)];
    }

    const listContainer = document.getElementById('assign-classes-list');
    if (listContainer) {
      const assignableClasses = this.getManagedClasses(state.currentUser);
      listContainer.innerHTML = assignableClasses.map(c => {
        const isChecked = enrolledIds.includes(Number(c.id));
        const isChild = Boolean(c.parent_id || c.category === 'HUST_CHILD');
        return `
          <label class="flex items-center gap-3 p-2.5 rounded-xl hover:bg-surface-container cursor-pointer border border-outline-variant/30 transition-colors">
            <input 
              type="checkbox" 
              value="${c.id}" 
              ${isChecked ? 'checked' : ''} 
              class="assign-class-checkbox w-4 h-4 rounded text-primary border-outline-variant focus:ring-primary"
            />
            <div class="flex-1">
              <div class="flex items-center gap-2">
                <span class="font-bold text-xs text-on-surface">${escapeHtml(c.name)}</span>
                ${isChild ? '<span class="px-1.5 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-bold">Lớp con HUST</span>' : ''}
              </div>
              <span class="text-[11px] text-outline font-mono">Mã lớp: ${escapeHtml(c.class_code)}</span>
            </div>
          </label>
        `;
      }).join('');
    }

    modal.classList.remove('hidden');
  },

  async handleSaveStudentClassAssignment() {
    const userId = document.getElementById('assign-target-user-id')?.value;
    if (!userId) {
      showToast("Không xác định được học sinh!", "error");
      return;
    }

    const checkedBoxes = document.querySelectorAll('.assign-class-checkbox:checked');
    const classIds = Array.from(checkedBoxes).map(cb => Number(cb.value));

    if (classIds.length === 0) {
      showToast("Vui lòng chọn ít nhất 1 lớp học cho học sinh!", "warning");
      return;
    }

    try {
      await AuthService.assignStudentClasses(userId, classIds);
      showToast("Đã phân lớp thành công và lưu trực tiếp vào Database chung!", "success");
      this.closeModal('assign-classes-modal');
      await this.loadAllData();
      this.render();
    } catch (err) {
      showToast("Lỗi khi lưu phân lớp: " + err.message, "error");
    }
  },

  // =========================================================================
  // AI VOCABULARY IMPORT (PDF / EXCEL WITH GEMINI)
  // =========================================================================

  openImportVocabAIModal(prefilledClassId = null, prefilledLessonId = null) {
    const modal = document.getElementById('import-vocab-ai-modal');
    if (!modal) return;

    const allowedClasses = this.getManagedClasses(state.currentUser);
    let targetClassId = Number(prefilledClassId || state.selectedClassDetailId || this.getEffectiveClassId());
    if (!allowedClasses.some(c => Number(c.id) === targetClassId) && allowedClasses.length > 0) {
      targetClassId = Number(allowedClasses[0].id);
    }
    const classLessons = state.lessons.filter(l => Number(l.class_id) === targetClassId);

    // Ưu tiên chọn: prefilledLessonId -> state.selectedLessonId đang chọn -> Bài học mới nhất của lớp
    let effectiveLessonId = prefilledLessonId ? Number(prefilledLessonId) : null;
    if (!effectiveLessonId && state.selectedLessonId && classLessons.some(l => Number(l.id) === Number(state.selectedLessonId))) {
      effectiveLessonId = Number(state.selectedLessonId);
    }
    if (!effectiveLessonId && classLessons.length > 0) {
      effectiveLessonId = classLessons[classLessons.length - 1].id;
    }

    const classSelect = document.getElementById('import-ai-target-class');
    if (classSelect) {
      classSelect.innerHTML = allowedClasses.map(c => 
        `<option value="${c.id}" ${Number(c.id) === targetClassId ? 'selected' : ''}>${escapeHtml(c.name)} (Mã: ${escapeHtml(c.class_code)})</option>`
      ).join('');
    }

    this.handleImportClassChange(targetClassId, effectiveLessonId);

    // Reset file and state
    state.pendingImportRawText = "";
    state.pendingImportFile = null;
    state.pendingImportExtractedTerms = [];

    const filePill = document.getElementById('import-ai-file-pill');
    if (filePill) filePill.classList.add('hidden');
    const dropLabel = document.getElementById('import-ai-drop-label');
    if (dropLabel) dropLabel.textContent = "Bấm để chọn file hoặc kéo thả file vào đây";
    const fileInput = document.getElementById('import-ai-file-input');
    if (fileInput) fileInput.value = "";
    const noteInput = document.getElementById('import-ai-custom-note');
    if (noteInput) noteInput.value = "";
    const loading = document.getElementById('import-ai-loading');
    if (loading) loading.classList.add('hidden');
    const previewContainer = document.getElementById('import-ai-preview-container');
    if (previewContainer) previewContainer.classList.add('hidden');
    const saveBtn = document.getElementById('btn-save-ai-vocab-to-db');
    if (saveBtn) saveBtn.disabled = true;

    // Attach drag & drop handler if not already attached
    const dropzone = document.getElementById('import-ai-dropzone');
    if (dropzone && !dropzone._dndBound) {
      dropzone._dndBound = true;
      ['dragenter', 'dragover'].forEach(eventName => {
        dropzone.addEventListener(eventName, (e) => {
          e.preventDefault();
          e.stopPropagation();
          dropzone.classList.add('border-primary', 'bg-primary/20');
        }, false);
      });
      ['dragleave', 'drop'].forEach(eventName => {
        dropzone.addEventListener(eventName, (e) => {
          e.preventDefault();
          e.stopPropagation();
          dropzone.classList.remove('border-primary', 'bg-primary/20');
        }, false);
      });
      dropzone.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        const files = dt?.files;
        if (files && files.length > 0) {
          this.handleImportFileSelected({ target: { files: files } });
        }
      }, false);
    }

    modal.classList.remove('hidden');
  },

  handleImportClassChange(classId, prefilledLessonId = null) {
    const lessonSelect = document.getElementById('import-ai-target-lesson');
    if (!lessonSelect) return;

    const targetClassId = Number(classId);
    const classLessons = state.lessons.filter(l => Number(l.class_id) === targetClassId);
    let targetLessonId = prefilledLessonId ? Number(prefilledLessonId) : null;
    if (!targetLessonId && state.selectedLessonId && classLessons.some(l => Number(l.id) === Number(state.selectedLessonId))) {
      targetLessonId = Number(state.selectedLessonId);
    }
    if (!targetLessonId && classLessons.length > 0) {
      targetLessonId = classLessons[classLessons.length - 1].id;
    }

    if (classLessons.length > 0) {
      lessonSelect.innerHTML = `
        ${classLessons.map(l => 
          `<option value="${l.id}" ${Number(l.id) === Number(targetLessonId) ? 'selected' : ''}>${l.title}</option>`
        ).join('')}
        <option value="">-- Tự động tạo Unit mới --</option>
      `;
    } else {
      lessonSelect.innerHTML = `
        <option value="">-- Tự động tạo Unit mới --</option>
      `;
    }
  },

  async handleImportFileSelected(event) {
    const file = event?.target?.files?.[0];
    if (!file) return;

    state.pendingImportFile = file;

    const fileNameEl = document.getElementById('import-ai-file-name');
    const fileSizeEl = document.getElementById('import-ai-file-size');
    const filePill = document.getElementById('import-ai-file-pill');
    const dropLabel = document.getElementById('import-ai-drop-label');

    if (fileNameEl) fileNameEl.textContent = file.name;
    if (fileSizeEl) fileSizeEl.textContent = `(${Math.round(file.size / 1024)} KB)`;
    if (filePill) filePill.classList.remove('hidden');
    if (dropLabel) dropLabel.textContent = `Đã chọn: ${file.name}`;

    showToast(`Đang đọc nội dung file "${file.name}"...`, "info");

    try {
      const isPdf = file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
      const arrayBuffer = await file.arrayBuffer();

      let extractedText = "";

      if (isPdf) {
        if (typeof pdfjsLib === 'undefined') {
          throw new Error("Thư viện PDF.js chưa sẵn sàng!");
        }
        const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
        const pdfDoc = await loadingTask.promise;
        const totalPages = pdfDoc.numPages;
        const textParts = [];

        for (let i = 1; i <= totalPages; i++) {
          const page = await pdfDoc.getPage(i);
          const content = await page.getTextContent();
          const pageStr = content.items.map(it => it.str).join(" ");
          textParts.push(`--- Trang ${i} ---\n${pageStr}`);
        }
        extractedText = textParts.join("\n\n");
      } else {
        // Excel (.xlsx, .xls, .csv)
        if (typeof XLSX === 'undefined') {
          throw new Error("Thư viện XLSX chưa sẵn sàng!");
        }
        const workbook = XLSX.read(arrayBuffer, { type: 'array' });
        const textParts = [];

        workbook.SheetNames.forEach(sheetName => {
          const sheet = workbook.Sheets[sheetName];
          const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 });
          if (rows && rows.length > 0) {
            textParts.push(`--- Sheet: ${sheetName} ---`);
            rows.forEach(r => {
              if (r && r.length > 0) {
                textParts.push(r.filter(cell => cell !== undefined && cell !== null).join(" | "));
              }
            });
          }
        });
        extractedText = textParts.join("\n");
      }

      if (!extractedText.trim()) {
        throw new Error("Không thể đọc được nội dung văn bản từ file này. Vui lòng kiểm tra lại file!");
      }

      state.pendingImportRawText = extractedText;
      showToast(`Đã nhận diện file (${extractedText.length} ký tự). Sẵn sàng trích xuất bằng Gemini AI!`, "success");
    } catch (err) {
      console.error("Lỗi đọc file tài liệu:", err);
      showToast("Lỗi đọc file: " + err.message, "error");
      this.clearImportFile();
    }
  },

  clearImportFile(event) {
    if (event) event.stopPropagation();
    state.pendingImportFile = null;
    state.pendingImportRawText = "";
    state.pendingImportExtractedTerms = [];

    const filePill = document.getElementById('import-ai-file-pill');
    if (filePill) filePill.classList.add('hidden');
    const fileInput = document.getElementById('import-ai-file-input');
    if (fileInput) fileInput.value = "";
    const dropLabel = document.getElementById('import-ai-drop-label');
    if (dropLabel) dropLabel.textContent = "Bấm để chọn file hoặc kéo thả file vào đây";
    const previewContainer = document.getElementById('import-ai-preview-container');
    if (previewContainer) previewContainer.classList.add('hidden');
    const saveBtn = document.getElementById('btn-save-ai-vocab-to-db');
    if (saveBtn) saveBtn.disabled = true;
  },

  async handleStartAIExtraction() {
    if (!state.pendingImportRawText || !state.pendingImportRawText.trim()) {
      showToast("Vui lòng chọn hoặc tải lên file PDF/Excel trước!", "warning");
      return;
    }

    const note = document.getElementById('import-ai-custom-note')?.value.trim() || "";
    const loading = document.getElementById('import-ai-loading');
    const triggerBtn = document.getElementById('btn-trigger-ai-extract');
    const previewContainer = document.getElementById('import-ai-preview-container');
    const saveBtn = document.getElementById('btn-save-ai-vocab-to-db');

    if (loading) loading.classList.remove('hidden');
    if (triggerBtn) triggerBtn.disabled = true;
    if (previewContainer) previewContainer.classList.add('hidden');
    if (saveBtn) saveBtn.disabled = true;

    try {
      const targetClassId = Number(document.getElementById('import-ai-target-class')?.value || this.getEffectiveClassId());
      const isHUST = this.isHUSTClass(targetClassId);
      const terms = await GeminiService.extractVocabularyFromText(state.pendingImportRawText, note);
      if (!terms || terms.length === 0) {
        showToast("AI không phát hiện được từ vựng hoặc thuật ngữ nào trong nội dung này!", "warning");
        return;
      }

      // Chuẩn hóa IPA chuẩn Anh-Anh (UK) trực tiếp từ Free Dictionary API cho lớp thường và bỏ ví dụ
      if (!isHUST) {
        const loadingText = document.getElementById('import-ai-loading-text');
        if (loadingText) loadingText.textContent = `Đang chuẩn hóa phiên âm IPA (UK) từ từ điển cho ${terms.length} từ...`;
        const ukIpas = await DictionaryService.lookupUkIpaBatch(terms.map(t => t.word));
        terms.forEach((t, idx) => {
          if (ukIpas[idx]) t.ipa = ukIpas[idx];
          t.example = "";
        });
      }

      state.pendingImportExtractedTerms = terms;

      const tbody = document.getElementById('import-ai-preview-tbody');
      const countEl = document.getElementById('import-ai-count');
      if (countEl) countEl.textContent = terms.length;

      if (tbody) {
        tbody.innerHTML = terms.map((t, idx) => `
          <tr class="hover:bg-surface-container-low transition-colors">
            <td class="p-2.5 text-center">
              <input type="checkbox" data-idx="${idx}" checked class="import-ai-item-checkbox w-4 h-4 rounded text-primary" />
            </td>
            <td class="p-2.5 font-bold text-primary">${escapeHtml(t.word)}</td>
            <td class="p-2.5 font-mono text-outline text-xs">${escapeHtml(t.ipa || '')}</td>
            <td class="p-2.5 font-medium text-on-surface">${escapeHtml(t.meaning)}</td>
            <td class="p-2.5 text-xs text-on-surface-variant max-w-xs truncate" title="${escapeHtml(isHUST ? (t.definition || t.example || '') : '')}">
              ${escapeHtml(isHUST ? (t.definition || t.example || '') : '')}
            </td>
          </tr>
        `).join('');
      }

      if (previewContainer) previewContainer.classList.remove('hidden');
      if (saveBtn) saveBtn.disabled = false;
      showToast(`⚡ Đã trích xuất ${terms.length} từ vựng kèm IPA chuẩn UK!`, "success");
    } catch (err) {
      console.error("Lỗi khi trích xuất từ vựng AI:", err);
      showToast("Lỗi trích xuất AI: " + err.message, "error");
    } finally {
      if (loading) loading.classList.add('hidden');
      if (triggerBtn) triggerBtn.disabled = false;
    }
  },

  // Trích xuất trực tiếp file Excel không qua Gemini AI trong Modal
  async handleDirectExcelExtractModal() {
    const file = state.pendingImportFile;
    if (!file) {
      showToast("Vui lòng tải lên hoặc chọn file Excel trước!", "warning");
      return;
    }

    const fileName = (file.name || "").toLowerCase();
    if (!fileName.endsWith('.xlsx') && !fileName.endsWith('.xls') && !fileName.endsWith('.csv')) {
      showToast("Tính năng trích xuất trực tiếp chỉ áp dụng cho file Excel (.xlsx, .xls, .csv)!", "warning");
      return;
    }

    if (typeof XLSX === 'undefined') {
      showToast("Thư viện XLSX đang khởi tạo, vui lòng thử lại sau giây lát.", "error");
      return;
    }

    const previewContainer = document.getElementById('import-ai-preview-container');
    const saveBtn = document.getElementById('btn-save-ai-vocab-to-db');
    const targetClassId = Number(document.getElementById('import-ai-target-class')?.value || this.getEffectiveClassId());
    const isHUST = this.isHUSTClass(targetClassId);

    try {
      let terms = [];
      if (!isHUST) {
        // Lớp thường: đọc thông minh theo tên tiêu đề cột (Word, IPA, Meaning, Is_Grammar)
        terms = await ExcelService.parseFile(file);
        // Tự động tra IPA chuẩn UK từ Free Dictionary API cho mọi từ thiếu IPA (bỏ cột ví dụ)
        const loading = document.getElementById('import-ai-loading');
        const loadingText = document.getElementById('import-ai-loading-text');
        if (loading) loading.classList.remove('hidden');
        if (loadingText) loadingText.textContent = `Đang tra phiên âm IPA chuẩn UK từ từ điển cho ${terms.length} từ...`;
        try {
          const ukIpas = await DictionaryService.lookupUkIpaBatch(
            terms.map(t => (t.ipa && t.ipa.trim()) ? "" : t.word),
            (done, total) => {
              if (loadingText) loadingText.textContent = `Đang tra IPA chuẩn UK từ từ điển (${done}/${total})...`;
            }
          );
          terms = terms.map((t, idx) => ({
            ...t,
            ipa: (t.ipa && t.ipa.trim()) ? t.ipa.trim() : (ukIpas[idx] || ""),
            example: ""
          }));
        } finally {
          if (loading) loading.classList.add('hidden');
        }
      } else {
        // Lớp HUST: cấu trúc 4 cột chuyên ngành (Terms, Nghĩa TV, Definition EN, Definition VN)
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[firstSheetName];
        const rawRows = XLSX.utils.sheet_to_json(sheet, { header: 1 });

        if (!rawRows || rawRows.length === 0) {
          showToast("File Excel không có dữ liệu!", "error");
          return;
        }

        rawRows.forEach((row, idx) => {
          if (!row || !Array.isArray(row) || row.length === 0) return;
          const col0 = String(row[0] !== undefined && row[0] !== null ? row[0] : '').trim();
          const col1 = String(row[1] !== undefined && row[1] !== null ? row[1] : '').trim();
          const col2 = String(row[2] !== undefined && row[2] !== null ? row[2] : '').trim();
          const col3 = String(row[3] !== undefined && row[3] !== null ? row[3] : '').trim();

          // Bỏ qua dòng tiêu đề
          const lower0 = col0.toLowerCase();
          if (idx === 0 && (lower0.includes('term') || lower0.includes('stt') || lower0.includes('từ vựng') || lower0.includes('word') || lower0 === '#')) {
            return;
          }

          if (col0 && col1) {
            terms.push({
              id: terms.length + 1,
              word: col0,
              meaning: col1,
              example: col2, // Definition (EN)
              ipa: col3,     // Definition (VN)
              definition_en: col2,
              definition_vn: col3,
              is_grammar: false
            });
          }
        });
      }

      if (terms.length === 0) {
        showToast("Không tìm thấy dòng từ vựng hợp lệ trong file Excel!", "warning");
        return;
      }

      state.pendingImportExtractedTerms = terms;

      const tbody = document.getElementById('import-ai-preview-tbody');
      const countEl = document.getElementById('import-ai-count');
      if (countEl) countEl.textContent = terms.length;

      if (tbody) {
        tbody.innerHTML = terms.map((t, idx) => `
          <tr class="hover:bg-surface-container-low transition-colors">
            <td class="p-2.5 text-center">
              <input type="checkbox" data-idx="${idx}" checked class="import-ai-item-checkbox w-4 h-4 rounded text-primary" />
            </td>
            <td class="p-2.5 font-bold text-primary">${escapeHtml(t.word)}</td>
            <td class="p-2.5 font-mono text-outline text-xs">${escapeHtml(t.ipa || '')}</td>
            <td class="p-2.5 font-medium text-on-surface">${escapeHtml(t.meaning)}</td>
            <td class="p-2.5 text-xs text-on-surface-variant max-w-xs truncate" title="${escapeHtml(t.example || '')}">
              ${escapeHtml(t.example || '')}
            </td>
          </tr>
        `).join('');
      }

      if (previewContainer) previewContainer.classList.remove('hidden');
      if (saveBtn) saveBtn.disabled = false;
      showToast(`📊 Đã trích xuất trực tiếp ${terms.length} thuật ngữ từ Excel (Không qua AI)! 🎉`, "success");
    } catch (err) {
      console.error("Lỗi trích xuất trực tiếp Excel:", err);
      showToast("Lỗi đọc file Excel: " + err.message, "error");
    }
  },

  toggleSelectAllImportItems(selectAll) {
    const checkboxes = document.querySelectorAll('.import-ai-item-checkbox');
    checkboxes.forEach(cb => { cb.checked = selectAll; });
  },

  async handleSaveImportedVocabToDatabase() {
    const targetClassId = Number(document.getElementById('import-ai-target-class')?.value || this.getEffectiveClassId());
    const allowedClasses = this.getManagedClasses(state.currentUser);
    if (!allowedClasses.some(c => Number(c.id) === targetClassId)) {
      showToast("Bạn không có quyền nhập từ vựng vào lớp học này!", "error");
      return;
    }
    const lessonVal = document.getElementById('import-ai-target-lesson')?.value;
    const targetLessonId = lessonVal ? Number(lessonVal) : null;

    const checkedBoxes = document.querySelectorAll('.import-ai-item-checkbox:checked');
    if (checkedBoxes.length === 0) {
      showToast("Vui lòng chọn ít nhất 1 từ vựng để lưu vào Database!", "warning");
      return;
    }

    const selectedTerms = [];
    checkedBoxes.forEach(cb => {
      const idx = Number(cb.getAttribute('data-idx'));
      if (state.pendingImportExtractedTerms[idx]) {
        selectedTerms.push(state.pendingImportExtractedTerms[idx]);
      }
    });

    const saveBtn = document.getElementById('btn-save-ai-vocab-to-db');
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.innerHTML = `<span class="w-4 h-4 border-2 border-on-primary border-t-transparent rounded-full animate-spin"></span> Đang đồng bộ vào Database Supabase...`;
    }

    try {
      const inserted = await SupabaseService.bulkInsertVocabulary(selectedTerms, targetClassId, targetLessonId);
      showToast(`🎉 Đã lưu thành công ${inserted.length || selectedTerms.length} từ vựng vào Database chung! Tất cả mọi người đều có thể học ngay.`, "success");
      
      this.closeModal('import-vocab-ai-modal');
      await this.loadAllData();
      this.render();
    } catch (err) {
      console.error("Lỗi lưu từ vựng vào Supabase:", err);
      showToast("Lỗi lưu vào database: " + err.message, "error");
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.innerHTML = `<span class="material-symbols-outlined text-base">cloud_upload</span> <span>Lưu Vào Database (Supabase)</span>`;
      }
    }
  },

  // =========================================================================
  // BÁO CÁO TIẾN ĐỘ TỪNG HỌC SINH (INDIVIDUAL STUDENT REPORTS)
  // =========================================================================

  selectReportStudent(studentId) {
    state.selectedReportStudentId = studentId ? String(studentId) : null;
    this.render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },

  openStudentHistoryModal(studentId) {
    this.selectReportStudent(studentId);
    this.switchTab('reports');
  },

  /**
   * Tính toán chuỗi Streak theo thời gian thực (Dựa trên toàn bộ lịch sử học tập & ngày thực tế)
   */
  getStudentRealtimeStreak(studentUser) {
    if (!studentUser) return 0;
    const stId = studentUser.id;
    const stUsername = studentUser.username;

    // Lấy toàn bộ các phiên học flashcard và bài thi của học sinh này
    const studySessions = (state.studySessions || []).filter(s => this.isSessionOfStudent(s, studentUser));
    const testSessions = (state.testSessions || []).filter(s => this.isSessionOfStudent(s, studentUser));

    const activeDates = new Set();

    studySessions.forEach(s => {
      if (s.created_at) {
        const d = new Date(s.created_at);
        if (!isNaN(d.getTime())) {
          activeDates.add(d.toLocaleDateString('en-CA'));
        }
      }
    });

    testSessions.forEach(s => {
      if (s.created_at) {
        const d = new Date(s.created_at);
        if (!isNaN(d.getTime())) {
          activeDates.add(d.toLocaleDateString('en-CA'));
        }
      }
    });

    if (Array.isArray(studentUser.streak_dates)) {
      studentUser.streak_dates.forEach(d => activeDates.add(d));
    }

    const today = new Date();
    const todayStr = today.toLocaleDateString('en-CA');
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toLocaleDateString('en-CA');

    const hasToday = activeDates.has(todayStr);
    const hasYesterday = activeDates.has(yesterdayStr);

    let baseStreak = Number(studentUser.streak || 0);

    if (activeDates.size === 0) {
      return (studentUser.last_study_date === todayStr || studentUser.last_study_date === yesterdayStr) ? baseStreak : 0;
    }

    // Đếm ngược từng ngày liên tục
    let streakCount = 0;
    let curr = new Date();

    if (!hasToday) {
      if (!hasYesterday) {
        return (studentUser.last_study_date === yesterdayStr && baseStreak > 0) ? baseStreak : 0;
      }
      curr.setDate(curr.getDate() - 1);
    }

    while (true) {
      const dateKey = curr.toLocaleDateString('en-CA');
      if (activeDates.has(dateKey)) {
        streakCount++;
        curr.setDate(curr.getDate() - 1);
      } else {
        break;
      }
    }

    const hadRecentBase = (studentUser.last_study_date === todayStr || studentUser.last_study_date === yesterdayStr);
    if (hasToday && hadRecentBase && baseStreak > streakCount) {
      return baseStreak;
    }

    return streakCount;
  },

  /**
   * Ghi nhận hoạt động học tập và tự động tăng/cập nhật chuỗi Streak theo thời gian thực
   */
  async recordRealtimeActivity() {
    if (!state.currentUser) return;
    const user = state.currentUser;
    const todayStr = new Date().toLocaleDateString('en-CA');

    if (!Array.isArray(user.streak_dates)) {
      user.streak_dates = [];
    }
    if (!user.streak_dates.includes(todayStr)) {
      user.streak_dates.push(todayStr);
    }

    const prevStreak = this.getStudentRealtimeStreak({ ...user, streak_dates: (user.streak_dates || []).filter(d => d !== todayStr) });
    const newStreak = Math.max(1, this.getStudentRealtimeStreak(user));

    user.streak = newStreak;
    user.last_study_date = todayStr;
    await AuthService.updateUserStreak(user.id, newStreak, todayStr);

    // Update in usersList as well
    const foundIdx = state.usersList.findIndex(u => u.id === user.id);
    if (foundIdx !== -1) {
      state.usersList[foundIdx].streak = newStreak;
      state.usersList[foundIdx].last_study_date = todayStr;
    }

    if (newStreak > prevStreak) {
      const pronoun = user.role === 'student' ? 'em' : 'bạn';
      showToast(`🔥 Tuyệt vời! Chuỗi Streak học tập của ${pronoun} đã tăng lên ${newStreak} ngày liên tiếp!`, "success");
    }

    this.render();
  },

  async openTestDetailsModal(sessionId) {
    const session = state.testSessions.find(s => s.id === Number(sessionId));
    if (!session) {
      showToast("Không tìm thấy thông tin chi tiết bài thi!", "error");
      return;
    }

    const modal = document.getElementById('session-details-modal');
    const container = document.getElementById('session-details-content');
    if (modal && container) {
      // Show loading state
      container.innerHTML = `<div class="p-8 text-center"><span class="material-symbols-outlined animate-spin text-primary text-3xl">refresh</span><p class="mt-2 text-sm text-outline">Đang tải chi tiết bài làm...</p></div>`;
      modal.classList.remove('hidden');

      const details = await SupabaseService.getTestSessionDetails(sessionId) || [];
      const student = state.usersList.find(u => u.id === session.user_id) || { full_name: "Học sinh" };

      container.innerHTML = `
        <div class="mb-4 pb-3 border-b border-outline-variant/30 flex items-center justify-between">
          <div>
            <h4 class="font-bold text-sm text-on-surface">${this.formatSessionCode(session)} - ${student.full_name}</h4>
            <p class="text-[11px] text-outline">${new Date(session.created_at).toLocaleString('vi-VN')} • Thời lượng: ${session.duration_seconds}s</p>
          </div>
          <div class="text-right">
            <span class="text-xs font-bold px-3 py-1 rounded-full ${session.score_percentage >= 80 ? 'bg-green-100 text-green-900 border border-green-300' : 'bg-primary-container/20 text-primary'}">
              Điểm: ${session.score_percentage}% (${session.correct_count}/${session.total_questions} đúng)
            </span>
          </div>
        </div>

        <div class="space-y-3 max-h-[420px] overflow-y-auto pr-1">
          ${details.length > 0 ? details.map((d, idx) => `
            <div class="p-3.5 rounded-xl border ${d.is_correct ? 'border-green-300 bg-green-50/50' : 'border-error/30 bg-red-50/50'} text-xs">
              <div class="flex items-center justify-between mb-1.5">
                <span class="font-bold ${d.is_correct ? 'text-green-800' : 'text-error'} flex items-center gap-1.5">
                  <span class="material-symbols-outlined text-base">${d.is_correct ? 'check_circle' : 'cancel'}</span>
                  ${d.is_correct ? 'CHÍNH XÁC' : 'CHƯA CHÍNH XÁC'}
                </span>
                <span class="text-[10px] text-outline font-bold bg-white px-2 py-0.5 rounded border border-outline-variant/20">Câu ${idx + 1}</span>
              </div>
              <p class="font-bold text-sm text-on-surface mb-2">
                ${d.vocabulary ? (d.vocabulary.word + ' (' + d.vocabulary.meaning + ')') : 'Từ vựng đã xóa'}
              </p>
              <div class="space-y-1 text-xs">
                <p><span class="font-semibold text-outline">Học sinh đã trả lời:</span> <strong class="${d.is_correct ? 'text-green-700 font-bold' : 'text-error font-bold'}">${d.user_answer || '(Bỏ trống)'}</strong></p>
                ${!d.is_correct ? `<p><span class="font-semibold text-outline">Đáp án chuẩn:</span> <strong class="text-green-800 font-bold">${d.correct_answer}</strong></p>` : ''}
              </div>
            </div>
          `).join('') : `
            <div class="text-center py-8 text-outline text-xs">
              <span class="material-symbols-outlined text-3xl mb-1">quiz</span>
              <p>Phiên thi này không có chi tiết lưu lại.</p>
            </div>
          `}
        </div>
      `;
    }
  },

  async deleteHistory(type, id) {
    if (!confirm("Bạn có chắc chắn muốn xóa lịch sử này? Thao tác này không thể hoàn tác.")) return;
    
    try {
      if (type === 'test') {
        await SupabaseService.deleteTestSession(id);
        state.testSessions = state.testSessions.filter(s => s.id !== id);
      } else if (type === 'study') {
        await SupabaseService.deleteStudySession(id);
        state.studySessions = state.studySessions.filter(s => s.id !== id);
      }
      
      showToast("Đã xóa lịch sử thành công!", "success");
      this.render(); // Re-render reports
    } catch (err) {
      showToast("Lỗi khi xóa: " + err.message, "error");
    }
  },

  /**
   * Phương thức đối chiếu phiên học/kiểm tra với thông tin học sinh (Khớp ID, test_scope, tên hoặc username)
   */
  isSessionOfStudent(s, st) {
    if (!s || !st) return false;
    const studentId = String(st.id || '');
    const studentUsername = String(st.username || '').trim().toLowerCase();
    const studentFullName = String(st.full_name || st.name || '').trim().toLowerCase();

    // 1. Khớp ID người dùng (user_id hoặc student_id trong test_scope)
    if (s.user_id && String(s.user_id) === studentId) return true;
    if (s.test_scope?.student_id && String(s.test_scope.student_id) === studentId) return true;
    if (studentUsername === 'an_nguyen' && s.user_id === '00000000-0000-0000-0000-000000000002') return true;

    // 2. Khớp tên đầy đủ (full_name / user_name / test_scope student_name)
    if (studentFullName) {
      if (s.user_name && String(s.user_name).trim().toLowerCase() === studentFullName) return true;
      if (s.test_scope?.student_name && String(s.test_scope.student_name).trim().toLowerCase() === studentFullName) return true;
    }

    // 3. Khớp Username
    if (studentUsername) {
      if (s.user_name && String(s.user_name).trim().toLowerCase() === studentUsername) return true;
      if (s.test_scope?.student_name && String(s.test_scope.student_name).trim().toLowerCase() === studentUsername) return true;
    }

    return false;
  },

  /**
   * Định dạng mã phiên thi chuẩn theo yêu cầu:
   * 1. Nếu là bài học theo ngày (ví dụ 16.9) -> Tên bài học (ví dụ: "16.9")
   * 2. Nếu là kiểm tra ngẫu nhiên -> "KIỂM TRA NGẪU NHIÊN [SỐ TỪ HỌC SINH CHỌN] TỪ"
   */
  formatSessionCode(s) {
    if (!s) return "Bài kiểm tra";

    // 1. Mã đã lưu trực tiếp trong test_scope
    if (s.test_scope?.session_code) {
      return s.test_scope.session_code;
    }

    // 2. Tên bài học đã lưu trong test_scope
    if (s.test_scope?.lesson_title) {
      return s.test_scope.lesson_title;
    }

    // 3. Nếu có lesson_id và không phải kiểm tra ngẫu nhiên
    const lessonId = s.test_scope?.lesson_id || (!s.test_scope?.is_random && s.session_type === 'lesson_based' ? s.lesson_id : null);
    if (lessonId && !s.test_scope?.is_random) {
      const lesson = (state.lessons || []).find(l => Number(l.id) === Number(lessonId));
      if (lesson && lesson.title) {
        return lesson.title;
      }
      return `Bài học #${lessonId}`;
    }

    // 4. Nếu là bài kiểm tra ngẫu nhiên
    const count = s.test_scope?.num_words || s.test_scope?.selected_count || s.total_questions || 10;
    return `KIỂM TRA NGẪU NHIÊN ${count} TỪ`;
  },

  exportCurrentStudentExcel(studentId) {
    const student = state.usersList.find(u => u.id === studentId);
    if (!student) return;
    const studentSessions = state.testSessions.filter(s => this.isSessionOfStudent(s, student));
    const activeClass = state.classes.find(c => c.id === student.class_id) || { name: "Lớp học" };
    ExcelService.exportStudentDetailedReport(student, studentSessions, activeClass.name);
    showToast(`Đã xuất file Excel báo cáo học tập cho học sinh "${student.full_name}"!`, "success");
  },

  // =========================================================================
  // SAFE NAVIGATION & CLASS DRILLDOWN LOGIC
  // =========================================================================

  openClassDetail(classId, tab = null) {
    const targetId = Number(classId);
    const allowedClasses = this.getManagedClasses(state.currentUser);
    const isAllowed = (state.currentUser?.role === 'host' || state.currentUser?.role === 'teacher') || allowedClasses.some(c => c.id === targetId);

    if (!isAllowed) {
      showToast("Bạn chỉ được phép truy cập lớp học thuộc quyền của mình!", "error");
      return;
    }

    state.selectedClassId = targetId;
    state.selectedClassDetailId = targetId;

    // Nếu là học sinh và tab là accounts -> Chặn, chuyển về units
    if (state.currentUser?.role === 'student' && tab === 'accounts') {
      tab = 'units';
    }

    // Kiểm tra xem lớp này có lớp con không (như HUST20261-SƠN):
    const childClasses = state.classes.filter(c => Number(c.parent_id) === targetId || (targetId === 11 && c.category === 'HUST_CHILD'));
    if (tab) {
      state.classDetailTab = tab;
    } else if (childClasses.length > 0 || targetId === 11) {
      state.classDetailTab = 'subclasses'; // Xuất hiện các lớp con ngay sau khi bấm vào lớp lớn!
    } else {
      state.classDetailTab = 'units';
    }

    state.selectedLessonId = null;
    this.updateStudyList();
    this.switchTab('classes');
  },

  setClassDetailTab(tab) {
    state.classDetailTab = tab;
    this.render();
  },

  isHUSTClass(classObjOrId) {
    if (!classObjOrId) return false;
    let c = typeof classObjOrId === 'object' ? classObjOrId : state.classes.find(cls => Number(cls.id) === Number(classObjOrId));
    if (!c) {
      if (Number(classObjOrId) === 11) return true;
      return false;
    }
    const code = (c.class_code || '').toUpperCase();
    const name = (c.name || '').toUpperCase();
    const category = (c.category || '').toUpperCase();
    const parentId = Number(c.parent_id);

    if (c.id === 11 || code === 'HUST20261' || name.includes('HUST2026') || category === 'HUST') return true;
    if (parentId === 11 || category === 'HUST_CHILD' || name.startsWith('HUST-') || name.includes('HUST')) return true;
    return false;
  },

  safeGoBack(fallback = 'dashboard') {
    if (state.currentTab === 'flashcards') {
      this.finishFlashcardSession();
    }
    if (state.currentTab === 'quiz' && state.currentQuiz && state.currentQuiz.length > 0) {
      state.pendingTargetTab = 'classes';
      const modal = document.getElementById('exit-quiz-modal');
      if (modal) {
        modal.classList.remove('hidden');
        return;
      }
    }
    // If in class detail view and user is teacher/host, return to classes list
    if (state.currentTab === 'classes' && state.selectedClassDetailId && state.currentUser?.role !== 'student') {
      state.selectedClassDetailId = null;
      this.render();
      return;
    }
    if (state.navigationHistory && state.navigationHistory.length > 1) {
      state.navigationHistory.pop(); // pop current tab
      const prevTab = state.navigationHistory.pop() || fallback;
      this.switchTab(prevTab, null, false);
    } else {
      this.switchTab(fallback, null, false);
    }
  },

  confirmExitQuiz() {
    this.closeModal('exit-quiz-modal');
    state.currentQuiz = [];
    if (state.quizTimerInterval) clearInterval(state.quizTimerInterval);
    const target = state.pendingTargetTab || 'classes';
    state.pendingTargetTab = null;
    this.switchTab(target);
    showToast("Đã quay về màn hình Lớp học!", "info");
  },

  selectClass(classId) {
    const targetId = Number(classId);
    const allowedClasses = this.getManagedClasses(state.currentUser);
    const isAllowed = (state.currentUser?.role === 'host' || state.currentUser?.role === 'teacher') || allowedClasses.some(c => c.id === targetId);

    if (!isAllowed) {
      showToast("Bạn chỉ được phép truy cập lớp học thuộc quyền phụ trách của mình!", "error");
      return;
    }

    state.selectedClassId = targetId;
    state.selectedClassDetailId = targetId;
    state.selectedLessonId = null;
    state.searchQuery = '';
    state.studentSearchQuery = '';
    this.updateStudyList();
    
    const activeClass = state.classes.find(c => c.id === state.selectedClassId);
    showToast(`Đã chọn ${activeClass ? activeClass.name : 'Lớp học'}!`, 'info');
    this.render();
  },

  finishFlashcardSession() {
    if (state.flashcardStartTime) {
      const elapsedSeconds = Math.round((Date.now() - state.flashcardStartTime) / 1000);
      // Chỉ lưu phiên học & tính Streak khi người dùng thực sự đã lật hoặc chuyển ít nhất 1 thẻ
      if (elapsedSeconds >= 3 && state.flashcardCardsViewed > 0 && state.currentUser) {
        const sessionPayload = {
          user_id: state.currentUser.id,
          user_name: state.currentUser.full_name,
          class_id: this.getEffectiveClassId(),
          lesson_id: state.selectedLessonId,
          activity_type: 'flashcard',
          duration_seconds: elapsedSeconds,
          cards_viewed: state.flashcardCardsViewed,
          cards_mastered: state.flashcardCardsMastered
        };
        SupabaseService.saveStudySession(sessionPayload).then(async saved => {
          if (saved) {
            state.studySessions.unshift(saved);
            this.render();
          }
          await this.recordRealtimeActivity();
        });
      }
      state.flashcardStartTime = null;
      state.flashcardCardsViewed = 0;
      state.flashcardCardsMastered = 0;
    }
  },

  switchTab(tabName, payload = null, pushHistory = true) {
    // If not logged in, force login screen
    if (!state.currentUser && tabName !== 'login') {
      state.currentTab = 'login';
      this.render();
      return;
    }

    if (state.currentTab === 'flashcards' && tabName !== 'flashcards') {
      this.finishFlashcardSession();
    }

    // Role-based restrictions: Students cannot access accounts management
    if (state.currentUser?.role === 'student' && tabName === 'accounts') {
      showToast("Chỉ Quản trị viên và Giáo viên mới có quyền truy cập chức năng này!", "error");
      state.currentTab = 'dashboard';
      this.render();
      return;
    }

    if (pushHistory) {
      if (!state.navigationHistory) state.navigationHistory = [];
      if (state.navigationHistory[state.navigationHistory.length - 1] !== tabName) {
        state.navigationHistory.push(tabName);
      }
    }

    state.currentTab = tabName;
    this.closeMobileSidebar();

    if (tabName === 'flashcards') {
      state.flashcardIndex = 0;
      state.flashcardFlipped = false;
      state.flashcardStartTime = Date.now();
      state.flashcardCardsViewed = 0;
      state.flashcardCardsMastered = 0;
      this.updateStudyList();
    } else if (tabName === 'quiz' && payload?.startNew) {
      this.startNewQuiz(payload.lessonId, payload.isRandom);
    }

    this.render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },

  speakWord(text) {
    audioService.speak(text, { rate: 0.88 });
  },

  // =========================================================================
  // GIAO DIỆN THÊM TỪ VỰNG DẠNG BẢNG & FLASHCARD THEO BÀI HỌC
  // =========================================================================

  startLessonFlashcard(lessonId) {
    state.selectedLessonId = lessonId ? Number(lessonId) : null;
    this.updateStudyList();
    state.flashcardIndex = 0;
    state.flashcardFlipped = false;
    state.flashcardStartTime = Date.now();
    state.flashcardCardsViewed = 0;
    state.flashcardCardsMastered = 0;
    this.switchTab('flashcards');

    const firstWord = state.studyList[0];
    if (firstWord && firstWord.word) {
      setTimeout(() => this.speakWord(firstWord.word), 300);
    }
  },

  selectFlashcardLesson(lessonId) {
    state.selectedLessonId = lessonId ? Number(lessonId) : null;
    this.updateStudyList();
    state.flashcardIndex = 0;
    state.flashcardFlipped = false;
    this.render();

    const firstWord = state.studyList[0];
    if (firstWord && firstWord.word) {
      setTimeout(() => this.speakWord(firstWord.word), 200);
    }
  },

  selectTableInputLesson(lessonId) {
    state.selectedLessonId = lessonId ? Number(lessonId) : null;
  },

  openBatchTableModal(lessonId = null, classId = null) {
    const allowedClasses = this.getManagedClasses(state.currentUser);
    if (classId && allowedClasses.some(c => Number(c.id) === Number(classId))) {
      state.selectedClassId = Number(classId);
    } else if (state.selectedClassDetailId && allowedClasses.some(c => Number(c.id) === Number(state.selectedClassDetailId))) {
      state.selectedClassId = Number(state.selectedClassDetailId);
    }

    const currentClassId = this.getEffectiveClassId();
    const classLessons = state.lessons.filter(l => Number(l.class_id) === currentClassId);

    if (lessonId) {
      state.selectedLessonId = Number(lessonId);
    } else if (state.selectedLessonId && classLessons.some(l => Number(l.id) === Number(state.selectedLessonId))) {
      // Giữ nguyên bài học đang chọn
    } else if (classLessons.length > 0) {
      // Mặc định chọn bài học mới nhất của lớp
      state.selectedLessonId = classLessons[classLessons.length - 1].id;
    }

    this.switchTab('table_input');
  },

  addBatchTableRow(shouldFocus = true) {
    this.addBatchTableRows(1, shouldFocus);
  },

  addBatchTable5Rows() {
    this.addBatchTableRows(5, true);
  },

  addBatchTableRows(count = 1, shouldFocus = true) {
    const num = Math.max(1, Math.min(100, parseInt(count) || 1));
    let nextId = state.batchTableRows.length ? Math.max(...state.batchTableRows.map(r => r.id)) + 1 : 1;
    const startIdx = state.batchTableRows.length;
    for (let i = 0; i < num; i++) {
      state.batchTableRows.push({
        id: nextId++,
        word: "",
        meaning: "",
        definition_en: "",
        definition_vn: "",
        example: "",
        ipa: ""
      });
    }
    this.render();
    if (shouldFocus) {
      setTimeout(() => {
        const input = document.querySelector(`input[data-row-idx="${startIdx}"][data-col="0"]`);
        if (input) {
          input.focus();
          input.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }, 50);
    }
  },

  addCustomBatchRows() {
    const input = document.getElementById('custom-row-count');
    const count = input ? parseInt(input.value) : 5;
    this.addBatchTableRows(count || 5, true);
  },

  clearBatchTable() {
    if (confirm("Bạn có chắc muốn làm mới lại bảng (xóa trắng các dòng hiện tại)?")) {
      state.batchTableRows = [
        { id: 1, word: "", meaning: "", definition_en: "", definition_vn: "", example: "", ipa: "" },
        { id: 2, word: "", meaning: "", definition_en: "", definition_vn: "", example: "", ipa: "" },
        { id: 3, word: "", meaning: "", definition_en: "", definition_vn: "", example: "", ipa: "" },
        { id: 4, word: "", meaning: "", definition_en: "", definition_vn: "", example: "", ipa: "" },
        { id: 5, word: "", meaning: "", definition_en: "", definition_vn: "", example: "", ipa: "" }
      ];
      this.render();
      showToast("Đã làm mới bảng nhập từ!", "info");
    }
  },

  removeBatchTableRow(id) {
    if (state.batchTableRows.length <= 1) {
      state.batchTableRows[0] = { id: 1, word: "", meaning: "", definition_en: "", definition_vn: "", example: "", ipa: "" };
    } else {
      state.batchTableRows = state.batchTableRows.filter(r => r.id !== id);
    }
    this.render();
  },

  updateBatchTableCell(id, field, value) {
    const row = state.batchTableRows.find(r => r.id === id);
    if (row) {
      row[field] = value;
      if (field === 'definition_en') row.example = value;
      if (field === 'definition_vn') row.ipa = value;
    }
  },

  // Điều khiển bàn phím chuẩn Excel (Enter, ArrowDown, ArrowUp, ArrowLeft, ArrowRight, Tab)
  handleBatchTableKeyNav(e, rowIndex, colIndex) {
    const targetClassId = Number(document.getElementById('table-input-class')?.value) || this.getEffectiveClassId();
    const isHUST = this.isHUSTClass(targetClassId);
    const totalRows = state.batchTableRows.length;
    const totalCols = isHUST ? 4 : 2;

    if (e.key === 'Enter') {
      // Trong ô textarea nhiều dòng (col 2, 3), cho phép Enter xuống dòng tự nhiên trừ khi nhấn Ctrl/Cmd + Enter
      const isTextarea = e.target.tagName === 'TEXTAREA';
      if (isTextarea && !e.ctrlKey && !e.metaKey) {
        return;
      }
      e.preventDefault();
      if (rowIndex === totalRows - 1) {
        // Tự động thêm dòng mới khi nhấn Enter ở dòng cuối cùng
        this.addBatchTableRow(false);
        setTimeout(() => {
          const nextInput = document.querySelector(`[data-row-idx="${rowIndex + 1}"][data-col="${colIndex}"]`);
          if (nextInput) {
            nextInput.focus();
            if (nextInput.select) nextInput.select();
          }
        }, 30);
      } else {
        const nextInput = document.querySelector(`[data-row-idx="${rowIndex + 1}"][data-col="${colIndex}"]`);
        if (nextInput) {
          nextInput.focus();
          if (nextInput.select) nextInput.select();
        }
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      const el = e.target;
      if (el.tagName === 'TEXTAREA' && el.selectionStart !== el.value.length) {
        return;
      }
      e.preventDefault();
      if (rowIndex === totalRows - 1) {
        this.addBatchTableRow(false);
        setTimeout(() => {
          const nextInput = document.querySelector(`[data-row-idx="${rowIndex + 1}"][data-col="${colIndex}"]`);
          if (nextInput) {
            nextInput.focus();
            if (nextInput.select) nextInput.select();
          }
        }, 30);
      } else {
        const nextInput = document.querySelector(`[data-row-idx="${rowIndex + 1}"][data-col="${colIndex}"]`);
        if (nextInput) {
          nextInput.focus();
          if (nextInput.select) nextInput.select();
        }
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      const el = e.target;
      if (el.tagName === 'TEXTAREA' && el.selectionStart !== 0) {
        return;
      }
      if (rowIndex > 0) {
        e.preventDefault();
        const prevInput = document.querySelector(`[data-row-idx="${rowIndex - 1}"][data-col="${colIndex}"]`);
        if (prevInput) {
          prevInput.focus();
          if (prevInput.select) prevInput.select();
        }
      }
      return;
    }

    if (e.key === 'ArrowRight') {
      const input = e.target;
      if (input.selectionStart === input.value.length && colIndex < totalCols - 1) {
        e.preventDefault();
        const nextInput = document.querySelector(`[data-row-idx="${rowIndex}"][data-col="${colIndex + 1}"]`);
        if (nextInput) {
          nextInput.focus();
          if (nextInput.select) nextInput.select();
        }
      }
      return;
    }

    if (e.key === 'ArrowLeft') {
      const input = e.target;
      if (input.selectionStart === 0 && colIndex > 0) {
        e.preventDefault();
        const prevInput = document.querySelector(`[data-row-idx="${rowIndex}"][data-col="${colIndex - 1}"]`);
        if (prevInput) {
          prevInput.focus();
          if (prevInput.select) prevInput.select();
        }
      }
      return;
    }
  },

  async pasteClipboardToTable() {
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        const text = await navigator.clipboard.readText();
        if (text && text.trim()) {
          this.parseAndApplyPastedText(text);
          return;
        }
      }
      this.openClipboardPasteModal();
    } catch (err) {
      showToast("Trình duyệt đang chặn đọc tự động. Vui lòng bấm Cmd+V (Ctrl+V) để dán!", "info");
      this.openClipboardPasteModal();
    }
  },

  openClipboardPasteModal() {
    const modal = document.getElementById('clipboard-paste-modal');
    const textarea = document.getElementById('clipboard-paste-textarea');
    if (modal) modal.classList.remove('hidden');
    if (textarea) {
      textarea.value = '';
      setTimeout(() => textarea.focus(), 100);
      textarea.onpaste = () => {
        setTimeout(() => {
          if (textarea.value && textarea.value.trim()) {
            this.submitManualClipboardPaste();
          }
        }, 50);
      };
    }
  },

  closeClipboardPasteModal() {
    const modal = document.getElementById('clipboard-paste-modal');
    if (modal) modal.classList.add('hidden');
  },

  submitManualClipboardPaste() {
    const textarea = document.getElementById('clipboard-paste-textarea');
    const text = textarea?.value || '';
    if (!text.trim()) {
      showToast("Vui lòng dán nội dung vào ô trước khi xác nhận!", "warning");
      return;
    }
    this.parseAndApplyPastedText(text);
    this.closeClipboardPasteModal();
  },

  handleTableInputPaste(e, startIdx = 0) {
    const clipboardData = e.clipboardData || window.clipboardData;
    const text = clipboardData ? clipboardData.getData('text') : '';
    if (text && (text.includes('\n') || text.includes('\t') || text.includes(' | '))) {
      e.preventDefault();
      this.parseAndApplyPastedText(text);
    }
  },

  // Phân tích văn bản Clipboard chuẩn RFC 4180 (xử lý chính xác ô có xuống dòng trong ngoặc kép từ Google Sheets/Excel)
  parseClipboardTextToRows(text) {
    if (!text) return [];
    
    // Tự động phát hiện dấu phân cách (Tab hay Comma)
    let delimiter = '\t';
    if (!text.includes('\t') && text.includes(',')) {
      delimiter = ',';
    }

    const rows = [];
    let currentRow = [];
    let currentField = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      const nextChar = text[i + 1];

      if (inQuotes) {
        if (char === '"' && nextChar === '"') {
          currentField += '"';
          i++; // Bỏ qua dấu ngoặc kép được escape
        } else if (char === '"') {
          inQuotes = false;
        } else {
          currentField += char;
        }
      } else {
        if (char === '"') {
          inQuotes = true;
        } else if (char === delimiter) {
          currentRow.push(currentField);
          currentField = '';
        } else if (char === '\r') {
          // Bỏ qua CR
        } else if (char === '\n') {
          currentRow.push(currentField);
          rows.push(currentRow);
          currentRow = [];
          currentField = '';
        } else {
          currentField += char;
        }
      }
    }

    if (currentField !== '' || currentRow.length > 0) {
      currentRow.push(currentField);
      rows.push(currentRow);
    }

    return rows;
  },

  // Ánh xạ mảng cột thành đối tượng từ vựng thông minh (hỗ trợ 2, 3, 4, 5 [có STT], 6 [có Unit + STT] cột)
  mapRawCellsToVocabRow(cells, rowIndex = 0, isHUST = true) {
    if (!cells || !Array.isArray(cells)) return null;

    // Làm sạch và bỏ dấu ngoặc kép bao quanh nếu có
    const cleaned = cells.map(c => {
      let val = String(c !== undefined && c !== null ? c : '').trim();
      if (val.startsWith('"') && val.endsWith('"') && val.length >= 2) {
        val = val.slice(1, -1).trim();
      }
      return val;
    });

    if (cleaned.length === 0 || cleaned.every(c => c === '')) return null;

    // Bỏ qua dòng tiêu đề nếu người dùng copy cả header từ Sheets/Excel
    const col0Lower = cleaned[0].toLowerCase();
    const col1Lower = (cleaned[1] || '').toLowerCase();
    if (rowIndex === 0) {
      const headerKeywords = ['stt', 'unit', 'term', 'terms', 'từ vựng', 'word', '#', 'tiếng việt', 'định nghĩa'];
      const isHeader = headerKeywords.some(k => col0Lower.includes(k) || col1Lower.includes(k));
      if (isHeader && !/^\d+$/.test(cleaned[0])) {
        return null;
      }
    }

    let word = '';
    let meaning = '';
    let def_en = '';
    let def_vn = '';

    if (cleaned.length >= 6) {
      // Dạng 6 cột: Unit (0), STT (1), Term (2), Tiếng Việt (3), Def EN (4), Def VN (5)
      word = cleaned[2] || '';
      meaning = cleaned[3] || '';
      def_en = cleaned[4] || '';
      def_vn = cleaned[5] || '';
    } else if (cleaned.length === 5) {
      // Dạng 5 cột: Kiểm tra nếu cột đầu là STT (số)
      const isFirstColNum = /^\d+$/.test(cleaned[0]) || cleaned[0].length <= 3;
      if (isFirstColNum) {
        // STT (0), Term (1), Tiếng Việt (2), Def EN (3), Def VN (4)
        word = cleaned[1] || '';
        meaning = cleaned[2] || '';
        def_en = cleaned[3] || '';
        def_vn = cleaned[4] || '';
      } else {
        word = cleaned[0] || '';
        meaning = cleaned[1] || '';
        def_en = cleaned[2] || '';
        def_vn = cleaned[3] || '';
      }
    } else if (cleaned.length === 4) {
      // Dạng chuẩn 4 cột: Term (0), Tiếng Việt (1), Def EN (2), Def VN (3)
      word = cleaned[0] || '';
      meaning = cleaned[1] || '';
      def_en = cleaned[2] || '';
      def_vn = cleaned[3] || '';
    } else if (cleaned.length === 3) {
      word = cleaned[0] || '';
      meaning = cleaned[1] || '';
      def_en = cleaned[2] || '';
    } else if (cleaned.length === 2) {
      word = cleaned[0] || '';
      meaning = cleaned[1] || '';
    } else if (cleaned.length === 1) {
      const line = cleaned[0];
      if (line.includes(' | ')) {
        const parts = line.split(' | ');
        word = parts[0]?.trim() || '';
        meaning = parts[1]?.trim() || '';
        def_en = parts[2]?.trim() || '';
        def_vn = parts[3]?.trim() || '';
      } else if (line.includes(' - ')) {
        const parts = line.split(' - ');
        word = parts[0]?.trim() || '';
        meaning = parts[1]?.trim() || '';
      } else if (line.includes(':')) {
        const parts = line.split(':');
        word = parts[0]?.trim() || '';
        meaning = parts.slice(1).join(':').trim() || '';
      } else {
        word = line.trim();
      }
    }

    // Làm sạch dấu ngoặc kép thừa còn sót
    const stripQuotes = (str) => {
      let s = (str || '').trim();
      if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
        s = s.slice(1, -1).trim();
      }
      return s;
    };

    word = stripQuotes(word);
    meaning = stripQuotes(meaning);
    def_en = stripQuotes(def_en);
    def_vn = stripQuotes(def_vn);

    if (!word && !meaning) return null;

    return {
      word,
      meaning,
      definition_en: def_en,
      definition_vn: def_vn,
      example: def_en,
      ipa: def_vn
    };
  },

  parseAndApplyPastedText(text) {
    if (!text || !text.trim()) {
      showToast("Dữ liệu dán đang trống!", "error");
      return;
    }

    const targetClassId = Number(document.getElementById('table-input-class')?.value) || this.getEffectiveClassId();
    const isHUST = this.isHUSTClass(targetClassId);

    const rawRows = this.parseClipboardTextToRows(text);
    const parsedRows = [];

    rawRows.forEach((rowCells, idx) => {
      const mapped = this.mapRawCellsToVocabRow(rowCells, idx, isHUST);
      if (mapped) {
        mapped.id = parsedRows.length + 1;
        parsedRows.push(mapped);
      }
    });

    if (parsedRows.length > 0) {
      state.batchTableRows = parsedRows;
      showToast(`Đã dán thành công ${parsedRows.length} dòng từ Clipboard! 🎉`, "success");
      this.render();
    } else {
      showToast("Không tìm thấy dữ liệu từ vựng hợp lệ trong Clipboard.", "error");
    }
  },

  // Nhập trực tiếp file Excel (.xlsx, .xls, .csv) không qua AI
  async handleDirectExcelImportToTable(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (typeof XLSX === 'undefined') {
      showToast("Thư viện XLSX đang khởi tạo, vui lòng thử lại sau giây lát.", "error");
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[firstSheetName];
      const rawRows = XLSX.utils.sheet_to_json(sheet, { header: 1 });

      if (!rawRows || rawRows.length === 0) {
        showToast("File Excel không có nội dung.", "error");
        return;
      }

      const targetClassId = Number(document.getElementById('table-input-class')?.value) || this.getEffectiveClassId();
      const isHUST = this.isHUSTClass(targetClassId);

      let parsedRows = [];
      if (!isHUST) {
        const standardItems = await ExcelService.parseFile(file);
        parsedRows = standardItems.map((it, i) => ({
          id: i + 1,
          word: it.word,
          meaning: it.meaning,
          definition_en: it.example || '',
          definition_vn: '',
          example: it.example || '',
          ipa: it.ipa || ''
        }));
      } else {
        rawRows.forEach((row, idx) => {
          if (!row || !Array.isArray(row) || row.length === 0) return;
          const mapped = this.mapRawCellsToVocabRow(row, idx, isHUST);
          if (mapped) {
            mapped.id = parsedRows.length + 1;
            parsedRows.push(mapped);
          }
        });
      }

      if (parsedRows.length === 0) {
        showToast("Không tìm thấy dòng từ vựng hợp lệ trong file Excel.", "error");
        return;
      }

      state.batchTableRows = parsedRows;
      showToast(`Đã nạp trực tiếp ${parsedRows.length} dòng từ file Excel không qua AI! 🎉`, "success");
      event.target.value = "";
      this.render();
    } catch (err) {
      console.error("Lỗi import Excel trực tiếp:", err);
      showToast("Lỗi đọc file Excel: " + err.message, "error");
    }
  },

  async saveBatchTableToSupabase() {
    const classId = Number(document.getElementById('table-input-class')?.value) || this.getEffectiveClassId();
    const allowedClasses = this.getManagedClasses(state.currentUser);
    if (!allowedClasses.some(c => Number(c.id) === classId)) {
      showToast("Bạn không có quyền thêm từ vựng vào lớp học này!", "error");
      return;
    }
    const lessonVal = document.getElementById('table-input-lesson')?.value;
    const lessonId = lessonVal ? Number(lessonVal) : (state.selectedLessonId || null);

    const validRows = state.batchTableRows.filter(r => r.word && r.word.trim() !== "");
    if (validRows.length === 0) {
      showToast("Vui lòng nhập ít nhất 1 từ vựng trong bảng!", "error");
      return;
    }

    const isHUST = this.isHUSTClass(classId);

    // Đối với lớp HUST: Lưu trực tiếp 4 cột không cần qua Gemini AI
    if (isHUST) {
      const missingMeaningCount = validRows.filter(r => !r.meaning || !r.meaning.trim()).length;
      const rowsWithMeaning = validRows.filter(r => r.meaning && r.meaning.trim());
      if (rowsWithMeaning.length === 0) {
        showToast("Vui lòng nhập đầy đủ cả Terms và Nghĩa tiếng Việt!", "error");
        return;
      }

      state.isSavingBatchTable = true;
      state.batchSaveProgressText = `Đang lưu trực tiếp ${rowsWithMeaning.length} thuật ngữ chuyên ngành vào Supabase...`;
      this.render();

      try {
        const directRows = rowsWithMeaning.map(r => ({
          word: (r.word || '').trim(),
          meaning: (r.meaning || '').trim(),
          example: (r.definition_en || r.example || '').trim(), // definition (en)
          ipa: (r.definition_vn || r.ipa || '').trim(), // definition (vn)
          is_grammar: false
        }));

        const inserted = await SupabaseService.bulkInsertVocabulary(directRows, classId, lessonId);

        const skippedNote = missingMeaningCount > 0 ? ` (Đã bỏ qua ${missingMeaningCount} dòng thiếu nghĩa tiếng Việt)` : '';
        showToast(`Đã lưu thành công ${inserted.length} thuật ngữ chuyên ngành vào Lớp học!${skippedNote} 🎉`, "success");
        
        state.batchTableRows = [
          { id: 1, word: "", meaning: "", definition_en: "", definition_vn: "", example: "", ipa: "" },
          { id: 2, word: "", meaning: "", definition_en: "", definition_vn: "", example: "", ipa: "" },
          { id: 3, word: "", meaning: "", definition_en: "", definition_vn: "", example: "", ipa: "" },
          { id: 4, word: "", meaning: "", definition_en: "", definition_vn: "", example: "", ipa: "" },
          { id: 5, word: "", meaning: "", definition_en: "", definition_vn: "", example: "", ipa: "" }
        ];

        if (inserted && inserted.length > 0 && inserted[0].lesson_id) {
          state.selectedLessonId = inserted[0].lesson_id;
        }

        await this.loadAllData();
        if (state.selectedClassDetailId) {
          this.openClassDetail(classId, 'vocabulary');
        } else {
          this.switchTab('vocabulary');
        }
      } catch (err) {
        console.error(err);
        showToast("Lỗi khi lưu bảng thuật ngữ HUST: " + err.message, "error");
      } finally {
        state.isSavingBatchTable = false;
        state.batchSaveProgressText = "";
        this.render();
      }
      return;
    }

    // Các lớp thường: Gọi thẳng Free Dictionary API để lấy phiên âm IPA chuẩn Anh-Anh (UK), KHÔNG tạo câu ví dụ
    state.isSavingBatchTable = true;
    state.batchSaveProgressText = `📖 Đang tra phiên âm IPA chuẩn Anh-Anh (UK) miễn phí cho ${validRows.length} từ...`;
    this.render();

    try {
      const ukIpas = await DictionaryService.lookupUkIpaBatch(
        validRows.map(r => (r.ipa && r.ipa.trim()) ? "" : r.word.trim()),
        (done, total, word) => {
          state.batchSaveProgressText = `📖 Đang tra IPA chuẩn UK từ từ điển (${done}/${total}): ${word}`;
          this.render();
        }
      );

      let enrichedRows = validRows.map((r, idx) => ({
        word: r.word.trim(),
        meaning: (r.meaning || "").trim(),
        ipa: (r.ipa && r.ipa.trim()) ? r.ipa.trim() : (ukIpas[idx] || ""),
        example: "",
        is_grammar: Boolean(r.word.includes('+') || r.word.toLowerCase().startsWith('used to'))
      }));

      // Chỉ gọi Gemini AI dự phòng cho những dòng còn thiếu nghĩa hoặc thiếu IPA (ví dụ cụm ngữ pháp không có trong từ điển)
      const missingIndices = [];
      enrichedRows.forEach((row, idx) => {
        if (!row.meaning || !row.ipa) missingIndices.push(idx);
      });

      if (missingIndices.length > 0) {
        try {
          state.batchSaveProgressText = `✨ Đang bổ sung IPA UK / nghĩa cho ${missingIndices.length} mục chưa có trong từ điển...`;
          this.render();
          const subset = missingIndices.map(i => enrichedRows[i]);
          const aiFilled = await GeminiService.enrichTableVocabularyBatch(subset);
          missingIndices.forEach((origIdx, k) => {
            if (aiFilled[k]) {
              if (!enrichedRows[origIdx].meaning && aiFilled[k].meaning) {
                enrichedRows[origIdx].meaning = aiFilled[k].meaning;
              }
              if (!enrichedRows[origIdx].ipa && aiFilled[k].ipa) {
                enrichedRows[origIdx].ipa = aiFilled[k].ipa;
              }
              enrichedRows[origIdx].is_grammar = Boolean(enrichedRows[origIdx].is_grammar || aiFilled[k].is_grammar);
            }
          });
        } catch (aiErr) {
          console.warn("Bỏ qua bổ sung Gemini (vẫn lưu IPA UK từ từ điển):", aiErr);
        }
      }

      state.batchSaveProgressText = `Đang lưu ${enrichedRows.length} từ vựng vào Supabase...`;
      this.render();

      const inserted = await SupabaseService.bulkInsertVocabulary(enrichedRows, classId, lessonId);

      showToast(`Đã lưu thành công ${inserted.length} từ vựng mới (IPA chuẩn UK) vào Lớp học! 🎉`, "success");
      
      state.batchTableRows = [
        { id: 1, word: "", meaning: "", definition_en: "", definition_vn: "", example: "", ipa: "" },
        { id: 2, word: "", meaning: "", definition_en: "", definition_vn: "", example: "", ipa: "" },
        { id: 3, word: "", meaning: "", definition_en: "", definition_vn: "", example: "", ipa: "" },
        { id: 4, word: "", meaning: "", definition_en: "", definition_vn: "", example: "", ipa: "" },
        { id: 5, word: "", meaning: "", definition_en: "", definition_vn: "", example: "", ipa: "" }
      ];

      if (inserted && inserted.length > 0 && inserted[0].lesson_id) {
        state.selectedLessonId = inserted[0].lesson_id;
      }

      await this.loadAllData();
      if (state.selectedClassDetailId) {
        this.openClassDetail(classId, 'vocabulary');
      } else {
        this.switchTab('vocabulary');
      }
    } catch (err) {
      console.error(err);
      showToast("Lỗi khi lưu bảng từ vựng: " + err.message, "error");
    } finally {
      state.isSavingBatchTable = false;
      state.batchSaveProgressText = "";
      this.render();
    }
  },

  // =========================================================================
  // CLASS & LESSON MODALS
  // =========================================================================

  openCreateClassModal(category = 'STANDARD') {
    const modal = document.getElementById('create-class-modal');
    if (modal) {
      modal.classList.remove('hidden');
      const catSelect = document.getElementById('input-class-category');
      if (catSelect) catSelect.value = category;
    }
  },

  openCreateChildClassModal(parentId = 11) {
    this.openCreateClassModal('HUST_CHILD');
    const nameInput = document.getElementById('input-class-name');
    if (nameInput) {
      nameInput.placeholder = "Ví dụ: Lớp Nhỏ - Kỹ Thuật Điện Tử / Mạch Điện";
      nameInput.value = "";
      setTimeout(() => nameInput.focus(), 50);
    }
  },

  async handleCreateClass(e) {
    e.preventDefault();
    const name = document.getElementById('input-class-name')?.value.trim();
    const code = document.getElementById('input-class-code')?.value.trim();
    const category = document.getElementById('input-class-category')?.value || 'STANDARD';
    if (!name) {
      showToast("Vui lòng nhập tên lớp học!", "error");
      return;
    }
    try {
      const creatorId = state.currentUser?.id;
      const extraMeta = {
        category: category,
        parent_id: category === 'HUST_CHILD' ? 11 : null
      };
      const created = await SupabaseService.createClass(name, code, creatorId, extraMeta);

      // If assistant teacher or student created the class, track it in managed_classes
      if (state.currentUser?.role === 'assistant_teacher' || state.currentUser?.role === 'student') {
        if (!Array.isArray(state.currentUser.managed_classes)) {
          state.currentUser.managed_classes = [];
        }
        if (!state.currentUser.managed_classes.includes(created.id)) {
          state.currentUser.managed_classes.push(created.id);
        }
        if (!state.currentUser.class_id) {
          state.currentUser.class_id = created.id;
        }
        await AuthService.updateUserManagedClasses(state.currentUser.id, state.currentUser.managed_classes, state.currentUser.class_id);
      }

      showToast(`Đã tạo lớp "${name}" với mã [${created.class_code}] thành công! 🎉`, "success");
      this.closeModal('create-class-modal');
      const nameInput = document.getElementById('input-class-name');
      if (nameInput) nameInput.value = '';
      const codeInput = document.getElementById('input-class-code');
      if (codeInput) codeInput.value = '';

      await this.loadAllData();
      state.selectedClassId = created.id;
      state.selectedClassDetailId = created.id;
      this.updateStudyList();
      this.render();
    } catch (err) {
      showToast("Lỗi khi tạo lớp: " + err.message, "error");
    }
  },

  async deleteClass(id) {
    if (state.currentUser?.role === 'student') return;
    const targetClass = state.classes.find(c => c.id === Number(id));
    const isHost = (state.currentUser?.role === 'host' || state.currentUser?.role === 'teacher');
    const isCreator = targetClass && (targetClass.creator_id === state.currentUser?.id || targetClass.created_by === state.currentUser?.id);

    if (!isHost && !isCreator) {
      showToast("Bạn chỉ có thể xóa lớp học do chính mình tạo ra!", "error");
      return;
    }

    if (!confirm(`Bạn có chắc chắn muốn xóa lớp học "${targetClass ? targetClass.name : ''}"? Toàn bộ bài học và từ vựng trong lớp sẽ bị xóa.`)) return;
    try {
      await SupabaseService.deleteClass(id);
      showToast("Đã xóa lớp học thành công!", "success");
      state.selectedClassDetailId = null;
      await this.loadAllData();
      this.render();
    } catch (e) {
      showToast("Lỗi khi xóa lớp: " + e.message, "error");
    }
  },

  openCreateLessonModal(targetClassId = null) {
    try {
      const modal = document.getElementById('create-lesson-modal');
      if (!modal) {
        showToast("Không tìm thấy giao diện tạo bài học!", "error");
        return;
      }
      const classSelect = document.getElementById('modal-lesson-class');
      const allowedClasses = this.getManagedClasses(state.currentUser);
      
      let effectiveClassId = Number(targetClassId || state.selectedClassDetailId || this.getEffectiveClassId());
      if (!allowedClasses.some(c => Number(c.id) === effectiveClassId) && allowedClasses.length > 0) {
        effectiveClassId = Number(allowedClasses[0].id);
      }

      if (classSelect) {
        classSelect.disabled = allowedClasses.length <= 1;
        classSelect.innerHTML = allowedClasses.map(c => 
          `<option value="${c.id}" ${Number(c.id) === effectiveClassId ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
        ).join('');
      }

      const titleInput = document.getElementById('input-lesson-title');
      if (titleInput) {
        titleInput.value = '';
        setTimeout(() => titleInput.focus(), 50);
      }

      modal.classList.remove('hidden');
    } catch (err) {
      console.error("Lỗi khi mở modal tạo bài học:", err);
      showToast("Lỗi khi mở giao diện tạo bài học: " + err.message, "error");
    }
  },

  async handleCreateLesson(e) {
    try {
      e.preventDefault();
      const classSelect = document.getElementById('modal-lesson-class');
      const classId = Number(classSelect?.value || state.selectedClassDetailId || this.getEffectiveClassId());
      const allowedClasses = this.getManagedClasses(state.currentUser);
      if (!allowedClasses.some(c => Number(c.id) === classId)) {
        showToast("Bạn không có quyền tạo bài học cho lớp này!", "error");
        return;
      }
      const title = document.getElementById('input-lesson-title')?.value.trim();
      if (!title) {
        showToast("Vui lòng nhập tên bài học!", "error");
        return;
      }
      
      const created = await SupabaseService.createLesson(classId, title);
      showToast(`Đã tạo bài học "${title}" thành công! 🎉`, "success");
      this.closeModal('create-lesson-modal');
      const titleInput = document.getElementById('input-lesson-title');
      if (titleInput) titleInput.value = '';

      state.selectedClassDetailId = classId;
      state.selectedClassId = classId;
      state.selectedLessonId = created.id;

      await this.loadAllData();
      this.render();
    } catch (err) {
      console.error("Lỗi khi tạo bài học:", err);
      showToast("Lỗi khi tạo bài học: " + err.message, "error");
    }
  },

  async deleteLesson(id) {
    if (state.currentUser?.role === 'student') {
      showToast("Học sinh không có quyền xóa bài học!", "warning");
      return;
    }
    const targetLesson = state.lessons.find(l => Number(l.id) === Number(id));
    const allowedClasses = this.getManagedClasses(state.currentUser);
    if (targetLesson && !allowedClasses.some(c => Number(c.id) === Number(targetLesson.class_id))) {
      showToast("Bạn không có quyền xóa bài học của lớp này!", "error");
      return;
    }
    if (!confirm("Bạn có chắc chắn muốn xóa bài học này?")) return;
    try {
      await SupabaseService.deleteLesson(id);
      showToast("Đã xóa bài học thành công!", "success");
      await this.loadAllData();
      this.render();
    } catch (e) {
      showToast("Lỗi khi xóa bài học: " + e.message, "error");
    }
  },

  // =========================================================================
  // XEM TOÀN BỘ TỪ VỰNG BÀI HỌC (YÊU CẦU 6 - TẤT CẢ CÁC LỚP)
  // =========================================================================

  openLessonVocabModal(lessonId) {
    if (!lessonId) return;
    const lesson = state.lessons.find(l => Number(l.id) === Number(lessonId));
    if (!lesson) {
      showToast("Không tìm thấy thông tin bài học!", "error");
      return;
    }

    const words = state.vocabulary.filter(v => Number(v.lesson_id) === Number(lessonId));
    const targetClassId = lesson.class_id || state.selectedClassDetailId || state.selectedClassId || 1;
    const targetClass = state.classes.find(c => Number(c.id) === Number(targetClassId)) || {};
    const isHust = this.isHUSTClass(targetClassId);

    const modal = document.getElementById('lesson-vocab-modal');
    const titleEl = document.getElementById('lesson-vocab-modal-title');
    const subtitleEl = document.getElementById('lesson-vocab-modal-subtitle');
    const contentEl = document.getElementById('lesson-vocab-modal-content');
    const actionsEl = document.getElementById('lesson-vocab-modal-actions');

    if (titleEl) titleEl.textContent = `Bài học: ${lesson.title}`;
    if (subtitleEl) subtitleEl.textContent = `Lớp: ${targetClass.name || ''} • Tổng số ${words.length} từ vựng`;

    if (actionsEl) {
      actionsEl.innerHTML = `
        <button onclick="App.closeLessonVocabModal(); App.startLessonFlashcard(${lesson.id});" class="bg-surface-container text-primary font-bold text-xs px-4 py-2 rounded-xl hover:bg-primary hover:text-on-primary transition-colors flex items-center gap-1.5 shadow-sm">
          <span class="material-symbols-outlined text-sm">style</span> Luyện Flashcard
        </button>
        <button onclick="App.closeLessonVocabModal(); App.startNewQuiz(${lesson.id}, false);" class="bg-primary text-on-primary font-bold text-xs px-4 py-2 rounded-xl hover:bg-primary-container transition-colors flex items-center gap-1.5 btn-press shadow-sm">
          <span class="material-symbols-outlined text-sm">quiz</span> Kiểm tra bài này
        </button>
      `;
    }

    if (contentEl) {
      if (words.length === 0) {
        contentEl.innerHTML = `
          <div class="py-12 text-center text-outline">
            <span class="material-symbols-outlined text-4xl mb-2 text-primary/40">menu_book</span>
            <p class="font-bold text-sm text-on-surface">Bài học này chưa có từ vựng nào.</p>
            <p class="text-xs text-on-surface-variant mt-1">Hãy thêm từ vựng hoặc nhập từ file Excel để bắt đầu học nhé!</p>
          </div>
        `;
      } else {
        if (isHust) {
          // HUST 4 CỘT: Terms | Nghĩa tiếng Việt | Definition (EN) | Definition (VN)
          contentEl.innerHTML = `
            <div class="overflow-x-auto rounded-2xl border border-outline-variant/30 shadow-sm">
              <table class="w-full text-left border-collapse text-xs">
                <thead>
                  <tr class="bg-surface-container-low text-on-surface-variant font-bold border-b border-outline-variant/30 uppercase tracking-wider text-[11px]">
                    <th class="p-3.5 w-12 text-center">STT</th>
                    <th class="p-3.5 w-44">Terms</th>
                    <th class="p-3.5 w-48">Nghĩa tiếng Việt</th>
                    <th class="p-3.5 min-w-[220px]">Definition (EN)</th>
                    <th class="p-3.5 min-w-[180px]">Definition (VN)</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-outline-variant/20 bg-surface-container-lowest">
                  ${words.map((w, idx) => `
                    <tr class="hover:bg-surface-container-low/50 transition-colors">
                      <td class="p-3.5 text-center text-outline font-mono">${idx + 1}</td>
                      <td class="p-3.5">
                        <div class="flex items-center gap-2">
                          <span class="font-bold text-primary text-sm">${escapeHtml(w.word)}</span>
                          <button onclick="App.speakWord('${escapeJsString(w.word)}')" class="w-7 h-7 rounded-full bg-primary/10 text-primary hover:bg-primary hover:text-white flex items-center justify-center transition-colors" title="Phát âm">
                            <span class="material-symbols-outlined text-base">volume_up</span>
                          </button>
                        </div>
                      </td>
                      <td class="p-3.5 font-semibold text-on-surface">${escapeHtml(w.meaning || '')}</td>
                      <td class="p-3.5 text-on-surface-variant font-medium leading-relaxed">${escapeHtml(w.example || '')}</td>
                      <td class="p-3.5 text-on-surface-variant italic text-[11px] leading-relaxed">${escapeHtml(w.ipa || '')}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `;
        } else {
          // CÁC LỚP KHÁC: Từ vựng | Phiên âm IPA (UK) | Nghĩa tiếng Việt (đã bỏ cột Ví dụ)
          contentEl.innerHTML = `
            <div class="overflow-x-auto rounded-2xl border border-outline-variant/30 shadow-sm">
              <table class="w-full text-left border-collapse text-xs">
                <thead>
                  <tr class="bg-surface-container-low text-on-surface-variant font-bold border-b border-outline-variant/30 uppercase tracking-wider text-[11px]">
                    <th class="p-3.5 w-12 text-center">STT</th>
                    <th class="p-3.5 w-48">Từ vựng</th>
                    <th class="p-3.5 w-40 font-mono">Phiên âm IPA</th>
                    <th class="p-3.5">Nghĩa tiếng Việt</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-outline-variant/20 bg-surface-container-lowest">
                  ${words.map((w, idx) => `
                    <tr class="hover:bg-surface-container-low/50 transition-colors">
                      <td class="p-3.5 text-center text-outline font-mono">${idx + 1}</td>
                      <td class="p-3.5">
                        <div class="flex items-center gap-2">
                          <span class="font-bold text-primary text-sm">${escapeHtml(w.word)}</span>
                          <button onclick="App.speakWord('${escapeJsString(w.word)}')" class="w-7 h-7 rounded-full bg-primary/10 text-primary hover:bg-primary hover:text-white flex items-center justify-center transition-colors" title="Phát âm">
                            <span class="material-symbols-outlined text-base">volume_up</span>
                          </button>
                        </div>
                      </td>
                      <td class="p-3.5 text-outline font-mono text-[11px]">${escapeHtml(w.ipa || '')}</td>
                      <td class="p-3.5 font-semibold text-on-surface">${escapeHtml(w.meaning || '')}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `;
        }
      }
    }

    if (modal) modal.classList.remove('hidden');
  },

  closeLessonVocabModal() {
    const modal = document.getElementById('lesson-vocab-modal');
    if (modal) modal.classList.add('hidden');
  },

  // =========================================================================
  // KIỂM TRA THEO NHIỀU BÀI HỌC (YÊU CẦU 7 - TẤT CẢ CÁC LỚP)
  // =========================================================================

  openMultiLessonQuizModal(classId = null) {
    const targetClassId = classId 
      ? Number(classId) 
      : Number(state.selectedClassDetailId || state.selectedClassId || state.currentUser?.class_id || 1);
    
    const targetClass = state.classes.find(c => Number(c.id) === targetClassId) || {};
    const lessons = state.lessons.filter(l => Number(l.class_id) === targetClassId);

    if (lessons.length === 0) {
      showToast("Lớp học này chưa có bài học nào để tạo bài kiểm tra!", "warning");
      return;
    }

    const modal = document.getElementById('multi-lesson-quiz-modal');
    const subtitleEl = document.getElementById('multi-quiz-modal-subtitle');
    const listEl = document.getElementById('multi-quiz-lessons-list');

    if (subtitleEl) {
      subtitleEl.textContent = `Lớp: ${targetClass.name || ''} • Chọn các Unit để xáo trộn tổng hợp`;
    }

    if (listEl) {
      listEl.innerHTML = lessons.map(l => {
        const count = state.vocabulary.filter(v => Number(v.lesson_id) === Number(l.id)).length;
        return `
          <label class="flex items-center justify-between p-3 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 cursor-pointer transition-colors">
            <div class="flex items-center gap-3">
              <input type="checkbox" class="multi-quiz-lesson-cb w-4 h-4 rounded text-primary focus:ring-primary" value="${l.id}" data-words="${count}" data-title="${l.title.replace(/"/g, '&quot;')}" checked onchange="App.updateMultiQuizSummary()" />
              <div class="flex flex-col">
                <span class="font-bold text-xs text-on-surface">${l.title}</span>
                <span class="text-[11px] text-outline">Mã bài: #${l.id}</span>
              </div>
            </div>
            <span class="px-2.5 py-0.5 rounded-full text-xs font-bold ${count > 0 ? 'bg-primary/10 text-primary' : 'bg-surface-container-high text-outline'}">
              ${count} từ
            </span>
          </label>
        `;
      }).join('');
    }

    this.updateMultiQuizSummary();
    if (modal) modal.classList.remove('hidden');
  },

  closeMultiLessonQuizModal() {
    const modal = document.getElementById('multi-lesson-quiz-modal');
    if (modal) modal.classList.add('hidden');
  },

  toggleAllMultiQuizLessons(selectAll) {
    const checkboxes = document.querySelectorAll('.multi-quiz-lesson-cb');
    checkboxes.forEach(cb => { cb.checked = Boolean(selectAll); });
    this.updateMultiQuizSummary();
  },

  handleMultiQuizCountTypeChange() {
    const radios = document.getElementsByName('multi-quiz-count-type');
    let selected = 'all';
    for (const r of radios) {
      if (r.checked) { selected = r.value; break; }
    }
    const input = document.getElementById('multi-quiz-custom-count');
    if (input) {
      input.disabled = (selected !== 'custom');
      if (!input.disabled) input.focus();
    }
  },

  updateMultiQuizSummary() {
    const checkboxes = document.querySelectorAll('.multi-quiz-lesson-cb:checked');
    let totalWords = 0;
    checkboxes.forEach(cb => {
      totalWords += Number(cb.dataset.words || 0);
    });

    const unitsEl = document.getElementById('multi-quiz-summary-units');
    const wordsEl = document.getElementById('multi-quiz-summary-words');
    const customCountInput = document.getElementById('multi-quiz-custom-count');

    if (unitsEl) unitsEl.textContent = `${checkboxes.length} bài`;
    if (wordsEl) wordsEl.textContent = `${totalWords} từ`;
    if (customCountInput) {
      customCountInput.max = totalWords || 200;
      if (Number(customCountInput.value) > totalWords && totalWords > 0) {
        customCountInput.value = totalWords;
      }
    }
  },

  async submitStartMultiLessonQuiz() {
    const checkedBoxes = Array.from(document.querySelectorAll('.multi-quiz-lesson-cb:checked'));
    if (checkedBoxes.length === 0) {
      showToast("Vui lòng chọn ít nhất 1 bài học để làm kiểm tra!", "warning");
      return;
    }

    const selectedLessonIds = checkedBoxes.map(cb => Number(cb.value));
    const selectedLessonTitles = checkedBoxes.map(cb => cb.dataset.title || `Bài #${cb.value}`);

    // Lấy toàn bộ từ vựng thuộc các bài học đã chọn
    let combinedVocab = state.vocabulary.filter(v => selectedLessonIds.includes(Number(v.lesson_id)));
    
    if (combinedVocab.length === 0) {
      showToast("Các bài học được chọn chưa có từ vựng nào!", "error");
      return;
    }

    // Xáo trộn toàn bộ từ vựng (Fisher-Yates Shuffle)
    for (let i = combinedVocab.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [combinedVocab[i], combinedVocab[j]] = [combinedVocab[j], combinedVocab[i]];
    }

    // Xác định số lượng câu hỏi
    const radios = document.getElementsByName('multi-quiz-count-type');
    let countType = 'all';
    for (const r of radios) {
      if (r.checked) { countType = r.value; break; }
    }

    let requestedCount = combinedVocab.length;
    if (countType === 'custom') {
      const input = document.getElementById('multi-quiz-custom-count');
      const val = parseInt(input?.value || '', 10);
      if (isNaN(val) || val < 1) {
        showToast("Vui lòng nhập số lượng câu hỏi hợp lệ (ít nhất 1 câu)!", "warning");
        input?.focus();
        return;
      }
      requestedCount = Math.min(combinedVocab.length, val);
    }

    // Tạo mã phiên thi session_code: KIỂM TRA TỔNG HỢP: [Danh sách bài học]
    const lessonsLabel = selectedLessonTitles.join(' + ');
    const sessionCode = `KIỂM TRA TỔNG HỢP: ${lessonsLabel}`;

    this.closeMultiLessonQuizModal();

    // Khởi tạo bài thi với từ vựng xáo trộn và mã phiên thi
    await this.startNewQuiz(null, true, requestedCount, combinedVocab, sessionCode);
  },

  // =========================================================================
  // SINGLE VOCABULARY CREATION & EDITING (STUDENTS & TEACHERS)
  // =========================================================================

  openCreateVocabularyModal(preselectedLessonId = null, preselectedClassId = null) {
    const allowedClasses = this.getManagedClasses(state.currentUser);

    let targetClassId = null;
    if (preselectedLessonId) {
      const targetLesson = state.lessons.find(l => Number(l.id) === Number(preselectedLessonId));
      if (targetLesson) targetClassId = Number(targetLesson.class_id);
    }
    if (!targetClassId && preselectedClassId) {
      targetClassId = Number(preselectedClassId);
    }
    if (!targetClassId) {
      targetClassId = Number(state.selectedClassDetailId || this.getEffectiveClassId());
    }
    if (!allowedClasses.some(c => Number(c.id) === targetClassId) && allowedClasses.length > 0) {
      targetClassId = Number(allowedClasses[0].id);
    }

    const classLessons = state.lessons.filter(l => Number(l.class_id) === Number(targetClassId));

    const classSelect = document.getElementById('input-vocab-class');
    if (classSelect) {
      if (allowedClasses.length > 1) {
        classSelect.disabled = false;
        classSelect.innerHTML = allowedClasses.map(c => 
          `<option value="${c.id}" ${Number(c.id) === targetClassId ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
        ).join('');
      } else {
        const userClass = allowedClasses[0] || state.classes.find(c => Number(c.id) === targetClassId) || state.classes[0];
        classSelect.innerHTML = `<option value="${userClass ? userClass.id : targetClassId}">${escapeHtml(userClass ? userClass.name : 'Lớp của bạn')}</option>`;
        classSelect.disabled = true;
      }
    }

    const lessonSelect = document.getElementById('input-vocab-lesson');
    if (lessonSelect) {
      if (classLessons.length > 0) {
        const activeLessonId = preselectedLessonId || (classLessons.some(l => Number(l.id) === Number(state.selectedLessonId)) ? state.selectedLessonId : (classLessons[classLessons.length - 1]?.id || classLessons[0].id));
        lessonSelect.innerHTML = classLessons.map(l => 
          `<option value="${l.id}" ${Number(l.id) === Number(activeLessonId) ? 'selected' : ''}>${l.title}</option>`
        ).join('');
      } else {
        lessonSelect.innerHTML = `<option value="">(Chưa có Unit - Hệ thống sẽ tự tạo)</option>`;
      }
    }

    // Reset inputs
    const wordInput = document.getElementById('input-vocab-word');
    if (wordInput) {
      wordInput.value = '';
      setTimeout(() => wordInput.focus(), 50);
    }
    const meaningInput = document.getElementById('input-vocab-meaning');
    if (meaningInput) meaningInput.value = '';
    const ipaInput = document.getElementById('input-vocab-ipa');
    if (ipaInput) ipaInput.value = '';
    const defInput = document.getElementById('input-vocab-definition');
    if (defInput) defInput.value = '';
    const grammarCheck = document.getElementById('input-vocab-is-grammar');
    if (grammarCheck) grammarCheck.checked = false;

    // Toggle definition field ONLY for HUST and HUST_CHILD classes
    const targetClass = state.classes.find(c => Number(c.id) === Number(targetClassId));
    const isHUSTOrChild = Boolean(targetClass && (targetClass.category === 'HUST' || targetClass.category === 'HUST_CHILD' || targetClass.id === 11 || targetClass.parent_id === 11));
    const wrapperDef = document.getElementById('wrapper-vocab-definition');
    if (wrapperDef) {
      if (isHUSTOrChild) {
        wrapperDef.classList.remove('hidden');
      } else {
        wrapperDef.classList.add('hidden');
      }
    }

    const modal = document.getElementById('create-vocabulary-modal');
    if (modal) modal.classList.remove('hidden');
  },

  handleVocabModalClassChange(classId, mode = 'create') {
    const targetClassId = Number(classId);
    const classLessons = state.lessons.filter(l => l.class_id === targetClassId);
    const selectId = mode === 'create' ? 'input-vocab-lesson' : 'input-edit-vocab-lesson';
    const lessonSelect = document.getElementById(selectId);
    if (lessonSelect) {
      if (classLessons.length > 0) {
        lessonSelect.innerHTML = classLessons.map(l => `<option value="${l.id}">${escapeHtml(l.title)}</option>`).join('');
      } else {
        lessonSelect.innerHTML = `<option value="1">Unit mặc định</option>`;
      }
    }

    // Toggle definition field ONLY for HUST classes
    const targetClass = state.classes.find(c => Number(c.id) === Number(targetClassId));
    const isHUSTOrChild = Boolean(targetClass && (targetClass.category === 'HUST' || targetClass.category === 'HUST_CHILD' || targetClass.id === 11 || targetClass.parent_id === 11));
    const wrapperDef = document.getElementById(mode === 'create' ? 'wrapper-vocab-definition' : 'wrapper-edit-vocab-definition');
    if (wrapperDef) {
      if (isHUSTOrChild) {
        wrapperDef.classList.remove('hidden');
      } else {
        wrapperDef.classList.add('hidden');
      }
    }
  },

  async autoLookupCreateVocabIpa() {
    const classId = Number(document.getElementById('input-vocab-class')?.value || state.selectedClassDetailId || this.getEffectiveClassId());
    if (this.isHUSTClass(classId)) return;
    const word = document.getElementById('input-vocab-word')?.value?.trim();
    const ipaInput = document.getElementById('input-vocab-ipa');
    if (!word || !ipaInput || ipaInput.value.trim()) return;

    const ukIpa = await DictionaryService.lookupUkIpa(word);
    // Chỉ điền nếu ô từ vẫn giữ nguyên giá trị và ô IPA vẫn đang trống
    if (ukIpa && document.getElementById('input-vocab-word')?.value?.trim() === word && !ipaInput.value.trim()) {
      ipaInput.value = ukIpa;
    }
  },

  async autoLookupEditVocabIpa() {
    const id = Number(document.getElementById('input-edit-vocab-id')?.value);
    const currentItem = state.vocabulary.find(v => Number(v.id) === id);
    if (currentItem && this.isHUSTClass(currentItem.class_id)) return;
    const word = document.getElementById('input-edit-vocab-word')?.value?.trim();
    const ipaInput = document.getElementById('input-edit-vocab-ipa');
    if (!word || !ipaInput || ipaInput.value.trim()) return;

    const ukIpa = await DictionaryService.lookupUkIpa(word);
    if (ukIpa && document.getElementById('input-edit-vocab-word')?.value?.trim() === word && !ipaInput.value.trim()) {
      ipaInput.value = ukIpa;
    }
  },

  async autoEnrichCreateVocab() {
    const wordInput = document.getElementById('input-vocab-word');
    const word = wordInput?.value?.trim();
    if (!word) {
      showToast("Vui lòng nhập từ tiếng Anh trước khi tra IPA!", "error");
      wordInput?.focus();
      return;
    }

    const btn = document.getElementById('btn-ai-enrich-create');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = `<span class="material-symbols-outlined text-sm animate-spin">progress_activity</span> <span>Đang tra...</span>`;
    }

    try {
      const ipaInput = document.getElementById('input-vocab-ipa');
      const meaningInput = document.getElementById('input-vocab-meaning');
      const grammarCheck = document.getElementById('input-vocab-is-grammar');

      // 1. Ưu tiên gọi thẳng Free Dictionary API (miễn phí, tốc độ cao, chuẩn Anh-Anh UK)
      let foundIpa = await DictionaryService.lookupUkIpa(word);
      if (foundIpa && ipaInput) {
        ipaInput.value = foundIpa;
      }

      // 2. Chỉ gọi Gemini dự phòng nếu chưa có nghĩa tiếng Việt hoặc từ điển chưa có IPA (cụm ngữ pháp)
      const needMeaning = Boolean(meaningInput && !meaningInput.value.trim());
      if (!foundIpa || needMeaning) {
        try {
          const result = await GeminiService.enrichVocabulary(word, meaningInput?.value?.trim() || "");
          if (result) {
            if (meaningInput && !meaningInput.value.trim() && result.meaning) {
              meaningInput.value = result.meaning;
            }
            if (!foundIpa && ipaInput && result.ipa) {
              ipaInput.value = result.ipa;
              foundIpa = result.ipa;
            }
            if (grammarCheck && typeof result.is_grammar === 'boolean') {
              grammarCheck.checked = result.is_grammar;
            }
          }
        } catch (aiErr) {
          console.warn("Gemini fallback skipped:", aiErr);
        }
      }

      if (foundIpa) {
        showToast(`Đã cập nhật IPA chuẩn UK: ${foundIpa} ✨`, "success");
      } else {
        showToast("Không tìm thấy phiên âm trong từ điển miễn phí cho từ/cụm này, bạn có thể tự nhập IPA.", "warning");
      }
    } catch (err) {
      console.warn("Lookup IPA failed:", err);
      showToast("Không thể tra từ điển lúc này, vui lòng thử lại hoặc tự nhập tay.", "error");
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = `<span class="material-symbols-outlined text-sm">menu_book</span> <span>Tra IPA UK</span>`;
      }
    }
  },

  async handleCreateSingleVocabulary(e) {
    e.preventDefault();
    const classId = Number(document.getElementById('input-vocab-class')?.value || state.selectedClassDetailId || this.getEffectiveClassId());
    const allowedClasses = this.getManagedClasses(state.currentUser);
    if (!allowedClasses.some(c => Number(c.id) === classId)) {
      showToast("Bạn không có quyền thêm từ vựng vào lớp học này!", "error");
      return;
    }
    const lessonVal = document.getElementById('input-vocab-lesson')?.value;
    const lessonId = lessonVal ? Number(lessonVal) : (state.selectedLessonId || null);
    const word = document.getElementById('input-vocab-word')?.value?.trim();
    const meaning = document.getElementById('input-vocab-meaning')?.value?.trim();
    let ipa = document.getElementById('input-vocab-ipa')?.value?.trim() || "";
    const isGrammar = Boolean(document.getElementById('input-vocab-is-grammar')?.checked);

    if (!word || !meaning) {
      showToast("Vui lòng nhập từ vựng và nghĩa tiếng Việt!", "error");
      return;
    }

    try {
      const targetClass = state.classes.find(c => Number(c.id) === Number(classId));
      const isHUSTOrChild = Boolean(targetClass && (targetClass.category === 'HUST' || targetClass.category === 'HUST_CHILD' || targetClass.id === 11 || targetClass.parent_id === 11));
      const definition = document.getElementById('input-vocab-definition')?.value?.trim() || "";
      const finalExample = isHUSTOrChild ? definition : "";

      // Tự động gọi Free Dictionary API lấy IPA chuẩn Anh-Anh (UK) nếu người dùng để trống IPA ở lớp thường
      if (!isHUSTOrChild && !ipa) {
        const autoUkIpa = await DictionaryService.lookupUkIpa(word);
        if (autoUkIpa) ipa = autoUkIpa;
      }

      const item = await SupabaseService.addVocabulary({
        class_id: classId,
        lesson_id: lessonId,
        word: word,
        meaning: meaning,
        ipa: ipa,
        example: finalExample,
        definition: isHUSTOrChild ? definition : "",
        is_grammar: isGrammar
      });

      showToast(`Đã thêm từ "${word}"${ipa && !isHUSTOrChild ? ` (${ipa})` : ''} thành công! 🎉`, "success");
      this.closeModal('create-vocabulary-modal');
      const defInput = document.getElementById('input-vocab-definition');
      if (defInput) defInput.value = '';
      const wordInput = document.getElementById('input-vocab-word');
      if (wordInput) wordInput.value = '';
      const meanInput = document.getElementById('input-vocab-meaning');
      if (meanInput) meanInput.value = '';
      const ipaInput = document.getElementById('input-vocab-ipa');
      if (ipaInput) ipaInput.value = '';

      await this.loadAllData();
      if (item && item.lesson_id) {
        state.selectedLessonId = item.lesson_id;
      }
      this.updateStudyList();
      this.render();
    } catch (err) {
      showToast("Lỗi khi thêm từ vựng: " + err.message, "error");
    }
  },

  openEditVocabularyModal(vocabId) {
    const item = state.vocabulary.find(v => Number(v.id) === Number(vocabId));
    if (!item) {
      showToast("Không tìm thấy từ vựng này!", "error");
      return;
    }
    const allowedClasses = this.getManagedClasses(state.currentUser);
    if (!allowedClasses.some(c => Number(c.id) === Number(item.class_id))) {
      showToast("Bạn không có quyền chỉnh sửa từ vựng của lớp học này!", "error");
      return;
    }

    const itemClass = state.classes.find(c => Number(c.id) === Number(item.class_id)) || state.classes[0];
    const isHUSTOrChild = Boolean(itemClass && (itemClass.category === 'HUST' || itemClass.category === 'HUST_CHILD' || itemClass.id === 11 || itemClass.parent_id === 11));
    const classLessons = state.lessons.filter(l => Number(l.class_id) === Number(item.class_id));

    const idInput = document.getElementById('input-edit-vocab-id');
    if (idInput) idInput.value = item.id;
    
    const classNameInput = document.getElementById('input-edit-vocab-class-name');
    if (classNameInput) classNameInput.value = itemClass ? itemClass.name : `Lớp #${item.class_id}`;
    
    const lessonSelect = document.getElementById('input-edit-vocab-lesson');
    if (lessonSelect) {
      if (classLessons.length > 0) {
        lessonSelect.innerHTML = classLessons.map(l => 
          `<option value="${l.id}" ${Number(l.id) === Number(item.lesson_id) ? 'selected' : ''}>${l.title}</option>`
        ).join('');
      } else {
        lessonSelect.innerHTML = `<option value="${item.lesson_id || ''}">Unit #${item.lesson_id || 1}</option>`;
      }
    }

    const wordInput = document.getElementById('input-edit-vocab-word');
    if (wordInput) wordInput.value = item.word || "";
    
    const meaningInput = document.getElementById('input-edit-vocab-meaning');
    if (meaningInput) meaningInput.value = item.meaning || "";
    
    const ipaInput = document.getElementById('input-edit-vocab-ipa');
    if (ipaInput) ipaInput.value = item.ipa || "";
    
    const defInput = document.getElementById('input-edit-vocab-definition');
    if (defInput) defInput.value = isHUSTOrChild ? (item.definition || item.example || item.en || "") : "";

    // Toggle definition field ONLY for HUST classes
    const wrapperEditDef = document.getElementById('wrapper-edit-vocab-definition');
    if (wrapperEditDef) {
      if (isHUSTOrChild) {
        wrapperEditDef.classList.remove('hidden');
      } else {
        wrapperEditDef.classList.add('hidden');
      }
    }

    const grammarCheck = document.getElementById('input-edit-vocab-is-grammar');
    if (grammarCheck) grammarCheck.checked = Boolean(item.is_grammar);

    const deleteBtn = document.getElementById('btn-edit-vocab-delete');
    if (deleteBtn) {
      deleteBtn.onclick = () => {
        this.closeModal('edit-vocabulary-modal');
        this.deleteVocabulary(item.id, item.word);
      };
    }

    const modal = document.getElementById('edit-vocabulary-modal');
    if (modal) modal.classList.remove('hidden');
  },

  async autoEnrichEditVocab() {
    const wordInput = document.getElementById('input-edit-vocab-word');
    const word = wordInput?.value?.trim();
    if (!word) {
      showToast("Vui lòng nhập từ tiếng Anh trước!", "error");
      return;
    }

    const btn = document.getElementById('btn-ai-enrich-edit');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = `<span class="material-symbols-outlined text-sm animate-spin">progress_activity</span> <span>Đang tra...</span>`;
    }

    try {
      const ipaInput = document.getElementById('input-edit-vocab-ipa');
      const grammarCheck = document.getElementById('input-edit-vocab-is-grammar');

      // 1. Gọi thẳng Free Dictionary API lấy IPA chuẩn Anh-Anh (UK)
      let foundIpa = await DictionaryService.lookupUkIpa(word);
      if (foundIpa && ipaInput) {
        ipaInput.value = foundIpa;
      }

      // 2. Dự phòng Gemini nếu từ điển miễn phí không có (cụm ngữ pháp)
      if (!foundIpa) {
        try {
          const result = await GeminiService.enrichVocabulary(word);
          if (result && result.ipa && ipaInput) {
            ipaInput.value = result.ipa;
            foundIpa = result.ipa;
          }
          if (grammarCheck && typeof result?.is_grammar === 'boolean') {
            grammarCheck.checked = result.is_grammar;
          }
        } catch (aiErr) {
          console.warn("Gemini edit fallback skipped:", aiErr);
        }
      }

      if (foundIpa) {
        showToast(`Đã cập nhật lại IPA chuẩn UK: ${foundIpa} ✨`, "success");
      } else {
        showToast("Không tìm thấy phiên âm trong từ điển cho từ/cụm này.", "warning");
      }
    } catch (err) {
      console.warn(err);
      showToast("Không thể tra từ điển lúc này.", "error");
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = `<span class="material-symbols-outlined text-sm">menu_book</span> <span>Tra IPA UK</span>`;
      }
    }
  },

  async handleSaveEditVocabulary(e) {
    e.preventDefault();
    const id = Number(document.getElementById('input-edit-vocab-id')?.value);
    const lessonVal = document.getElementById('input-edit-vocab-lesson')?.value;
    const lessonId = (lessonVal && !isNaN(Number(lessonVal))) ? Number(lessonVal) : null;
    const word = document.getElementById('input-edit-vocab-word')?.value?.trim();
    const meaning = document.getElementById('input-edit-vocab-meaning')?.value?.trim();
    let ipa = document.getElementById('input-edit-vocab-ipa')?.value?.trim() || "";
    const definition = document.getElementById('input-edit-vocab-definition')?.value?.trim() || "";
    const isGrammar = Boolean(document.getElementById('input-edit-vocab-is-grammar')?.checked);

    if (!id || !word || !meaning) {
      showToast("Vui lòng điền đầy đủ từ vựng và nghĩa tiếng Việt!", "error");
      return;
    }

    const currentItem = state.vocabulary.find(v => Number(v.id) === Number(id));
    const allowedClasses = this.getManagedClasses(state.currentUser);
    if (currentItem && !allowedClasses.some(c => Number(c.id) === Number(currentItem.class_id))) {
      showToast("Bạn không có quyền chỉnh sửa từ vựng của lớp học này!", "error");
      return;
    }
    const targetClass = state.classes.find(c => Number(c.id) === Number(currentItem?.class_id));
    const isHUSTOrChild = Boolean(targetClass && (targetClass.category === 'HUST' || targetClass.category === 'HUST_CHILD' || targetClass.id === 11 || targetClass.parent_id === 11));

    // Tự động lấy IPA chuẩn UK nếu người dùng để trống ở lớp thường
    if (!isHUSTOrChild && !ipa) {
      const autoUkIpa = await DictionaryService.lookupUkIpa(word);
      if (autoUkIpa) ipa = autoUkIpa;
    }

    const example = isHUSTOrChild ? definition : "";

    try {
      const payloadToUpdate = {
        word: word,
        meaning: meaning,
        ipa: ipa,
        example: example,
        definition: isHUSTOrChild ? definition : "",
        is_grammar: isGrammar
      };
      if (lessonId && !isNaN(lessonId)) {
        payloadToUpdate.lesson_id = lessonId;
      }

      await SupabaseService.updateVocabulary(id, payloadToUpdate);

      // Update local state
      const idx = state.vocabulary.findIndex(v => Number(v.id) === Number(id));
      if (idx !== -1) {
        state.vocabulary[idx] = {
          ...state.vocabulary[idx],
          ...(lessonId ? { lesson_id: lessonId } : {}),
          word,
          meaning,
          ipa,
          example,
          definition: isHUSTOrChild ? definition : (state.vocabulary[idx].definition || ""),
          en: isHUSTOrChild ? definition : (state.vocabulary[idx].en || example),
          is_grammar: isGrammar
        };
      }
      this.updateStudyList();

      showToast(`Đã lưu thay đổi từ "${word}" thành công! 🎉`, "success");
      this.closeModal('edit-vocabulary-modal');
      this.render();
    } catch (err) {
      console.error("Lỗi khi lưu chỉnh sửa từ:", err);
      showToast("Lỗi khi lưu chỉnh sửa từ: " + (err.message || err), "error");
    }
  },

  async deleteVocabulary(id, word = null) {
    const found = state.vocabulary.find(v => Number(v.id) === Number(id));
    const allowedClasses = this.getManagedClasses(state.currentUser);
    if (found && !allowedClasses.some(c => Number(c.id) === Number(found.class_id))) {
      showToast("Bạn không có quyền xóa từ vựng của lớp học này!", "error");
      return;
    }
    const displayWord = word || found?.word || `#${id}`;
    if (!confirm(`Bạn có chắc chắn muốn xóa từ "${displayWord}" khỏi lớp học này?`)) return;
    try {
      await SupabaseService.deleteVocabulary(id);
      showToast(`Đã xóa từ "${displayWord}" thành công!`, "success");
      await this.loadAllData();
      this.render();
    } catch (e) {
      showToast("Lỗi khi xóa từ: " + e.message, "error");
    }
  },

  closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) modal.classList.add('hidden');
  },

  async openSessionDetailsModal(sessionId) {
    const modal = document.getElementById('session-details-modal');
    const content = document.getElementById('session-details-content');
    if (!modal || !content) return;

    content.innerHTML = `
      <div class="py-12 text-center text-outline">
        <div class="inline-block w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin mb-2"></div>
        <p class="text-xs">Đang tải chi tiết bài làm...</p>
      </div>
    `;
    modal.classList.remove('hidden');

    try {
      const details = await SupabaseService.getTestSessionDetails(sessionId);
      const session = state.testSessions.find(s => s.id === Number(sessionId));

      if (!details || details.length === 0) {
        content.innerHTML = `
          <div class="p-8 text-center text-outline text-xs">
            Không tìm thấy dữ liệu chi tiết các câu hỏi của bài thi này.
          </div>
        `;
        return;
      }

      content.innerHTML = `
        <div class="p-2 space-y-4">
          ${session ? `
            <div class="p-3 bg-surface-container-low rounded-xl border border-outline-variant/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div>
                <div class="flex items-center gap-2 mb-1">
                  <span class="font-bold text-primary text-sm">${this.formatSessionCode(session)}</span>
                  <span class="text-[10px] text-outline font-mono bg-surface-container px-2 py-0.5 rounded">#TEST-${session.id}</span>
                </div>
                <span class="font-bold text-on-surface">Điểm số: <strong class="text-primary">${session.score_percentage}%</strong></span>
                <span class="mx-2 text-outline">•</span>
                <span class="text-green-700 font-bold">${session.correct_count} đúng</span> / <span class="text-error font-medium">${session.wrong_count} sai</span>
              </div>
              <div class="text-outline">
                Thời gian làm: <strong>${session.duration_seconds}s</strong>
              </div>
            </div>
          ` : ''}

          <div class="space-y-3">
            ${details.map((d, idx) => {
              const wordText = d.vocabulary ? d.vocabulary.word : (d.word_id ? `Từ #${d.word_id}` : 'Câu hỏi');
              const meaningText = d.vocabulary ? d.vocabulary.meaning : '';
              return `
                <div class="p-4 rounded-xl border ${d.is_correct ? 'border-green-200 bg-green-50/50' : 'border-red-200 bg-red-50/50'} text-xs">
                  <div class="flex items-center justify-between mb-1.5">
                    <span class="font-bold ${d.is_correct ? 'text-green-800' : 'text-red-800'} flex items-center gap-1.5">
                      <span class="material-symbols-outlined text-base">${d.is_correct ? 'check_circle' : 'cancel'}</span>
                      <span>Câu ${idx + 1}: <strong>${escapeHtml(wordText)}</strong> ${meaningText ? `(${escapeHtml(meaningText)})` : ''}</span>
                    </span>
                    <span class="font-mono text-[11px] px-2 py-0.5 rounded-full ${d.is_correct ? 'bg-green-100 text-green-800 font-bold' : 'bg-red-100 text-red-800 font-bold'}">
                      ${d.is_correct ? 'ĐÚNG' : 'SAI'}
                    </span>
                  </div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2 pt-2 border-t border-outline-variant/20">
                    <div>
                      <span class="text-outline text-[11px] block">Học sinh trả lời:</span>
                      <p class="font-mono font-bold ${d.is_correct ? 'text-green-700' : 'text-red-600'}">${escapeHtml(d.user_answer || '(bỏ trống)')}</p>
                    </div>
                    <div>
                      <span class="text-outline text-[11px] block">Đáp án chính xác:</span>
                      <p class="font-mono font-bold text-green-800">${escapeHtml(d.correct_answer || (d.vocabulary ? d.vocabulary.word : '--'))}</p>
                    </div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    } catch (e) {
      content.innerHTML = `
        <div class="p-6 text-center text-error text-xs">
          Lỗi khi tải chi tiết bài làm: ${e.message}
        </div>
      `;
    }
  },

  // =========================================================================
  // FLASHCARD 3D LOGIC
  // =========================================================================

  flipFlashcard() {
    state.flashcardFlipped = !state.flashcardFlipped;
    if (state.flashcardFlipped && state.flashcardCardsViewed === 0) {
      state.flashcardCardsViewed = 1;
    }
    const cardEl = document.getElementById('main-flashcard');
    if (cardEl) {
      if (state.flashcardFlipped) {
        cardEl.classList.add('is-flipped');
      } else {
        cardEl.classList.remove('is-flipped');
      }
    }
  },

  reviewLaterFlashcard() {
    if (state.studyList.length === 0) return;
    state.flashcardCardsViewed = (state.flashcardCardsViewed || 0) + 1;
    const currentWord = state.studyList[state.flashcardIndex];

    if (currentWord) {
      // Xóa khỏi danh sách đã thuộc nếu trước đó từng đánh dấu
      if (state.knownWords.has(currentWord.id)) {
        state.knownWords.delete(currentWord.id);
        this.saveKnownWords();
      }
      if (!state.flashcardReviewIds) state.flashcardReviewIds = new Set();
      state.flashcardReviewIds.add(currentWord.id);

      // Đưa thẻ này quay lại cuối vòng ôn (nếu bộ từ có > 1 thẻ và phần cuối chưa phải chính thẻ đó)
      const lastItem = state.studyList[state.studyList.length - 1];
      if (!lastItem || lastItem.id !== currentWord.id || state.studyList.length === 1) {
        state.studyList.push({ ...currentWord, _isReviewCard: true });
      }
      showToast(`Đã đưa "${currentWord.word}" vào cuối vòng để ôn lại!`, "info");
    }

    state.flashcardFlipped = false;
    const cardEl = document.getElementById('main-flashcard');
    if (cardEl) cardEl.classList.remove('is-flipped');

    if (state.flashcardIndex < state.studyList.length - 1) {
      state.flashcardIndex += 1;
    } else {
      state.flashcardIndex = 0;
    }
    this.render();

    const newWord = state.studyList[state.flashcardIndex];
    if (newWord && newWord.word) {
      setTimeout(() => this.speakWord(newWord.word), 50);
    }
  },

  nextFlashcard(isKnown = false) {
    if (state.studyList.length === 0) return;
    state.flashcardCardsViewed = (state.flashcardCardsViewed || 0) + 1;

    const currentWord = state.studyList[state.flashcardIndex];
    if (isKnown && currentWord) {
      state.knownWords.add(currentWord.id);
      this.saveKnownWords();
      if (state.flashcardReviewIds) state.flashcardReviewIds.delete(currentWord.id);
      state.flashcardCardsMastered = (state.flashcardCardsMastered || 0) + 1;
    }

    state.flashcardFlipped = false;
    const cardEl = document.getElementById('main-flashcard');
    if (cardEl) cardEl.classList.remove('is-flipped');

    if (state.flashcardIndex < state.studyList.length - 1) {
      state.flashcardIndex += 1;
    } else {
      const uniqueCount = new Set(state.studyList.map(w => w.id)).size;
      const pronoun = state.currentUser?.role === 'student' ? 'em' : 'bạn';
      showToast(`Chúc mừng ${pronoun} đã hoàn thành vòng ôn ${uniqueCount} từ vựng! 🎉`, "success");
      this.finishFlashcardSession();
      this.updateStudyList();
      state.flashcardIndex = 0;
      state.flashcardStartTime = Date.now();
    }
    this.render();

    // Tự động phát âm thanh khi chuyển thẻ (Áp dụng cho tất cả các lớp)
    const newWord = state.studyList[state.flashcardIndex];
    if (newWord && newWord.word) {
      setTimeout(() => {
        this.speakWord(newWord.word);
      }, 50);
    }
  },

  prevFlashcard() {
    if (state.flashcardIndex > 0) {
      state.flashcardFlipped = false;
      state.flashcardIndex -= 1;
      this.render();

      // Tự động phát âm thanh khi lướt về thẻ trước (Áp dụng cho tất cả các lớp)
      const newWord = state.studyList[state.flashcardIndex];
      if (newWord && newWord.word) {
        setTimeout(() => {
          this.speakWord(newWord.word);
        }, 50);
      }
    }
  },

  // =========================================================================
  // QUIZ ENGINE (3 FORMATS & REAL-TIME CHECK)
  // =========================================================================

  startRandomClassQuiz() {
    const targetClassId = this.getEffectiveClassId();
    const classVocab = state.vocabulary.filter(v => Number(v.class_id) === targetClassId);
    if (classVocab.length === 0) {
      showToast("Lớp học này chưa có từ vựng để kiểm tra!", "error");
      return;
    }
    const maxWords = classVocab.length;
    let numStr = prompt(`Nhập số lượng từ bạn muốn kiểm tra ngẫu nhiên (Tối đa ${maxWords} từ):`, Math.min(maxWords, 10));
    if (numStr === null) return;
    let num = parseInt(numStr, 10);
    if (isNaN(num) || num <= 0) {
      num = Math.min(maxWords, 10);
    }
    this.startNewQuiz(null, true, Math.min(maxWords, num));
  },

  async retryWrongQuizQuestions() {
    const res = state.lastQuizResult;
    if (!res || !Array.isArray(res.details)) {
      showToast("Không có dữ liệu bài thi gần nhất!", "warning");
      return;
    }
    const wrongWordIds = Array.from(new Set(
      res.details.filter(d => !d.is_correct && d.word_id).map(d => Number(d.word_id))
    ));
    let wrongVocab = state.vocabulary.filter(v => wrongWordIds.includes(Number(v.id)));
    if (wrongVocab.length === 0) {
      showToast("Không tìm thấy từ làm sai để ôn lại!", "info");
      return;
    }
    await this.startNewQuiz(null, true, wrongVocab.length, wrongVocab, `ÔN LẠI ${wrongVocab.length} TỪ LÀM SAI`);
  },

  async startNewQuiz(lessonId = null, isRandom = false, requestedNumQuestions = null, customVocabList = null, customSessionCode = null) {
    if (isRandom && !requestedNumQuestions && !customVocabList) {
      this.startRandomClassQuiz();
      return;
    }

    const targetClassId = Number(state.selectedClassDetailId || this.getEffectiveClassId());
    const classVocab = state.vocabulary.filter(v => Number(v.class_id) === targetClassId);
    
    let targetVocab = customVocabList ? [...customVocabList] : classVocab;
    if (targetVocab.length === 0) {
      showToast("Lớp học này chưa có từ vựng để tạo bài thi!", "error");
      return;
    }

    // Thiết lập trạng thái bài thi vào state
    state.quizLessonId = (lessonId && !isRandom && !customVocabList) ? Number(lessonId) : null;
    state.quizIsRandom = Boolean(isRandom) || (!lessonId && !customVocabList);
    state.quizRequestedCount = requestedNumQuestions ? Number(requestedNumQuestions) : null;
    state.isSubmittingQuiz = false;

    let sessionCode = customSessionCode || "";

    if (!sessionCode) {
      if (state.quizLessonId && !state.quizIsRandom) {
        targetVocab = classVocab.filter(v => Number(v.lesson_id) === Number(state.quizLessonId));
        if (targetVocab.length === 0) {
          showToast("Bài học này chưa có từ vựng nào để kiểm tra!", "error");
          return;
        }
        const lesson = (state.lessons || []).find(l => Number(l.id) === Number(state.quizLessonId));
        const lessonTitle = lesson ? lesson.title : `Bài học #${state.quizLessonId}`;
        sessionCode = lessonTitle;
      } else {
        const numQuestions = requestedNumQuestions && requestedNumQuestions > 0 ? requestedNumQuestions : Math.min(targetVocab.length, 10);
        sessionCode = `KIỂM TRA NGẪU NHIÊN ${numQuestions} TỪ`;
      }
    }

    state.quizSessionCode = sessionCode;

    const isHust = this.isHUSTClass(targetClassId);
    let questions = [];

    if (isHust) {
      // HUST: chỉ lấy các thuật ngữ có Definition (EN) hoặc Nghĩa tiếng Việt (không làm lộ đáp án v.word)
      let vocabToTest = targetVocab.filter(v => (v.example && v.example.trim()) || (v.meaning && v.meaning.trim()));
      if (vocabToTest.length === 0) {
        showToast("Các thuật ngữ chưa có Definition (EN) hoặc Nghĩa tiếng Việt để tạo đề kiểm tra!", "error");
        return;
      }
      // Xáo trộn từ vựng (Fisher-Yates)
      for (let i = vocabToTest.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [vocabToTest[i], vocabToTest[j]] = [vocabToTest[j], vocabToTest[i]];
      }

      if (requestedNumQuestions && requestedNumQuestions > 0 && requestedNumQuestions < vocabToTest.length) {
        vocabToTest = vocabToTest.slice(0, requestedNumQuestions);
      }

      questions = vocabToTest.map(v => ({
        type: 'hust_def_to_term',
        word: v.word,
        meaning: v.meaning,
        definition_en: v.example || '',
        definition_vn: v.ipa || '',
        question: (v.example && v.example.trim()) ? v.example.trim() : `Định nghĩa (tiếng Việt): ${v.meaning}`,
        correct_answer: (v.word || '').trim(),
        word_id: v.id,
        explanation: `${v.word}: ${v.meaning || ''}${v.example ? ` | ${v.example}` : ''}`
      }));
    } else {
      let numQuestions = state.quizIsRandom 
        ? (requestedNumQuestions && requestedNumQuestions > 0 ? Math.min(targetVocab.length, requestedNumQuestions) : Math.min(targetVocab.length, 10)) 
        : targetVocab.length;
      // Truyền thêm classVocab làm pool đáp án nhiễu khi bài học ít hơn 4 từ
      questions = await GeminiService.generateMultiFormatQuiz(targetVocab, numQuestions, classVocab);
    }

    showToast(`Đang tạo bài kiểm tra: ${sessionCode}...`, "info");
    
    state.currentQuiz = questions.map(q => ({
      ...q,
      user_answer: "",
      is_checked: false,
      is_correct: false
    }));

    state.quizIndex = 0;
    state.quizTimer = 0;
    
    if (state.quizTimerInterval) clearInterval(state.quizTimerInterval);
    state.quizTimerInterval = setInterval(() => {
      state.quizTimer += 1;
      const timerEl = document.getElementById('quiz-timer-display');
      if (timerEl) {
        const mins = Math.floor(state.quizTimer / 60).toString().padStart(2, '0');
        const secs = (state.quizTimer % 60).toString().padStart(2, '0');
        timerEl.textContent = `${mins}:${secs}`;
      }
    }, 1000);

    this.switchTab('quiz');
  },

  updateQuizTextInput(value) {
    const currentQ = state.currentQuiz[state.quizIndex];
    if (currentQ && !currentQ.is_checked) {
      currentQ.user_answer = value;
    }
  },

  selectQuizOption(optionIdx) {
    const currentQ = state.currentQuiz[state.quizIndex];
    if (!currentQ || currentQ.is_checked) return;

    currentQ.user_answer = optionIdx;
    this.checkCurrentQuestion();
  },

  checkCurrentQuestion() {
    const currentQ = state.currentQuiz[state.quizIndex];
    if (!currentQ || currentQ.is_checked) return;

    const isMultipleChoice = currentQ.type.startsWith('multiple_choice') || currentQ.type === 'multiple_choice';
    if (isMultipleChoice) {
      if (currentQ.user_answer === "" || currentQ.user_answer === undefined || currentQ.user_answer === null) {
        showToast("Vui lòng chọn 1 đáp án trước khi kiểm tra!", "warning");
        return;
      }
    } else {
      const rawTyping = String(currentQ.user_answer || "").trim();
      if (!rawTyping) {
        showToast("Vui lòng nhập đáp án trước khi kiểm tra!", "warning");
        document.getElementById('quiz-text-input')?.focus();
        return;
      }
    }

    let isCorrect = false;

    if (currentQ.type === 'hust_def_to_term') {
      const userText = cleanString(currentQ.user_answer || '');
      const expectedText = cleanString(currentQ.correct_answer || currentQ.word || '');
      isCorrect = userText.length > 0 && userText === expectedText;
    } else if (currentQ.type === 'type_en') {
      const userText = cleanString(currentQ.user_answer);
      const expectedText = cleanString(currentQ.word);
      isCorrect = userText.length > 0 && userText === expectedText;
    } else if (currentQ.type === 'type_vi') {
      isCorrect = gradeVietnameseAnswer(currentQ.user_answer, currentQ.meaning);
    } else {
      isCorrect = Number(currentQ.user_answer) === Number(currentQ.correct_index);
    }

    currentQ.is_checked = true;
    currentQ.is_correct = isCorrect;

    if (currentQ.word) {
      audioService.speak(currentQ.word);
    }

    this.render();

    setTimeout(() => {
      document.getElementById('quiz-next-btn')?.focus();
    }, 100);
  },

  nextQuizQuestion() {
    if (state.quizIndex < state.currentQuiz.length - 1) {
      state.quizIndex += 1;
      this.render();
      setTimeout(() => {
        document.getElementById('quiz-text-input')?.focus();
      }, 100);
    } else {
      this.submitQuiz();
    }
  },

  prevQuizQuestion() {
    if (state.quizIndex > 0) {
      state.quizIndex -= 1;
      this.render();
    }
  },

  async submitQuiz() {
    if (state.isSubmittingQuiz) return;
    state.isSubmittingQuiz = true;
    if (state.quizTimerInterval) clearInterval(state.quizTimerInterval);

    let correct = 0;
    let wrong = 0;
    let skipped = 0;
    const details = [];

    state.currentQuiz.forEach((q) => {
      if (!q.is_checked) {
        skipped += 1;
      } else if (q.is_correct) {
        correct += 1;
      } else {
        wrong += 1;
      }

      let userAnsDisplay = q.user_answer;
      if (q.type.startsWith('multiple_choice') || q.type === 'multiple_choice') {
        userAnsDisplay = q.user_answer !== "" && q.options[q.user_answer] ? q.options[q.user_answer] : "Chưa chọn";
      }

      details.push({
        word_id: q.word_id || q.id,
        user_answer: userAnsDisplay || "Bỏ trống",
        correct_answer: q.correct_answer || q.word,
        is_correct: Boolean(q.is_correct),
        is_skipped: !q.is_checked,
        question: q.question,
        explanation: q.explanation
      });
    });

    const total = state.currentQuiz.length;
    const scorePct = total > 0 ? Math.round((correct / total) * 100) : 0;

    const targetClassId = Number(state.selectedClassDetailId || this.getEffectiveClassId());
    const studentName = state.currentUser?.full_name || state.currentUser?.name || '';
    const studentId = state.currentUser?.id || null;

    let finalSessionCode = state.quizSessionCode;
    let lessonTitle = "";
    if (state.quizSessionCode && (state.quizSessionCode.startsWith('KIỂM TRA TỔNG HỢP') || state.quizSessionCode.startsWith('ÔN LẠI'))) {
      finalSessionCode = state.quizSessionCode;
    } else if (state.quizLessonId && !state.quizIsRandom) {
      const lesson = (state.lessons || []).find(l => Number(l.id) === Number(state.quizLessonId));
      lessonTitle = lesson ? lesson.title : `Bài học #${state.quizLessonId}`;
      finalSessionCode = lessonTitle;
    } else {
      const wordCount = state.quizRequestedCount || total;
      finalSessionCode = `KIỂM TRA NGẪU NHIÊN ${wordCount} TỪ`;
    }

    const sessionRecord = {
      user_id: studentId,
      student_name: studentName,
      class_id: targetClassId,
      session_type: state.quizIsRandom ? 'random' : 'lesson_based',
      test_scope: {
        lesson_id: state.quizIsRandom ? null : state.quizLessonId,
        lesson_title: lessonTitle,
        session_code: finalSessionCode,
        is_random: Boolean(state.quizIsRandom),
        num_words: state.quizRequestedCount || total,
        student_id: studentId,
        student_name: studentName
      },
      total_questions: total,
      correct_count: correct,
      wrong_count: wrong,
      skipped_count: skipped,
      score_percentage: scorePct,
      duration_seconds: state.quizTimer || 0
    };

    try {
      const savedSession = await SupabaseService.saveTestSession(sessionRecord, details);
      state.lastQuizResult = {
        ...sessionRecord,
        id: savedSession.id,
        details: details
      };
      await this.loadAllData();
      await this.recordRealtimeActivity();
      this.switchTab('quiz_result');
    } catch (err) {
      console.error(err);
      state.lastQuizResult = { ...sessionRecord, details };
      await this.recordRealtimeActivity();
      this.switchTab('quiz_result');
    } finally {
      state.isSubmittingQuiz = false;
    }
  },

  // =========================================================================
  // GIA SƯ AI QUANG SON
  // =========================================================================

  async sendTutorMessage(e) {
    if (e) e.preventDefault();
    const input = document.getElementById('tutor-chat-input');
    if (!input || !input.value.trim() || state.isTutorTyping) return;

    const userText = input.value.trim();
    input.value = "";

    state.chatMessages.push({ sender: 'user', text: userText });
    state.isTutorTyping = true;
    this.render();

    this.scrollChatToBottom();

    try {
      const reply = await GeminiService.askTutor(userText, state.chatMessages);
      state.chatMessages.push({ sender: 'bot', text: reply });
    } catch (err) {
      console.error("Gemini Tutor Error:", err);
      state.chatMessages.push({
        sender: 'bot',
        text: err.message?.includes("GEMINI_API_KEY") || err.message?.includes("403")
          ? "Hiện Gia Sư AI chưa kết nối được do chưa cấu hình GEMINI_API_KEY (hoặc mất kết nối máy chủ). Vui lòng liên hệ Giáo viên/Host để kiểm tra trong mục Cài đặt hệ thống."
          : `Hiện không thể kết nối tới Gia Sư AI (${err.message || 'lỗi mạng'}). Bạn vui lòng thử lại sau nhé!`
      });
    } finally {
      state.isTutorTyping = false;
      this.render();
      this.scrollChatToBottom();
    }
  },

  scrollChatToBottom() {
    setTimeout(() => {
      const container = document.getElementById('tutor-chat-messages');
      if (container) {
        container.scrollTop = container.scrollHeight;
      }
    }, 50);
  },

  bindGlobalEvents() {
    window.addEventListener('keydown', (e) => {
      // SEEE Quiz Input Enter handler (even when focused in INPUT)
      if (state.currentTab === 'seee_study' && document.activeElement?.id === 'seee-quiz-input') {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.seeeqzCheck();
          return;
        }
      }

      // Allow Enter to advance SEEE Quiz when answer is already checked
      if (state.currentTab === 'seee_study' && ['QUIZ_UNIT', 'QUIZ_CUSTOM', 'QUIZ_ALL', 'QUIZ_REDO'].includes(state.seee?.mode)) {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (state.seee.isAnswerChecked) {
            this.seeeqzNext();
          } else {
            this.seeeqzCheck();
          }
          return;
        }
      }

      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (e.key === 'Escape') {
        this.closeClipboardPasteModal();
        this.closeLessonVocabModal();
        this.closeMultiLessonQuizModal();
        App.safeGoBack();
        return;
      }

      // SEEE Flashcard shortcuts
      if (state.currentTab === 'seee_study' && state.seee?.mode === 'FLASHCARD') {
        if (e.code === 'Space' || e.key === ' ') {
          e.preventDefault();
          this.seeefcFlip();
          return;
        } else if (e.code === 'ArrowRight' || e.key === 'Enter') {
          e.preventDefault();
          this.seeefcNext();
          return;
        } else if (e.code === 'ArrowLeft') {
          e.preventDefault();
          this.seeefcPrev();
          return;
        }
      }

      if (state.currentTab === 'flashcards') {
        if (e.code === 'Space' || e.key === ' ') {
          e.preventDefault();
          this.flipFlashcard();
        } else if (e.code === 'ArrowRight' || e.key === 'Enter') {
          e.preventDefault();
          this.nextFlashcard(false);
        } else if (e.code === 'ArrowLeft') {
          e.preventDefault();
          this.prevFlashcard();
        } else if (e.key === 'v' || e.key === 'V') {
          e.preventDefault();
          this.nextFlashcard(true);
        }
      }
    });
  },

  // =========================================================================
  // VIEW RENDERERS & ROLE-BASED NAVIGATION
  // =========================================================================

  // Mobile drawer controls
  toggleMobileSidebar() {
    const sidebar = document.getElementById('app-sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    if (!sidebar) return;
    const isClosed = sidebar.classList.contains('-translate-x-full');
    if (isClosed) {
      sidebar.classList.remove('-translate-x-full');
      if (backdrop) {
        backdrop.classList.remove('hidden');
        setTimeout(() => backdrop.classList.remove('opacity-0'), 10);
      }
    } else {
      this.closeMobileSidebar();
    }
  },

  closeMobileSidebar() {
    const sidebar = document.getElementById('app-sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    if (sidebar) sidebar.classList.add('-translate-x-full');
    if (backdrop) {
      backdrop.classList.add('opacity-0');
      setTimeout(() => backdrop.classList.add('hidden'), 300);
    }
  },

  render() {
    const mainContainer = document.getElementById('app-root');
    if (!mainContainer) return;

    // Toggle Sidebar, Header & Footer visibility depending on login state
    const sidebar = document.getElementById('app-sidebar');
    const header = document.querySelector('header');
    const mobileNav = document.getElementById('mobile-bottom-nav');
    const backdrop = document.getElementById('sidebar-backdrop');
    const footer = document.getElementById('app-footer');

    if (!state.currentUser) {
      if (sidebar) sidebar.classList.add('hidden');
      if (header) header.classList.add('hidden');
      if (mobileNav) mobileNav.classList.add('hidden');
      if (backdrop) backdrop.classList.add('hidden');
      if (footer) footer.classList.add('hidden');
      mainContainer.parentElement.classList.remove('lg:ml-72');
      mainContainer.innerHTML = this.renderLoginView();
      return;
    } else {
      if (sidebar) sidebar.classList.remove('hidden');
      if (header) header.classList.remove('hidden');
      if (mobileNav) mobileNav.classList.remove('hidden');
      if (footer) footer.classList.remove('hidden');
      mainContainer.parentElement.classList.add('lg:ml-72');
    }

    // Role-based sidebar menu items & labels
    this.updateSidebarNavigationUI();
    const sidebarVocabLabel = document.getElementById('sidebar-vocab-label');
    if (sidebarVocabLabel) {
      sidebarVocabLabel.textContent = state.currentUser.role === 'student' ? 'Kho Từ Vựng (Lớp Em)' : 'Kho Từ Vựng';
    }

    // Update persistent top-left back button visibility
    const backBtn = document.getElementById('global-header-back-btn');
    if (backBtn) {
      if (state.currentTab === 'dashboard' && !state.selectedClassDetailId) {
        backBtn.classList.add('invisible');
      } else {
        backBtn.classList.remove('invisible');
      }
    }

    // Update breadcrumbs
    const breadcrumbPage = document.getElementById('breadcrumb-current-page');
    if (breadcrumbPage) {
      const activeClass = state.classes.find(c => Number(c.id) === Number(state.selectedClassId));
      const titles = {
        dashboard: 'Trang Chủ',
        classes: state.selectedClassDetailId ? (activeClass?.name || 'Chi Tiết Lớp Học') : 'Lớp Học & Chuyên Đề',
        class_detail: activeClass?.name || 'Chi Tiết Lớp Học',
        accounts: 'Quản Lý Tài Khoản',
        flashcards: `Flashcard 3D • ${activeClass?.name || ''}`,
        quiz: `Luyện Đề Thi • ${activeClass?.name || ''}`,
        quiz_result: 'Kết Quả Bài Thi',
        table_input: `Bảng Nhập Từ • ${activeClass?.name || ''}`,
        vocabulary: `Kho Từ Vựng • ${activeClass?.name || ''}`,
        seee_study: `Thuật Ngữ Chuyên Ngành • ${activeClass?.name || 'HUST'}`,
        reports: 'Báo Cáo Học Tập',
        tutor: 'Gia Sư AI Quang Son',
        settings: 'Cài Đặt Hệ Thống'
      };
      breadcrumbPage.textContent = titles[state.currentTab] || 'Học Tập Tiếng Anh Cá Nhân';
    }

    const viewRenderers = {
      dashboard: this.renderDashboardView,
      classes: this.renderClassesView,
      class_detail: () => this.renderClassDetailView(state.selectedClassDetailId || this.getEffectiveClassId()),
      accounts: () => {
        const targetId = this.getEffectiveClassId();
        state.selectedClassDetailId = targetId;
        state.selectedClassId = targetId;
        state.classDetailTab = 'accounts';
        return this.renderClassDetailView(targetId);
      },
      lessons: this.renderLessonsView,
      vocabulary: this.renderVocabularyView,
      table_input: this.renderTableInputView,
      flashcards: this.renderFlashcardsView,
      quiz: this.renderQuizView,
      quiz_result: this.renderQuizResultView,
      seee_study: this.renderSEEEStudyView,
      reports: this.renderReportsView,
      tutor: this.renderTutorView,
      settings: this.renderSettingsView
    };

    const currentRenderer = viewRenderers[state.currentTab] || this.renderDashboardView;
    const offlineBanner = (state.isOfflineMode && !state.offlineBannerDismissed) ? `
      <div class="mb-4 max-w-container-max mx-auto w-full px-4 py-2.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-center justify-between gap-3 shadow-sm">
        <div class="flex items-center gap-2">
          <span class="material-symbols-outlined text-base text-amber-700 shrink-0">cloud_off</span>
          <span><strong>Chế độ cục bộ (Offline):</strong> Không kết nối được máy chủ Supabase đám mây, dữ liệu đang lưu tạm trên trình duyệt này.</span>
        </div>
        <button onclick="App.state.offlineBannerDismissed = true; App.render();" class="p-1 rounded-lg hover:bg-amber-200/60 text-amber-800 shrink-0" title="Ẩn thông báo">
          <span class="material-symbols-outlined text-base">close</span>
        </button>
      </div>
    ` : '';
    mainContainer.innerHTML = offlineBanner + currentRenderer.call(this);

    // Update active nav indicators in Desktop/Drawer Sidebar (fixing white-on-light-blue hover contrast)
    document.querySelectorAll('[data-nav-tab]').forEach(el => {
      const tab = el.getAttribute('data-nav-tab');
      const isActive = tab === state.currentTab || (tab === 'classes' && state.currentTab === 'class_detail');
      if (isActive) {
        el.classList.add('bg-primary-container', 'text-on-primary-container', 'font-bold', 'shadow-sm', 'hover:bg-primary');
        el.classList.remove('text-on-surface-variant', 'hover:bg-surface-container');
      } else {
        el.classList.remove('bg-primary-container', 'text-on-primary-container', 'font-bold', 'shadow-sm', 'hover:bg-primary');
        el.classList.add('text-on-surface-variant', 'hover:bg-surface-container');
      }
    });

    // Update active nav indicators in Mobile Bottom Navigation
    document.querySelectorAll('[data-mobile-tab]').forEach(el => {
      const tab = el.getAttribute('data-mobile-tab');
      const isActive = tab === state.currentTab || (tab === 'classes' && state.currentTab === 'class_detail');
      if (isActive) {
        el.classList.add('text-primary', 'font-bold', 'scale-105');
        el.classList.remove('text-on-surface-variant');
      } else {
        el.classList.remove('text-primary', 'font-bold', 'scale-105');
        el.classList.add('text-on-surface-variant');
      }
    });

    // Update User Profile Badge in Header & Sidebar
    this.updateUserBadgeUI();
  },

  updateSidebarNavigationUI() {
    const user = state.currentUser;
    if (!user) return;
    const isStudent = user.role === 'student';

    // Hide admin navigation items for students (classes, accounts)
    document.querySelectorAll('[data-admin-only]').forEach(el => {
      if (isStudent) {
        el.classList.add('hidden');
      } else {
        el.classList.remove('hidden');
      }
    });

    // Both student and teachers can use batch table buttons
    const sidebarBatchBtn = document.getElementById('sidebar-batch-btn');
    if (sidebarBatchBtn) {
      sidebarBatchBtn.classList.remove('hidden');
    }

    const headerBatchBtn = document.getElementById('header-batch-btn');
    if (headerBatchBtn) {
      headerBatchBtn.classList.remove('hidden');
    }
  },

  updateUserBadgeUI() {
    const user = state.currentUser;
    if (!user) return;

    const roleLabel = (user.role === 'host' || user.role === 'teacher') ? '👑 Host' : user.role === 'assistant_teacher' ? '👩‍🏫 Trợ giảng' : '🎓 Học sinh';
    const realtimeStreak = this.getStudentRealtimeStreak(user);
    
    // Header Badge (mobile-safe truncation & shrink control)
    const headerBadge = document.getElementById('header-user-badge');
    if (headerBadge) {
      headerBadge.innerHTML = `
        <div class="flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-600 font-bold text-[11px] sm:text-xs shadow-sm shrink-0 whitespace-nowrap" title="Chuỗi ngày học tập liên tục">
          <span class="material-symbols-outlined text-xs text-amber-500">local_fire_department</span>
          <span>${realtimeStreak}d</span>
        </div>
        <div class="w-2 h-2 rounded-full shrink-0 ${(user.role === 'host' || user.role === 'teacher') ? 'bg-amber-500' : 'bg-green-500'}"></div>
        <span class="text-xs font-bold text-on-surface truncate max-w-[90px] sm:max-w-[150px]">${escapeHtml(user.full_name)}</span>
        <span class="hidden md:inline-flex text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary font-mono font-bold shrink-0 whitespace-nowrap">${roleLabel}</span>
      `;
    }

    // Sidebar Role Controls & Self Password Change Trigger
    const sidebarProfile = document.getElementById('sidebar-user-profile');
    if (sidebarProfile) {
      sidebarProfile.innerHTML = `
        <div class="p-3 bg-surface-container-low rounded-xl flex items-center justify-between gap-2">
          <div class="flex items-center gap-2.5 cursor-pointer min-w-0" onclick="App.openChangeMyPasswordModal()" title="Bấm để đổi mật khẩu của bạn">
            <div class="w-8 h-8 rounded-full shrink-0 ${(user.role === 'host' || user.role === 'teacher') ? 'bg-amber-100 text-amber-900' : 'bg-primary text-on-primary'} flex items-center justify-center text-xs font-bold shadow-sm">
              ${escapeHtml(user.full_name.charAt(0))}
            </div>
            <div class="min-w-0">
              <p class="text-xs font-bold text-on-surface truncate hover:text-primary transition-colors">${escapeHtml(user.full_name)}</p>
              <p class="text-[10px] text-outline font-mono truncate">@${escapeHtml(user.username)}</p>
            </div>
          </div>
          <button onclick="App.openChangeMyPasswordModal()" class="p-1.5 text-outline hover:text-primary rounded-lg hover:bg-surface-container transition-colors shrink-0" title="Đổi mật khẩu">
            <span class="material-symbols-outlined text-base">key</span>
          </button>
        </div>
      `;
    }
  },

  // 0. Login View
  renderLoginView() {
    return `
      <div class="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-[#F0F9FF] via-[#E6F4FE] to-[#EFF6FF] w-full">
        <div class="max-w-md w-full bg-surface-container-lowest rounded-3xl p-8 ambient-shadow border border-outline-variant/30 flex flex-col gap-5">
          
          <!-- Logo & Brand Header -->
          <div class="text-center">
            <div class="w-14 h-14 rounded-2xl bg-gradient-to-br from-primary to-primary-container text-on-primary flex items-center justify-center text-3xl font-bold shadow-md mx-auto mb-3">
              <span class="material-symbols-outlined text-3xl">school</span>
            </div>
            <h1 class="font-display-lg text-2xl font-bold text-primary">Quang Son</h1>
            <p class="text-xs font-bold text-secondary uppercase tracking-wider">Your English Tutor</p>
            <p class="text-xs text-on-surface-variant mt-1">Hệ thống Học Tập Tiếng Anh Cá Nhân</p>
          </div>

          <!-- Login Form -->
          <form onsubmit="App.handleLogin(event)" class="space-y-4">
            <div>
              <label for="login-username" class="block text-xs font-bold text-on-surface mb-1 uppercase">Tên đăng nhập / Username (*)</label>
              <div class="relative">
                <span class="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-outline text-lg">person</span>
                <input 
                  type="text" 
                  id="login-username"
                  autocomplete="username"
                  required
                  placeholder="Nhập tên đăng nhập..."
                  class="w-full pl-10 pr-4 py-3 bg-surface-container-low border border-outline-variant/40 rounded-xl text-sm font-semibold focus:outline-none focus:border-primary focus:bg-white transition-all"
                />
              </div>
            </div>

            <div>
              <label for="login-password" class="block text-xs font-bold text-on-surface mb-1 uppercase">Mật khẩu (*)</label>
              <div class="relative">
                <span class="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-outline text-lg">lock</span>
                <input 
                  type="password" 
                  id="login-password"
                  autocomplete="current-password"
                  required
                  placeholder="Nhập mật khẩu..."
                  class="w-full pl-10 pr-11 py-3 bg-surface-container-low border border-outline-variant/40 rounded-xl text-sm font-semibold focus:outline-none focus:border-primary focus:bg-white transition-all"
                />
                <button 
                  type="button" 
                  onclick="App.togglePasswordVisibility('login-password', 'toggle-login-pass-icon')"
                  class="absolute right-3 top-1/2 -translate-y-1/2 text-outline hover:text-primary p-1 flex items-center justify-center transition-colors"
                  title="Hiện / Ẩn mật khẩu"
                >
                  <span id="toggle-login-pass-icon" class="material-symbols-outlined text-lg">visibility_off</span>
                </button>
              </div>
            </div>

            <div class="flex items-center justify-between text-xs">
              <label class="flex items-center gap-2 cursor-pointer text-on-surface-variant font-medium">
                <input type="checkbox" id="login-remember" checked class="rounded text-primary focus:ring-primary" />
                <span>Ghi nhớ đăng nhập (Lưu Cookies)</span>
              </label>
            </div>

            <button 
              type="submit" 
              class="w-full bg-gradient-to-r from-primary to-primary-container text-on-primary py-3.5 rounded-xl font-bold text-sm btn-press flex items-center justify-center gap-2 hover-lift shadow-md mt-3"
            >
              <span class="material-symbols-outlined text-lg">login</span>
              <span>Đăng Nhập Vào Hệ Thống</span>
            </button>
          </form>

          <div class="text-center text-[11px] text-outline pt-3 border-t border-outline-variant/30">
            © 2026 Quang Son - Your English Tutor. All rights reserved.
          </div>
        </div>
      </div>
    `;
  },

  // 1. Dashboard View (Class Workspace Folders & Personal Learning Hub)
  renderDashboardView() {
    const user = state.currentUser;
    const isStudent = user.role === 'student';
    const isTeacher = !isStudent;
    
    // Managed classes for this user (Host sees all, Assistant Teacher sees their classes, Student sees their class)
    const visibleClasses = this.getManagedClasses(user);
    const targetClassId = this.getEffectiveClassId();
    const activeClass = state.classes.find(c => Number(c.id) === targetClassId) || visibleClasses[0] || state.classes[0] || { name: "Lớp học", class_code: "QS9A" };

    // Compute personal learning time & test stats for this user (no double counting, no fake minimum)
    const userStudySessions = (state.studySessions || []).filter(s => this.isSessionOfStudent(s, user));
    const userTestSessions = (state.testSessions || []).filter(s => this.isSessionOfStudent(s, user));

    const flashcardSeconds = userStudySessions.filter(s => s.activity_type === 'flashcard').reduce((acc, s) => acc + (s.duration_seconds || 0), 0);
    const quizSeconds = userTestSessions.reduce((acc, s) => acc + (s.duration_seconds || 0), 0);
    const totalStudySeconds = flashcardSeconds + quizSeconds;
    const totalStudyDisplay = totalStudySeconds === 0
      ? `0 <span class="text-xs font-normal text-outline">phút</span>`
      : totalStudySeconds < 60
        ? `${totalStudySeconds} <span class="text-xs font-normal text-outline">giây</span>`
        : `${Math.round(totalStudySeconds / 60)} <span class="text-xs font-normal text-outline">phút</span>`;

    const totalTests = userTestSessions.length;
    const avgScore = totalTests > 0 ? Math.round(userTestSessions.reduce((acc, s) => acc + (s.score_percentage || 0), 0) / totalTests) : null;
    
    // Real-Time Streak Engine
    const userStreak = this.getStudentRealtimeStreak(user);
    const todayStr = new Date().toLocaleDateString('en-CA');
    const studiedToday = (user.streak_dates && user.streak_dates.includes(todayStr)) || 
      userStudySessions.some(s => s.created_at && new Date(s.created_at).toLocaleDateString('en-CA') === todayStr) ||
      userTestSessions.some(s => s.created_at && new Date(s.created_at).toLocaleDateString('en-CA') === todayStr);
    const userPronoun = isStudent ? 'Em' : 'Bạn';

    return `
      <div class="flex-1 min-w-0 max-w-full flex flex-col gap-stack-lg max-w-container-max mx-auto w-full">
        
        <!-- Welcome Hero -->
        <div class="bg-gradient-to-r from-surface-container-lowest via-surface-container-low to-surface-container-lowest p-6 md:p-8 rounded-3xl ambient-shadow border border-primary/20 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <div class="flex items-center gap-2 text-primary font-bold text-xs mb-2 flex-wrap">
              <span class="material-symbols-outlined text-lg">verified</span>
              <span>${escapeHtml(CONFIG.BRAND.NAME)}</span>
              <span class="px-2.5 py-0.5 rounded-full bg-primary-container/20 text-primary font-mono text-[11px] font-bold">Lớp chính: ${escapeHtml(activeClass.name)}</span>
            </div>
            <h1 class="font-display-lg text-2xl md:text-3xl font-bold text-on-surface">
              Xin chào, <span class="text-primary">${escapeHtml(user.full_name)}!</span> 👋
            </h1>
            <p class="font-body-md text-sm text-on-surface-variant mt-2 max-w-xl">
              ${isStudent 
                ? 'Không gian học tập Tiếng Anh cá nhân hóa. Bấm vào từng thư mục lớp bên dưới để học bài và luyện tập.' 
                : 'Phân hệ quản trị & giảng dạy. Quản lý các thư mục lớp học, bài học, kho từ vựng, tài khoản học sinh và báo cáo bên dưới.'
              }
            </p>
          </div>

          <div class="flex items-center gap-3 flex-wrap">
            <button onclick="App.openClassDetail(${targetClassId})" class="bg-gradient-to-r from-primary to-primary-container text-on-primary px-6 py-3.5 rounded-2xl font-bold text-sm btn-press flex items-center gap-2 hover-lift shadow-md">
              <span class="material-symbols-outlined text-xl">school</span>
              <span>Vào Lớp: ${escapeHtml(activeClass.name.split(' - ')[0])}</span>
            </button>
            
            <button onclick="App.switchTab('tutor')" class="bg-secondary-container text-on-secondary-container px-4 py-3 rounded-2xl font-bold text-xs flex items-center gap-1.5 hover-lift shadow-sm">
              <span class="material-symbols-outlined text-base">psychology</span>
              <span>Gia Sư AI</span>
            </button>
          </div>
        </div>

        <!-- 📁 THƯ MỤC CÁC LỚP HỌC (CLASS WORKSPACE FOLDERS GRID) -->
        <div>
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <div class="flex items-center gap-2 text-primary font-bold text-xs mb-1">
                <span class="material-symbols-outlined text-base">folder_open</span>
                <span>DANH MỤC THƯ MỤC CÁC LỚP HỌC</span>
              </div>
              <h3 class="font-headline-md text-xl font-bold text-on-surface">${isStudent ? 'Thư Mục Lớp Học Của Em' : 'Thư Mục Các Lớp Quản Lý & Học Tập'}</h3>
              <p class="text-xs text-on-surface-variant">${isStudent ? 'Chọn trực tiếp các chuyên mục: Bài học, Từ vựng, Luyện thẻ hoặc Báo cáo trong lớp học.' : 'Chọn trực tiếp các chuyên mục: Bài học, Từ vựng, Quản lý tài khoản hoặc Báo cáo trong từng thư mục lớp.'}</p>
            </div>

            ${isTeacher ? `
              <button onclick="App.openCreateClassModal()" class="bg-primary text-on-primary px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 btn-press hover-lift shadow-sm self-start sm:self-auto">
                <span class="material-symbols-outlined text-sm">add</span> Tạo Lớp Mới
              </button>
            ` : ''}
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-2 gap-stack-md">
            ${(() => {
              // CHỈ HIỂN THỊ CÁC LỚP LỚN / LỚP CHA Ở BÊN NGOÀI MÀN HÌNH CHÍNH
              const rootClasses = visibleClasses.filter(c => !c.parent_id && c.category !== 'HUST_CHILD');
              if (rootClasses.length === 0) {
                return `
                  <div class="col-span-full p-8 bg-surface-container-lowest rounded-3xl border border-outline-variant/30 text-center">
                    <span class="material-symbols-outlined text-4xl text-outline mb-2">folder_off</span>
                    <p class="font-bold text-sm text-on-surface">Chưa có thư mục lớp học nào</p>
                    ${isTeacher ? `
                      <button onclick="App.openCreateClassModal()" class="mt-3 bg-primary text-on-primary px-4 py-2 rounded-xl font-bold text-xs inline-flex items-center gap-1">
                        <span class="material-symbols-outlined text-sm">add</span> Tạo Lớp Đầu Tiên
                      </button>
                    ` : ''}
                  </div>
                `;
              }

              return rootClasses.map(c => {
                const cLessons = state.lessons.filter(l => l.class_id === c.id);
                const cVocab = state.vocabulary.filter(v => v.class_id === c.id);
                const cStudents = state.usersList.filter(u => u.role === 'student' && (u.class_id === c.id || (Array.isArray(u.enrolled_classes) && u.enrolled_classes.includes(c.id))));
                const childCount = state.classes.filter(sub => Number(sub.parent_id) === c.id || (c.id === 11 && sub.category === 'HUST_CHILD')).length;
                
                return `
                  <div class="bg-surface-container-lowest rounded-3xl ambient-shadow border border-outline-variant/30 p-6 flex flex-col justify-between gap-5 hover-lift transition-all">
                    
                    <!-- Folder Top Header -->
                    <div>
                      <div class="flex items-start justify-between gap-3 mb-3">
                        <div class="flex items-center gap-3">
                          <div class="w-12 h-12 rounded-2xl bg-amber-50 text-amber-800 border border-amber-200 flex items-center justify-center font-bold shadow-sm shrink-0">
                            <span class="material-symbols-outlined text-2xl">folder</span>
                          </div>
                          <div>
                            <div class="flex items-center gap-2 flex-wrap">
                              <h4 class="font-headline-md text-base sm:text-lg font-bold text-on-surface">${c.name}</h4>
                              <span class="px-2.5 py-0.5 rounded-full bg-primary-container/20 text-primary font-mono text-[11px] font-bold">Mã: ${c.class_code}</span>
                            </div>
                            <p class="text-xs text-outline mt-0.5">${childCount > 0 ? `Lớp lớn (${childCount} lớp con bên trong)` : 'Không gian lớp học độc lập'}</p>
                          </div>
                        </div>
                      </div>

                      <!-- 4 Sub-Folders / Mini Tabs directly inside this class folder card -->
                      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4">
                        
                        <!-- 1. Bài học -->
                        <button onclick="App.openClassDetail(${c.id}, 'units')" class="p-2.5 rounded-xl bg-surface-container-low hover:bg-primary/10 hover:text-primary text-on-surface border border-outline-variant/30 text-left transition-all flex flex-col gap-1 group">
                          <div class="flex items-center justify-between">
                            <span class="material-symbols-outlined text-primary text-base group-hover:scale-110 transition-transform">auto_stories</span>
                            <span class="font-bold text-[11px] text-outline">${cLessons.length}</span>
                          </div>
                          <span class="font-bold text-[11px]">1. Bài Học</span>
                        </button>

                        <!-- 2. Từ vựng -->
                        <button onclick="App.openClassDetail(${c.id}, 'vocabulary')" class="p-2.5 rounded-xl bg-surface-container-low hover:bg-secondary/10 hover:text-secondary text-on-surface border border-outline-variant/30 text-left transition-all flex flex-col gap-1 group">
                          <div class="flex items-center justify-between">
                            <span class="material-symbols-outlined text-secondary text-base group-hover:scale-110 transition-transform">menu_book</span>
                            <span class="font-bold text-[11px] text-outline">${cVocab.length}</span>
                          </div>
                          <span class="font-bold text-[11px]">2. Từ Vựng</span>
                        </button>

                        <!-- 3. Quản lý tài khoản (Chỉ Host/Giáo viên thấy) HOẶC Lớp con nếu có -->
                        ${isTeacher ? `
                          <button onclick="App.openClassDetail(${c.id}, 'accounts')" class="p-2.5 rounded-xl bg-surface-container-low hover:bg-blue-500/10 hover:text-blue-700 text-on-surface border border-outline-variant/30 text-left transition-all flex flex-col gap-1 group">
                            <div class="flex items-center justify-between">
                              <span class="material-symbols-outlined text-blue-600 text-base group-hover:scale-110 transition-transform">manage_accounts</span>
                              <span class="font-bold text-[11px] text-outline">${cStudents.length}</span>
                            </div>
                            <span class="font-bold text-[11px]">3. Cấp Acc</span>
                          </button>
                        ` : childCount > 0 ? `
                          <button onclick="App.openClassDetail(${c.id}, 'subclasses')" class="p-2.5 rounded-xl bg-surface-container-low hover:bg-primary/10 hover:text-primary text-on-surface border border-outline-variant/30 text-left transition-all flex flex-col gap-1 group">
                            <div class="flex items-center justify-between">
                              <span class="material-symbols-outlined text-primary text-base group-hover:scale-110 transition-transform">account_tree</span>
                              <span class="font-bold text-[11px] text-outline">${childCount}</span>
                            </div>
                            <span class="font-bold text-[11px]">3. Lớp Con</span>
                          </button>
                        ` : `
                          <button onclick="App.selectClass(${c.id}); App.startLessonFlashcard(null);" class="p-2.5 rounded-xl bg-surface-container-low hover:bg-amber-500/10 hover:text-amber-700 text-on-surface border border-outline-variant/30 text-left transition-all flex flex-col gap-1 group">
                            <div class="flex items-center justify-between">
                              <span class="material-symbols-outlined text-amber-600 text-base group-hover:scale-110 transition-transform">style</span>
                              <span class="font-bold text-[11px] text-outline">Học</span>
                            </div>
                            <span class="font-bold text-[11px]">3. Luyện Thẻ</span>
                          </button>
                        `}

                        <!-- 4. Báo cáo thống kê -->
                        <button onclick="App.openClassDetail(${c.id}, 'reports')" class="p-2.5 rounded-xl bg-surface-container-low hover:bg-green-500/10 hover:text-green-700 text-on-surface border border-outline-variant/30 text-left transition-all flex flex-col gap-1 group">
                          <div class="flex items-center justify-between">
                            <span class="material-symbols-outlined text-green-600 text-base group-hover:scale-110 transition-transform">analytics</span>
                            <span class="font-bold text-[11px] text-outline">Xem</span>
                          </div>
                          <span class="font-bold text-[11px]">4. Báo Cáo</span>
                        </button>
                      </div>
                    </div>

                    <!-- Folder Quick Actions Bar -->
                    <div class="flex items-center justify-between gap-2 pt-3 border-t border-outline-variant/30 flex-wrap">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <button onclick="App.selectClass(${c.id}); App.startLessonFlashcard(null);" class="px-3 py-1.5 bg-surface-container text-primary hover:bg-primary hover:text-on-primary rounded-lg font-bold text-xs transition-colors flex items-center gap-1">
                          <span class="material-symbols-outlined text-sm">style</span> Luyện thẻ
                        </button>
                        <button onclick="App.selectClass(${c.id}); App.startRandomClassQuiz();" class="px-3 py-1.5 bg-surface-container text-on-surface hover:bg-secondary hover:text-on-secondary rounded-lg font-bold text-xs transition-colors flex items-center gap-1">
                          <span class="material-symbols-outlined text-sm">quiz</span> Thi thử
                        </button>
                      </div>

                      <button onclick="App.openClassDetail(${c.id})" class="bg-primary text-on-primary px-4 py-2 rounded-xl font-bold text-xs btn-press flex items-center gap-1 hover-lift shadow-sm">
                        <span>Mở Lớp Học</span>
                        <span class="material-symbols-outlined text-sm">arrow_forward</span>
                      </button>
                    </div>

                  </div>
                `;
              }).join('');
            })()}
          </div>
        </div>

        <!-- Personal Progress & Time Analytics Grid -->
        <div>
          <h3 class="font-headline-md text-base font-bold text-on-surface mb-3 flex items-center gap-2">
            <span class="material-symbols-outlined text-primary">insights</span>
            <span>Tiến Độ & Thời Gian Học Tập Cá Nhân</span>
          </h3>
          
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter">
            <!-- Total Study Time Card -->
            <div class="bg-surface-container-lowest p-6 rounded-2xl ambient-shadow border border-outline-variant/30 hover-lift">
              <div class="flex justify-between items-start mb-3">
                <div class="w-12 h-12 rounded-xl bg-blue-500/15 flex items-center justify-center text-primary">
                  <span class="material-symbols-outlined text-2xl">timer</span>
                </div>
                <span class="bg-blue-100 text-blue-900 font-label-sm px-2.5 py-0.5 rounded-full text-xs font-bold">Ghi nhận tự động</span>
              </div>
              <h4 class="font-label-md text-xs text-on-surface-variant uppercase tracking-wider">Tổng Thời Gian Đã Học</h4>
              <p class="font-display-lg text-3xl font-bold text-on-surface mt-1">${totalStudyDisplay}</p>
            </div>

            <!-- Streak Card -->
            <div class="bg-surface-container-lowest p-6 rounded-2xl ambient-shadow border border-outline-variant/30 hover-lift">
              <div class="flex justify-between items-start mb-3">
                <div class="w-12 h-12 rounded-xl bg-amber-500/15 flex items-center justify-center text-amber-600">
                  <span class="material-symbols-outlined text-2xl ${studiedToday ? 'text-amber-500 font-bold animate-pulse' : ''}">local_fire_department</span>
                </div>
                <span class="${studiedToday ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-900'} font-label-sm px-2.5 py-0.5 rounded-full text-xs font-bold flex items-center gap-1">
                  ${studiedToday ? '🔥 Đã học hôm nay' : '⏳ Chưa học hôm nay'}
                </span>
              </div>
              <h4 class="font-label-md text-xs text-on-surface-variant uppercase tracking-wider">Chuỗi Học Tập (Streak)</h4>
              <p class="font-display-lg text-3xl font-bold text-on-surface mt-1">${userStreak} <span class="text-xs font-normal text-outline">ngày liên tiếp</span></p>
              <p class="text-[11px] text-outline mt-1 font-semibold">
                ${studiedToday ? `✨ Tuyệt vời! ${userPronoun} đã giữ vững chuỗi hôm nay.` : 'Luyện Flashcard hoặc làm 1 bài thi để tăng chuỗi!'}
              </p>
            </div>

            <!-- Tests Completed Card -->
            <div class="bg-surface-container-lowest p-6 rounded-2xl ambient-shadow border border-outline-variant/30 hover-lift">
              <div class="flex justify-between items-start mb-3">
                <div class="w-12 h-12 rounded-xl bg-green-500/15 flex items-center justify-center text-green-700">
                  <span class="material-symbols-outlined text-2xl">task_alt</span>
                </div>
                <span class="bg-green-100 text-green-800 font-label-sm px-2.5 py-0.5 rounded-full text-xs font-bold">Đã làm</span>
              </div>
              <h4 class="font-label-md text-xs text-on-surface-variant uppercase tracking-wider">Bài Thi Hoàn Thành</h4>
              <p class="font-display-lg text-3xl font-bold text-on-surface mt-1">${totalTests} <span class="text-xs font-normal text-outline">lần nộp</span></p>
            </div>

            <!-- Average Score Card -->
            <div class="bg-surface-container-lowest p-6 rounded-2xl ambient-shadow border border-outline-variant/30 hover-lift">
              <div class="flex justify-between items-start mb-3">
                <div class="w-12 h-12 rounded-xl bg-purple-500/15 flex items-center justify-center text-purple-700">
                  <span class="material-symbols-outlined text-2xl">military_tech</span>
                </div>
                <span class="bg-purple-100 text-purple-800 font-label-sm px-2.5 py-0.5 rounded-full text-xs font-bold">Mục tiêu 9.0+</span>
              </div>
              <h4 class="font-label-md text-xs text-on-surface-variant uppercase tracking-wider">Điểm Trung Bình</h4>
              <p class="font-display-lg text-3xl font-bold text-on-surface mt-1">${avgScore !== null ? `${avgScore}%` : '--'} <span class="text-xs font-normal text-outline">${avgScore === null ? 'Chưa thi' : avgScore >= 80 ? '🌟 Giỏi' : avgScore >= 65 ? 'Khá' : 'Cần cố gắng'}</span></p>
            </div>
          </div>
        </div>

        <!-- Quick AI Tutor Assistant Box -->
        <div class="bg-surface-container-lowest p-6 rounded-3xl ambient-shadow border border-outline-variant/30 flex flex-col md:flex-row items-center justify-between gap-4">
          <div class="flex items-center gap-3.5">
            <div class="w-12 h-12 rounded-2xl bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0">
              <span class="material-symbols-outlined text-2xl">psychology</span>
            </div>
            <div>
              <h4 class="font-headline-md text-base font-bold text-on-surface">Cần Giải Thích Từ Vựng Hoặc Ngữ Pháp?</h4>
              <p class="text-xs text-on-surface-variant">Gia Sư AI Quang Son luôn sẵn sàng 24/7 giải đáp mọi cấu trúc và câu hỏi bài tập.</p>
            </div>
          </div>
          <button onclick="App.switchTab('tutor')" class="bg-secondary-container text-on-secondary-container px-5 py-2.5 rounded-xl font-bold text-xs hover-lift shadow-sm whitespace-nowrap">
            💬 Nhắn Tin Cho Gia Sư AI
          </button>
        </div>

      </div>
    `;
  },

  // 1.1. Account Management & Provisioning View (Host & Assistant Teacher)
  renderAccountManagementView() {
    if (state.currentUser?.role === 'student') {
      return this.renderDashboardView();
    }

    const isHost = (state.currentUser?.role === 'host' || state.currentUser?.role === 'teacher');
    const isAssistant = state.currentUser?.role === 'assistant_teacher';
    const assistantClassId = Number(state.currentUser?.class_id || 0);
    const assignedClass = state.classes.find(c => c.id === assistantClassId) || { name: `Lớp #${assistantClassId}` };

    // Assistant teacher ONLY sees student accounts belonging to their assigned class
    const users = isHost 
      ? state.usersList 
      : state.usersList.filter(u => u.role === 'student' && Number(u.class_id) === assistantClassId);

    return `
      <div class="flex-1 min-w-0 max-w-full flex flex-col gap-stack-lg max-w-container-max mx-auto w-full">
        <!-- Header -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div class="flex items-center gap-2 text-primary font-bold text-xs mb-1">
              <span class="material-symbols-outlined text-base">manage_accounts</span>
              <span>${isHost ? 'PHÂN HỆ QUẢN TRỊ TÀI KHOẢN & PHÂN QUYỀN TOÀN HỆ THỐNG' : `DANH SÁCH HỌC SINH • ${assignedClass.name}`}</span>
            </div>
            <h2 class="font-display-lg text-headline-lg md:text-display-lg text-on-surface">${isHost ? 'Quản Lý & Cấp Tài Khoản' : `Quản Lý Học Sinh: ${assignedClass.name}`}</h2>
            <p class="font-body-md text-sm text-on-surface-variant">
              ${isHost 
                ? 'Cấp tài khoản mới cho Giáo viên phụ và Học sinh, quản lý mật khẩu và phân quyền lớp học.' 
                : `Danh sách và cấp tài khoản học sinh thuộc lớp ${assignedClass.name} do bạn phụ trách.`
              }
            </p>
          </div>

          <button onclick="App.openCreateUserModal()" class="bg-primary text-on-primary px-5 py-3 rounded-xl font-bold text-sm btn-press flex items-center gap-2 hover-lift shadow-sm self-start sm:self-auto">
            <span class="material-symbols-outlined text-lg">person_add</span>
            + Cấp Tài Khoản Mới
          </button>
        </div>

        <!-- Accounts Table -->
        <div class="bg-surface-container-lowest rounded-2xl ambient-shadow border border-outline-variant/30 overflow-hidden">
          <div class="p-5 border-b border-outline-variant/30 flex items-center justify-between">
            <h3 class="font-headline-md text-base font-bold text-on-surface">
              ${isHost 
                ? `Danh sách tài khoản hệ thống (${users.length} tài khoản)` 
                : `Danh sách học sinh lớp ${assignedClass.name} (${users.length} học sinh)`
              }
            </h3>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs border-collapse">
              <thead class="bg-surface-container-low text-outline uppercase font-bold border-b border-outline-variant/30">
                <tr>
                  <th class="p-4 w-12 text-center">STT</th>
                  <th class="p-4">Họ và Tên</th>
                  <th class="p-4">Tên Đăng Nhập</th>
                  <th class="p-4">Mật Khẩu</th>
                  <th class="p-4">Vai Trò</th>
                  <th class="p-4">Lớp Phân Công</th>
                  <th class="p-4 text-center">Thao Tác</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-outline-variant/20">
                ${users.length > 0 ? users.map((u, idx) => {
                  const itemClass = state.classes.find(c => c.id === u.class_id);
                  const isUserHost = (u.role === 'host' || u.role === 'teacher');

                  return `
                    <tr class="hover:bg-surface-container-low/50 transition-colors">
                      <td class="p-4 text-center font-bold text-outline">${idx + 1}</td>
                      <td class="p-4 font-bold text-on-surface flex items-center gap-2">
                        <div class="w-7 h-7 rounded-full ${isUserHost ? 'bg-amber-100 text-amber-900 font-bold' : u.role === 'assistant_teacher' ? 'bg-blue-100 text-blue-900' : 'bg-green-100 text-green-900'} flex items-center justify-center text-xs">
                          ${isUserHost ? '👑' : u.role === 'assistant_teacher' ? '👩‍🏫' : '🎓'}
                        </div>
                        <span>${u.full_name}</span>
                      </td>
                      <td class="p-4 font-mono font-bold text-primary">@${u.username}</td>
                      <td class="p-4 font-mono text-outline">
                        <span class="bg-surface-container px-2 py-1 rounded">${u.password || '••••••••'}</span>
                      </td>
                      <td class="p-4">
                        ${(state.currentUser?.role === 'host' && u.role !== 'host') ? `
                          <select onchange="App.changeUserRole('${u.id}', this.value)" class="bg-surface-container border border-outline-variant/60 rounded-lg px-2.5 py-1 text-xs font-bold text-on-surface focus:outline-none focus:border-primary cursor-pointer hover:border-primary transition-colors">
                            <option value="student" ${u.role === 'student' ? 'selected' : ''}>🎓 Học sinh</option>
                            <option value="assistant_teacher" ${u.role === 'assistant_teacher' ? 'selected' : ''}>👩‍🏫 Giáo viên phụ (Trợ giảng)</option>
                            <option value="teacher" ${u.role === 'teacher' ? 'selected' : ''}>👨‍🏫 Giáo viên chính</option>
                          </select>
                        ` : `
                          <span class="px-2.5 py-1 rounded-full font-bold text-[11px] ${
                            isUserHost ? 'bg-amber-100 text-amber-900' :
                            u.role === 'assistant_teacher' ? 'bg-blue-100 text-blue-900' : 'bg-green-100 text-green-900'
                          }">
                            ${isUserHost ? 'Quản trị viên (Host)' : u.role === 'assistant_teacher' ? 'Giáo viên phụ' : 'Học sinh'}
                          </span>
                        `}
                      </td>
                      <td class="p-4 text-on-surface">
                        ${isUserHost ? '<span class="text-primary font-bold">Toàn bộ các lớp</span>' : (() => {
                          const enrolled = Array.isArray(u.enrolled_classes) && u.enrolled_classes.length > 0
                            ? u.enrolled_classes
                            : (u.class_id ? [u.class_id] : []);
                          const names = enrolled.map(cid => state.classes.find(c => Number(c.id) === Number(cid))?.name).filter(Boolean);
                          return names.length > 0 ? names.join(', ') : (itemClass ? itemClass.name : 'Chưa gán');
                        })()}
                      </td>
                      <td class="p-4 text-center">
                        <div class="flex items-center justify-center gap-2">
                          ${!isUserHost && u.role === 'student' ? `
                            <button onclick="App.openAssignClassesModal('${u.id}')" class="px-2.5 py-1 rounded-lg bg-secondary-container hover:bg-secondary-container/80 text-on-secondary-container font-bold text-[11px] transition-colors" title="Phân quyền vào nhiều lớp">
                              Phân Lớp
                            </button>
                          ` : ''}
                          <button onclick="App.handleChangePassword('${u.id}', '${u.full_name}')" class="px-2.5 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary font-bold text-[11px] transition-colors" title="Đổi mật khẩu">
                            Đổi Pass
                          </button>
                          ${!isUserHost ? `
                            <button onclick="App.handleDeleteUser('${u.id}', '${u.full_name}')" class="p-1.5 text-outline hover:text-error rounded-lg hover:bg-error-container/20 transition-colors" title="Xóa tài khoản">
                              <span class="material-symbols-outlined text-base">delete</span>
                            </button>
                          ` : ''}
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('') : `
                  <tr>
                    <td colspan="7" class="p-8 text-center text-outline">
                      <span class="material-symbols-outlined text-4xl block mb-2 text-outline/60">person_off</span>
                      Chưa có học sinh nào trong lớp này. Nhấn <strong>"+ Cấp Tài Khoản Mới"</strong> để thêm học sinh.
                    </td>
                  </tr>
                `}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  },

  // 2. Batch Vocabulary Input Table View (Quantity Selector & Excel-Style Keyboard Navigation)
  renderTableInputView() {
    const targetClassId = this.getEffectiveClassId();
    const activeClass = state.classes.find(c => Number(c.id) === targetClassId) || state.classes[0] || { name: "Lớp học" };
    const isHUST = this.isHUSTClass(targetClassId);
    const classLessons = state.lessons.filter(l => Number(l.class_id) === targetClassId);

    // Nếu chưa chọn bài học hoặc bài học đã chọn không thuộc lớp này, mặc định chọn bài học mới nhất của lớp
    if (classLessons.length > 0) {
      if (!state.selectedLessonId || !classLessons.some(l => Number(l.id) === Number(state.selectedLessonId))) {
        state.selectedLessonId = classLessons[classLessons.length - 1].id;
      }
    } else {
      state.selectedLessonId = null;
    }

    return `
      <div class="flex-1 min-w-0 max-w-full flex flex-col gap-stack-lg max-w-container-max mx-auto w-full">
        <!-- Navigation Back Header -->
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <button onclick="App.safeGoBack('classes')" class="flex items-center gap-2 px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-bold text-xs transition-all hover-lift">
            <span class="material-symbols-outlined text-base">arrow_back</span>
            <span>Quay lại Lớp học</span>
          </button>
          <span class="text-xs font-bold text-primary uppercase">Thêm từ vựng nhiều dòng • ${escapeHtml(activeClass.name)} ${isHUST ? '(Cấu trúc 4 cột HUST)' : ''}</span>
        </div>

        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 class="font-display-lg text-headline-lg md:text-display-lg text-on-surface">Bảng Nhập Từ Vựng Hàng Loạt</h2>
            <p class="font-body-md text-sm text-on-surface-variant">
              ${isHUST 
                ? 'Nhập thuật ngữ chuyên ngành HUST với 4 cột chuẩn: Terms, Nghĩa tiếng Việt, Definition (EN), Definition (VN). Hỗ trợ nhập trực tiếp file Excel không qua AI!' 
                : 'Nhập từ vựng nhanh với phím điều hướng Excel, hỗ trợ dán Clipboard, nạp file Excel trực tiếp và tự động tra phiên âm IPA chuẩn Anh-Anh (UK) miễn phí từ từ điển.'}
            </p>
          </div>
        </div>

        <!-- Target Class & Lesson Card + Quantity Selector -->
        <div class="bg-surface-container-lowest p-5 rounded-2xl ambient-shadow border border-outline-variant/30 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div class="flex items-center gap-4 w-full lg:w-auto flex-wrap sm:flex-nowrap">
            <div>
              <label for="table-input-class" class="block text-xs font-bold text-outline uppercase mb-1">Lớp học đích (*)</label>
              <select id="table-input-class" onchange="App.selectClass(this.value)" class="py-2.5 pl-3.5 pr-9 bg-surface-container-low border border-outline-variant/40 rounded-xl text-sm font-bold text-primary focus:outline-none">
                ${this.getManagedClasses(state.currentUser).map(c => `<option value="${c.id}" ${Number(c.id) === targetClassId ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label for="table-input-lesson" class="block text-xs font-bold text-outline uppercase mb-1">Bài học đích (*)</label>
              <select id="table-input-lesson" onchange="App.selectTableInputLesson(this.value)" class="py-2.5 pl-3.5 pr-9 bg-surface-container-low border border-outline-variant/40 rounded-xl text-sm font-semibold focus:outline-none">
                ${classLessons.length > 0 ? classLessons.map(l => `<option value="${l.id}" ${Number(l.id) === Number(state.selectedLessonId) ? 'selected' : ''}>${escapeHtml(l.title)}</option>`).join('') : '<option value="">(Chưa có Unit - Hệ thống sẽ tự tạo)</option>'}
              </select>
            </div>
          </div>

          <!-- Quantity Controls & Actions -->
          <div class="flex items-center gap-2 flex-wrap w-full lg:w-auto justify-start lg:justify-end">
            <!-- Direct Excel Import Button (No AI) -->
            <input 
              type="file" 
              id="table-import-excel-file" 
              accept=".xlsx, .xls, .csv" 
              class="hidden" 
              onchange="App.handleDirectExcelImportToTable(event)" 
            />
            <button 
              type="button" 
              onclick="document.getElementById('table-import-excel-file').click()" 
              class="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 hover-lift shadow-sm"
              title="Nhập file Excel trực tiếp không cần qua Gemini AI"
            >
              <span class="material-symbols-outlined text-sm">upload_file</span> Nhập File Excel Trực Tiếp
            </button>

            <button onclick="App.pasteClipboardToTable()" class="bg-secondary-container text-on-secondary-container px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 hover-lift shadow-sm">
              <span class="material-symbols-outlined text-sm">content_paste</span> Dán Clipboard
            </button>

            <!-- Quantity Selector Controls -->
            <div class="flex items-center bg-surface-container-low p-1 rounded-xl border border-outline-variant/40 gap-1">
              <span class="text-[11px] font-bold text-outline px-2">Thêm dòng:</span>
              <button onclick="App.addBatchTableRows(1)" class="px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary font-bold text-xs transition-colors" title="Thêm 1 dòng">+1</button>
              <button onclick="App.addBatchTableRows(5)" class="px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary font-bold text-xs transition-colors" title="Thêm 5 dòng">+5</button>
              <button onclick="App.addBatchTableRows(10)" class="px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary font-bold text-xs transition-colors" title="Thêm 10 dòng">+10</button>
              <button onclick="App.addBatchTableRows(20)" class="px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary font-bold text-xs transition-colors" title="Thêm 20 dòng">+20</button>
              
              <div class="flex items-center ml-1 border-l border-outline-variant/30 pl-1.5 gap-1">
                <input type="number" id="custom-row-count" min="1" max="50" value="5" class="w-12 px-1.5 py-1 bg-surface-container-lowest border border-outline-variant/40 rounded-lg text-xs text-center font-bold text-primary focus:outline-none" title="Nhập số dòng tùy ý" />
                <button onclick="App.addCustomBatchRows()" class="bg-primary text-on-primary px-2.5 py-1.5 rounded-lg font-bold text-xs flex items-center gap-0.5 hover-lift" title="Thêm số dòng đã nhập">
                  <span class="material-symbols-outlined text-xs">add</span>
                </button>
              </div>
            </div>

            <button onclick="App.clearBatchTable()" class="p-2 text-outline hover:text-error rounded-xl bg-surface-container hover:bg-error-container/20 transition-colors" title="Xóa trắng bảng">
              <span class="material-symbols-outlined text-base">restart_alt</span>
            </button>
          </div>
        </div>

        <!-- Keyboard Navigation Tip Banner -->
        <div class="p-3.5 rounded-xl bg-primary/5 border border-primary/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-on-surface">
          <div class="flex items-center gap-2">
            <span class="material-symbols-outlined text-primary text-base">keyboard</span>
            <span><strong>Phím tắt:</strong> Nhấn <kbd class="px-1.5 py-0.5 bg-surface-container rounded font-mono font-bold text-primary">Enter</kbd> hoặc <kbd class="px-1.5 py-0.5 bg-surface-container rounded font-mono font-bold text-primary">↓</kbd> để xuống dòng (tự tạo dòng mới ở cuối). Dùng <kbd class="px-1.5 py-0.5 bg-surface-container rounded font-mono font-bold text-primary">↑</kbd> <kbd class="px-1.5 py-0.5 bg-surface-container rounded font-mono font-bold text-primary">←</kbd> <kbd class="px-1.5 py-0.5 bg-surface-container rounded font-mono font-bold text-primary">→</kbd> để di chuyển.</span>
          </div>
          <span class="text-[11px] text-outline font-semibold">Hiện có <strong>${state.batchTableRows.length} dòng</strong></span>
        </div>

        <!-- Table -->
        <div class="bg-surface-container-lowest rounded-2xl ambient-shadow border border-outline-variant/30 overflow-hidden">
          <div class="overflow-x-auto max-h-[500px]">
            <table onpaste="App.handleTableInputPaste(event)" class="w-full text-left text-sm border-collapse">
              ${isHUST ? `
                <!-- 4 Cột Cho Lớp HUST: Terms, Nghĩa tiếng Việt, Definition (EN), Definition (VN) -->
                <thead class="bg-surface-container-low text-on-surface uppercase text-xs font-bold border-b border-outline-variant/30 sticky top-0 z-10">
                  <tr>
                    <th class="p-3.5 w-12 text-center text-outline">STT</th>
                    <th class="p-3.5 w-1/4 text-primary">Terms (*)</th>
                    <th class="p-3.5 w-1/4">Nghĩa tiếng Việt (*)</th>
                    <th class="p-3.5 w-1/4 text-secondary">Definition (EN)</th>
                    <th class="p-3.5 w-1/4 text-outline">Definition (VN)</th>
                    <th class="p-3.5 w-16 text-center text-outline">Thao tác</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-outline-variant/20 bg-surface-container-lowest">
                  ${state.batchTableRows.map((row, idx) => `
                    <tr class="hover:bg-surface-container-low/40 transition-colors">
                      <td class="p-3 text-center font-bold text-xs text-outline">${idx + 1}</td>
                      <td class="p-2">
                        <input 
                          type="text" 
                          data-row-idx="${idx}"
                          data-col="0"
                          value="${(row.word || '').replace(/"/g, '&quot;')}"
                          placeholder="Terms (ví dụ: algorithm, circuit...)"
                          oninput="App.updateBatchTableCell(${row.id}, 'word', this.value)"
                          onkeydown="App.handleBatchTableKeyNav(event, ${idx}, 0)"
                          onpaste="App.handleTableInputPaste(event, ${idx})"
                          class="w-full px-3 py-2.5 bg-surface-container-low/60 border border-outline-variant/40 rounded-xl text-xs sm:text-sm font-bold text-primary focus:outline-none focus:border-primary focus:bg-white transition-all"
                        />
                      </td>
                      <td class="p-2">
                        <input 
                          type="text" 
                          data-row-idx="${idx}"
                          data-col="1"
                          value="${(row.meaning || '').replace(/"/g, '&quot;')}"
                          placeholder="Nghĩa tiếng Việt..."
                          oninput="App.updateBatchTableCell(${row.id}, 'meaning', this.value)"
                          onkeydown="App.handleBatchTableKeyNav(event, ${idx}, 1)"
                          onpaste="App.handleTableInputPaste(event, ${idx})"
                          class="w-full px-3 py-2.5 bg-surface-container-low/60 border border-outline-variant/40 rounded-xl text-xs sm:text-sm text-on-surface focus:outline-none focus:border-primary focus:bg-white transition-all"
                        />
                      </td>
                      <td class="p-2">
                        <textarea 
                          data-row-idx="${idx}"
                          data-col="2"
                          rows="2"
                          placeholder="Definition bằng Tiếng Anh..."
                          oninput="App.updateBatchTableCell(${row.id}, 'definition_en', this.value)"
                          onkeydown="App.handleBatchTableKeyNav(event, ${idx}, 2)"
                          onpaste="App.handleTableInputPaste(event, ${idx})"
                          class="w-full px-3 py-2 bg-surface-container-low/60 border border-outline-variant/40 rounded-xl text-xs sm:text-sm text-on-surface focus:outline-none focus:border-primary focus:bg-white transition-all resize-y leading-relaxed"
                        >${(row.definition_en || row.example || '').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</textarea>
                      </td>
                      <td class="p-2">
                        <textarea 
                          data-row-idx="${idx}"
                          data-col="3"
                          rows="2"
                          placeholder="Definition bằng Tiếng Việt..."
                          oninput="App.updateBatchTableCell(${row.id}, 'definition_vn', this.value)"
                          onkeydown="App.handleBatchTableKeyNav(event, ${idx}, 3)"
                          onpaste="App.handleTableInputPaste(event, ${idx})"
                          class="w-full px-3 py-2 bg-surface-container-low/60 border border-outline-variant/40 rounded-xl text-xs sm:text-sm text-on-surface-variant focus:outline-none focus:border-primary focus:bg-white transition-all resize-y leading-relaxed"
                        >${(row.definition_vn || row.ipa || '').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</textarea>
                      </td>
                      <td class="p-2 text-center">
                        <button onclick="App.removeBatchTableRow(${row.id})" class="p-2 text-outline hover:text-error rounded-xl hover:bg-error-container/20 transition-colors" title="Xóa dòng này">
                          <span class="material-symbols-outlined text-lg">delete</span>
                        </button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              ` : `
                <!-- Bảng 2 Cột Chuẩn Cho Các Lớp Thường -->
                <thead class="bg-surface-container-low text-on-surface uppercase text-xs font-bold border-b border-outline-variant/30 sticky top-0 z-10">
                  <tr>
                    <th class="p-4 w-16 text-center text-outline">STT</th>
                    <th class="p-4 w-1/2">Từ vựng tiếng Anh (Word / Phrase) (*)</th>
                    <th class="p-4 w-1/2">Ý nghĩa tiếng Việt (Meaning) (*)</th>
                    <th class="p-4 w-20 text-center text-outline">Thao tác</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-outline-variant/20 bg-surface-container-lowest">
                  ${state.batchTableRows.map((row, idx) => `
                    <tr class="hover:bg-surface-container-low/40 transition-colors">
                      <td class="p-4 text-center font-bold text-xs text-outline">${idx + 1}</td>
                      <td class="p-2.5">
                        <input 
                          type="text" 
                          data-row-idx="${idx}"
                          data-col="0"
                          value="${row.word.replace(/"/g, '&quot;')}"
                          placeholder="Nhập từ vựng (ví dụ: ubiquitous, breakthrough...)"
                          oninput="App.updateBatchTableCell(${row.id}, 'word', this.value)"
                          onkeydown="App.handleBatchTableKeyNav(event, ${idx}, 0)"
                          onpaste="App.handleTableInputPaste(event, ${idx})"
                          class="w-full px-3.5 py-2.5 bg-surface-container-low/60 border border-outline-variant/40 rounded-xl text-sm font-semibold text-primary focus:outline-none focus:border-primary focus:bg-white transition-all"
                        />
                      </td>
                      <td class="p-2.5">
                        <input 
                          type="text" 
                          data-row-idx="${idx}"
                          data-col="1"
                          value="${row.meaning.replace(/"/g, '&quot;')}"
                          placeholder="Nhập ý nghĩa tiếng Việt..."
                          oninput="App.updateBatchTableCell(${row.id}, 'meaning', this.value)"
                          onkeydown="App.handleBatchTableKeyNav(event, ${idx}, 1)"
                          onpaste="App.handleTableInputPaste(event, ${idx})"
                          class="w-full px-3.5 py-2.5 bg-surface-container-low/60 border border-outline-variant/40 rounded-xl text-sm text-on-surface focus:outline-none focus:border-primary focus:bg-white transition-all"
                        />
                      </td>
                      <td class="p-2.5 text-center">
                        <button onclick="App.removeBatchTableRow(${row.id})" class="p-2 text-outline hover:text-error rounded-xl hover:bg-error-container/20 transition-colors" title="Xóa dòng này">
                          <span class="material-symbols-outlined text-lg">delete</span>
                        </button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              `}
            </table>
          </div>

          <div class="p-5 bg-surface-container-low border-t border-outline-variant/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="text-xs text-on-surface-variant">
              ${isHUST 
                ? '💡 <strong>Chế độ HUST:</strong> 4 cột chuyên biệt <em>Terms</em>, <em>Nghĩa tiếng Việt</em>, <em>Definition (EN)</em>, <em>Definition (VN)</em>. Lưu trực tiếp vào Database không qua AI!' 
                : '💡 <strong>Tự động tra IPA UK:</strong> Chỉ cần gõ <em>Từ vựng</em> và <em>Nghĩa</em>, hệ thống sẽ gọi thẳng <strong>Free Dictionary API</strong> để lấy <strong>Phiên âm chuẩn Anh-Anh (UK)</strong> khi lưu!'}
            </div>

            <div class="flex items-center gap-3">
              <button onclick="App.addBatchTableRows(1)" class="px-4 py-2.5 rounded-xl border border-outline-variant text-primary font-bold text-xs hover:bg-surface-container flex items-center gap-1">
                <span class="material-symbols-outlined text-sm">add</span> +1 Dòng
              </button>
              <button 
                onclick="App.saveBatchTableToSupabase()" 
                ${state.isSavingBatchTable ? 'disabled' : ''} 
                class="bg-gradient-to-r from-primary to-primary-container text-on-primary px-7 py-3 rounded-xl font-bold text-sm btn-press flex items-center gap-2 hover-lift shadow-md disabled:opacity-50"
              >
                ${state.isSavingBatchTable ? `
                  <span class="material-symbols-outlined animate-spin text-base">progress_activity</span>
                  <span>Đang xử lý & Lưu...</span>
                ` : `
                  <span class="material-symbols-outlined text-base">cloud_upload</span>
                  <span>${isHUST ? 'Lưu Thuật Ngữ Vào Supabase' : 'Lưu Toàn Bộ Từ Vựng Vào Supabase'}</span>
                `}
              </button>
            </div>
          </div>
        </div>

        ${state.isSavingBatchTable ? `
          <div class="p-4 rounded-xl bg-primary/10 border border-primary/30 flex items-center gap-3 text-primary text-sm font-bold">
            <span class="material-symbols-outlined animate-spin text-xl">sync</span>
            <span>${state.batchSaveProgressText}</span>
          </div>
        ` : ''}
      </div>
    `;
  },

  // 3. Classes View (Admin / Teacher List & Student Direct Drilldown)
  renderClassesView() {
    const isStudent = state.currentUser?.role === 'student';
    const isAssistant = state.currentUser?.role === 'assistant_teacher';
    const isHost = (state.currentUser?.role === 'host' || state.currentUser?.role === 'teacher');

    // If student has selected a class detail, render that detail
    if (state.selectedClassDetailId) {
      return this.renderClassDetailView(state.selectedClassDetailId);
    }

    const visibleClasses = this.getManagedClasses(state.currentUser);

    // If student has exactly 1 class and hasn't explicitly navigated out, show that class
    if (isStudent && visibleClasses.length === 1) {
      return this.renderClassDetailView(visibleClasses[0].id);
    }

    // CHỈ HIỂN THỊ CÁC LỚP LỚN / LỚP CHA Ở BÊN NGOÀI MÀN HÌNH QUẢN LÝ LỚP HỌC
    const rootClasses = visibleClasses.filter(c => !c.parent_id && c.category !== 'HUST_CHILD');

    return `
      <div class="flex-1 min-w-0 max-w-full flex flex-col gap-stack-lg max-w-container-max mx-auto w-full">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 class="font-display-lg text-headline-lg md:text-display-lg text-on-surface">
              ${isHost ? 'Quản lý Lớp học & Chuyên đề' : 'Danh sách Lớp học'}
            </h2>
            <p class="font-body-md text-sm text-on-surface-variant">
              ${isHost ? 'Bấm vào từng lớp học để xem các bài học, kho từ vựng và phân lớp học sinh.' : 'Chọn lớp học của bạn để bắt đầu luyện tập từ vựng và làm bài tập.'}
            </p>
          </div>
          ${!isStudent ? `
            <button onclick="App.openCreateClassModal()" class="bg-primary text-on-primary px-5 py-3 rounded-xl font-bold text-sm flex items-center gap-2 btn-press hover-lift self-start sm:self-auto shadow-md">
              <span class="material-symbols-outlined">add</span>
              Tạo Lớp Học Mới
            </button>
          ` : ''}
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter">
          ${rootClasses.length > 0 ? rootClasses.map(c => {
            const classVocab = state.vocabulary.filter(v => v.class_id === c.id);
            const classLessons = state.lessons.filter(l => l.class_id === c.id);
            const classStudents = state.usersList.filter(u => u.role === 'student' && (u.class_id === c.id || (Array.isArray(u.enrolled_classes) && u.enrolled_classes.includes(c.id))));
            const isCreator = c.creator_id === state.currentUser?.id || c.created_by === state.currentUser?.id;
            const childCount = state.classes.filter(sub => Number(sub.parent_id) === c.id || (c.id === 11 && (sub.category === 'HUST_CHILD' || (sub.name && sub.name.includes('HUST-'))))).length;
            const isHUST = c.id === 11 || c.class_code === 'HUST20261' || c.category === 'HUST' || (c.name && c.name.includes('HUST'));

            return `
              <div class="bg-surface-container-lowest p-6 rounded-3xl ambient-shadow border border-outline-variant/30 flex flex-col justify-between hover-lift transition-all">
                <div>
                  <div class="flex items-center justify-between mb-3">
                    <span class="px-3 py-1 rounded-full bg-primary-container/20 text-primary font-mono text-xs font-bold">
                      ${childCount > 0 ? `LỚP LỚN • ${childCount} LỚP CON` : `Mã: ${c.class_code}`}
                    </span>
                    <button onclick="navigator.clipboard.writeText('${c.class_code}'); App.showToast('Đã copy mã lớp ${c.class_code}!', 'success')" class="text-outline hover:text-primary p-1" title="Copy mã lớp">
                      <span class="material-symbols-outlined text-base">content_copy</span>
                    </button>
                  </div>
                  <h3 class="font-headline-md text-lg font-bold text-on-surface mb-2">${c.name}</h3>
                  <div class="flex items-center gap-3 text-xs text-on-surface-variant mb-4 flex-wrap">
                    <span>📖 <strong>${classLessons.length}</strong> bài học</span>
                    <span>•</span>
                    <span>📚 <strong>${classVocab.length}</strong> từ</span>
                    ${!isStudent ? `<span>•</span> <span>👥 <strong>${classStudents.length}</strong> học sinh</span>` : ''}
                    ${childCount > 0 ? `<span>•</span> <span class="text-primary font-bold">⚡ <strong>${childCount}</strong> lớp con</span>` : ''}
                  </div>
                </div>
                <div>
                  <div class="flex items-center gap-2 pt-3 border-t border-outline-variant/30">
                    <button onclick="App.openClassDetail(${c.id})" class="flex-1 bg-primary text-on-primary font-bold text-xs py-2.5 rounded-xl btn-press hover-lift transition-colors text-center flex items-center justify-center gap-1.5 shadow-sm">
                      <span class="material-symbols-outlined text-base">school</span>
                      <span>${childCount > 0 ? '👉 Mở Lớp Lớn & Xem Lớp Con' : '👉 Vào Chi Tiết Lớp'}</span>
                    </button>
                    ${(isHost || isCreator) ? `
                      <button onclick="App.deleteClass(${c.id})" class="p-2 text-outline hover:text-error rounded-xl hover:bg-error-container/20 transition-colors" title="Xóa lớp">
                        <span class="material-symbols-outlined text-base">delete</span>
                      </button>
                    ` : ''}
                  </div>
                </div>
              </div>
            `;
          }).join('') : `
            <div class="col-span-full p-12 bg-surface-container-lowest rounded-3xl border border-outline-variant/30 text-center">
              <span class="material-symbols-outlined text-5xl text-outline mb-2">school</span>
              <p class="text-on-surface font-bold text-base mb-1">Chưa có lớp học nào</p>
              ${!isStudent ? `
                <p class="text-outline text-xs mb-4">Bấm nút "Tạo Lớp Học Mới" ở trên để tạo lớp đầu tiên của bạn!</p>
                <button onclick="App.openCreateClassModal()" class="bg-primary text-on-primary px-5 py-2.5 rounded-xl font-bold text-xs inline-flex items-center gap-1.5 hover-lift">
                  <span class="material-symbols-outlined text-base">add</span> Tạo Lớp Ngay
                </button>
              ` : `
                <p class="text-outline text-xs">Vui lòng liên hệ Host để được phân vào lớp học của bạn.</p>
              `}
            </div>
          `}
        </div>
      </div>
    `;
  },

  // 3.1. Class Detail View (Class-Centric Hub: Units, Vocabulary, and Teacher-Only Student Reports)
  renderClassDetailView(classId) {
    const isStudent = state.currentUser?.role === 'student';
    const isAssistant = state.currentUser?.role === 'assistant_teacher';
    const isHost = (state.currentUser?.role === 'host' || state.currentUser?.role === 'teacher');
    const isTeacher = !isStudent;

    const targetClassId = Number(classId) || this.getEffectiveClassId();
    const activeClass = state.classes.find(c => Number(c.id) === targetClassId) || state.classes[0] || { name: `Lớp #${targetClassId}`, class_code: "QS9A" };

    // Lớp cha HUST Hub: CHỈ xác nhận khi mã lớp là HUST20261 hoặc tên chứa HUST20261 (TUYỆT ĐỐI không để lớp thường như TA9_HƯƠNG+DUY bị dính)
    const isHUSTHub = Boolean(
      (activeClass.class_code && activeClass.class_code.toUpperCase() === 'HUST20261') || 
      (activeClass.name && activeClass.name.toUpperCase().includes('HUST20261'))
    );
    
    // Lớp con HUST: Không phải lớp cha và có parent_id = 11 hoặc tên bắt đầu bằng HUST- hoặc category = HUST_CHILD
    const isHUSTChild = Boolean(
      !isHUSTHub && (
        Number(activeClass.parent_id) === 11 || 
        activeClass.category === 'HUST_CHILD' || 
        (activeClass.name && activeClass.name.toUpperCase().startsWith('HUST-'))
      )
    );
    
    const isHUSTFamily = isHUSTHub || isHUSTChild;
    
    // Lớp con: CHỈ lấy các lớp có parent_id trùng với lớp đang mở (hoặc nếu là HUST Hub thì lấy đúng các lớp con HUST)
    const childClasses = isHUSTHub 
      ? state.classes.filter(c => Number(c.parent_id) === 11 || c.category === 'HUST_CHILD' || (c.name && c.name.toUpperCase().startsWith('HUST-')))
      : state.classes.filter(c => Number(c.parent_id) === targetClassId && Number(c.parent_id) !== 0);

    const classLessons = state.lessons.filter(l => Number(l.class_id) === targetClassId);
    const classVocab = state.vocabulary.filter(v => Number(v.class_id) === targetClassId);

    // Xác định tập hợp ID lớp liên quan (nếu xem lớp cha HUST Hub thì bao gồm cả lớp cha 11 và các lớp con HUST)
    const relatedClassIds = isHUSTHub 
      ? [targetClassId, ...childClasses.map(c => Number(c.id))]
      : [targetClassId];

    const isMemberOfThisClass = (u) => {
      const directId = Number(u.class_id);
      const enrolled = Array.isArray(u.enrolled_classes) ? u.enrolled_classes.map(Number) : [];
      return relatedClassIds.includes(directId) || enrolled.some(cid => relatedClassIds.includes(cid));
    };

    // Toàn bộ thành viên lớp (Học sinh + Trợ giảng + Giáo viên, trừ Host chính)
    const classMembers = state.usersList.filter(u => u.role !== 'host' && isMemberOfThisClass(u));
    const classStudents = classMembers.filter(u => u.role === 'student');
    const classAssistants = classMembers.filter(u => u.role === 'assistant_teacher' || u.role === 'teacher');

    const classStudySessions = (state.studySessions || []).filter(s => relatedClassIds.includes(Number(s.class_id)));
    const classTestSessions = (state.testSessions || []).filter(s => relatedClassIds.includes(Number(s.class_id)));

    // Xử lý tab: Nếu là học sinh, tuyệt đối không vào tab accounts
    let currentTab = state.classDetailTab;
    if (isStudent && currentTab === 'accounts') {
      currentTab = 'units';
    }
    if (!currentTab) {
      currentTab = isHUSTHub ? 'subclasses' : 'units';
    }

    return `
      <div class="flex-1 min-w-0 max-w-full flex flex-col gap-stack-lg max-w-container-max mx-auto w-full">
        
        <!-- Class Hub Header -->
        <div class="bg-surface-container-lowest p-6 rounded-3xl ambient-shadow border border-primary/20 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div class="flex items-start sm:items-center gap-3.5">
            ${!isStudent ? `
              <button onclick="App.state.selectedClassDetailId = null; App.render();" class="p-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-primary font-bold text-xs transition-colors shrink-0" title="Danh sách các lớp">
                <span class="material-symbols-outlined text-lg">arrow_back</span>
              </button>
            ` : ''}
            <div class="w-12 h-12 rounded-2xl bg-gradient-to-br from-primary to-primary-container text-on-primary flex items-center justify-center font-bold text-xl shadow-md shrink-0">
              <span class="material-symbols-outlined text-2xl">${isHUSTFamily ? 'bolt' : 'school'}</span>
            </div>
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <h2 class="font-display-lg text-xl sm:text-2xl font-bold text-on-surface">${activeClass.name}</h2>
                <span class="px-2.5 py-0.5 rounded-full ${isHUSTHub ? 'bg-amber-500 text-black font-black' : isHUSTChild ? 'bg-amber-500/20 text-amber-500 font-bold' : 'bg-primary-container/20 text-primary font-bold'} text-xs font-mono">
                  ${isHUSTHub ? '⚡ HUST HUB' : isHUSTChild ? '⚡ LỚP CON HUST' : `Mã: ${activeClass.class_code}`}
                </span>
              </div>
              <div class="flex items-center gap-3 text-xs text-on-surface-variant mt-1 flex-wrap">
                <span>📖 <strong>${classLessons.length}</strong> bài học</span>
                <span>•</span>
                <span>📚 <strong>${classVocab.length}</strong> từ vựng</span>
                <span>•</span>
                <span>👥 <strong>${classMembers.length}</strong> thành viên ${classAssistants.length > 0 ? `(${classStudents.length} học sinh, ${classAssistants.length} trợ giảng)` : 'học sinh'}</span>
                ${isHUSTHub ? `<span>•</span> <span>⚡ <strong>${childClasses.length}</strong> lớp nhỏ</span>` : ''}
              </div>
            </div>
          </div>

          <!-- Fast Launcher Actions -->
          <div class="flex items-center gap-2 flex-wrap">
            ${(isHUSTHub && isTeacher) ? `
              <button onclick="App.openCreateChildClassModal(${targetClassId})" class="bg-primary text-on-primary font-bold text-xs px-4 py-2.5 rounded-xl btn-press flex items-center gap-1.5 shadow-sm hover-lift">
                <span class="material-symbols-outlined text-sm">add_circle</span> Thêm Lớp Nhỏ
              </button>
            ` : isHUSTChild ? `
              <button onclick="App.openClassDetail(11)" class="bg-surface-container text-on-surface hover:bg-surface-container-high border border-outline-variant/40 px-3.5 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 hover-lift">
                <span class="material-symbols-outlined text-sm">arrow_back</span> Về Lớp Cha (HUST)
              </button>
            ` : ''}
            <button onclick="App.openCreateLessonModal(${targetClassId})" class="bg-primary text-on-primary font-bold text-xs px-4 py-2.5 rounded-xl btn-press flex items-center gap-1.5 shadow-sm hover-lift">
              <span class="material-symbols-outlined text-sm">add</span> Thêm Bài Học
            </button>
            <button onclick="App.openImportVocabAIModal(${targetClassId})" class="bg-primary-container text-on-primary-container px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 hover-lift shadow-sm">
              <span class="material-symbols-outlined text-sm">smart_toy</span> Nhập File AI (PDF/Excel)
            </button>
            <button onclick="App.openMultiLessonQuizModal(${targetClassId})" class="bg-gradient-to-r from-secondary to-secondary-container text-on-secondary px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 hover-lift shadow-sm">
              <span class="material-symbols-outlined text-sm">checklist</span> Thi Nhiều Bài Học
            </button>
            <button onclick="App.startLessonFlashcard(null)" class="bg-secondary-container text-on-secondary-container px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 hover-lift shadow-sm">
              <span class="material-symbols-outlined text-sm">style</span> Luyện Flashcard
            </button>
            <button onclick="App.startRandomClassQuiz()" class="bg-primary text-on-primary px-4 py-2.5 rounded-xl font-bold text-xs btn-press flex items-center gap-1.5 hover-lift shadow-sm">
              <span class="material-symbols-outlined text-sm">quiz</span> Kiểm Tra Ngẫu Nhiên
            </button>
          </div>
        </div>

        <!-- Class Section Navigation Tabs -->
        <div class="flex items-center gap-2 border-b border-outline-variant/30 pb-2 overflow-x-auto">
          ${isHUSTHub ? `
            <button onclick="App.setClassDetailTab('subclasses')" class="px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-2 transition-all shrink-0 ${currentTab === 'subclasses' ? 'bg-primary text-on-primary shadow-sm' : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'}">
              <span class="material-symbols-outlined text-base">account_tree</span>
              <span>Lớp Nhỏ / Phân Nhánh (${childClasses.length})</span>
            </button>
          ` : ''}

          <button onclick="App.setClassDetailTab('units')" class="px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-2 transition-all shrink-0 ${currentTab === 'units' ? 'bg-primary text-on-primary shadow-sm' : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'}">
            <span class="material-symbols-outlined text-base">auto_stories</span>
            <span>1. Danh Sách Bài Học (${classLessons.length})</span>
          </button>
          
          <button onclick="App.setClassDetailTab('vocabulary')" class="px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-2 transition-all shrink-0 ${currentTab === 'vocabulary' ? 'bg-primary text-on-primary shadow-sm' : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'}">
            <span class="material-symbols-outlined text-base">menu_book</span>
            <span>2. Kho Từ Vựng (${classVocab.length})</span>
          </button>

          ${isTeacher ? `
            <button onclick="App.setClassDetailTab('accounts')" class="px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-2 transition-all shrink-0 ${currentTab === 'accounts' ? 'bg-primary text-on-primary shadow-sm' : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'}">
              <span class="material-symbols-outlined text-base">manage_accounts</span>
              <span>3. Thành Viên & Phân Quyền (${classMembers.length})</span>
            </button>
          ` : ''}

          <button onclick="App.setClassDetailTab('reports')" class="px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-2 transition-all shrink-0 ${currentTab === 'reports' ? 'bg-primary text-on-primary shadow-sm' : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'}">
            <span class="material-symbols-outlined text-base">analytics</span>
            <span>${isTeacher ? '4. Báo Cáo Học Sinh & Thời Gian Học' : '3. Báo Cáo Học Tập Cá Nhân'}</span>
          </button>
        </div>

        <!-- TAB 1: UNITS / LESSONS -->
        ${currentTab === 'units' ? `
          <div class="flex flex-col gap-4">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 class="font-headline-md text-base font-bold text-on-surface">Các Chuyên Đề & Bài Học (Units)</h3>
                <p class="text-xs text-on-surface-variant">Luyện tập từ vựng, flashcard 3D và thi thử theo từng Unit của lớp.</p>
              </div>
              <div class="flex items-center gap-2 flex-wrap">
                <button onclick="App.openMultiLessonQuizModal(${targetClassId})" class="bg-gradient-to-r from-secondary to-secondary-container text-on-secondary px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 hover-lift shadow-sm">
                  <span class="material-symbols-outlined text-sm">checklist</span> Thi Nhiều Unit
                </button>
                <button onclick="App.openCreateLessonModal(${targetClassId})" class="bg-primary text-on-primary px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 btn-press hover-lift shadow-sm">
                  <span class="material-symbols-outlined text-sm">add</span> Thêm Bài Học Mới
                </button>
                <button onclick="App.openCreateVocabularyModal(null, ${targetClassId})" class="bg-secondary-container text-on-secondary-container px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 hover-lift">
                  <span class="material-symbols-outlined text-sm">add_circle</span> Thêm 1 Từ
                </button>
                <button onclick="App.openBatchTableModal(null, ${targetClassId})" class="bg-surface-container text-primary px-3.5 py-2 rounded-xl font-bold text-xs border border-primary/30 flex items-center gap-1.5 hover:bg-surface-container-high">
                  <span class="material-symbols-outlined text-sm">table_rows</span> Bảng Nhập Từ Hàng Loạt
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter">
              ${classLessons.length > 0 ? classLessons.map(l => {
                const count = classVocab.filter(v => v.lesson_id === l.id).length;
                return `
                  <div class="bg-surface-container-lowest p-6 rounded-2xl ambient-shadow border border-outline-variant/30 flex flex-col justify-between hover-lift">
                    <div>
                      <div class="flex items-center justify-between mb-2.5">
                        <span class="px-2.5 py-0.5 bg-surface-container-high rounded-full text-xs font-bold text-primary">Unit #${l.id}</span>
                        <span class="text-xs text-outline">${count} từ vựng</span>
                      </div>
                      <h4 onclick="App.openLessonVocabModal(${l.id})" class="font-headline-md text-base font-bold text-on-surface mb-3 cursor-pointer hover:text-primary transition-colors flex items-center justify-between group" title="Xem toàn bộ từ vựng bài học này">
                        <span>${escapeHtml(l.title)}</span>
                        <span class="material-symbols-outlined text-sm opacity-0 group-hover:opacity-100 text-primary transition-opacity">visibility</span>
                      </h4>
                    </div>
                    <div>
                      <button onclick="App.openLessonVocabModal(${l.id})" class="w-full mb-2 py-1.5 px-3 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary font-bold text-xs flex items-center justify-center gap-1.5 transition-colors border border-outline-variant/30" title="Xem toàn bộ từ vựng của bài học này">
                        <span class="material-symbols-outlined text-sm">visibility</span>
                        <span>Xem toàn bộ từ vựng (${count})</span>
                      </button>
                      <div class="flex items-center gap-1.5 pt-2 border-t border-outline-variant/30 flex-wrap">
                        <button onclick="App.openCreateVocabularyModal(${l.id}, ${targetClassId})" class="p-2 bg-surface-container text-primary rounded-lg font-bold text-xs hover:bg-primary hover:text-on-primary transition-colors" title="Thêm 1 từ vào Unit này">
                          <span class="material-symbols-outlined text-sm">add</span>
                        </button>
                        <button onclick="App.openBatchTableModal(${l.id}, ${targetClassId})" class="p-2 bg-surface-container text-primary rounded-lg font-bold text-xs hover:bg-primary hover:text-on-primary transition-colors" title="Nhập bảng nhiều từ vào Unit này">
                          <span class="material-symbols-outlined text-sm">table_rows</span>
                        </button>
                        <button onclick="App.startLessonFlashcard(${l.id})" class="flex-1 bg-surface-container-lowest text-primary py-2 rounded-lg font-bold text-xs border border-primary/20 hover:bg-primary hover:text-on-primary transition-colors text-center flex items-center justify-center gap-1">
                          <span class="material-symbols-outlined text-sm">style</span> Luyện thẻ
                        </button>
                        <button onclick="App.startNewQuiz(${l.id}, false)" class="flex-1 bg-primary text-on-primary py-2 rounded-lg font-bold text-xs hover:bg-primary-container transition-colors text-center flex items-center justify-center gap-1">
                          <span class="material-symbols-outlined text-sm">quiz</span> Thi thử
                        </button>
                        ${isTeacher ? `
                          <button onclick="App.deleteLesson(${l.id})" class="p-2 text-outline hover:text-error rounded-lg hover:bg-error-container/20 transition-colors" title="Xóa bài học">
                            <span class="material-symbols-outlined text-sm">delete</span>
                          </button>
                        ` : ''}
                      </div>
                    </div>
                  </div>
                `;
              }).join('') : `
                <div class="col-span-full p-8 text-center bg-surface-container-lowest rounded-2xl border border-outline-variant/30">
                  <p class="text-outline font-semibold">Chưa có bài học nào trong lớp này.</p>
                  <button onclick="App.openCreateLessonModal(${targetClassId})" class="mt-3 bg-primary text-on-primary px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 btn-press hover-lift shadow-sm">
                    <span class="material-symbols-outlined text-sm">add</span> Thêm Bài Học Đầu Tiên
                  </button>
                </div>
              `}
            </div>
          </div>
        ` : ''}

        <!-- TAB 2: VOCABULARY INVENTORY -->
        ${currentTab === 'vocabulary' ? `
          <div class="flex flex-col gap-4">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 class="font-headline-md text-base font-bold text-on-surface">Kho Từ Vựng Của Lớp</h3>
                <p class="text-xs text-on-surface-variant">Tra cứu và quản lý toàn bộ từ vựng của lớp.</p>
              </div>
              <div class="flex items-center gap-2 flex-wrap">
                <button onclick="App.openCreateLessonModal(${targetClassId})" class="bg-surface-container hover:bg-surface-container-high text-on-surface px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors border border-outline-variant/30">
                  <span class="material-symbols-outlined text-sm">add</span> Thêm Bài Học
                </button>
                <button onclick="App.openImportVocabAIModal(${targetClassId})" class="bg-primary text-on-primary px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 btn-press hover-lift">
                  <span class="material-symbols-outlined text-sm">smart_toy</span> Nhập Từ Bằng AI (PDF/Excel)
                </button>
                <button onclick="App.openCreateVocabularyModal(null, ${targetClassId})" class="bg-secondary-container text-on-secondary-container px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 hover-lift">
                  <span class="material-symbols-outlined text-sm">add_circle</span> Thêm 1 Từ
                </button>
                <button onclick="App.openBatchTableModal(null, ${targetClassId})" class="bg-primary-container text-on-primary-container px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 btn-press hover-lift">
                  <span class="material-symbols-outlined text-sm">table_rows</span> Thêm Dạng Bảng
                </button>
                <button onclick="App.exportClassVocabulary(${targetClassId})" class="bg-surface-container text-on-surface px-3.5 py-2 rounded-xl font-bold text-xs border border-outline-variant/40 flex items-center gap-1 hover:bg-surface-container-high">
                  <span class="material-symbols-outlined text-sm">download</span> Xuất Excel
                </button>
              </div>
            </div>

            <!-- Filters -->
            <div class="bg-surface-container-lowest p-4 rounded-2xl ambient-shadow border border-outline-variant/30 flex flex-col md:flex-row items-center gap-3">
              <div class="relative flex-1 w-full">
                <span class="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline">search</span>
                <input 
                  type="text" 
                  id="class-vocab-search"
                  placeholder="Tìm kiếm từ vựng, phiên âm hoặc nghĩa..." 
                  value="${escapeHtml(state.searchQuery)}"
                  oninput="App.handleSearchInput('searchQuery', this.value, this)"
                  class="w-full pl-10 pr-4 py-2 bg-surface-container-low border border-outline-variant/40 rounded-xl text-xs focus:outline-none focus:border-primary"
                />
              </div>

              <select 
                onchange="App.state.selectedLessonId = this.value ? Number(this.value) : null; App.render();"
                class="w-full md:w-56 py-2 pl-3 pr-8 bg-surface-container-low border border-outline-variant/40 rounded-xl text-xs font-semibold focus:outline-none"
              >
                <option value="">📚 Toàn bộ bài học (${classVocab.length} từ)</option>
                ${classLessons.map(l => `<option value="${l.id}" ${state.selectedLessonId === l.id ? 'selected' : ''}>📖 ${escapeHtml(l.title)} (${classVocab.filter(v => v.lesson_id === l.id).length} từ)</option>`).join('')}
              </select>
            </div>

            <!-- Vocab Cards -->
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter">
              ${(() => {
                const filtered = classVocab.filter(v => {
                  const matchLesson = !state.selectedLessonId || v.lesson_id === Number(state.selectedLessonId);
                  const q = (state.searchQuery || '').toLowerCase().trim();
                  const matchSearch = !q || 
                    (v.word || '').toLowerCase().includes(q) || 
                    (v.meaning || '').toLowerCase().includes(q) ||
                    (v.ipa || '').toLowerCase().includes(q);
                  return matchLesson && matchSearch;
                });

                if (filtered.length === 0) {
                  return `
                    <div class="col-span-full p-8 text-center bg-surface-container-lowest rounded-2xl border border-outline-variant/30">
                      <p class="text-outline font-semibold">Không tìm thấy từ vựng nào.</p>
                    </div>
                  `;
                }

                return filtered.map(item => {
                  const lessonObj = classLessons.find(l => l.id === item.lesson_id);
                  const lessonLabel = lessonObj ? lessonObj.title : `Unit #${item.lesson_id}`;
                  const safeWordJs = escapeJsString(item.word);

                  return `
                    <div class="bg-surface-container-lowest p-6 rounded-2xl ambient-shadow border border-outline-variant/30 flex flex-col justify-between hover-lift">
                      <div>
                        <div class="flex items-start justify-between gap-2 mb-2">
                          <div>
                            <h4 class="font-headline-md text-lg font-bold text-primary flex items-center gap-2">
                              <span>${escapeHtml(item.word)}</span>
                              <button onclick="App.speakWord('${safeWordJs}')" class="w-7 h-7 rounded-full bg-primary/10 text-primary hover:bg-primary hover:text-on-primary flex items-center justify-center transition-colors shrink-0" title="Nghe phát âm">
                                <span class="material-symbols-outlined text-sm">volume_up</span>
                              </button>
                            </h4>
                            <span class="font-mono text-xs text-outline">${escapeHtml(item.ipa || '')}</span>
                          </div>
                          <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${item.is_grammar ? 'bg-amber-100 text-amber-800' : 'bg-primary-container/20 text-primary'}">
                            ${item.is_grammar ? 'Ngữ pháp' : 'Từ vựng'}
                          </span>
                        </div>
                        <p class="font-body-md text-sm font-semibold text-on-surface mb-2">${escapeHtml(item.meaning)}</p>
                        ${isHUSTFamily && item.example ? `<p class="text-xs italic text-on-surface-variant mb-3">"${escapeHtml(item.example)}"</p>` : ''}
                      </div>

                      <div class="flex items-center justify-between pt-3 border-t border-outline-variant/30 text-xs gap-2">
                        <span class="text-outline text-[11px] truncate max-w-[140px]" title="${escapeHtml(lessonLabel)}">${escapeHtml(lessonLabel)}</span>
                        <div class="flex items-center gap-1.5 shrink-0">
                          ${state.knownWords.has(item.id) ? '<span class="text-[10px] font-bold text-green-700 bg-green-100 px-2 py-0.5 rounded-full">✓ Đã thuộc</span>' : ''}
                          <button onclick="App.openEditVocabularyModal(${item.id})" class="p-1.5 text-outline hover:text-primary rounded-lg hover:bg-surface-container" title="Sửa từ">
                            <span class="material-symbols-outlined text-base">edit</span>
                          </button>
                          <button onclick="App.deleteVocabulary(${item.id}, '${safeWordJs}')" class="p-1.5 text-outline hover:text-error rounded-lg hover:bg-error-container/20" title="Xóa từ">
                            <span class="material-symbols-outlined text-base">delete</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  `;
                }).join('');
              })()}
            </div>
          </div>
        ` : ''}

        <!-- TAB 3: CLASS MEMBERS & ROLE ASSIGNMENT -->
        ${currentTab === 'accounts' ? `
          <div class="flex flex-col gap-4 min-w-0 w-full max-w-full">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 class="font-headline-md text-base font-bold text-on-surface">${isTeacher ? 'Quản Lý & Phân Quyền Thành Viên' : 'Danh Sách Thành Viên Cùng Lớp'}</h3>
                <p class="text-xs text-on-surface-variant">
                  ${isTeacher 
                    ? `Danh sách thành viên (Học sinh, Trợ giảng, Giáo viên) thuộc lớp <strong>${activeClass.name}</strong>, cấp tài khoản, đổi mật khẩu và đổi vai trò.` 
                    : `Danh sách các thành viên trong lớp <strong>${activeClass.name}</strong> cùng thời gian học tập.`
                  }
                </p>
              </div>
              ${isTeacher ? `
                <div class="flex items-center gap-2 flex-wrap">
                  <button onclick="App.openCreateUserModal(${targetClassId})" class="bg-primary text-on-primary px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 btn-press hover-lift">
                    <span class="material-symbols-outlined text-sm">person_add</span> + Cấp Tài Khoản Mới
                  </button>
                </div>
              ` : ''}
            </div>

            <!-- Member Search & Role Filter Bar -->
            <div class="bg-surface-container-lowest p-4 rounded-2xl ambient-shadow border border-outline-variant/30 flex items-center justify-between gap-3 flex-wrap">
              <div class="flex items-center gap-2 flex-1 min-w-[240px]">
                <span class="material-symbols-outlined text-outline text-lg">search</span>
                <input 
                  type="text" 
                  id="class-student-search" 
                  placeholder="Tìm kiếm theo tên hoặc username..." 
                  oninput="App.handleSearchInput('studentSearchQuery', this.value, this)"
                  value="${escapeHtml(state.studentSearchQuery || '')}"
                  class="bg-transparent text-xs text-on-surface focus:outline-none w-full font-medium"
                />
                ${state.studentSearchQuery ? `
                  <button onclick="App.state.studentSearchQuery = ''; App.render();" class="text-outline hover:text-on-surface p-1">
                    <span class="material-symbols-outlined text-base">close</span>
                  </button>
                ` : ''}
              </div>

              <!-- Role filter chips -->
              <div class="flex items-center gap-1.5 flex-wrap">
                <button onclick="App.setClassMemberRoleFilter('all')" class="px-3 py-1.5 rounded-xl font-bold text-xs transition-colors ${(state.classMemberRoleFilter || 'all') === 'all' ? 'bg-primary text-on-primary shadow-sm' : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'}">
                  Tất cả (${classMembers.length})
                </button>
                <button onclick="App.setClassMemberRoleFilter('student')" class="px-3 py-1.5 rounded-xl font-bold text-xs transition-colors ${state.classMemberRoleFilter === 'student' ? 'bg-primary text-on-primary shadow-sm' : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'}">
                  🎓 Học sinh (${classStudents.length})
                </button>
                <button onclick="App.setClassMemberRoleFilter('assistant')" class="px-3 py-1.5 rounded-xl font-bold text-xs transition-colors ${state.classMemberRoleFilter === 'assistant' ? 'bg-primary text-on-primary shadow-sm' : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'}">
                  👩‍🏫 Trợ giảng / GV (${classAssistants.length})
                </button>
              </div>
            </div>

            <!-- Class Members Table -->
            <div class="w-full max-w-full min-w-0 bg-surface-container-lowest rounded-2xl ambient-shadow border border-outline-variant/30 overflow-hidden">
              <div class="w-full overflow-x-auto">
                <table class="w-full text-left text-xs border-collapse">
                  <thead class="bg-surface-container-low text-outline uppercase font-bold border-b border-outline-variant/30">
                    <tr>
                      <th class="p-3.5 w-12 text-center">STT</th>
                      <th class="p-3.5">Họ và Tên</th>
                      <th class="p-3.5">Tên Đăng Nhập</th>
                      <th class="p-3.5">Mật Khẩu</th>
                      <th class="p-3.5 text-center">Vai Trò</th>
                      <th class="p-3.5">Lớp Phân Bổ</th>
                      <th class="p-3.5 text-center">Chuỗi / Tiến Độ</th>
                      <th class="p-3.5 text-center">Thao Tác</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-outline-variant/20">
                    ${(() => {
                      const filteredMembers = classMembers.filter(u => {
                        if (state.classMemberRoleFilter === 'student' && u.role !== 'student') return false;
                        if (state.classMemberRoleFilter === 'assistant' && u.role !== 'assistant_teacher' && u.role !== 'teacher') return false;

                        if (!state.studentSearchQuery) return true;
                        const q = state.studentSearchQuery.toLowerCase();
                        return (u.full_name || '').toLowerCase().includes(q) || (u.username || '').toLowerCase().includes(q);
                      });

                      if (filteredMembers.length === 0) {
                        return `
                          <tr>
                            <td colspan="8" class="p-8 text-center text-outline">
                              <span class="material-symbols-outlined text-4xl block mb-2 text-outline/60">person_off</span>
                              ${state.studentSearchQuery ? 'Không tìm thấy thành viên nào khớp với từ khóa tìm kiếm.' : 'Chưa có thành viên nào trong danh mục này.'}
                              <div class="mt-3">
                                <button onclick="App.openCreateUserModal(${targetClassId})" class="bg-primary text-on-primary px-4 py-2 rounded-xl font-bold text-xs inline-flex items-center gap-1.5 hover-lift">
                                  <span class="material-symbols-outlined text-sm">person_add</span> Cấp Tài Khoản Ngay
                                </button>
                              </div>
                            </td>
                          </tr>
                        `;
                      }

                      return filteredMembers.map((u, idx) => {
                        const isUserStudent = u.role === 'student';
                        const studentStreak = this.getStudentRealtimeStreak(u);
                        const userFlashcards = classStudySessions.filter(s => this.isSessionOfStudent(s, u));
                        const userQuizzes = classTestSessions.filter(s => this.isSessionOfStudent(s, u));
                        const fcSecs = userFlashcards.filter(s => s.activity_type === 'flashcard').reduce((acc, s) => acc + (s.duration_seconds || 0), 0);
                        const quizSecs = userQuizzes.reduce((acc, s) => acc + (s.duration_seconds || 0), 0);
                        const totalMins = Math.max(0, Math.round((fcSecs + quizSecs) / 60));

                        // Assigned class label
                        const uClass = state.classes.find(c => Number(c.id) === Number(u.class_id));
                        const enrolledNames = Array.isArray(u.enrolled_classes) && u.enrolled_classes.length > 0
                          ? u.enrolled_classes.map(cid => state.classes.find(c => Number(c.id) === Number(cid))?.name).filter(Boolean)
                          : [];
                        const classDisplayText = enrolledNames.length > 0
                          ? enrolledNames.join(', ')
                          : (uClass ? uClass.name : 'Chưa gán');

                        return `
                          <tr class="hover:bg-surface-container-low/50 transition-colors">
                            <td class="p-3.5 text-center font-bold text-outline">${idx + 1}</td>
                            <td class="p-3.5 font-bold text-on-surface">
                              <div class="flex items-center gap-2.5">
                                <div class="w-8 h-8 rounded-xl ${u.role === 'teacher' ? 'bg-purple-100 text-purple-900' : u.role === 'assistant_teacher' ? 'bg-blue-100 text-blue-900' : 'bg-primary/10 text-primary'} flex items-center justify-center font-bold text-xs">
                                  ${u.role === 'teacher' ? '👨‍🏫' : u.role === 'assistant_teacher' ? '👩‍🏫' : '🎓'}
                                </div>
                                <div>
                                  <p class="font-bold text-on-surface">${u.full_name}</p>
                                  <span class="text-[11px] text-outline">Tham gia: ${new Date(u.created_at || Date.now()).toLocaleDateString('vi-VN')}</span>
                                </div>
                              </div>
                            </td>
                            <td class="p-3.5 font-mono font-bold text-primary">@${u.username}</td>
                            <td class="p-3.5 font-mono text-outline">
                              <span class="bg-surface-container px-2.5 py-1 rounded-md font-bold text-on-surface font-mono">${u.password || '123456'}</span>
                            </td>
                            <td class="p-3.5 text-center">
                              ${state.currentUser?.role === 'host' ? `
                                <select onchange="App.changeUserRole('${u.id}', this.value)" class="bg-surface-container border border-outline-variant/60 rounded-lg px-2 py-1 text-xs font-bold text-on-surface focus:outline-none focus:border-primary cursor-pointer hover:border-primary transition-colors">
                                  <option value="student" ${u.role === 'student' ? 'selected' : ''}>🎓 Học sinh</option>
                                  <option value="assistant_teacher" ${u.role === 'assistant_teacher' ? 'selected' : ''}>👩‍🏫 Trợ giảng</option>
                                  <option value="teacher" ${u.role === 'teacher' ? 'selected' : ''}>👨‍🏫 Giáo viên</option>
                                </select>
                              ` : `
                                <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold text-xs ${
                                  u.role === 'assistant_teacher' ? 'bg-blue-100 text-blue-900' :
                                  u.role === 'teacher' ? 'bg-purple-100 text-purple-900' : 'bg-green-100 text-green-900'
                                }">
                                  ${u.role === 'assistant_teacher' ? '👩‍🏫 Trợ giảng' : u.role === 'teacher' ? '👨‍🏫 Giáo viên' : '🎓 Học sinh'}
                                </span>
                              `}
                            </td>
                            <td class="p-3.5 text-on-surface">
                              <span class="px-2 py-0.5 rounded bg-surface-container font-medium text-[11px] text-on-surface line-clamp-1" title="${classDisplayText}">
                                ${classDisplayText}
                              </span>
                            </td>
                            <td class="p-3.5 text-center">
                              ${isUserStudent ? `
                                <div class="flex flex-col items-center">
                                  <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold text-xs bg-amber-100 text-amber-900 mb-0.5">
                                    🔥 ${studentStreak} ngày
                                  </span>
                                  <span class="text-[10px] text-outline">${userQuizzes.length} bài thi • ⏱️ ${totalMins}p</span>
                                </div>
                              ` : `
                                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold text-xs bg-blue-50 text-blue-800">
                                  ⚡ Quản trị viên
                                </span>
                              `}
                            </td>
                            <td class="p-3.5 text-center">
                              <div class="flex items-center justify-center gap-1.5 whitespace-nowrap">
                                <button onclick="App.openAssignClassesModal('${escapeJsString(u.id)}')" class="px-2.5 py-1 rounded-lg bg-secondary-container hover:bg-secondary-container/80 text-on-secondary-container font-bold text-[11px] transition-colors whitespace-nowrap" title="Phân quyền vào nhiều lớp">
                                  Phân Lớp
                                </button>
                                <button onclick="App.handleChangePassword('${escapeJsString(u.id)}', '${escapeJsString(u.full_name)}')" class="px-2.5 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary font-bold text-[11px] transition-colors whitespace-nowrap" title="Đổi mật khẩu">
                                  Đổi Pass
                                </button>
                                ${isUserStudent ? `
                                  <button onclick="App.selectReportStudent('${escapeJsString(u.id)}'); App.setClassDetailTab('reports');" class="px-2.5 py-1 rounded-lg bg-primary-container/30 hover:bg-primary-container text-primary font-bold text-[11px] transition-colors whitespace-nowrap" title="Xem báo cáo chi tiết">
                                    Báo Cáo
                                  </button>
                                ` : ''}
                                ${String(u.id) !== String(state.currentUser?.id) ? `
                                  <button onclick="App.handleDeleteUser('${escapeJsString(u.id)}', '${escapeJsString(u.full_name)}')" class="p-1.5 text-outline hover:text-error rounded-lg hover:bg-error-container/20 transition-colors" title="Xóa tài khoản">
                                    <span class="material-symbols-outlined text-base">delete</span>
                                  </button>
                                ` : ''}
                              </div>
                            </td>
                          </tr>
                        `;
                      }).join('');
                    })()}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ` : ''}

        <!-- TAB 4: STUDENT ACTIVITY & STUDY TIME REPORT -->
        ${currentTab === 'reports' ? (() => {
          const reportStudents = isStudent
            ? classStudents.filter(st => String(st.id) === String(state.currentUser?.id))
            : classStudents;
          const scopedStudySessions = isStudent
            ? classStudySessions.filter(s => this.isSessionOfStudent(s, state.currentUser))
            : classStudySessions.filter(s => reportStudents.some(st => this.isSessionOfStudent(s, st)));
          const scopedTestSessions = isStudent
            ? classTestSessions.filter(s => this.isSessionOfStudent(s, state.currentUser))
            : classTestSessions.filter(s => reportStudents.some(st => this.isSessionOfStudent(s, st)));

          // Không cộng trùng thời gian Quiz (Flashcard lấy từ study_sessions, Quiz lấy từ test_sessions)
          const totalFlashcardSecs = scopedStudySessions.filter(s => s.activity_type === 'flashcard').reduce((acc, s) => acc + (s.duration_seconds || 0), 0);
          const totalQuizSecs = scopedTestSessions.reduce((acc, s) => acc + (s.duration_seconds || 0), 0);
          const totalReportSecs = totalFlashcardSecs + totalQuizSecs;
          const totalReportMins = Math.round(totalReportSecs / 60);
          const totalReportTimeHtml = totalReportSecs === 0
            ? `0 <span class="text-xs font-normal text-outline">phút</span>`
            : totalReportMins === 0
              ? `${totalReportSecs} <span class="text-xs font-normal text-outline">giây</span>`
              : `${totalReportMins} <span class="text-xs font-normal text-outline">phút</span>`;

          return `
          <div class="flex flex-col gap-5">
            
            <!-- Summary Stats -->
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter">
              <div class="bg-surface-container-lowest p-5 rounded-2xl ambient-shadow border border-outline-variant/30">
                <div class="flex justify-between items-start mb-2">
                  <div class="w-10 h-10 rounded-xl bg-blue-500/15 text-primary flex items-center justify-center">
                    <span class="material-symbols-outlined text-xl">${isStudent ? 'person' : 'groups'}</span>
                  </div>
                  <span class="bg-surface-container text-outline px-2 py-0.5 rounded text-[11px] font-bold">${isStudent ? 'Cá nhân' : 'Học viên'}</span>
                </div>
                <p class="text-xs text-outline uppercase font-bold">${isStudent ? 'Số Bài Đã Thi' : 'Tổng Học Sinh'}</p>
                <p class="text-2xl font-bold text-on-surface mt-1">${isStudent ? `${scopedTestSessions.length} <span class="text-xs font-normal text-outline">bài</span>` : `${reportStudents.length} <span class="text-xs font-normal text-outline">em</span>`}</p>
              </div>

              <div class="bg-surface-container-lowest p-5 rounded-2xl ambient-shadow border border-outline-variant/30">
                <div class="flex justify-between items-start mb-2">
                  <div class="w-10 h-10 rounded-xl bg-green-500/15 text-green-700 flex items-center justify-center">
                    <span class="material-symbols-outlined text-xl">timer</span>
                  </div>
                  <span class="bg-green-100 text-green-800 px-2 py-0.5 rounded text-[11px] font-bold">Tổng thời gian</span>
                </div>
                <p class="text-xs text-outline uppercase font-bold">${isStudent ? 'Thời Gian Đã Học' : 'Thời Gian Cả Lớp Đã Học'}</p>
                <p class="text-2xl font-bold text-on-surface mt-1">${totalReportTimeHtml}</p>
              </div>

              <div class="bg-surface-container-lowest p-5 rounded-2xl ambient-shadow border border-outline-variant/30">
                <div class="flex justify-between items-start mb-2">
                  <div class="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 flex items-center justify-center">
                    <span class="material-symbols-outlined text-xl">style</span>
                  </div>
                  <span class="bg-amber-100 text-amber-800 px-2 py-0.5 rounded text-[11px] font-bold">Flashcard</span>
                </div>
                <p class="text-xs text-outline uppercase font-bold">Lượt Luyện Flashcard</p>
                <p class="text-2xl font-bold text-on-surface mt-1">${scopedStudySessions.filter(s => s.activity_type === 'flashcard').length} <span class="text-xs font-normal text-outline">phiên</span></p>
              </div>

              <div class="bg-surface-container-lowest p-5 rounded-2xl ambient-shadow border border-outline-variant/30">
                <div class="flex justify-between items-start mb-2">
                  <div class="w-10 h-10 rounded-xl bg-purple-500/15 text-purple-700 flex items-center justify-center">
                    <span class="material-symbols-outlined text-xl">military_tech</span>
                  </div>
                  <span class="bg-purple-100 text-purple-800 px-2 py-0.5 rounded text-[11px] font-bold">Kiểm tra</span>
                </div>
                <p class="text-xs text-outline uppercase font-bold">${isStudent ? 'Điểm Thi Trung Bình' : 'Điểm Thi TB Toàn Lớp'}</p>
                <p class="text-2xl font-bold text-on-surface mt-1">
                  ${scopedTestSessions.length > 0 ? Math.round(scopedTestSessions.reduce((acc, s) => acc + (s.score_percentage || 0), 0) / scopedTestSessions.length) + '%' : '<span class="text-sm font-medium text-outline">Chưa có bài thi</span>'}
                </p>
              </div>
            </div>

            <!-- Student Detailed Table -->
            <div class="bg-surface-container-lowest rounded-2xl ambient-shadow border border-outline-variant/30 overflow-hidden">
              <div class="p-5 border-b border-outline-variant/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 class="font-headline-md text-base font-bold text-on-surface">${isStudent ? 'Nhật Ký Học Tập Cá Nhân' : 'Nhật Ký Học Tập & Báo Cáo Từng Học Sinh'}</h4>
                  <p class="text-xs text-on-surface-variant">Lưu lại thời gian luyện Flashcard và kết quả các bài kiểm tra.</p>
                </div>
                ${isTeacher ? `
                  <button onclick="App.exportClassTestResults(${targetClassId})" class="bg-surface-container text-on-surface px-4 py-2 rounded-xl font-bold text-xs border border-outline-variant/40 flex items-center gap-1 hover:bg-surface-container-high whitespace-nowrap self-start sm:self-auto">
                    <span class="material-symbols-outlined text-sm">download</span> Xuất Báo Cáo Lớp
                  </button>
                ` : `
                  <button onclick="App.exportCurrentStudentExcel('${escapeJsString(state.currentUser.id)}')" class="bg-surface-container text-on-surface px-4 py-2 rounded-xl font-bold text-xs border border-outline-variant/40 flex items-center gap-1 hover:bg-surface-container-high whitespace-nowrap self-start sm:self-auto">
                    <span class="material-symbols-outlined text-sm">download</span> Xuất Báo Cáo Cá Nhân
                  </button>
                `}
              </div>

              <div class="overflow-x-auto">
                <table class="w-full text-left text-sm border-collapse">
                  <thead class="bg-surface-container-low text-on-surface uppercase text-xs font-bold border-b border-outline-variant/30">
                    <tr>
                      <th class="p-4 w-12 text-center text-outline">STT</th>
                      <th class="p-4">Học Sinh</th>
                      <th class="p-4 text-center">Tổng Thời Gian Học</th>
                      <th class="p-4 text-center">Luyện Flashcard</th>
                      <th class="p-4 text-center">Làm Bài Thi</th>
                      <th class="p-4 text-center">Chuỗi Streak</th>
                      <th class="p-4 text-center">Đánh Giá</th>
                      <th class="p-4 text-center">Thao Tác</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-outline-variant/20 bg-surface-container-lowest">
                    ${reportStudents.map((st, idx) => {
                      const stStudy = scopedStudySessions.filter(s => this.isSessionOfStudent(s, st));
                      const stTests = scopedTestSessions.filter(s => this.isSessionOfStudent(s, st));

                      const fcSecs = stStudy.filter(s => s.activity_type === 'flashcard').reduce((acc, s) => acc + (s.duration_seconds || 0), 0);
                      const quizSecs = stTests.reduce((acc, s) => acc + (s.duration_seconds || 0), 0);
                      const totalSecs = fcSecs + quizSecs;
                      const totalMins = Math.round(totalSecs / 60);
                      const displayTime = totalSecs === 0 ? '0 phút' : totalMins === 0 ? `${totalSecs}s` : `${totalMins} phút`;

                      const cardsMastered = stStudy.filter(s => s.activity_type === 'flashcard').reduce((acc, s) => acc + (s.cards_mastered || 0), 0);
                      const testsCount = stTests.length;
                      const avgSc = testsCount > 0 ? Math.round(stTests.reduce((acc, s) => acc + (s.score_percentage || 0), 0) / testsCount) : 0;

                      return `
                        <tr class="hover:bg-surface-container-low/40 transition-colors">
                          <td class="p-4 text-center font-bold text-xs text-outline">${idx + 1}</td>
                          <td class="p-4">
                            <div class="flex items-center gap-2.5">
                              <div class="w-8 h-8 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center text-xs shrink-0">
                                ${escapeHtml(st.full_name.charAt(0))}
                              </div>
                              <div>
                                <p class="font-bold text-on-surface text-xs sm:text-sm">${escapeHtml(st.full_name)}</p>
                                <p class="text-[11px] text-outline">@${escapeHtml(st.username)} • ${escapeHtml(st.email || 'Học sinh')}</p>
                              </div>
                            </div>
                          </td>
                          <td class="p-4 text-center whitespace-nowrap">
                            <span class="px-2.5 py-1 rounded-full ${totalSecs > 0 ? 'bg-blue-100 text-blue-900 font-bold' : 'bg-surface-container text-outline font-medium'} text-xs">
                              ⏱️ ${displayTime}
                            </span>
                          </td>
                          <td class="p-4 text-center text-xs whitespace-nowrap">
                            <p class="font-bold text-primary">${stStudy.filter(s => s.activity_type === 'flashcard').length} lượt học</p>
                            <p class="text-[11px] text-outline">${cardsMastered} thẻ thuộc</p>
                          </td>
                          <td class="p-4 text-center text-xs whitespace-nowrap">
                            <p class="font-bold text-on-surface">${testsCount} bài thi</p>
                            <p class="text-[11px] ${avgSc >= 80 ? 'text-green-700 font-bold' : 'text-outline'}">TB: ${testsCount > 0 ? avgSc + '%' : 'Chưa thi'}</p>
                          </td>
                          <td class="p-4 text-center whitespace-nowrap">
                            ${(() => {
                              const stStreak = this.getStudentRealtimeStreak(st);
                              const todayStr = new Date().toLocaleDateString('en-CA');
                              const stStudiedToday = (st.streak_dates && st.streak_dates.includes(todayStr)) ||
                                stStudy.some(s => s.created_at && new Date(s.created_at).toLocaleDateString('en-CA') === todayStr) ||
                                stTests.some(s => s.created_at && new Date(s.created_at).toLocaleDateString('en-CA') === todayStr);
                              
                              return `
                                <div class="flex flex-col items-center gap-0.5">
                                  <span class="px-2.5 py-0.5 rounded-full ${stStudiedToday ? 'bg-amber-100 text-amber-900 font-bold border border-amber-300' : 'bg-surface-container text-outline'} text-xs flex items-center justify-center gap-1 mx-auto w-max shadow-sm">
                                    <span class="material-symbols-outlined text-xs text-amber-500">local_fire_department</span> ${stStreak} ngày
                                  </span>
                                  <span class="text-[10px] font-semibold ${stStudiedToday ? 'text-green-700' : 'text-outline'}">
                                    ${stStudiedToday ? '✓ Đã học hôm nay' : 'Chưa học'}
                                  </span>
                                </div>
                              `;
                            })()}
                          </td>
                          <td class="p-4 text-center whitespace-nowrap">
                            ${(() => {
                              if (testsCount > 0) {
                                if (avgSc >= 90) return '<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-green-100 text-green-900 border border-green-300">Xuất sắc</span>';
                                if (avgSc >= 80) return '<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-900 border border-blue-300">Giỏi</span>';
                                if (avgSc >= 65) return '<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">Khá</span>';
                                return '<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-red-100 text-red-900 border border-red-300">Cần cố gắng</span>';
                              } else if (stStudy.length > 0) {
                                return '<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-purple-100 text-purple-900 border border-purple-300">Đang luyện từ</span>';
                              } else {
                                return '<span class="px-2.5 py-1 rounded-full text-xs font-medium bg-surface-container text-outline border border-outline-variant/30">Chưa bắt đầu</span>';
                              }
                            })()}
                          </td>
                          <td class="p-4 text-center whitespace-nowrap">
                            <button onclick="App.openStudentHistoryModal('${escapeJsString(st.id)}')" class="px-3 py-1.5 rounded-xl bg-surface-container hover:bg-primary hover:text-on-primary text-primary font-bold text-xs transition-colors whitespace-nowrap">
                              Chi tiết
                            </button>
                          </td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          `;
        })() : ''}

        <!-- TAB 0: SUBCLASSES / CHILD CLASSES (HUST20261-SƠN ONLY) -->
        ${currentTab === 'subclasses' ? `
          <div class="flex flex-col gap-4">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 class="font-headline-md text-base font-bold text-on-surface">Các Lớp Nhỏ / Phân Nhánh Thuộc ${activeClass.name}</h3>
                <p class="text-xs text-on-surface-variant">${isStudent ? 'Chọn môn học con hoặc chuyên đề để bắt đầu học, luyện flashcard và thêm từ vựng.' : 'Phân chia các môn học con, chuyên đề kỹ thuật điện để quản lý bài học và từ vựng riêng biệt.'}</p>
              </div>
              ${isTeacher ? `
                <button onclick="App.openCreateChildClassModal(${targetClassId})" class="bg-primary text-on-primary font-bold text-xs px-4 py-2.5 rounded-xl btn-press flex items-center gap-1.5 shadow-sm hover-lift self-start sm:self-auto">
                  <span class="material-symbols-outlined text-base">add_circle</span>
                  <span>+ Thêm Lớp Nhỏ Mới</span>
                </button>
              ` : ''}
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter">
              ${childClasses.length > 0 ? childClasses.map(child => {
                const childLessons = state.lessons.filter(l => Number(l.class_id) === Number(child.id));
                const childVocab = state.vocabulary.filter(v => Number(v.class_id) === Number(child.id));
                return `
                  <div class="bg-surface-container-lowest p-6 rounded-2xl ambient-shadow border border-outline-variant/30 flex flex-col justify-between hover-lift">
                    <div>
                      <div class="flex items-center justify-between mb-2">
                        <span class="px-2.5 py-0.5 rounded-full bg-primary/10 text-primary font-bold text-xs font-mono">LỚP CON</span>
                        <span class="text-outline text-xs font-mono">Mã: ${child.class_code}</span>
                      </div>
                      <h4 class="font-headline-md text-base font-bold text-on-surface mb-2">${child.name}</h4>
                      <div class="flex items-center gap-3 text-xs text-on-surface-variant mb-4">
                        <span>📖 <strong>${childLessons.length}</strong> bài học</span>
                        <span>•</span>
                        <span>📚 <strong>${childVocab.length}</strong> từ vựng</span>
                      </div>
                    </div>
                    <div class="space-y-2 pt-3 border-t border-outline-variant/30">
                      <button onclick="App.openClassDetail(${child.id})" class="w-full bg-primary text-on-primary font-bold text-xs py-2.5 rounded-xl btn-press hover-lift flex items-center justify-center gap-1.5 shadow-sm">
                        <span class="material-symbols-outlined text-base">${isStudent ? 'auto_stories' : 'login'}</span> ${isStudent ? 'Vào Học Lớp Nhỏ' : 'Vào Quản Lý Lớp Nhỏ'}
                      </button>
                      <div class="flex items-center gap-2">
                        <button onclick="App.openCreateLessonModal(${child.id})" class="flex-1 bg-surface-container hover:bg-surface-container-high text-primary font-bold text-xs py-2 rounded-xl flex items-center justify-center gap-1 transition-colors border border-outline-variant/30 hover-lift">
                          <span class="material-symbols-outlined text-sm">add</span> Thêm Bài Học
                        </button>
                        <button onclick="App.openClassDetail(${child.id}, 'vocabulary')" class="flex-1 bg-surface-container hover:bg-surface-container-high text-on-surface font-bold text-xs py-2 rounded-xl flex items-center justify-center gap-1 transition-colors border border-outline-variant/30">
                          <span class="material-symbols-outlined text-sm">menu_book</span> Kho Từ (${childVocab.length})
                        </button>
                      </div>
                    </div>
                  </div>
                `;
              }).join('') : `
                <div class="col-span-full p-10 bg-surface-container-lowest rounded-3xl border border-dashed border-outline-variant/40 text-center flex flex-col items-center justify-center">
                  <div class="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-3">
                    <span class="material-symbols-outlined text-3xl">account_tree</span>
                  </div>
                  <h4 class="font-headline-md text-base font-bold text-on-surface mb-1">Chưa có lớp nhỏ nào trong HUST20261-SƠN</h4>
                  <p class="text-xs text-on-surface-variant max-w-md mb-4 leading-relaxed">
                    Bạn có thể tự tạo các lớp nhỏ (chuyên đề, môn học con) để phân loại từ vựng và bài kiểm tra riêng biệt theo từng môn học.
                  </p>
                  ${isTeacher ? `
                    <button onclick="App.openCreateChildClassModal(${targetClassId})" class="bg-primary text-on-primary font-bold text-xs px-5 py-2.5 rounded-xl btn-press flex items-center gap-2 shadow-sm hover-lift">
                      <span class="material-symbols-outlined text-base">add_circle</span>
                      <span>Tạo Lớp Nhỏ Đầu Tiên</span>
                    </button>
                  ` : ''}
                </div>
              `}
            </div>
          </div>
        ` : ''}

      </div>
    `;
  },

  // 4. Lessons View (Admin, Teacher & Student)
  renderLessonsView() {
    const isStudent = state.currentUser?.role === 'student';
    const canDeleteLesson = !isStudent;
    const targetClassId = this.getEffectiveClassId();
    const activeClass = state.classes.find(c => Number(c.id) === targetClassId) || state.classes[0] || { name: "Lớp học" };
    const classLessons = state.lessons.filter(l => Number(l.class_id) === targetClassId);

    return `
      <div class="flex-1 min-w-0 max-w-full flex flex-col gap-stack-lg max-w-container-max mx-auto w-full">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div class="flex items-center gap-2 text-primary font-bold text-xs mb-1">
              <span class="material-symbols-outlined text-base">school</span>
              <span>LỚP HỌC: ${escapeHtml(activeClass.name)}</span>
            </div>
            <h2 class="font-display-lg text-headline-lg md:text-display-lg text-on-surface">${isStudent ? 'Bài Học & Chuyên Đề' : 'Quản lý Bài học & Chuyên đề'}</h2>
            <p class="font-body-md text-sm text-on-surface-variant">Danh mục chuyên đề & bài học cho ${escapeHtml(activeClass.name)}.</p>
          </div>
          <div class="flex items-center gap-3 flex-wrap">
            <button onclick="App.openMultiLessonQuizModal(${targetClassId})" class="bg-gradient-to-r from-secondary to-secondary-container text-on-secondary px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 hover-lift shadow-sm">
              <span class="material-symbols-outlined text-sm">checklist</span> 🎯 Thi Nhiều Bài Học
            </button>
            <button onclick="App.openCreateVocabularyModal(null, ${targetClassId})" class="bg-secondary-container text-on-secondary-container px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 hover-lift shadow-sm">
              <span class="material-symbols-outlined text-sm">add_circle</span> + Thêm Từ Vựng
            </button>
            <button onclick="App.openCreateLessonModal(${targetClassId})" class="bg-primary text-on-primary px-5 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 btn-press hover-lift shadow-sm">
              <span class="material-symbols-outlined text-sm">add</span> + Thêm Bài Học Mới
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-gutter">
          ${classLessons.length > 0 ? classLessons.map(l => {
            const vocab = state.vocabulary.filter(v => Number(v.lesson_id) === Number(l.id));
            return `
              <div class="bg-surface-container-lowest p-6 rounded-2xl ambient-shadow border border-outline-variant/30 flex flex-col justify-between hover-lift">
                <div>
                  <div class="flex items-center justify-between mb-3">
                    <span class="px-3 py-1 bg-primary-container/20 text-primary font-bold text-xs rounded-full">Unit #${l.id}</span>
                    <span class="text-xs text-outline">${vocab.length} từ vựng</span>
                  </div>
                  <h3 onclick="App.openLessonVocabModal(${l.id})" class="font-headline-md text-base font-bold text-on-surface mb-2 cursor-pointer hover:text-primary transition-colors flex items-center justify-between group" title="Xem toàn bộ từ vựng bài học này">
                    <span>${escapeHtml(l.title)}</span>
                    <span class="material-symbols-outlined text-sm opacity-0 group-hover:opacity-100 text-primary transition-opacity">visibility</span>
                  </h3>
                </div>
                <div>
                  <button onclick="App.openLessonVocabModal(${l.id})" class="w-full mb-2 py-1.5 px-3 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary font-bold text-xs flex items-center justify-center gap-1.5 transition-colors border border-outline-variant/30" title="Xem toàn bộ từ vựng của bài học này">
                    <span class="material-symbols-outlined text-sm">visibility</span>
                    <span>Xem toàn bộ từ vựng (${vocab.length})</span>
                  </button>
                  <div class="flex items-center gap-1.5 pt-2 border-t border-outline-variant/30 flex-wrap">
                    <button onclick="App.openCreateVocabularyModal(${l.id}, ${targetClassId})" class="p-2 bg-surface-container text-primary font-bold text-xs rounded-xl hover:bg-primary hover:text-on-primary transition-colors" title="Thêm từ vào Unit này">
                      <span class="material-symbols-outlined text-base">add</span>
                    </button>
                    <button onclick="App.startLessonFlashcard(${l.id})" class="flex-1 bg-surface-container text-primary font-bold text-xs py-2.5 rounded-xl hover:bg-primary hover:text-on-primary transition-colors text-center flex items-center justify-center gap-1">
                      <span class="material-symbols-outlined text-sm">style</span> Luyện thẻ
                    </button>
                    <button onclick="App.state.selectedLessonId = ${l.id}; App.switchTab('vocabulary');" class="flex-1 bg-surface-container-low text-on-surface font-bold text-xs py-2.5 rounded-xl hover:bg-surface-container-high transition-colors text-center">
                      Kho từ
                    </button>
                    <button onclick="App.startNewQuiz(${l.id})" class="flex-1 bg-primary text-on-primary font-bold text-xs py-2.5 rounded-xl hover:bg-primary-container transition-colors text-center">
                      Thi thử
                    </button>
                    ${canDeleteLesson ? `
                      <button onclick="App.deleteLesson(${l.id})" class="p-2 text-outline hover:text-error rounded-xl hover:bg-error-container/20 transition-colors" title="Xóa bài học">
                        <span class="material-symbols-outlined text-base">delete</span>
                      </button>
                    ` : ''}
                  </div>
                </div>
              </div>
            `;
          }).join('') : `
            <div class="col-span-full py-16 bg-surface-container-lowest rounded-2xl border border-outline-variant/30 text-center flex flex-col items-center justify-center">
              <span class="material-symbols-outlined text-5xl text-outline mb-2">menu_book</span>
              <p class="font-headline-md text-base font-bold text-on-surface">Chưa có bài học nào trong lớp này</p>
              <button onclick="App.openCreateLessonModal(${targetClassId})" class="mt-3 bg-primary text-on-primary px-5 py-2.5 rounded-xl font-bold text-xs btn-press">
                + Tạo Bài Học Đầu Tiên
              </button>
            </div>
          `}
        </div>
      </div>
    `;
  },

  // 5. Vocabulary Inventory View (Class-Scoped for Student)
  renderVocabularyView() {
    const isStudent = state.currentUser?.role === 'student';
    const targetClassId = this.getEffectiveClassId();
    const activeClass = state.classes.find(c => Number(c.id) === targetClassId) || state.classes[0] || { name: "Lớp học" };
    const managedClasses = this.getManagedClasses(state.currentUser);
    const classLessons = state.lessons.filter(l => Number(l.class_id) === targetClassId);
    const searchLower = String(state.searchQuery || '').trim().toLowerCase();

    const filteredVocab = state.vocabulary.filter(v => {
      const matchClass = Number(v.class_id) === targetClassId;
      const matchLesson = !state.selectedLessonId || Number(v.lesson_id) === Number(state.selectedLessonId);
      const matchGrammar = state.filterGrammar === 'all' 
        ? true 
        : state.filterGrammar === 'grammar' 
          ? Boolean(v.is_grammar) 
          : !Boolean(v.is_grammar);
      const matchSearch = !searchLower || 
        (v.word || '').toLowerCase().includes(searchLower) || 
        (v.meaning || '').toLowerCase().includes(searchLower) ||
        (v.ipa || '').toLowerCase().includes(searchLower);
      return matchClass && matchLesson && matchGrammar && matchSearch;
    });

    return `
      <div class="flex-1 min-w-0 max-w-full flex flex-col gap-stack-lg max-w-container-max mx-auto w-full">
        <!-- Header -->
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div class="flex items-center gap-2 text-primary font-bold text-xs mb-1">
              <span class="material-symbols-outlined text-base">school</span>
              <span>KHO TỪ VỰNG: ${escapeHtml(activeClass.name)}</span>
            </div>
            <h2 class="font-display-lg text-headline-lg md:text-display-lg text-on-surface">Kho Từ Vựng Tiếng Anh</h2>
            <p class="font-body-md text-sm text-on-surface-variant">
              ${isStudent ? `Toàn bộ từ vựng & cấu trúc dành riêng cho ${escapeHtml(activeClass.name)}.` : 'Được cách ly riêng biệt theo từng lớp học.'}
            </p>
          </div>

          <div class="flex items-center gap-2.5 flex-wrap">
            <button onclick="App.startLessonFlashcard(App.state.selectedLessonId)" class="bg-secondary-container text-on-secondary-container px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 hover-lift shadow-sm">
              <span class="material-symbols-outlined text-sm">style</span> Luyện Flashcard
            </button>
            <button onclick="App.openCreateVocabularyModal(null, ${targetClassId})" class="bg-primary text-on-primary px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 btn-press hover-lift shadow-sm">
              <span class="material-symbols-outlined text-sm">add_circle</span> + Thêm 1 Từ
            </button>
            <button onclick="App.openBatchTableModal(null, ${targetClassId})" class="bg-primary-container text-on-primary-container px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 btn-press hover-lift shadow-sm">
              <span class="material-symbols-outlined text-sm">table_rows</span> + Thêm Dạng Bảng
            </button>
            <button onclick="App.exportFilteredVocabulary()" class="bg-surface-container text-on-surface px-4 py-2.5 rounded-xl font-bold text-xs border border-outline-variant/40 flex items-center gap-1.5 hover:bg-surface-container-high">
              <span class="material-symbols-outlined text-sm">download</span> Xuất Excel
            </button>
          </div>
        </div>

        <!-- Filters Bar -->
        <div class="bg-surface-container-lowest p-4 rounded-2xl ambient-shadow border border-outline-variant/30 flex flex-col md:flex-row items-center gap-3">
          ${managedClasses.length > 1 || (!isStudent && managedClasses.length > 0) ? `
            <select 
              onchange="App.selectClass(this.value)"
              class="w-full md:w-60 py-2.5 pl-3 pr-8 bg-surface-container-low border border-outline-variant/40 rounded-xl text-xs font-bold text-primary focus:outline-none"
            >
              ${managedClasses.map(c => `<option value="${c.id}" ${Number(c.id) === targetClassId ? 'selected' : ''}>Lớp: ${escapeHtml(c.name)}</option>`).join('')}
            </select>
          ` : ''}

          <div class="relative flex-1 w-full">
            <span class="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline">search</span>
            <input 
              type="text" 
              id="vocab-search-input"
              placeholder="Tìm kiếm từ vựng, phiên âm hoặc nghĩa tiếng Việt..." 
              value="${escapeHtml(state.searchQuery)}"
              oninput="App.handleSearchInput('searchQuery', this.value, this)"
              class="w-full pl-10 pr-4 py-2 bg-surface-container-low border border-outline-variant/40 rounded-xl text-xs focus:outline-none focus:border-primary"
            />
          </div>

          <select 
            onchange="App.state.selectedLessonId = this.value ? Number(this.value) : null; App.updateStudyList(); App.render();"
            class="w-full md:w-52 py-2.5 pl-3 pr-8 bg-surface-container-low border border-outline-variant/40 rounded-xl text-xs focus:outline-none"
          >
            <option value="">Tất cả bài học lớp này</option>
            ${classLessons.map(l => `<option value="${l.id}" ${Number(state.selectedLessonId) === Number(l.id) ? 'selected' : ''}>${escapeHtml(l.title)}</option>`).join('')}
          </select>
        </div>

        <!-- Vocabulary Cards Grid -->
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter">
          ${filteredVocab.length > 0 ? filteredVocab.map(item => {
            const lessonObj = classLessons.find(l => Number(l.id) === Number(item.lesson_id));
            const lessonLabel = lessonObj ? lessonObj.title : `Unit #${item.lesson_id}`;
            const safeWordJs = escapeJsString(item.word);
            const isKnown = state.knownWords.has(item.id);

            return `
              <div class="bg-surface-container-lowest p-6 rounded-2xl ambient-shadow border ${isKnown ? 'border-green-300/80' : 'border-outline-variant/30'} flex flex-col justify-between hover-lift group">
                <div>
                  <div class="flex items-start justify-between gap-2 mb-2">
                    <div class="min-w-0">
                      <h3 class="font-headline-md text-lg font-bold text-primary flex items-center gap-2 flex-wrap">
                        <span class="break-words">${escapeHtml(item.word)}</span>
                        <button onclick="App.speakWord('${safeWordJs}')" class="w-7 h-7 rounded-full bg-primary/10 text-primary hover:bg-primary hover:text-on-primary flex items-center justify-center transition-colors shrink-0" title="Nghe phát âm">
                          <span class="material-symbols-outlined text-sm">volume_up</span>
                        </button>
                      </h3>
                      <span class="font-mono text-xs text-outline">${escapeHtml(item.ipa || '')}</span>
                    </div>
                    <div class="flex flex-col items-end gap-1 shrink-0">
                      <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold ${item.is_grammar ? 'bg-amber-100 text-amber-800' : 'bg-primary-container/20 text-primary'}">
                        ${item.is_grammar ? 'Ngữ pháp' : 'Từ vựng'}
                      </span>
                      ${isKnown ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-green-100 text-green-800">✓ Đã thuộc</span>' : ''}
                    </div>
                  </div>

                  <div class="my-3 space-y-1.5">
                    <p class="font-body-md text-on-surface font-medium text-xs leading-relaxed">${escapeHtml(item.meaning)}</p>
                    ${this.isHUSTClass(targetClassId) && item.example ? `<p class="text-[11px] italic text-on-surface-variant bg-surface-container-low/70 px-2.5 py-1.5 rounded-lg border border-outline-variant/20">"${escapeHtml(item.example)}"</p>` : ''}
                  </div>
                </div>

                <div class="flex items-center justify-between pt-3 border-t border-outline-variant/30 text-xs text-outline mt-2 gap-2">
                  <span class="truncate max-w-[160px] text-[11px]" title="${escapeHtml(lessonLabel)}">${escapeHtml(lessonLabel)}</span>
                  <div class="flex items-center gap-2.5 shrink-0">
                    <button onclick="App.openEditVocabularyModal(${item.id})" class="text-primary hover:underline font-bold text-xs flex items-center gap-0.5" title="Chỉnh sửa từ vựng này">
                      <span class="material-symbols-outlined text-sm">edit</span>
                      <span>Sửa</span>
                    </button>
                    <button onclick="App.deleteVocabulary(${item.id}, '${safeWordJs}')" class="text-error hover:underline font-bold text-xs flex items-center gap-0.5" title="Xóa từ này">
                      <span class="material-symbols-outlined text-sm">delete</span>
                      <span>Xóa</span>
                    </button>
                  </div>
                </div>
              </div>
            `;
          }).join('') : `
            <div class="col-span-full py-16 bg-surface-container-lowest rounded-2xl border border-outline-variant/30 text-center flex flex-col items-center justify-center">
              <span class="material-symbols-outlined text-5xl text-outline mb-2">menu_book</span>
              <p class="font-headline-md text-base font-bold text-on-surface">${searchLower ? 'Không tìm thấy từ vựng khớp với từ khóa' : 'Chưa có từ vựng nào trong lớp/bài học này'}</p>
              ${!searchLower ? `
                <div class="flex items-center gap-3 mt-3 flex-wrap justify-center">
                  <button onclick="App.openCreateVocabularyModal(null, ${targetClassId})" class="bg-primary text-on-primary px-5 py-2.5 rounded-xl font-bold text-xs btn-press">
                    + Thêm 1 Từ Vựng Ngay
                  </button>
                  <button onclick="App.openBatchTableModal(null, ${targetClassId})" class="bg-surface-container text-primary px-5 py-2.5 rounded-xl font-bold text-xs border border-primary/30">
                    + Thêm Từ Dạng Bảng
                  </button>
                </div>
              ` : ''}
            </div>
          `}
        </div>
      </div>
    `;
  },

  // 6. Flashcards 3D View (Lesson-Specific & Class-Wide)
  renderFlashcardsView() {
    const targetClassId = this.getEffectiveClassId();
    const activeClass = state.classes.find(c => Number(c.id) === targetClassId) || state.classes[0] || { name: "Lớp học" };
    const classLessons = state.lessons.filter(l => Number(l.class_id) === targetClassId);
    const classVocab = state.vocabulary.filter(v => Number(v.class_id) === targetClassId);

    const list = state.studyList || [];
    const activeLesson = state.selectedLessonId ? classLessons.find(l => Number(l.id) === Number(state.selectedLessonId)) : null;

    if (list.length === 0) {
      return `
        <div class="flex-1 flex flex-col items-center justify-center p-6 md:p-12 text-center max-w-lg mx-auto">
          <button onclick="App.safeGoBack('dashboard')" class="mb-4 flex items-center gap-1.5 px-4 py-2 rounded-xl bg-surface-container text-on-surface font-bold text-xs hover-lift">
            <span class="material-symbols-outlined text-base">arrow_back</span> Về Menu
          </button>
          
          <div class="w-20 h-20 rounded-3xl bg-primary-container/20 flex items-center justify-center text-primary mb-4">
            <span class="material-symbols-outlined text-4xl">style</span>
          </div>

          <h2 class="font-headline-md text-lg font-bold text-on-surface">
            ${activeLesson ? `Chưa có từ vựng trong ${escapeHtml(activeLesson.title)}` : `Chưa có từ vựng nào trong ${escapeHtml(activeClass.name)}`}
          </h2>
          <p class="text-xs text-outline mt-1 mb-5">Chọn bài học khác hoặc thêm từ vựng mới để bắt đầu luyện Flashcard 3D.</p>

          <!-- Lesson Switcher Dropdown -->
          <div class="w-full mb-4">
            <select 
              onchange="App.selectFlashcardLesson(this.value)" 
              class="w-full py-2.5 pl-3.5 pr-8 bg-surface-container-low border border-primary/30 rounded-xl text-xs font-bold text-primary focus:outline-none"
            >
              <option value="">📚 Toàn bộ bài học (${classVocab.length} từ)</option>
              ${classLessons.map(l => `
                <option value="${l.id}" ${Number(state.selectedLessonId) === Number(l.id) ? 'selected' : ''}>
                  📖 ${escapeHtml(l.title)} (${classVocab.filter(v => Number(v.lesson_id) === Number(l.id)).length} từ)
                </option>
              `).join('')}
            </select>
          </div>

          <div class="flex items-center gap-3 flex-wrap justify-center">
            <button onclick="App.openCreateVocabularyModal(${state.selectedLessonId || 'null'}, ${targetClassId})" class="bg-primary text-on-primary px-5 py-2.5 rounded-xl font-bold text-xs btn-press hover-lift">
              + Thêm Từ Vựng Ngay
            </button>
            <button onclick="App.openBatchTableModal(${state.selectedLessonId || 'null'}, ${targetClassId})" class="bg-surface-container text-primary px-4 py-2.5 rounded-xl font-bold text-xs border border-primary/30">
              Bảng Nhập Từ
            </button>
          </div>
        </div>
      `;
    }

    const currentWord = list[state.flashcardIndex] || list[0];
    const progressPct = Math.round(((state.flashcardIndex + 1) / list.length) * 100);
    const isHUST = this.isHUSTClass(targetClassId);
    const currentStreak = this.getStudentRealtimeStreak(state.currentUser);
    const uniqueWordIds = new Set(list.map(w => w.id));
    let knownInDeckCount = 0;
    uniqueWordIds.forEach(id => { if (state.knownWords.has(id)) knownInDeckCount++; });
    const isCurrentKnown = state.knownWords.has(currentWord.id);
    const safeWordJs = escapeJsString(currentWord.word);

    return `
      <div class="flex-1 flex flex-col items-center max-w-3xl md:max-w-4xl mx-auto w-full gap-stack-md pb-6">
        <!-- Top Navigation Bar & Lesson Selector -->
        <div class="w-full flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-surface-container-lowest p-3.5 sm:p-4 rounded-2xl ambient-shadow border border-outline-variant/30">
          <div class="flex items-center gap-2 min-w-0">
            <button onclick="App.safeGoBack('dashboard')" class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-bold text-xs transition-all hover-lift shrink-0 whitespace-nowrap">
              <span class="material-symbols-outlined text-base">arrow_back</span>
              <span>Về Menu</span>
            </button>
            
            <div class="text-left min-w-0">
              <span class="text-[10px] font-bold text-primary uppercase block truncate">${escapeHtml(activeClass.name)}</span>
              <h2 class="font-headline-md text-xs font-bold text-on-surface whitespace-nowrap">Thẻ ${state.flashcardIndex + 1} / ${list.length}</h2>
            </div>
          </div>

          <!-- Unit Selector Dropdown -->
          <div class="flex items-center gap-2 flex-wrap sm:flex-nowrap min-w-0">
            <select 
              onchange="App.selectFlashcardLesson(this.value)" 
              class="flex-1 sm:flex-initial min-w-0 max-w-full sm:max-w-[240px] py-2 pl-3 pr-8 bg-surface-container-low border border-primary/30 rounded-xl text-xs font-bold text-primary focus:outline-none truncate"
            >
              <option value="">📚 Toàn bộ lớp (${classVocab.length} từ)</option>
              ${classLessons.map(l => `
                <option value="${l.id}" ${Number(state.selectedLessonId) === Number(l.id) ? 'selected' : ''}>
                  📖 ${escapeHtml(l.title)} (${classVocab.filter(v => Number(v.lesson_id) === Number(l.id)).length} từ)
                </option>
              `).join('')}
            </select>

            <span class="text-xs font-bold text-secondary bg-secondary-container/20 px-2.5 py-1.5 rounded-xl flex items-center gap-1 whitespace-nowrap shrink-0">
              <span class="material-symbols-outlined text-sm">local_fire_department</span> Chuỗi ${currentStreak} ngày
            </span>
          </div>
        </div>

        <!-- Active Topic Badge -->
        <div class="w-full flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
          <span class="text-outline font-semibold truncate">
            Đang luyện: <strong class="text-primary">${activeLesson ? escapeHtml(activeLesson.title) : 'Tất cả bài học trong lớp'}</strong>
          </span>
          <div class="flex items-center gap-3 shrink-0">
            <span class="text-green-700 font-bold">✓ Đã thuộc: ${knownInDeckCount}/${uniqueWordIds.size}</span>
            <span class="text-primary font-bold">${progressPct}%</span>
          </div>
        </div>

        <!-- Progress Bar -->
        <div class="w-full bg-surface-container-high h-2 rounded-full overflow-hidden">
          <div class="bg-primary h-full rounded-full transition-all duration-300" style="width: ${progressPct}%;"></div>
        </div>

        <!-- 3D Card (Thiết kế rộng rãi, hiển thị đầy đủ thông tin chuyên ngành) -->
        <div class="w-full perspective-1000 my-1">
          <div 
            id="main-flashcard" 
            onclick="App.flipFlashcard()" 
            class="flashcard ${state.flashcardFlipped ? 'is-flipped' : ''} w-full min-h-[340px] sm:min-h-[380px] h-auto md:h-[420px] relative cursor-pointer transform-style-3d transition-transform duration-500 rounded-3xl"
          >
            <!-- Front -->
            <div class="flashcard-inner absolute inset-0 bg-surface-container-lowest rounded-3xl p-5 sm:p-8 ambient-shadow border-2 ${isCurrentKnown ? 'border-green-400/60' : 'border-primary/20'} flex flex-col justify-between backface-hidden">
              <div class="flex justify-between items-center gap-2 text-xs text-outline flex-wrap">
                <span class="font-bold text-primary uppercase flex items-center gap-1">
                  <span class="material-symbols-outlined text-sm">touch_app</span> Mặt trước (Bấm để lật)
                </span>
                <div class="flex items-center gap-1.5 flex-wrap">
                  ${currentWord._isReviewCard ? '<span class="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[11px]">🔁 Ôn lại</span>' : ''}
                  ${isCurrentKnown ? '<span class="px-2.5 py-0.5 rounded-full bg-green-100 text-green-800 font-bold text-[11px]">✓ Đã thuộc</span>' : ''}
                  <span class="px-2.5 py-0.5 rounded-full bg-surface-container font-semibold">
                    ${isHUST ? 'Thuật ngữ HUST' : (currentWord.is_grammar ? 'Ngữ pháp' : 'Từ vựng')}
                  </span>
                </div>
              </div>
              <div class="text-center my-auto px-2 sm:px-4">
                <h1 class="font-display-lg text-3xl sm:text-5xl font-black text-primary tracking-tight mb-3 break-words">
                  ${escapeHtml(currentWord.word)}
                </h1>
                ${!isHUST ? `
                  <p class="font-mono text-base text-outline mb-4">${escapeHtml(currentWord.ipa || '')}</p>
                ` : ''}
                <button onclick="event.stopPropagation(); App.speakWord('${safeWordJs}')" class="w-12 h-12 rounded-full bg-primary/10 text-primary hover:bg-primary hover:text-on-primary flex items-center justify-center transition-all shadow-sm mx-auto" title="Nghe phát âm">
                  <span class="material-symbols-outlined text-2xl">volume_up</span>
                </button>
              </div>
              <div class="text-center text-xs text-outline">
                Nhấn Space hoặc bấm vào thẻ để xem nghĩa chi tiết
              </div>
            </div>

            <!-- Back -->
            <div class="flashcard-inner absolute inset-0 bg-gradient-to-br from-surface-container-low to-surface-container-lowest rounded-3xl p-5 sm:p-8 ambient-shadow border-2 border-secondary/40 flex flex-col justify-between backface-hidden rotate-y-180 overflow-y-auto">
              <div class="flex justify-between items-center text-xs text-outline shrink-0 mb-2">
                <span class="font-bold text-secondary uppercase flex items-center gap-1">
                  <span class="material-symbols-outlined text-sm">visibility</span> ${isHUST ? 'Mặt sau (Giải nghĩa chuyên ngành)' : 'Mặt sau (Giải nghĩa)'}
                </span>
                <button onclick="event.stopPropagation(); App.speakWord('${safeWordJs}')" class="text-primary hover:underline font-bold flex items-center gap-1">
                  <span class="material-symbols-outlined text-sm">volume_up</span> Nghe lại
                </button>
              </div>

              ${isHUST ? `
                <!-- Mặt Sau Riêng Cho Lớp HUST: Term, Nghĩa tiếng Việt, Definition (EN), Definition (VN) nhỏ bên dưới -->
                <div class="my-auto flex flex-col justify-center space-y-2.5">
                  <div class="text-center">
                    <h2 class="font-display-lg text-2xl sm:text-3xl font-black text-primary mb-1 break-words">${escapeHtml(currentWord.word)}</h2>
                    <h3 class="font-headline-md text-lg sm:text-xl font-bold text-emerald-700 dark:text-emerald-400">🇻🇳 ${escapeHtml(currentWord.meaning)}</h3>
                  </div>

                  <!-- Definition (EN) -->
                  <div class="p-3.5 rounded-2xl bg-surface-container-lowest border border-primary/25 text-left shadow-sm">
                    <span class="text-[10px] font-bold text-primary uppercase tracking-wider block mb-1">Definition (English)</span>
                    <p class="text-sm sm:text-base font-semibold text-on-surface leading-relaxed">
                      ${escapeHtml(currentWord.example || '(Chưa có định nghĩa tiếng Anh)')}
                    </p>
                  </div>

                  <!-- Definition (VN) nhỏ nhỏ bên dưới -->
                  <div class="p-2.5 rounded-xl bg-surface-container/60 border border-outline-variant/30 text-left">
                    <span class="text-[10px] font-bold text-outline uppercase tracking-wider block mb-0.5">Định nghĩa tiếng Việt</span>
                    <p class="text-xs sm:text-sm text-on-surface-variant leading-normal">
                      ${escapeHtml(currentWord.ipa || '(Chưa có định nghĩa tiếng Việt)')}
                    </p>
                  </div>
                </div>
              ` : `
                <!-- Mặt Sau Chuẩn Cho Các Lớp Thường -->
                <div class="my-auto text-center space-y-3">
                  <div>
                    <p class="font-headline-md text-base font-bold text-primary">${escapeHtml(currentWord.word)}</p>
                    ${currentWord.ipa ? `<p class="font-mono text-xs text-outline">${escapeHtml(currentWord.ipa)}</p>` : ''}
                  </div>
                  <h3 class="font-headline-md text-2xl font-bold text-on-surface mb-2">${escapeHtml(currentWord.meaning)}</h3>
                </div>
              `}

              <div class="text-center text-xs text-outline shrink-0 mt-2">
                Nhấn lần nữa để lật lại mặt trước
              </div>
            </div>
          </div>
        </div>

        <!-- Controls & Hotkey Hints -->
        <div class="w-full grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2 sm:gap-4">
          <button onclick="App.prevFlashcard()" ${state.flashcardIndex === 0 ? 'disabled' : ''} class="order-3 sm:order-1 px-3.5 sm:px-5 py-2.5 rounded-xl bg-surface-container text-on-surface font-bold text-xs disabled:opacity-30 flex items-center justify-center gap-1 hover-lift whitespace-nowrap">
            <span class="material-symbols-outlined text-sm">arrow_back</span> Trước
          </button>
          <div class="col-span-2 sm:col-span-1 order-1 sm:order-2 grid grid-cols-2 sm:flex items-center gap-2">
            <button onclick="App.reviewLaterFlashcard()" class="px-3.5 sm:px-5 py-2.5 rounded-xl bg-amber-100 text-amber-900 font-bold text-xs hover-lift whitespace-nowrap text-center" title="Đưa thẻ này vào cuối vòng để ôn lại">
              🔁 Cần ôn lại
            </button>
            <button onclick="App.nextFlashcard(true)" class="px-4 sm:px-6 py-2.5 rounded-xl bg-green-600 text-white font-bold text-xs btn-press hover-lift shadow-sm whitespace-nowrap text-center">
              ✓ Đã thuộc
            </button>
          </div>
          <button onclick="App.nextFlashcard(false)" class="order-4 sm:order-3 px-3.5 sm:px-5 py-2.5 rounded-xl bg-primary text-on-primary font-bold text-xs btn-press flex items-center justify-center gap-1 hover-lift shadow-sm whitespace-nowrap">
            Tiếp <span class="material-symbols-outlined text-sm">arrow_forward</span>
          </button>
        </div>

        <!-- Hotkeys Footer -->
        <div class="text-center text-[11px] text-outline mt-1 hidden sm:block">
          💡 <strong>Phím tắt:</strong> [ <kbd class="font-mono font-bold">Space</kbd> ] Lật thẻ • [ <kbd class="font-mono font-bold">←</kbd> ] Thẻ trước • [ <kbd class="font-mono font-bold">→</kbd> ] / [ <kbd class="font-mono font-bold">Enter</kbd> ] Thẻ tiếp • [ <kbd class="font-mono font-bold">V</kbd> ] Đã thuộc
        </div>
      </div>
    `;
  },

  // 7. Quiz View (NO HINTS, Prominent Back Button, 3 Formats, Instant Feedback & Audio)
  renderQuizView() {
    const questions = state.currentQuiz;
    const targetClassId = Number(state.selectedClassDetailId || this.getEffectiveClassId());
    const activeClass = state.classes.find(c => Number(c.id) === targetClassId) || state.classes[0] || { name: "Lớp học" };

    if (questions.length === 0) {
      return `
        <div class="flex-1 flex flex-col items-center justify-center p-12 text-center">
          <button onclick="App.safeGoBack('vocabulary')" class="mb-4 flex items-center gap-1.5 px-4 py-2 rounded-xl bg-surface-container text-on-surface font-bold text-xs">
            <span class="material-symbols-outlined text-base">arrow_back</span> Về Kho Từ Vựng
          </button>
          <p class="font-bold">Chưa có bài thi nào đang chạy.</p>
          <button onclick="App.startRandomClassQuiz()" class="mt-4 bg-primary text-on-primary px-6 py-2.5 rounded-xl font-bold text-xs btn-press">
            Bắt đầu Kiểm Tra Ngẫu Nhiên (3 Dạng)
          </button>
        </div>
      `;
    }

    const currentQ = questions[state.quizIndex];
    const mins = Math.floor(state.quizTimer / 60).toString().padStart(2, '0');
    const secs = (state.quizTimer % 60).toString().padStart(2, '0');
    const isMultipleChoice = currentQ.type.startsWith('multiple_choice') || currentQ.type === 'multiple_choice';
    const safeWordJs = escapeJsString(currentQ.word);
    const enterHandler = "if(event.key==='Enter') { if(!App.state.currentQuiz[App.state.quizIndex].is_checked) { App.checkCurrentQuestion(); } else if(App.state.quizIndex < App.state.currentQuiz.length - 1) { App.nextQuizQuestion(); } else { App.submitQuiz(); } }";

    return `
      <div class="flex-1 flex flex-col items-center max-w-3xl mx-auto w-full gap-stack-md pb-6">
        <!-- Top Status Bar -->
        <div class="w-full flex items-center justify-between gap-2 bg-surface-container-lowest p-3.5 md:p-4 rounded-2xl ambient-shadow border border-outline-variant/30">
          <button onclick="App.safeGoBack('vocabulary')" class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-bold text-xs transition-all hover-lift whitespace-nowrap shrink-0">
            <span class="material-symbols-outlined text-base">arrow_back</span>
            <span>🏠 Về Lớp</span>
          </button>

          <div class="text-center min-w-0">
            <span class="text-[11px] font-bold text-primary uppercase block truncate">${escapeHtml(activeClass.name)}</span>
            <h2 class="font-headline-md text-sm font-bold text-on-surface whitespace-nowrap">Câu hỏi ${state.quizIndex + 1} / ${questions.length}</h2>
          </div>

          <div class="flex items-center gap-2 shrink-0">
            <div class="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-secondary-container/20 text-secondary font-mono font-bold text-xs whitespace-nowrap">
              <span class="material-symbols-outlined text-sm">timer</span>
              <span id="quiz-timer-display">${mins}:${secs}</span>
            </div>
          </div>
        </div>

        <!-- Question Card -->
        <div class="w-full bg-surface-container-lowest p-5 sm:p-6 md:p-8 rounded-2xl ambient-shadow border border-outline-variant/30 flex flex-col gap-5">
          
          <!-- Format Badge & Audio Speaker (NO HINTS) -->
          <div class="flex items-center justify-between gap-3 flex-wrap">
            <span class="px-3 py-1 rounded-full text-xs font-bold ${
              currentQ.type === 'hust_def_to_term' ? 'bg-amber-100 text-amber-900 border border-amber-300' :
              currentQ.type === 'type_en' ? 'bg-blue-100 text-blue-800' :
              currentQ.type === 'type_vi' ? 'bg-purple-100 text-purple-800' :
              currentQ.type === 'multiple_choice_word' ? 'bg-teal-100 text-teal-800' :
              currentQ.is_grammar ? 'bg-amber-100 text-amber-900' : 'bg-green-100 text-green-800'
            }">
              ${
                currentQ.type === 'hust_def_to_term' ? '🎓 HUST2026: Nhập Term từ Definition (EN)' :
                currentQ.type === 'type_en' ? '✍️ Tự luận: Điền từ Tiếng Anh' :
                currentQ.type === 'type_vi' ? '🇻🇳 Tự luận: Điền nghĩa Tiếng Việt' :
                currentQ.type === 'multiple_choice_word' ? '🔤 Trắc nghiệm: Chọn từ Tiếng Anh' :
                currentQ.is_grammar ? '📘 Cấu trúc Ngữ pháp (Trắc nghiệm)' : '🎯 Trắc nghiệm: Chọn nghĩa Tiếng Việt'
              }
            </span>

            <!-- Only show Audio button if it won't spoil the answer (or when answered) -->
            ${((currentQ.type !== 'type_en' && currentQ.type !== 'multiple_choice_word' && currentQ.type !== 'hust_def_to_term') || currentQ.is_checked) ? `
              <button onclick="App.speakWord('${safeWordJs}')" class="w-9 h-9 rounded-full bg-primary/10 text-primary hover:bg-primary hover:text-on-primary flex items-center justify-center transition-colors shrink-0" title="Phát âm từ vựng">
                <span class="material-symbols-outlined text-lg">volume_up</span>
              </button>
            ` : ''}
          </div>

          <!-- Question Prompt -->
          ${currentQ.type === 'hust_def_to_term' ? `
            <div class="bg-gradient-to-br from-primary/5 via-surface-container-low to-primary/10 p-5 rounded-2xl border border-primary/20 space-y-1.5">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary font-black text-[10px] uppercase tracking-wider">Definition (English)</span>
                <span class="text-xs text-outline italic">Hãy nhập chính xác Term tương ứng:</span>
              </div>
              <p class="font-headline-md text-lg md:text-xl font-bold text-on-surface leading-relaxed pt-1">
                ${escapeHtml(currentQ.definition_en || currentQ.question)}
              </p>
            </div>
          ` : `
            <h3 class="font-headline-md text-lg md:text-xl font-bold text-on-surface leading-relaxed">
              ${escapeHtml(currentQ.question)}
            </h3>
          `}

          <!-- DẠNG HUST: ĐIỀN TERM TỪ DEFINITION EN -->
          ${currentQ.type === 'hust_def_to_term' ? `
            <div class="space-y-3">
              <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input 
                  type="text" 
                  id="quiz-text-input"
                  autofocus
                  autocomplete="off"
                  spellcheck="false"
                  ${currentQ.is_checked ? 'readonly' : ''}
                  value="${escapeHtml(currentQ.user_answer || '')}"
                  placeholder="Gõ chính xác Term tiếng Anh vào đây..."
                  oninput="App.updateQuizTextInput(this.value)"
                  onkeydown="${enterHandler}"
                  class="flex-1 px-4 py-3 text-base font-bold rounded-xl border-2 transition-all focus:outline-none ${
                    !currentQ.is_checked ? 'bg-surface-container-low border-outline-variant/40 focus:border-primary focus:bg-white text-primary' :
                    currentQ.is_correct ? 'bg-green-50 border-green-500 text-green-800' : 'bg-red-50 border-error text-error'
                  }"
                />
                ${!currentQ.is_checked ? `
                  <button onclick="App.checkCurrentQuestion()" class="bg-primary text-on-primary px-6 py-3 rounded-xl font-bold text-sm btn-press shadow-sm hover-lift whitespace-nowrap">
                    Kiểm tra đáp án
                  </button>
                ` : ''}
              </div>
            </div>
          ` : ''}

          <!-- DẠNG 1: ĐIỀN TỪ TIẾNG ANH (type_en - NO HINTS) -->
          ${currentQ.type === 'type_en' ? `
            <div class="space-y-3">
              <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input 
                  type="text" 
                  id="quiz-text-input"
                  autofocus
                  autocomplete="off"
                  ${currentQ.is_checked ? 'readonly' : ''}
                  value="${escapeHtml(currentQ.user_answer || '')}"
                  placeholder="Gõ từ tiếng Anh vào đây..."
                  oninput="App.updateQuizTextInput(this.value)"
                  onkeydown="${enterHandler}"
                  class="flex-1 px-4 py-3 text-base font-bold rounded-xl border-2 transition-all focus:outline-none ${
                    !currentQ.is_checked ? 'bg-surface-container-low border-outline-variant/40 focus:border-primary focus:bg-white text-primary' :
                    currentQ.is_correct ? 'bg-green-50 border-green-500 text-green-800' : 'bg-red-50 border-error text-error'
                  }"
                />
                ${!currentQ.is_checked ? `
                  <button onclick="App.checkCurrentQuestion()" class="bg-primary text-on-primary px-6 py-3 rounded-xl font-bold text-sm btn-press whitespace-nowrap">
                    Kiểm tra đáp án
                  </button>
                ` : ''}
              </div>
            </div>
          ` : ''}

          <!-- DẠNG 2: ĐIỀN NGHĨA TIẾNG VIỆT (type_vi - NO HINTS) -->
          ${currentQ.type === 'type_vi' ? `
            <div class="space-y-3">
              <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input 
                  type="text" 
                  id="quiz-text-input"
                  autofocus
                  autocomplete="off"
                  ${currentQ.is_checked ? 'readonly' : ''}
                  value="${escapeHtml(currentQ.user_answer || '')}"
                  placeholder="Gõ nghĩa tiếng Việt vào đây..."
                  oninput="App.updateQuizTextInput(this.value)"
                  onkeydown="${enterHandler}"
                  class="flex-1 px-4 py-3 text-base font-medium rounded-xl border-2 transition-all focus:outline-none ${
                    !currentQ.is_checked ? 'bg-surface-container-low border-outline-variant/40 focus:border-primary focus:bg-white text-on-surface' :
                    currentQ.is_correct ? 'bg-green-50 border-green-500 text-green-800 font-bold' : 'bg-red-50 border-error text-error font-bold'
                  }"
                />
                ${!currentQ.is_checked ? `
                  <button onclick="App.checkCurrentQuestion()" class="bg-primary text-on-primary px-6 py-3 rounded-xl font-bold text-sm btn-press whitespace-nowrap">
                    Kiểm tra đáp án
                  </button>
                ` : ''}
              </div>
            </div>
          ` : ''}

          <!-- DẠNG 3: TRẮC NGHIỆM 4 ĐÁP ÁN (multiple_choice_meaning, multiple_choice_word, multiple_choice) -->
          ${isMultipleChoice ? `
            <div class="grid grid-cols-1 gap-2.5">
              ${currentQ.options.map((opt, idx) => {
                const letter = String.fromCharCode(65 + idx);
                const isSelected = currentQ.user_answer === idx;
                const isCorrectOpt = idx === currentQ.correct_index;

                let optClass = 'border-outline-variant/40 bg-surface-container-low hover:border-primary/50 text-on-surface';
                let circleClass = 'bg-surface-container text-outline';

                if (currentQ.is_checked) {
                  if (isCorrectOpt) {
                    optClass = 'border-green-500 bg-green-50 text-green-900 font-bold';
                    circleClass = 'bg-green-600 text-white';
                  } else if (isSelected && !isCorrectOpt) {
                    optClass = 'border-error bg-red-50 text-error font-bold';
                    circleClass = 'bg-error text-white';
                  }
                } else if (isSelected) {
                  optClass = 'border-primary bg-primary/10 text-primary font-bold';
                  circleClass = 'bg-primary text-on-primary';
                }

                return `
                  <button 
                    onclick="App.selectQuizOption(${idx})" 
                    ${currentQ.is_checked ? 'disabled' : ''}
                    class="p-3.5 rounded-xl text-left border-2 transition-all flex items-center gap-3 ${optClass}"
                  >
                    <span class="w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${circleClass}">
                      ${letter}
                    </span>
                    <span class="text-xs font-medium flex-1">${escapeHtml(opt)}</span>
                    ${currentQ.is_checked && isCorrectOpt ? '<span class="material-symbols-outlined text-green-700 shrink-0">check_circle</span>' : ''}
                    ${currentQ.is_checked && isSelected && !isCorrectOpt ? '<span class="material-symbols-outlined text-error shrink-0">cancel</span>' : ''}
                  </button>
                `;
              }).join('')}
            </div>
          ` : ''}

          <!-- Instant Result & Explanation Card -->
          ${currentQ.is_checked ? (
            currentQ.type === 'hust_def_to_term' ? `
              <div class="p-5 rounded-2xl border-2 ${currentQ.is_correct ? 'border-green-400 bg-green-50/90' : 'border-error/40 bg-red-50/90'} shadow-sm flex flex-col gap-3 transition-all">
                <div class="flex items-center justify-between border-b pb-2 ${currentQ.is_correct ? 'border-green-200' : 'border-red-200'}">
                  <span class="font-black text-sm ${currentQ.is_correct ? 'text-green-800' : 'text-error'} flex items-center gap-1.5">
                    <span class="material-symbols-outlined text-xl">${currentQ.is_correct ? 'check_circle' : 'cancel'}</span>
                    ${currentQ.is_correct ? 'CHÍNH XÁC!' : 'CHƯA CHÍNH XÁC!'}
                  </span>
                  <button onclick="App.speakWord('${safeWordJs}')" class="px-3 py-1 rounded-full bg-primary/10 hover:bg-primary hover:text-white text-primary text-xs font-bold flex items-center gap-1.5 transition-all">
                    <span class="material-symbols-outlined text-sm">volume_up</span> Nghe phát âm
                  </button>
                </div>

                <!-- Giống mặt sau của thẻ Flashcard HUST -->
                <div class="bg-white/90 rounded-xl p-4 border border-outline-variant/30 flex flex-col gap-2.5 shadow-xs">
                  <div class="flex items-center gap-2">
                    <span class="text-[11px] text-outline uppercase font-bold w-24 shrink-0">Term:</span>
                    <span class="text-xl font-black text-primary">${escapeHtml(currentQ.word)}</span>
                  </div>
                  <div class="flex items-start gap-2">
                    <span class="text-[11px] text-outline uppercase font-bold w-24 shrink-0 mt-0.5">Tiếng Việt:</span>
                    <span class="text-sm font-bold text-on-surface">${escapeHtml(currentQ.meaning || 'Chưa cập nhật')}</span>
                  </div>
                  <div class="flex flex-col gap-1 bg-surface-container-low p-3 rounded-lg border border-outline-variant/20">
                    <span class="text-[10px] text-primary font-bold uppercase tracking-wider">Definition (EN):</span>
                    <span class="text-xs font-medium text-on-surface leading-relaxed">${escapeHtml(currentQ.definition_en || currentQ.question || 'Chưa cập nhật')}</span>
                  </div>
                  ${(currentQ.definition_vn || currentQ.ipa) ? `
                    <div class="flex flex-col gap-0.5 px-2 text-on-surface-variant italic">
                      <span class="text-[10px] text-outline font-semibold uppercase not-italic">Definition (VN):</span>
                      <span class="text-xs text-on-surface-variant leading-relaxed">${escapeHtml(currentQ.definition_vn || currentQ.ipa)}</span>
                    </div>
                  ` : ''}
                </div>
              </div>
            ` : `
              <div class="p-4 rounded-xl border ${currentQ.is_correct ? 'border-green-300 bg-green-50/70' : 'border-error/30 bg-red-50/70'} transition-all">
                <div class="flex items-center justify-between mb-2">
                  <span class="font-bold text-sm ${currentQ.is_correct ? 'text-green-800' : 'text-error'} flex items-center gap-1.5">
                    <span class="material-symbols-outlined text-lg">${currentQ.is_correct ? 'check_circle' : 'error'}</span>
                    ${currentQ.is_correct ? 'CHÍNH XÁC!' : 'CHƯA ĐÚNG!'}
                  </span>
                  <button onclick="App.speakWord('${safeWordJs}')" class="text-primary text-xs font-bold flex items-center gap-1 hover:underline">
                    <span class="material-symbols-outlined text-sm">volume_up</span> Nghe lại
                  </button>
                </div>

                ${!currentQ.is_correct ? `
                  <p class="text-xs text-on-surface mb-1">
                    <strong>Đáp án chuẩn:</strong> <span class="text-green-800 font-bold">${escapeHtml(currentQ.correct_answer || currentQ.word)}</span>
                  </p>
                ` : ''}

                ${currentQ.explanation ? `
                  <p class="text-xs text-on-surface-variant italic mt-1 bg-white/70 p-2.5 rounded-lg border border-outline-variant/20">
                    💡 <strong>Giải thích:</strong> ${escapeHtml(currentQ.explanation)}
                  </p>
                ` : ''}
              </div>
            `
          ) : ''}
        </div>

        <!-- Navigation Controls -->
        <div class="w-full flex items-center justify-between gap-3 pt-2">
          <button onclick="App.prevQuizQuestion()" ${state.quizIndex === 0 ? 'disabled' : ''} class="px-4 sm:px-5 py-2.5 rounded-xl bg-surface-container text-on-surface font-bold text-xs disabled:opacity-30 whitespace-nowrap">
            ← Câu trước
          </button>
          
          ${currentQ.is_checked ? (
            state.quizIndex < questions.length - 1 ? `
              <button id="quiz-next-btn" onclick="App.nextQuizQuestion()" class="bg-primary text-on-primary px-6 sm:px-7 py-3 rounded-xl font-bold text-xs btn-press shadow-md hover-lift whitespace-nowrap">
                Câu tiếp theo →
              </button>
            ` : `
              <button id="quiz-next-btn" onclick="App.submitQuiz()" ${state.isSubmittingQuiz ? 'disabled' : ''} class="bg-green-600 text-white px-6 sm:px-8 py-3 rounded-xl font-bold text-xs shadow-md btn-press flex items-center gap-1.5 hover-lift disabled:opacity-50 whitespace-nowrap">
                <span class="material-symbols-outlined text-base">send</span> ${state.isSubmittingQuiz ? 'Đang nộp bài...' : 'Hoàn thành & Xem kết quả'}
              </button>
            `
          ) : (
            isMultipleChoice ? `
              <span class="text-xs text-outline italic text-right">Hãy chọn 1 đáp án để kiểm tra</span>
            ` : `
              <span class="text-xs text-outline italic text-right">Nhập câu trả lời rồi nhấn Enter hoặc nút Kiểm tra</span>
            `
          )}
        </div>
      </div>
    `;
  },

  // 8. Quiz Result View (with Back Button & Retry Wrong Words)
  renderQuizResultView() {
    const res = state.lastQuizResult;
    if (!res) {
      return `
        <div class="flex-1 flex flex-col items-center justify-center p-12 text-center">
          <p>Chưa có kết quả.</p>
          <button onclick="App.switchTab('dashboard')" class="mt-4 bg-primary text-on-primary px-5 py-2 rounded-xl font-bold text-xs">Về trang chủ</button>
        </div>
      `;
    }

    const isStudent = state.currentUser?.role === 'student';
    const wrongDetails = (res.details || []).filter(d => !d.is_correct);
    const wrongWordCount = new Set(wrongDetails.filter(d => d.word_id).map(d => Number(d.word_id))).size;

    return `
      <div class="flex-1 flex flex-col items-center max-w-3xl mx-auto w-full gap-stack-lg pb-6">
        <!-- Top Nav -->
        <div class="w-full flex items-center justify-between">
          <button onclick="App.switchTab('vocabulary')" class="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-bold text-xs transition-all hover-lift">
            <span class="material-symbols-outlined text-base">arrow_back</span>
            <span>🏠 Về Kho Từ Vựng Lớp</span>
          </button>
        </div>

        <div class="w-full text-center bg-surface-container-lowest p-6 sm:p-8 rounded-2xl ambient-shadow border border-outline-variant/30">
          <div class="w-16 h-16 rounded-full ${res.score_percentage >= 80 ? 'bg-green-100 text-green-700' : 'bg-primary-container/20 text-primary'} mx-auto flex items-center justify-center text-3xl mb-3">
            ${res.score_percentage >= 80 ? '🎉' : '💪'}
          </div>
          <h2 class="font-display-lg text-2xl font-bold text-on-surface">
            ${res.score_percentage >= 80 ? `Xuất Sắc! Chúc mừng ${isStudent ? 'em' : 'bạn'}!` : 'Hoàn thành bài kiểm tra!'}
          </h2>
          <p class="text-xs text-on-surface-variant mt-1">
            ${state.isOfflineMode ? 'Chế độ cục bộ (Offline): kết quả chỉ lưu tạm trong phiên hiện tại do chưa kết nối được Supabase.' : 'Kết quả đã được ghi nhận vào cơ sở dữ liệu Supabase.'}
          </p>

          <div class="grid grid-cols-3 gap-3 mt-6 max-w-sm mx-auto">
            <div class="p-3 rounded-xl bg-surface-container-low border border-outline-variant/30">
              <p class="text-[11px] text-outline font-bold">ĐIỂM SỐ</p>
              <p class="font-display-lg text-xl font-bold text-primary mt-0.5">${res.score_percentage}%</p>
            </div>
            <div class="p-3 rounded-xl bg-surface-container-low border border-outline-variant/30">
              <p class="text-[11px] text-outline font-bold">ĐÚNG / TỔNG</p>
              <p class="font-display-lg text-xl font-bold text-green-700 mt-0.5">${res.correct_count}/${res.total_questions}</p>
            </div>
            <div class="p-3 rounded-xl bg-surface-container-low border border-outline-variant/30">
              <p class="text-[11px] text-outline font-bold">THỜI GIAN</p>
              <p class="font-display-lg text-xl font-bold text-secondary mt-0.5">${res.duration_seconds}s</p>
            </div>
          </div>

          <div class="flex items-center justify-center gap-3 mt-6 flex-wrap">
            ${wrongWordCount > 0 ? `
              <button onclick="App.retryWrongQuizQuestions()" class="bg-rose-600 hover:bg-rose-700 text-white px-5 py-2.5 rounded-xl font-bold text-xs btn-press hover-lift shadow-sm flex items-center gap-1.5">
                <span class="material-symbols-outlined text-sm">replay</span> Ôn Lại ${wrongWordCount} Từ Làm Sai
              </button>
            ` : ''}
            <button onclick="App.startRandomClassQuiz()" class="bg-secondary-container text-on-secondary-container px-5 py-2.5 rounded-xl font-bold text-xs hover-lift">
              Thi Ngẫu Nhiên Lại (3 Dạng)
            </button>
            <button onclick="App.switchTab('flashcards')" class="bg-primary text-on-primary px-6 py-2.5 rounded-xl font-bold text-xs btn-press">
              Ôn Lại Flashcard
            </button>
          </div>
        </div>

        <div class="w-full bg-surface-container-lowest p-5 sm:p-6 rounded-2xl ambient-shadow border border-outline-variant/30">
          <h3 class="font-headline-md text-base font-bold text-on-surface mb-4">Chi tiết từng câu & Lời giải thích</h3>
          <div class="space-y-3">
            ${(res.details || []).map((d, i) => `
              <div class="p-4 rounded-xl border ${d.is_correct ? 'border-green-300 bg-green-50/40' : 'border-error/30 bg-error-container/10'} text-xs">
                <div class="flex items-center justify-between mb-1.5">
                  <span class="font-bold ${d.is_correct ? 'text-green-800' : 'text-error'}">
                    ${d.is_correct ? '✓ ĐÚNG' : '✗ CHƯA ĐÚNG'}
                  </span>
                  <span class="text-outline">Câu ${i + 1}</span>
                </div>
                <p class="font-bold text-sm text-on-surface mb-2">${escapeHtml(d.question)}</p>
                <p><span class="font-semibold">Bạn chọn/nhập:</span> <span class="${d.is_correct ? 'text-green-700 font-bold' : 'text-error font-bold'}">${escapeHtml(d.user_answer)}</span></p>
                ${!d.is_correct ? `<p><span class="font-semibold text-green-800">Đáp án đúng:</span> <span class="text-green-800 font-bold">${escapeHtml(d.correct_answer)}</span></p>` : ''}
                ${d.explanation ? `<p class="italic mt-2 text-on-surface bg-white/80 p-2.5 rounded border border-outline-variant/20">💡 <strong>Giải thích:</strong> ${escapeHtml(d.explanation)}</p>` : ''}
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  },

  // 9. Reports View (Comprehensive Class Overview & Individual Student Drill-Down)
  renderReportsView() {
    const isStudent = state.currentUser?.role === 'student';
    const targetClassId = this.getEffectiveClassId();
    const activeClass = state.classes.find(c => Number(c.id) === targetClassId) || state.classes[0] || { name: "Lớp học" };
    const managedClasses = this.getManagedClasses(state.currentUser);
    
    // Students in this class
    const classStudents = state.usersList.filter(u => u.role === 'student' && (Number(u.class_id) === targetClassId || (Array.isArray(u.enrolled_classes) && u.enrolled_classes.map(Number).includes(targetClassId))));
    
    // Compute student metrics (no quiz duration double-counting)
    const studentMetrics = classStudents.map(st => {
      const sessions = state.testSessions.filter(s => this.isSessionOfStudent(s, st));
      const studySessions = (state.studySessions || []).filter(s => this.isSessionOfStudent(s, st));
      const nonQuizStudySessions = studySessions.filter(s => s.activity_type !== 'quiz');
      const flashcardSessions = studySessions.filter(s => s.activity_type === 'flashcard');
      const totalTests = sessions.length;
      const avgScore = totalTests > 0 ? Math.round(sessions.reduce((acc, s) => acc + (s.score_percentage || 0), 0) / totalTests) : 0;
      const maxScore = totalTests > 0 ? Math.max(...sessions.map(s => s.score_percentage || 0)) : 0;
      const totalCorrect = sessions.reduce((acc, s) => acc + (s.correct_count || 0), 0);
      const totalQuestions = sessions.reduce((acc, s) => acc + (s.total_questions || 0), 0);
      const avgDuration = totalTests > 0 ? Math.round(sessions.reduce((acc, s) => acc + (s.duration_seconds || 0), 0) / totalTests) : 0;
      const totalStudySecs = nonQuizStudySessions.reduce((acc, s) => acc + (s.duration_seconds || 0), 0) + sessions.reduce((acc, s) => acc + (s.duration_seconds || 0), 0);

      let evalLabel = "Chưa bắt đầu học";
      let evalClass = "bg-surface-container text-outline border-outline-variant/30";
      if (totalTests > 0) {
        if (avgScore >= 90) {
          evalLabel = "Xuất sắc (9.0+)";
          evalClass = "bg-green-100 text-green-900 border-green-300 font-bold";
        } else if (avgScore >= 80) {
          evalLabel = "Giỏi (8.0 - 8.9)";
          evalClass = "bg-blue-100 text-blue-900 border-blue-300 font-bold";
        } else if (avgScore >= 65) {
          evalLabel = "Khá (6.5 - 7.9)";
          evalClass = "bg-amber-100 text-amber-900 border-amber-300 font-bold";
        } else {
          evalLabel = "Cần cố gắng (<6.5)";
          evalClass = "bg-red-100 text-red-900 border-red-300 font-bold";
        }
      } else if (nonQuizStudySessions.length > 0) {
        evalLabel = `Đang luyện từ (${flashcardSessions.length} lượt)`;
        evalClass = "bg-purple-100 text-purple-900 border-purple-300 font-bold";
      }

      return {
        student: st,
        sessions,
        studySessions,
        flashcardSessions,
        totalStudySecs,
        totalTests,
        avgScore,
        maxScore,
        totalCorrect,
        totalQuestions,
        avgDuration,
        evalLabel,
        evalClass
      };
    });

    // If active user is student, lock view directly to their own report
    const effectiveSelectedStudentId = isStudent 
      ? state.currentUser.id 
      : state.selectedReportStudentId;

    // -------------------------------------------------------------
    // CHẾ ĐỘ 1: XEM CHI TIẾT BÁO CÁO CỦA MỘT HỌC SINH CỤ THỂ
    // -------------------------------------------------------------
    if (effectiveSelectedStudentId) {
      let selectedMetric = studentMetrics.find(m => m.student.id === effectiveSelectedStudentId || m.student.username === effectiveSelectedStudentId);
      
      // Fallback if not found in current class list
      if (!selectedMetric) {
        const foundUser = state.usersList.find(u => u.id === effectiveSelectedStudentId) || (isStudent ? state.currentUser : null);
        if (foundUser) {
          const userTests = state.testSessions.filter(s => this.isSessionOfStudent(s, foundUser));
          const userStudy = (state.studySessions || []).filter(s => this.isSessionOfStudent(s, foundUser));
          const nonQuizUserStudy = userStudy.filter(s => s.activity_type !== 'quiz');
          selectedMetric = {
            student: foundUser,
            sessions: userTests,
            studySessions: userStudy,
            flashcardSessions: userStudy.filter(s => s.activity_type === 'flashcard'),
            totalStudySecs: nonQuizUserStudy.reduce((acc, s) => acc + (s.duration_seconds || 0), 0) + userTests.reduce((acc, s) => acc + (s.duration_seconds || 0), 0),
            totalTests: userTests.length,
            avgScore: userTests.length > 0 ? Math.round(userTests.reduce((acc, s) => acc + (s.score_percentage || 0), 0) / userTests.length) : 0,
            maxScore: userTests.length > 0 ? Math.max(...userTests.map(s => s.score_percentage || 0)) : 0,
            totalCorrect: userTests.reduce((acc, s) => acc + (s.correct_count || 0), 0),
            totalQuestions: userTests.reduce((acc, s) => acc + (s.total_questions || 0), 0),
            avgDuration: userTests.length > 0 ? Math.round(userTests.reduce((acc, s) => acc + (s.duration_seconds || 0), 0) / userTests.length) : 0,
            evalLabel: userTests.length > 0 ? "Đã có kết quả thi" : nonQuizUserStudy.length > 0 ? "Đang luyện flashcard" : "Chưa bắt đầu học",
            evalClass: userTests.length > 0 ? "bg-blue-100 text-blue-900 border-blue-300 font-bold" : nonQuizUserStudy.length > 0 ? "bg-purple-100 text-purple-900 border-purple-300 font-bold" : "bg-surface-container text-outline"
          };
        }
      }

      if (!selectedMetric) {
        return `
          <div class="flex-1 flex flex-col items-center justify-center p-12 text-center">
            <p class="text-on-surface font-bold">Không tìm thấy thông tin học sinh.</p>
            <button onclick="App.selectReportStudent(null)" class="mt-3 bg-primary text-on-primary px-4 py-2 rounded-xl text-xs font-bold">
              ← Quay lại danh sách lớp
            </button>
          </div>
        `;
      }

      const st = selectedMetric.student;
      const sList = selectedMetric.sessions;
      const accuracyPct = selectedMetric.totalQuestions > 0
        ? Math.round((selectedMetric.totalCorrect / selectedMetric.totalQuestions) * 100)
        : null;
      const lessonSessions = sList.filter(s => s.session_type === 'lesson_based' || (s.test_scope?.lesson_id && !s.test_scope?.is_random));
      const randomSessions = sList.filter(s => !(s.session_type === 'lesson_based' || (s.test_scope?.lesson_id && !s.test_scope?.is_random)));
      const lessonAvg = lessonSessions.length > 0
        ? Math.round(lessonSessions.reduce((acc, s) => acc + (s.score_percentage || 0), 0) / lessonSessions.length)
        : null;
      const randomAvg = randomSessions.length > 0
        ? Math.round(randomSessions.reduce((acc, s) => acc + (s.score_percentage || 0), 0) / randomSessions.length)
        : null;

      return `
        <div class="flex-1 flex flex-col gap-stack-lg max-w-container-max mx-auto w-full">
          
          <!-- Navigation & Quick Switcher -->
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="flex items-center gap-3">
              ${!isStudent ? `
                <button onclick="App.selectReportStudent(null)" class="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-bold text-xs transition-all hover-lift">
                  <span class="material-symbols-outlined text-base">arrow_back</span>
                  <span>Danh sách cả lớp</span>
                </button>
              ` : ''}
              <div>
                <span class="text-xs font-bold text-primary uppercase tracking-wider">Hồ Sơ Năng Lực Học Sinh</span>
                <h2 class="font-display-lg text-headline-lg md:text-display-lg text-on-surface">${escapeHtml(st.full_name)}</h2>
              </div>
            </div>

            <div class="flex items-center gap-3 flex-wrap">
              ${!isStudent ? `
                <select 
                  onchange="App.selectReportStudent(this.value || null)"
                  class="py-2.5 pl-3 pr-8 bg-surface-container-low border border-outline-variant/40 rounded-xl text-xs font-bold text-primary focus:outline-none"
                >
                  <option value="">-- Chuyển sang học sinh khác --</option>
                  ${classStudents.map(cs => `
                    <option value="${escapeHtml(cs.id)}" ${cs.id === effectiveSelectedStudentId ? 'selected' : ''}>
                      ${escapeHtml(cs.full_name)} (@${escapeHtml(cs.username)})
                    </option>
                  `).join('')}
                </select>
              ` : ''}
              
              <button onclick="App.exportCurrentStudentExcel('${escapeJsString(st.id)}')" class="bg-surface-container text-on-surface hover:bg-surface-container-high px-4 py-2.5 rounded-xl font-bold text-xs border border-outline-variant/40 flex items-center gap-1.5 transition-colors">
                <span class="material-symbols-outlined text-sm">download</span> Xuất Báo Cáo Excel
              </button>
            </div>
          </div>

          <!-- Student Profile & KPI Summary -->
          <div class="bg-surface-container-lowest p-6 md:p-8 rounded-2xl ambient-shadow border border-outline-variant/30 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div class="flex items-center gap-4">
              <div class="w-16 h-16 rounded-2xl bg-gradient-to-br from-primary to-primary-container text-on-primary flex items-center justify-center text-2xl font-bold shadow-md shrink-0">
                ${escapeHtml((st.full_name || 'U').charAt(0))}
              </div>
              <div>
                <div class="flex items-center gap-2 flex-wrap">
                  <h3 class="font-headline-md text-lg font-bold text-on-surface">${escapeHtml(st.full_name)}</h3>
                  <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${selectedMetric.evalClass}">
                    ${escapeHtml(selectedMetric.evalLabel)}
                  </span>
                </div>
                <p class="text-xs text-outline font-mono mt-0.5">Username: <strong>@${escapeHtml(st.username)}</strong> • Lớp: <strong>${escapeHtml(activeClass.name)}</strong></p>
                <div class="flex items-center gap-3 text-xs text-on-surface-variant mt-2 flex-wrap">
                  <span class="flex items-center gap-1 text-amber-600 font-bold bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                    <span class="material-symbols-outlined text-sm text-amber-500">local_fire_department</span> Chuỗi ${this.getStudentRealtimeStreak(st)} ngày
                  </span>
                  <span>•</span>
                  <span>Tổng thời gian học: <strong class="text-primary">${Math.round(selectedMetric.totalStudySecs / 60)} phút</strong></span>
                </div>
              </div>
            </div>

            <!-- 4 Quick Stats -->
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full md:w-auto">
              <div class="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-center min-w-[100px]">
                <p class="text-[10px] text-outline font-bold uppercase">Lượt Thi Đã Nộp</p>
                <p class="font-display-lg text-xl font-bold text-primary mt-0.5">${selectedMetric.totalTests} <span class="text-[10px] font-normal text-outline">bài</span></p>
              </div>

              <div class="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-center min-w-[100px]">
                <p class="text-[10px] text-outline font-bold uppercase">Điểm Trung Bình</p>
                <p class="font-display-lg text-xl font-bold text-on-surface mt-0.5">${selectedMetric.totalTests > 0 ? selectedMetric.avgScore + '%' : '--'}</p>
              </div>

              <div class="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-center min-w-[100px]">
                <p class="text-[10px] text-outline font-bold uppercase">Điểm Cao Nhất</p>
                <p class="font-display-lg text-xl font-bold text-green-700 mt-0.5">${selectedMetric.totalTests > 0 ? selectedMetric.maxScore + '%' : '--'}</p>
              </div>

              <div class="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-center min-w-[100px]">
                <p class="text-[10px] text-outline font-bold uppercase">Thời Gian TB</p>
                <p class="font-display-lg text-xl font-bold text-secondary mt-0.5">${selectedMetric.totalTests > 0 ? selectedMetric.avgDuration + 's' : '--'}</p>
              </div>
            </div>
          </div>

          <!-- Real Computed Performance Breakdown -->
          <div class="grid grid-cols-1 md:grid-cols-3 gap-gutter">
            <div class="bg-surface-container-lowest p-5 rounded-2xl ambient-shadow border border-outline-variant/30">
              <div class="flex items-center justify-between mb-2">
                <span class="font-bold text-xs text-on-surface flex items-center gap-1.5">
                  <span class="w-3 h-3 rounded-full bg-blue-500"></span> Tỷ Lệ Trả Lời Đúng
                </span>
                <span class="font-bold text-xs text-primary">${accuracyPct !== null ? accuracyPct + '%' : 'Chờ thi'}</span>
              </div>
              <div class="w-full bg-surface-container-high h-2 rounded-full overflow-hidden mb-2">
                <div class="bg-primary h-full rounded-full" style="width: ${accuracyPct ?? 0}%;"></div>
              </div>
              <p class="text-[11px] text-outline">${selectedMetric.totalQuestions > 0 ? `Đúng ${selectedMetric.totalCorrect} / ${selectedMetric.totalQuestions} câu đã thi.` : 'Chưa có dữ liệu câu hỏi đã thi.'}</p>
            </div>

            <div class="bg-surface-container-lowest p-5 rounded-2xl ambient-shadow border border-outline-variant/30">
              <div class="flex items-center justify-between mb-2">
                <span class="font-bold text-xs text-on-surface flex items-center gap-1.5">
                  <span class="w-3 h-3 rounded-full bg-purple-500"></span> Thi Theo Bài Học (Unit)
                </span>
                <span class="font-bold text-xs text-purple-700">${lessonAvg !== null ? lessonAvg + '%' : 'Chờ thi'}</span>
              </div>
              <div class="w-full bg-surface-container-high h-2 rounded-full overflow-hidden mb-2">
                <div class="bg-purple-600 h-full rounded-full" style="width: ${lessonAvg ?? 0}%;"></div>
              </div>
              <p class="text-[11px] text-outline">${lessonSessions.length > 0 ? `Điểm trung bình qua ${lessonSessions.length} bài kiểm tra theo Unit.` : 'Chưa có bài kiểm tra theo Unit.'}</p>
            </div>

            <div class="bg-surface-container-lowest p-5 rounded-2xl ambient-shadow border border-outline-variant/30">
              <div class="flex items-center justify-between mb-2">
                <span class="font-bold text-xs text-on-surface flex items-center gap-1.5">
                  <span class="w-3 h-3 rounded-full bg-green-500"></span> Thi Tổng Hợp / Ngẫu Nhiên
                </span>
                <span class="font-bold text-xs text-green-700">${randomAvg !== null ? randomAvg + '%' : 'Chờ thi'}</span>
              </div>
              <div class="w-full bg-surface-container-high h-2 rounded-full overflow-hidden mb-2">
                <div class="bg-green-600 h-full rounded-full" style="width: ${randomAvg ?? 0}%;"></div>
              </div>
              <p class="text-[11px] text-outline">${randomSessions.length > 0 ? `Điểm trung bình qua ${randomSessions.length} bài thi ngẫu nhiên/tổng hợp.` : 'Chưa có bài kiểm tra tổng hợp.'}</p>
            </div>
          </div>

          <!-- Individual Test History Table -->
          <div class="bg-surface-container-lowest rounded-2xl ambient-shadow border border-outline-variant/30 overflow-hidden">
            <div class="p-5 border-b border-outline-variant/30 flex items-center justify-between">
              <div>
                <h3 class="font-headline-md text-base font-bold text-on-surface">Lịch Sử Làm Bài Kiểm Tra (${sList.length} phiên thi)</h3>
                <p class="text-xs text-on-surface-variant">Bấm "Xem lại bài thi" để kiểm tra các câu đúng, câu sai và lời giải chi tiết.</p>
              </div>
            </div>

            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs border-collapse">
                <thead class="bg-surface-container-low text-outline uppercase font-bold border-b border-outline-variant/30">
                  <tr>
                    <th class="p-4 w-12 text-center">STT</th>
                    <th class="p-4">Mã Phiên Thi</th>
                    <th class="p-4">Dạng Bài Thi</th>
                    <th class="p-4">Số Câu Đúng / Tổng</th>
                    <th class="p-4">Điểm Số (%)</th>
                    <th class="p-4">Thời Lượng</th>
                    <th class="p-4">Thời Điểm Nộp</th>
                    <th class="p-4 text-center">Thao Tác</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-outline-variant/20">
                  ${sList.length > 0 ? sList.map((s, idx) => `
                    <tr class="hover:bg-surface-container-low/50 transition-colors">
                      <td class="p-4 text-center font-bold text-outline">${idx + 1}</td>
                      <td class="p-4">
                        <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${s.session_type === 'lesson_based' || (s.test_scope?.lesson_id && !s.test_scope?.is_random) ? 'bg-primary/10 text-primary border border-primary/20' : 'bg-secondary/10 text-secondary border border-secondary/20'}">
                          <span class="material-symbols-outlined text-xs">${s.session_type === 'lesson_based' || (s.test_scope?.lesson_id && !s.test_scope?.is_random) ? 'menu_book' : 'shuffle'}</span>
                          ${escapeHtml(this.formatSessionCode(s))}
                        </span>
                      </td>
                      <td class="p-4 text-on-surface font-medium">
                        ${s.session_type === 'lesson_based' || (s.test_scope?.lesson_id && !s.test_scope?.is_random) 
                          ? `<span class="text-primary font-bold">Theo bài học: ${escapeHtml(this.formatSessionCode(s))}</span>` 
                          : `<span class="text-secondary font-bold">Kiểm tra ngẫu nhiên (${s.total_questions} từ)</span>`}
                      </td>
                      <td class="p-4">
                        <span class="text-green-700 font-bold">${s.correct_count} đúng</span> / <span class="text-error font-medium">${s.wrong_count} sai</span>
                      </td>
                      <td class="p-4">
                        <span class="px-2.5 py-1 rounded-full font-bold text-[11px] ${
                          s.score_percentage >= 80 ? 'bg-green-100 text-green-900 border border-green-300' :
                          s.score_percentage >= 65 ? 'bg-blue-100 text-blue-900 border border-blue-300' : 'bg-red-100 text-red-900 border border-red-300'
                        }">
                          ${s.score_percentage}%
                        </span>
                      </td>
                      <td class="p-4 text-outline font-mono">${s.duration_seconds}s</td>
                      <td class="p-4 text-on-surface-variant">${new Date(s.created_at).toLocaleString('vi-VN')}</td>
                      <td class="p-4 text-center">
                        <button onclick="App.openSessionDetailsModal(${s.id})" class="px-3 py-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary hover:text-on-primary font-bold text-[11px] transition-colors flex items-center gap-1 mx-auto">
                          <span class="material-symbols-outlined text-sm">visibility</span> Xem lại bài thi
                        </button>
                      </td>
                    </tr>
                  `).join('') : `
                    <tr>
                      <td colspan="8" class="p-8 text-center text-outline text-xs">
                        Học sinh này chưa thực hiện bài kiểm tra nào trong hệ thống.
                      </td>
                    </tr>
                  `}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    }

    // -------------------------------------------------------------
    // CHẾ ĐỘ 2: BẢNG TỔNG QUAN CẢ LỚP & DANH SÁCH TẤT CẢ HỌC SINH
    // -------------------------------------------------------------
    const totalClassTests = studentMetrics.reduce((acc, m) => acc + m.totalTests, 0);
    const avgClassScore = studentMetrics.length > 0 && totalClassTests > 0
      ? Math.round(studentMetrics.reduce((acc, m) => acc + (m.avgScore * m.totalTests), 0) / totalClassTests)
      : null;
    const activeTestedStudents = studentMetrics.filter(m => m.totalTests > 0);
    const topStudent = activeTestedStudents.length > 0
      ? activeTestedStudents.reduce((prev, curr) => (curr.avgScore > prev.avgScore ? curr : prev), activeTestedStudents[0])
      : null;
    const targetAchievedCount = studentMetrics.filter(m => m.totalTests > 0 && m.avgScore >= 90).length;
    const targetPercentage = activeTestedStudents.length > 0 ? Math.round((targetAchievedCount / activeTestedStudents.length) * 100) : 0;

    return `
      <div class="flex-1 min-w-0 max-w-full flex flex-col gap-stack-lg max-w-container-max mx-auto w-full">
        <!-- Header -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div class="flex items-center gap-2 text-primary font-bold text-xs mb-1">
              <span class="material-symbols-outlined text-base">analytics</span>
              <span>BÁO CÁO TIẾN ĐỘ & NĂNG LỰC HỌC TẬP</span>
            </div>
            <h2 class="font-display-lg text-headline-lg md:text-display-lg text-on-surface">Báo Cáo Học Sinh - ${escapeHtml(activeClass.name)}</h2>
            <p class="font-body-md text-sm text-on-surface-variant">Theo dõi kết quả học tập và xem báo cáo chi tiết của từng học sinh.</p>
          </div>

          <div class="flex items-center gap-3 flex-wrap">
            ${!isStudent && managedClasses.length > 1 ? `
              <select 
                onchange="App.selectClass(this.value)"
                class="py-2.5 pl-3.5 pr-8 bg-surface-container-low border border-outline-variant/40 rounded-xl text-xs font-bold text-primary focus:outline-none"
              >
                ${managedClasses.map(c => `<option value="${c.id}" ${Number(c.id) === targetClassId ? 'selected' : ''}>Lớp: ${escapeHtml(c.name)}</option>`).join('')}
              </select>
            ` : ''}

            <button onclick="App.exportClassTestResults(${targetClassId})" class="bg-surface-container text-on-surface px-4 py-2.5 rounded-xl font-bold text-xs border border-outline-variant/40 flex items-center gap-1.5 hover:bg-surface-container-high">
              <span class="material-symbols-outlined text-sm">download</span> Xuất Báo Cáo Lớp
            </button>
          </div>
        </div>

        <!-- Bento Class KPI Stats -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter">
          <div class="bg-surface-container-lowest p-6 rounded-2xl ambient-shadow border border-outline-variant/30 hover-lift">
            <div class="flex justify-between items-start mb-3">
              <div class="w-12 h-12 rounded-xl bg-primary-container/15 flex items-center justify-center text-primary">
                <span class="material-symbols-outlined text-2xl">assignment_turned_in</span>
              </div>
              <span class="bg-surface-container-highest text-primary font-label-sm px-2.5 py-0.5 rounded-full text-xs font-bold">Toàn lớp</span>
            </div>
            <h3 class="font-label-md text-xs text-on-surface-variant uppercase tracking-wider">Tổng Lượt Bài Thi</h3>
            <p class="font-display-lg text-3xl font-bold text-on-surface mt-1">${totalClassTests} <span class="text-xs font-normal text-outline">bài</span></p>
          </div>

          <div class="bg-surface-container-lowest p-6 rounded-2xl ambient-shadow border border-outline-variant/30 hover-lift">
            <div class="flex justify-between items-start mb-3">
              <div class="w-12 h-12 rounded-xl bg-secondary-container/15 flex items-center justify-center text-secondary">
                <span class="material-symbols-outlined text-2xl">grade</span>
              </div>
              <span class="bg-surface-container-highest text-secondary font-label-sm px-2.5 py-0.5 rounded-full text-xs font-bold">Mục tiêu 9.0</span>
            </div>
            <h3 class="font-label-md text-xs text-on-surface-variant uppercase tracking-wider">Điểm Trung Bình Lớp</h3>
            <p class="font-display-lg text-3xl font-bold text-on-surface mt-1">${avgClassScore !== null ? avgClassScore + '%' : '<span class="text-base font-normal text-outline">Chưa có bài thi</span>'}</p>
          </div>

          <div class="bg-surface-container-lowest p-6 rounded-2xl ambient-shadow border border-outline-variant/30 hover-lift">
            <div class="flex justify-between items-start mb-3">
              <div class="w-12 h-12 rounded-xl bg-green-500/15 flex items-center justify-center text-green-700">
                <span class="material-symbols-outlined text-2xl">trophy</span>
              </div>
              <span class="bg-green-100 text-green-800 font-label-sm px-2.5 py-0.5 rounded-full text-xs font-bold">Dẫn đầu</span>
            </div>
            <h3 class="font-label-md text-xs text-on-surface-variant uppercase tracking-wider">Học Sinh Dẫn Đầu</h3>
            <p class="font-display-lg text-base font-bold text-on-surface mt-1 truncate">${topStudent ? escapeHtml(topStudent.student.full_name) : 'Chưa có'}</p>
          </div>

          <div class="bg-surface-container-lowest p-6 rounded-2xl ambient-shadow border border-outline-variant/30 hover-lift">
            <div class="flex justify-between items-start mb-3">
              <div class="w-12 h-12 rounded-xl bg-amber-500/15 flex items-center justify-center text-amber-800">
                <span class="material-symbols-outlined text-2xl">target</span>
              </div>
              <span class="bg-amber-100 text-amber-800 font-label-sm px-2.5 py-0.5 rounded-full text-xs font-bold">Kỳ vọng</span>
            </div>
            <h3 class="font-label-md text-xs text-on-surface-variant uppercase tracking-wider">Tỷ Lệ Đạt Điểm 9.0+</h3>
            <p class="font-display-lg text-3xl font-bold text-on-surface mt-1">${targetPercentage}%</p>
          </div>
        </div>

        <!-- Student Performance Leaderboard Table -->
        <div class="bg-surface-container-lowest rounded-2xl ambient-shadow border border-outline-variant/30 overflow-hidden">
          <div class="p-5 border-b border-outline-variant/30 flex items-center justify-between">
            <div>
              <h3 class="font-headline-md text-base font-bold text-on-surface">Bảng Đánh Giá Năng Lực Từng Học Sinh (${studentMetrics.length} học sinh)</h3>
              <p class="text-xs text-on-surface-variant">Bấm nút "Xem chi tiết" ở mỗi dòng để xem lịch sử làm bài và kết quả từng phiên thi của học sinh đó.</p>
            </div>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs border-collapse">
              <thead class="bg-surface-container-low text-outline uppercase font-bold border-b border-outline-variant/30">
                <tr>
                  <th class="p-4 w-12 text-center">STT</th>
                  <th class="p-4">Họ và Tên Học Sinh</th>
                  <th class="p-4">Tên Đăng Nhập</th>
                  <th class="p-4 text-center">Số Bài Thi</th>
                  <th class="p-4 text-center">Điểm TB</th>
                  <th class="p-4 text-center">Điểm Cao Nhất</th>
                  <th class="p-4 text-center">Chuỗi Học</th>
                  <th class="p-4 text-center">Đánh Giá Năng Lực</th>
                  <th class="p-4 text-center">Báo Cáo</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-outline-variant/20">
                ${studentMetrics.length > 0 ? studentMetrics.map((m, idx) => `
                  <tr class="hover:bg-surface-container-low/50 transition-colors">
                    <td class="p-4 text-center font-bold text-outline">${idx + 1}</td>
                    <td class="p-4 font-bold text-on-surface flex items-center gap-2.5">
                      <div class="w-7 h-7 rounded-full bg-green-100 text-green-900 flex items-center justify-center text-xs font-bold shrink-0">
                        ${escapeHtml((m.student.full_name || 'U').charAt(0))}
                      </div>
                      <span>${escapeHtml(m.student.full_name)}</span>
                    </td>
                    <td class="p-4 font-mono font-bold text-primary">@${escapeHtml(m.student.username)}</td>
                    <td class="p-4 text-center font-semibold">${m.totalTests} bài</td>
                    <td class="p-4 text-center font-bold text-primary text-sm">${m.totalTests > 0 ? m.avgScore + '%' : '--'}</td>
                    <td class="p-4 text-center font-bold text-green-700">${m.totalTests > 0 ? m.maxScore + '%' : '--'}</td>
                    <td class="p-4 text-center font-bold text-amber-600">🔥 ${this.getStudentRealtimeStreak(m.student)} ngày</td>
                    <td class="p-4 text-center">
                      <span class="px-2.5 py-1 rounded-full font-bold text-[11px] border ${m.evalClass}">
                        ${escapeHtml(m.evalLabel)}
                      </span>
                    </td>
                    <td class="p-4 text-center">
                      <button onclick="App.selectReportStudent('${escapeJsString(m.student.id)}')" class="bg-primary text-on-primary hover:bg-primary-container px-3 py-1.5 rounded-lg font-bold text-[11px] btn-press flex items-center gap-1 mx-auto transition-colors shadow-sm">
                        <span class="material-symbols-outlined text-sm">visibility</span> Xem Chi Tiết
                      </button>
                    </td>
                  </tr>
                `).join('') : `
                  <tr>
                    <td colspan="9" class="p-8 text-center text-outline text-xs">
                      Chưa có học sinh nào được phân công vào lớp này.
                    </td>
                  </tr>
                `}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  },

  // 10. AI Tutor Chat View (with Pedagogic Prompt & Rich Formatting)
  renderTutorView() {
    const isAiOffline = state.isOfflineMode && !CONFIG.GEMINI.API_KEY;
    return `
      <div class="flex-1 flex flex-col max-w-3xl mx-auto w-full h-[650px] bg-surface-container-lowest rounded-2xl ambient-shadow border border-outline-variant/30 overflow-hidden">
        <!-- Top Chat Header with Back Button -->
        <div class="p-4 bg-primary text-on-primary flex items-center justify-between gap-2 shadow-sm">
          <div class="flex items-center gap-3 min-w-0">
            <button onclick="App.safeGoBack('dashboard')" class="w-8 h-8 rounded-xl bg-white/20 hover:bg-white/30 flex items-center justify-center text-white transition-colors shrink-0" title="Về Menu">
              <span class="material-symbols-outlined text-lg">arrow_back</span>
            </button>
            <div class="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center font-bold shrink-0">
              <span class="material-symbols-outlined">psychology</span>
            </div>
            <div class="min-w-0">
              <h3 class="font-headline-md text-sm font-bold truncate">Trợ Lý AI - Quang Sơn (Host)</h3>
              <p class="text-[11px] text-white/80 truncate">Hỗ trợ học tập Tiếng Anh (Gemini API)</p>
            </div>
          </div>
          <span class="px-2.5 py-0.5 ${isAiOffline ? 'bg-amber-500' : 'bg-green-500'} text-white rounded-full text-[10px] font-bold whitespace-nowrap shrink-0">${isAiOffline ? 'Offline / Chưa có API Key' : 'Sẵn sàng'}</span>
        </div>

        <!-- Chat Messages Container -->
        <div id="tutor-chat-messages" class="flex-1 p-5 overflow-y-auto space-y-3 bg-[#F8FAFC]">
          ${state.chatMessages.map(m => `
            <div class="flex gap-2.5 ${m.sender === 'user' ? 'justify-end' : 'justify-start'}">
              ${m.sender === 'bot' ? `<div class="w-7 h-7 rounded-full bg-primary text-on-primary flex items-center justify-center text-xs font-bold shrink-0">QS</div>` : ''}
              <div class="max-w-md p-4 rounded-2xl text-xs leading-relaxed break-words ${
                m.sender === 'user' 
                  ? 'bg-primary text-on-primary rounded-tr-none' 
                  : 'bg-surface-container-lowest text-on-surface rounded-tl-none border border-outline-variant/30 shadow-sm'
              }">
                ${formatMarkdown(m.text)}
              </div>
            </div>
          `).join('')}

          <!-- Typing Indicator -->
          ${state.isTutorTyping ? `
            <div class="flex gap-2.5 justify-start">
              <div class="w-7 h-7 rounded-full bg-primary text-on-primary flex items-center justify-center text-xs font-bold shrink-0">QS</div>
              <div class="p-3.5 rounded-2xl bg-surface-container-lowest text-xs text-outline border border-outline-variant/30 rounded-tl-none flex items-center gap-2 shadow-sm">
                <span class="material-symbols-outlined animate-spin text-sm text-primary">sync</span>
                <span>AI đang soạn câu trả lời chi tiết...</span>
              </div>
            </div>
          ` : ''}
        </div>

        <!-- Input Form -->
        <form onsubmit="App.sendTutorMessage(event)" class="p-3 bg-surface-container-lowest border-t border-outline-variant/30 flex items-center gap-2">
          <input 
            type="text" 
            id="tutor-chat-input"
            aria-label="Nhập câu hỏi cho gia sư AI"
            ${state.isTutorTyping ? 'disabled' : ''}
            placeholder="Đặt câu hỏi về từ vựng, ngữ pháp hoặc các bài tập tiếng Anh..." 
            class="flex-1 min-w-0 px-4 py-2.5 bg-surface-container-low border border-outline-variant/40 rounded-xl text-xs focus:outline-none focus:border-primary disabled:opacity-50"
          />
          <button 
            type="submit" 
            ${state.isTutorTyping ? 'disabled' : ''}
            class="bg-primary text-on-primary px-5 py-2.5 rounded-xl font-bold text-xs btn-press disabled:opacity-50 flex items-center gap-1 shrink-0"
          >
            <span class="material-symbols-outlined text-sm">send</span> Gửi
          </button>
        </form>
      </div>
    `;
  },

  // =========================================================================
  // 10.5. SEEE MASTER STUDY (HUST20261-SƠN Technical Terminology Hub)
  // =========================================================================

  shuffleArray(arr) {
    const list = [...arr];
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  },

  getHUSTLessonsAndTerms() {
    const targetClassId = Number(state.selectedClassId) || 11;
    const targetClass = state.classes.find(c => Number(c.id) === targetClassId) || { id: 11, name: "HUST20261-SƠN" };

    // Find all lessons for this class or its children if this is hub 11
    const childClassIds = state.classes.filter(c => Number(c.parent_id) === targetClassId).map(c => Number(c.id));
    const targetClassIds = [targetClassId, ...childClassIds];

    const lessons = state.lessons.filter(l => targetClassIds.includes(Number(l.class_id)));
    const vocabs = state.vocabulary.filter(v => targetClassIds.includes(Number(v.class_id)));

    let units = [];
    if (lessons.length > 0) {
      units = lessons.map((l, idx) => {
        const terms = vocabs.filter(v => Number(v.lesson_id) === Number(l.id)).map(v => ({
          id: v.id,
          term: v.word,
          phonetics: v.ipa || v.phonetics || "",
          en: v.example || v.definition || v.en || "",
          vi: v.meaning || "",
          unitTitle: l.title,
          unitIdx: idx
        }));
        return {
          id: l.id,
          unitIdx: idx,
          title: l.title,
          terms
        };
      });
    } else if (vocabs.length > 0) {
      units = [{
        id: 0,
        unitIdx: 0,
        title: "Chuyên Đề Chung",
        terms: vocabs.map(v => ({
          id: v.id,
          term: v.word,
          phonetics: v.ipa || v.phonetics || "",
          en: v.example || v.definition || v.en || "",
          vi: v.meaning || "",
          unitTitle: "Chuyên Đề Chung",
          unitIdx: 0
        }))
      }];
    }

    const allTerms = units.flatMap(u => u.terms);
    return { units, allTerms, targetClass };
  },

  openSEEEStudy(classId = 11) {
    state.selectedClassId = Number(classId) || 11;
    state.currentTab = 'seee_study';
    state.seee.mode = 'MENU';
    this.render();
  },

  openSEEECustomSetup() {
    state.seee.mode = 'CUSTOM_SETUP';
    this.render();
  },

  switchSEEEUnit(unitIdx) {
    const { units } = this.getHUSTLessonsAndTerms();
    const unit = units[unitIdx] || units[0];
    state.seee.currentUnitIdx = unitIdx;
    state.seee.deck = [...unit.terms];
    state.seee.currentIndex = 0;
    state.seee.isFlipped = false;
    state.seee.isShuffle = false;
    state.seee.mode = 'FLASHCARD';
    this.render();
  },

  startSEEETypingQuiz(unitIdx) {
    const { units } = this.getHUSTLessonsAndTerms();
    const unit = units[unitIdx] || units[0];
    state.seee.currentUnitIdx = unitIdx;
    state.seee.deck = this.shuffleArray([...unit.terms]);
    state.seee.currentIndex = 0;
    state.seee.score = 0;
    state.seee.answers = [];
    state.seee.wrongTerms = [];
    state.seee.isAnswerChecked = false;
    state.seee.mode = 'QUIZ_UNIT';
    state.seee.quizTitle = `Kiểm Tra Thuật Ngữ • ${unit.title}`;
    this.render();
    setTimeout(() => {
      const input = document.getElementById('seee-quiz-input');
      input?.focus?.();
    }, 100);
  },

  startSEEECustomQuiz() {
    const { units } = this.getHUSTLessonsAndTerms();
    const selectedIndices = state.seee.customSelectedUnits || [];
    if (selectedIndices.length === 0) {
      this.showToast('Vui lòng chọn ít nhất một Unit để bắt đầu kiểm tra!', 'error');
      return;
    }
    const collectedTerms = [];
    selectedIndices.forEach(idx => {
      if (units[idx]) collectedTerms.push(...units[idx].terms);
    });
    if (collectedTerms.length === 0) {
      this.showToast('Không tìm thấy thuật ngữ nào trong các Unit đã chọn!', 'error');
      return;
    }
    state.seee.deck = this.shuffleArray([...collectedTerms]);
    state.seee.currentIndex = 0;
    state.seee.score = 0;
    state.seee.answers = [];
    state.seee.wrongTerms = [];
    state.seee.isAnswerChecked = false;
    state.seee.mode = 'QUIZ_CUSTOM';
    state.seee.quizTitle = `Kiểm Tra Tự Chọn (${selectedIndices.length} Units • ${collectedTerms.length} Terms)`;
    this.render();
    setTimeout(() => {
      const input = document.getElementById('seee-quiz-input');
      input?.focus?.();
    }, 100);
  },

  startSEEEFullQuiz() {
    const { allTerms, units } = this.getHUSTLessonsAndTerms();
    if (allTerms.length === 0) {
      this.showToast('Lớp chưa có thuật ngữ nào để làm bài kiểm tra!', 'info');
      return;
    }
    state.seee.deck = this.shuffleArray([...allTerms]);
    state.seee.currentIndex = 0;
    state.seee.score = 0;
    state.seee.answers = [];
    state.seee.wrongTerms = [];
    state.seee.isAnswerChecked = false;
    state.seee.mode = 'QUIZ_ALL';
    state.seee.quizTitle = `Kiểm Tra Toàn Bộ (${units.length} Units • ${allTerms.length} Thuật Ngữ)`;
    this.render();
    setTimeout(() => {
      const input = document.getElementById('seee-quiz-input');
      input?.focus?.();
    }, 100);
  },

  redoSEEEWrongTerms() {
    if (!state.seee.wrongTerms || state.seee.wrongTerms.length === 0) {
      this.showToast('Không có thuật ngữ nào bị sai để làm lại!', 'info');
      return;
    }
    state.seee.deck = this.shuffleArray([...state.seee.wrongTerms]);
    state.seee.currentIndex = 0;
    state.seee.score = 0;
    state.seee.answers = [];
    state.seee.wrongTerms = [];
    state.seee.isAnswerChecked = false;
    state.seee.mode = 'QUIZ_REDO';
    state.seee.quizTitle = `Làm Lại Các Thuật Ngữ Bị Sai (${state.seee.deck.length} Câu)`;
    this.render();
    setTimeout(() => {
      const input = document.getElementById('seee-quiz-input');
      input?.focus?.();
    }, 100);
  },

  toggleSEEEUnitCheckbox(unitIdx) {
    const current = state.seee.customSelectedUnits || [];
    if (current.includes(unitIdx)) {
      state.seee.customSelectedUnits = current.filter(i => i !== unitIdx);
    } else {
      state.seee.customSelectedUnits = [...current, unitIdx].sort((a, b) => a - b);
    }
    this.render();
  },

  toggleSEEEAllUnits(selectAll) {
    const { units } = this.getHUSTLessonsAndTerms();
    if (selectAll) {
      state.seee.customSelectedUnits = units.map((_, idx) => idx);
    } else {
      state.seee.customSelectedUnits = [];
    }
    this.render();
  },

  // Flashcard Controls
  seeefcFlip() {
    state.seee.isFlipped = !state.seee.isFlipped;
    const card = document.getElementById('seee-card-inner');
    if (card) {
      if (state.seee.isFlipped) {
        card.classList.add('rotate-y-180');
      } else {
        card.classList.remove('rotate-y-180');
      }
    } else {
      this.render();
    }
  },

  seeefcNext() {
    if (state.seee.currentIndex < state.seee.deck.length - 1) {
      state.seee.currentIndex++;
      state.seee.isFlipped = false;
      this.render();
    } else {
      this.showToast('🎉 Đã xem hết tất cả các thẻ trong Unit!', 'success');
    }
  },

  seeefcPrev() {
    if (state.seee.currentIndex > 0) {
      state.seee.currentIndex--;
      state.seee.isFlipped = false;
      this.render();
    }
  },

  seeefcToggleShuffle() {
    state.seee.isShuffle = !state.seee.isShuffle;
    const { units } = this.getHUSTLessonsAndTerms();
    const currentUnit = units[state.seee.currentUnitIdx] || units[0];
    if (state.seee.isShuffle) {
      state.seee.deck = this.shuffleArray([...currentUnit.terms]);
      this.showToast('🔀 Đã xáo trộn thứ tự thẻ!', 'info');
    } else {
      state.seee.deck = [...currentUnit.terms];
      this.showToast('Đã khôi phục thứ tự chuẩn!', 'info');
    }
    state.seee.currentIndex = 0;
    state.seee.isFlipped = false;
    this.render();
  },

  seeefcRestart() {
    state.seee.currentIndex = 0;
    state.seee.isFlipped = false;
    this.render();
  },

  // Typing Quiz Checking & Navigation
  seeeqzCheck() {
    if (state.seee.isAnswerChecked) {
      this.seeeqzNext();
      return;
    }
    const currentItem = state.seee.deck[state.seee.currentIndex];
    if (!currentItem) return;

    const input = document.getElementById('seee-quiz-input');
    const userVal = (input?.value || '').trim();

    if (!userVal) {
      this.showToast('Vui lòng nhập thuật ngữ trước khi kiểm tra!', 'info');
      input?.focus();
      return;
    }

    const normalize = (s) => (s || "").toLowerCase().replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
    const cleanUser = normalize(userVal);
    const cleanTerm = normalize(currentItem.term);

    const acceptable = [cleanTerm];
    const parenMatch = currentItem.term.match(/^([^(]+)\(([^)]+)\)$/);
    if (parenMatch) {
      acceptable.push(normalize(parenMatch[1]));
      acceptable.push(normalize(parenMatch[2]));
    }
    if (currentItem.term.includes('/')) {
      currentItem.term.split('/').forEach(part => acceptable.push(normalize(part)));
    }

    const isCorrect = acceptable.includes(cleanUser);

    state.seee.isAnswerChecked = true;
    if (isCorrect) {
      state.seee.score++;
      audioService.speak(currentItem.term);
    } else {
      state.seee.wrongTerms.push(currentItem);
    }

    state.seee.answers.push({
      item: currentItem,
      userAnswer: userVal,
      isCorrect
    });

    this.render();

    setTimeout(() => {
      const nextBtn = document.getElementById('seee-btn-next');
      if (nextBtn) nextBtn.focus();
    }, 50);
  },

  seeeqzNext() {
    if (!state.seee.isAnswerChecked) {
      this.seeeqzCheck();
      return;
    }
    if (state.seee.currentIndex < state.seee.deck.length - 1) {
      state.seee.currentIndex++;
      state.seee.isAnswerChecked = false;
      this.render();
      setTimeout(() => {
        const input = document.getElementById('seee-quiz-input');
        input?.focus?.();
      }, 80);
    } else {
      state.seee.mode = 'END';
      this.render();
    }
  },

  // Main SEEE Study View Renderer
  renderSEEEStudyView() {
    const { units, allTerms, targetClass } = this.getHUSTLessonsAndTerms();
    const mode = state.seee?.mode || 'MENU';
    const deck = state.seee?.deck || [];
    const currentIndex = state.seee?.currentIndex || 0;
    const currentItem = deck[currentIndex];

    // TOP BREADCRUMB / HEADER BAR (Persistent across SEEE modes)
    const headerHtml = `
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-outline-variant/30">
        <div class="flex items-center gap-3">
          <button onclick="App.openClassDetail(App.state.selectedClassId || 11)" class="p-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-primary font-bold text-xs transition-colors shrink-0" title="Về chi tiết lớp">
            <span class="material-symbols-outlined text-lg">arrow_back</span>
          </button>
          <div>
            <div class="flex items-center gap-2">
              <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary-container text-primary font-bold text-xs">
                <span class="material-symbols-outlined text-xs">school</span> THUẬT NGỮ CHUYÊN NGÀNH
              </span>
              <span class="text-xs text-outline font-mono">${escapeHtml(targetClass.name)}</span>
            </div>
            <h2 class="font-display-lg text-lg sm:text-2xl font-black text-on-surface mt-0.5">
              ${escapeHtml(targetClass.name)} • Thuật Ngữ & Định Nghĩa
            </h2>
          </div>
        </div>

        <div class="flex items-center gap-2">
          ${mode !== 'MENU' ? `
            <button onclick="App.state.seee.mode = 'MENU'; App.render();" class="px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-bold text-xs flex items-center gap-1.5 transition-colors">
              <span class="material-symbols-outlined text-sm">dashboard</span> Danh Sách Unit
            </button>
          ` : ''}
          <div class="px-3 py-1.5 rounded-xl bg-surface-container-lowest border border-outline-variant/30 text-xs text-outline font-bold">
            ⚡ ${units.length} Units • ${allTerms.length} Terms
          </div>
        </div>
      </div>
    `;

    const isStudent = state.currentUser?.role === 'student';

    // MODE 1: MENU
    if (mode === 'MENU') {
      if (allTerms.length === 0) {
        return `
          <div class="flex-1 flex flex-col gap-stack-lg max-w-container-max mx-auto w-full">
            ${headerHtml}

            <!-- Empty State when no terms exist yet -->
            <div class="bg-surface-container-lowest p-8 sm:p-14 rounded-3xl ambient-shadow border border-outline-variant/30 text-center flex flex-col items-center justify-center gap-4 my-auto">
              <div class="w-16 h-16 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center text-3xl font-black shadow-inner">
                <span class="material-symbols-outlined text-4xl">menu_book</span>
              </div>
              <div class="max-w-md">
                <h3 class="font-headline-md text-lg sm:text-xl font-bold text-on-surface mb-2">
                  Lớp chưa có Thuật ngữ & Định nghĩa nào
                </h3>
                <p class="text-xs sm:text-sm text-outline mb-6 leading-relaxed">
                  Lớp học này hiện chưa có thuật ngữ nào. Bạn có thể tự tạo các Bài học / Unit và tự nhập Thuật ngữ kèm Definition tiếng Anh để bắt đầu học flashcard 3D và làm bài tập gõ tay.
                </p>
                <div class="flex flex-wrap items-center justify-center gap-3">
                  <button onclick="App.openCreateLessonModal(${targetClass.id})" class="px-5 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-bold text-xs flex items-center gap-2 transition-colors">
                    <span class="material-symbols-outlined text-base text-primary">add</span> + Thêm Bài Học / Unit
                  </button>
                  <button onclick="App.openCreateVocabularyModal(null, ${targetClass.id})" class="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-black font-black text-xs flex items-center gap-2 shadow-md btn-press">
                    <span class="material-symbols-outlined text-base">add_circle</span> + Thêm Thuật Ngữ Mới
                  </button>
                </div>
              </div>
            </div>
          </div>
        `;
      }

      return `
        <div class="flex-1 flex flex-col gap-stack-lg max-w-container-max mx-auto w-full">
          ${headerHtml}

          <!-- Quick Action Launchers (Hero Cards) -->
          <div class="grid grid-cols-1 md:grid-cols-3 gap-gutter">
            
            <!-- Full Quiz Launcher -->
            <div class="p-6 rounded-3xl bg-gradient-to-br from-amber-500/20 via-orange-500/10 to-transparent border border-amber-500/40 ambient-shadow flex flex-col justify-between hover-lift">
              <div>
                <div class="w-12 h-12 rounded-2xl bg-amber-500 text-black flex items-center justify-center font-black text-xl mb-4 shadow-md">
                  <span class="material-symbols-outlined text-2xl">bolt</span>
                </div>
                <h3 class="font-headline-md text-base font-black text-on-surface mb-1">
                  Kiểm Tra Toàn Bộ (${allTerms.length} Thuật Ngữ)
                </h3>
                <p class="text-xs text-on-surface-variant mb-4">
                  Đề bài cho Definition tiếng Anh ngẫu nhiên, gõ tay thuật ngữ bằng bàn phím. Thử thách kiểm tra toàn diện!
                </p>
              </div>
              <button onclick="App.startSEEEFullQuiz()" class="w-full bg-amber-500 hover:bg-amber-600 text-black font-black text-xs py-3 rounded-xl btn-press flex items-center justify-center gap-2 shadow-md">
                <span class="material-symbols-outlined text-base">play_arrow</span> Bắt Đầu Full Quiz (${allTerms.length} Terms)
              </button>
            </div>

            <!-- Custom Quiz Launcher -->
            <div class="p-6 rounded-3xl bg-gradient-to-br from-blue-500/20 via-indigo-500/10 to-transparent border border-blue-500/40 ambient-shadow flex flex-col justify-between hover-lift">
              <div>
                <div class="w-12 h-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center font-black text-xl mb-4 shadow-md">
                  <span class="material-symbols-outlined text-2xl">checklist</span>
                </div>
                <h3 class="font-headline-md text-base font-black text-on-surface mb-1">
                  Tự Chọn Các Unit Kiểm Tra
                </h3>
                <p class="text-xs text-on-surface-variant mb-4">
                  Tự do chọn 1 hoặc nhiều Unit để kiểm tra theo trọng tâm bạn muốn.
                </p>
              </div>
              <button onclick="App.openSEEECustomSetup()" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs py-3 rounded-xl btn-press flex items-center justify-center gap-2 shadow-md">
                <span class="material-symbols-outlined text-base">tune</span> Cấu Hình & Bắt Đầu
              </button>
            </div>

            <!-- Redo Wrong Terms Launcher -->
            <div class="p-6 rounded-3xl bg-gradient-to-br from-rose-500/20 via-red-500/10 to-transparent border border-rose-500/40 ambient-shadow flex flex-col justify-between hover-lift">
              <div>
                <div class="w-12 h-12 rounded-2xl bg-rose-600 text-white flex items-center justify-center font-black text-xl mb-4 shadow-md">
                  <span class="material-symbols-outlined text-2xl">refresh</span>
                </div>
                <div class="flex items-center justify-between mb-1">
                  <h3 class="font-headline-md text-base font-black text-on-surface">
                    Làm Lại Thuật Ngữ Bị Sai
                  </h3>
                  <span class="px-2 py-0.5 rounded-full ${state.seee.wrongTerms?.length > 0 ? 'bg-rose-500 text-white' : 'bg-outline-variant/30 text-outline'} text-[10px] font-bold font-mono">
                    ${state.seee.wrongTerms?.length || 0} từ sai
                  </span>
                </div>
                <p class="text-xs text-on-surface-variant mb-4">
                  Ôn luyện lại dứt điểm những câu bạn đã trả lời sai trong phiên học hiện tại để ghi nhớ 100%.
                </p>
              </div>
              <button onclick="App.redoSEEEWrongTerms()" ${!state.seee.wrongTerms || state.seee.wrongTerms.length === 0 ? 'disabled' : ''} class="w-full ${state.seee.wrongTerms?.length > 0 ? 'bg-rose-600 hover:bg-rose-700 text-white' : 'bg-surface-container text-outline cursor-not-allowed'} font-bold text-xs py-3 rounded-xl btn-press flex items-center justify-center gap-2 shadow-md">
                <span class="material-symbols-outlined text-base">repeat</span> Luyện Lại Từ Sai Ngay
              </button>
            </div>

          </div>

          <!-- Units Master Grid -->
          <div class="space-y-4">
            <div class="flex items-center justify-between">
              <div>
                <h3 class="font-headline-md text-base sm:text-lg font-bold text-on-surface">
                  Danh Sách Các Chuyên Đề & Bài Học (${units.length} Units)
                </h3>
                <p class="text-xs text-outline">Chọn Flashcards để học định nghĩa hoặc chọn Kiểm Tra Gõ Tay để làm bài tập.</p>
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-gutter">
              ${units.map((u, idx) => `
                <div class="bg-surface-container-lowest p-5 rounded-3xl ambient-shadow border border-outline-variant/30 flex flex-col justify-between hover-lift">
                  <div>
                    <div class="flex items-center justify-between mb-2">
                      <span class="px-3 py-1 rounded-full bg-amber-500/15 text-amber-500 font-mono font-bold text-xs">
                        CHUYÊN ĐỀ ${idx + 1}
                      </span>
                      <span class="text-xs font-bold text-outline">
                        ${u.terms.length} thuật ngữ
                      </span>
                    </div>
                    <h4 class="font-headline-md text-base font-bold text-on-surface mb-2">
                      ${u.title}
                    </h4>
                    <div class="flex flex-wrap gap-1.5 mb-4">
                      ${u.terms.slice(0, 4).map(t => `
                        <span class="px-2 py-0.5 rounded-lg bg-surface-container text-[11px] text-on-surface-variant font-medium">
                          ${t.term}
                        </span>
                      `).join('')}
                      ${u.terms.length > 4 ? `
                        <span class="px-2 py-0.5 rounded-lg bg-surface-container text-[11px] text-outline font-bold">
                          +${u.terms.length - 4} từ nữa
                        </span>
                      ` : ''}
                    </div>
                  </div>

                  <div class="grid grid-cols-2 gap-2 pt-3 border-t border-outline-variant/30">
                    <button onclick="App.switchSEEEUnit(${idx})" class="bg-surface-container hover:bg-surface-container-high text-on-surface font-bold text-xs py-2.5 rounded-xl flex items-center justify-center gap-1.5 transition-colors">
                      <span class="material-symbols-outlined text-base text-primary">style</span> Flashcards 3D
                    </button>
                    <button onclick="App.startSEEETypingQuiz(${idx})" class="bg-amber-500 hover:bg-amber-600 text-black font-black text-xs py-2.5 rounded-xl btn-press flex items-center justify-center gap-1.5 shadow-sm">
                      <span class="material-symbols-outlined text-base">edit</span> Gõ Thuật Ngữ
                    </button>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      `;
    }

    // MODE 2: CUSTOM SETUP (CHECKBOXES)
    if (mode === 'CUSTOM_SETUP') {
      const selected = state.seee.customSelectedUnits || [];
      let totalSelectedTerms = 0;
      selected.forEach(idx => {
        if (units[idx]) totalSelectedTerms += units[idx].terms.length;
      });

      return `
        <div class="flex-1 flex flex-col gap-stack-lg max-w-container-max mx-auto w-full">
          ${headerHtml}

          <div class="bg-surface-container-lowest p-6 rounded-3xl ambient-shadow border border-outline-variant/30 space-y-4">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 class="font-headline-md text-base sm:text-lg font-bold text-on-surface">
                  🎯 Chọn Các Unit Muốn Kiểm Tra Cùng Lúc
                </h3>
                <p class="text-xs text-outline">Tick chọn những Unit bạn muốn ôn luyện. Hệ thống sẽ xáo trộn các câu hỏi từ các Unit đã chọn.</p>
              </div>
              <div class="flex items-center gap-2">
                <button onclick="App.toggleSEEEAllUnits(true)" class="px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-bold text-primary transition-colors">
                  Chọn tất cả
                </button>
                <button onclick="App.toggleSEEEAllUnits(false)" class="px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-bold text-outline transition-colors">
                  Bỏ chọn tất cả
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              ${units.map((u, idx) => {
                const isChecked = selected.includes(idx);
                return `
                  <div onclick="App.toggleSEEEUnitCheckbox(${idx})" class="p-4 rounded-2xl border-2 transition-all cursor-pointer flex items-center gap-3 ${isChecked ? 'border-amber-500 bg-amber-500/10' : 'border-outline-variant/30 bg-surface-container-low hover:border-outline-variant'}">
                    <input type="checkbox" ${isChecked ? 'checked' : ''} class="w-5 h-5 accent-amber-500 rounded cursor-pointer pointer-events-none" />
                    <div class="flex-1 min-w-0">
                      <p class="text-xs font-black text-on-surface truncate">${u.title}</p>
                      <p class="text-[11px] text-outline font-medium">${u.terms.length} thuật ngữ</p>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>

            <div class="pt-4 border-t border-outline-variant/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div class="text-xs text-on-surface-variant font-bold">
                Đã chọn: <span class="text-amber-500 font-black">${selected.length} / ${units.length} Units</span> (${totalSelectedTerms} thuật ngữ)
              </div>
              <button onclick="App.startSEEECustomQuiz()" ${selected.length === 0 ? 'disabled' : ''} class="bg-amber-500 hover:bg-amber-600 disabled:opacity-40 disabled:cursor-not-allowed text-black font-black text-xs sm:text-sm px-6 py-3 rounded-xl btn-press flex items-center justify-center gap-2 shadow-lg">
                <span class="material-symbols-outlined text-lg">play_arrow</span> Bắt Đầu Kiểm Tra Gõ Tay Ngay
              </button>
            </div>
          </div>
        </div>
      `;
    }

    // MODE 3: FLASHCARD
    if (mode === 'FLASHCARD') {
      const currentUnit = units[state.seee.currentUnitIdx] || units[0];
      return `
        <div class="flex-1 flex flex-col gap-stack-lg max-w-container-max mx-auto w-full">
          ${headerHtml}

          <!-- Flashcard Action Bar -->
          <div class="bg-surface-container-lowest p-4 rounded-2xl ambient-shadow border border-outline-variant/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="flex items-center gap-3">
              <button onclick="App.state.seee.mode = 'MENU'; App.render();" class="px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-bold text-on-surface flex items-center gap-1">
                <span class="material-symbols-outlined text-sm">arrow_back</span> Menu
              </button>
              <div>
                <h3 class="font-headline-md text-sm font-bold text-on-surface">${currentUnit.title}</h3>
                <p class="text-[11px] text-outline">Thẻ ${currentIndex + 1} / ${deck.length}</p>
              </div>
            </div>

            <div class="flex items-center gap-2 flex-wrap">
              <button onclick="App.seeefcToggleShuffle()" class="px-3 py-1.5 rounded-xl ${state.seee.isShuffle ? 'bg-amber-500 text-black font-black' : 'bg-surface-container text-on-surface-variant font-bold'} text-xs flex items-center gap-1 transition-colors">
                <span class="material-symbols-outlined text-sm">shuffle</span> Xáo trộn
              </button>
              <button onclick="App.seeefcRestart()" class="px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface-variant font-bold text-xs flex items-center gap-1 transition-colors">
                <span class="material-symbols-outlined text-sm">restart_alt</span> Bắt đầu lại
              </button>
              <button onclick="App.startSEEETypingQuiz(${state.seee.currentUnitIdx})" class="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-black font-black text-xs flex items-center gap-1 shadow-sm">
                <span class="material-symbols-outlined text-sm">edit</span> Gõ tay Unit này
              </button>
            </div>
          </div>

          <!-- 3D Flashcard Canvas -->
          <div class="seee-card-scene w-full max-w-2xl h-80 sm:h-96 mx-auto cursor-pointer select-none" onclick="App.seeefcFlip()">
            <div id="seee-card-inner" class="seee-card-inner ${state.seee.isFlipped ? 'rotate-y-180' : ''}">
              
              <!-- Front Face: English Definition -->
              <div class="seee-face seee-face-front p-8 flex flex-col justify-between bg-surface-container-lowest border-2 border-amber-500/30 rounded-3xl ambient-shadow">
                <div class="flex items-center justify-between">
                  <span class="px-3 py-1 rounded-full bg-amber-500/20 text-amber-500 font-black text-xs uppercase tracking-wider">
                    Definition (Định nghĩa)
                  </span>
                  <span class="text-xs text-outline font-mono">#${currentIndex + 1} / ${deck.length}</span>
                </div>
                
                <div class="my-auto text-center px-4">
                  <p class="font-display-md text-lg sm:text-2xl font-bold text-on-surface leading-relaxed">
                    "${currentItem.en || currentItem.definition || currentItem.example}"
                  </p>
                </div>

                <div class="text-center text-xs text-outline font-medium flex items-center justify-center gap-1.5">
                  <span class="material-symbols-outlined text-sm">touch_app</span> Click thẻ hoặc nhấn [SPACE] để xem Thuật ngữ
                </div>
              </div>

              <!-- Back Face: Term, Phonetics, Meaning -->
              <div class="seee-face seee-face-back p-8 flex flex-col justify-between bg-surface-container-lowest border-2 border-emerald-500/40 rounded-3xl ambient-shadow">
                <div class="flex items-center justify-between">
                  <span class="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-500 font-black text-xs uppercase tracking-wider">
                    Technical Term (Thuật ngữ)
                  </span>
                  <button onclick="event.stopPropagation(); App.audioService.speak('${escapeJsString(currentItem.term)}')" class="p-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-primary transition-colors" title="Phát âm tiếng Anh">
                    <span class="material-symbols-outlined text-base">volume_up</span>
                  </button>
                </div>

                <div class="my-auto text-center px-4 space-y-3">
                  <h3 class="font-display-lg text-2xl sm:text-3xl font-black text-amber-500 tracking-wide">
                    ${escapeHtml(currentItem.term)}
                  </h3>
                  ${currentItem.phonetics ? `
                    <div class="font-mono text-sm text-outline tracking-wider">[ ${escapeHtml(currentItem.phonetics)} ]</div>
                  ` : ''}
                  <p class="text-sm sm:text-base font-bold text-on-surface max-w-lg mx-auto">
                    ${escapeHtml(currentItem.vi || currentItem.meaning)}
                  </p>
                </div>

                <div class="text-center text-xs text-outline font-medium flex items-center justify-center gap-1.5">
                  <span class="material-symbols-outlined text-sm">touch_app</span> Click thẻ hoặc nhấn [SPACE] để quay lại định nghĩa
                </div>
              </div>

            </div>
          </div>

          <!-- Bottom Nav Controls -->
          <div class="flex items-center justify-center gap-3 max-w-md mx-auto w-full">
            <button onclick="App.seeefcPrev()" ${currentIndex === 0 ? 'disabled' : ''} class="flex-1 py-3 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 hover:bg-surface-container disabled:opacity-40 font-bold text-xs text-on-surface flex items-center justify-center gap-1.5 shadow-sm">
              <span class="material-symbols-outlined text-base">arrow_back</span> [←] Trước
            </button>
            <button onclick="App.seeefcFlip()" class="px-6 py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-black font-black text-xs flex items-center justify-center gap-1.5 shadow-md">
              <span class="material-symbols-outlined text-base">sync</span> [Space] Lật
            </button>
            <button onclick="App.seeefcNext()" ${currentIndex === deck.length - 1 ? 'disabled' : ''} class="flex-1 py-3 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 hover:bg-surface-container disabled:opacity-40 font-bold text-xs text-on-surface flex items-center justify-center gap-1.5 shadow-sm">
              Tiếp [→] <span class="material-symbols-outlined text-base">arrow_forward</span>
            </button>
          </div>
        </div>
      `;
    }

    // MODE 4: TYPING QUIZ (QUIZ_UNIT, QUIZ_CUSTOM, QUIZ_ALL, QUIZ_REDO)
    if (['QUIZ_UNIT', 'QUIZ_CUSTOM', 'QUIZ_ALL', 'QUIZ_REDO'].includes(mode)) {
      const progressPercent = Math.round(((currentIndex + 1) / deck.length) * 100);
      const isChecked = state.seee.isAnswerChecked;
      const currentAns = state.seee.answers[currentIndex];

      return `
        <div class="flex-1 flex flex-col gap-stack-lg max-w-container-max mx-auto w-full">
          ${headerHtml}

          <!-- Quiz Status Header -->
          <div class="bg-surface-container-lowest p-5 rounded-3xl ambient-shadow border border-outline-variant/30 space-y-3">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div class="flex items-center gap-2">
                <button onclick="App.state.seee.mode = 'MENU'; App.render();" class="p-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-bold text-outline">
                  <span class="material-symbols-outlined text-sm">close</span>
                </button>
                <div>
                  <h3 class="font-headline-md text-sm sm:text-base font-black text-on-surface">${state.seee.quizTitle}</h3>
                  <p class="text-xs text-outline">${currentItem.unitTitle || ''}</p>
                </div>
              </div>

              <div class="flex items-center gap-3">
                <div class="px-3 py-1 rounded-xl bg-green-500/15 border border-green-500/30 text-green-700 dark:text-green-300 font-mono font-black text-xs">
                  Điểm: ${state.seee.score} / ${state.seee.answers.length}
                </div>
                <div class="px-3 py-1 rounded-xl bg-surface-container font-mono font-bold text-xs text-on-surface">
                  Câu ${currentIndex + 1} / ${deck.length}
                </div>
              </div>
            </div>

            <!-- Progress Bar -->
            <div class="w-full bg-surface-container-high h-2 rounded-full overflow-hidden">
              <div class="bg-gradient-to-r from-amber-500 to-orange-500 h-full transition-all duration-300 rounded-full" style="width: ${progressPercent}%"></div>
            </div>
          </div>

          <!-- Question Box (Definition Prompt) -->
          <div class="max-w-2xl mx-auto w-full space-y-4">
            
            <div class="p-6 sm:p-8 rounded-3xl bg-surface-container-lowest border-2 border-primary/20 ambient-shadow text-center space-y-3">
              <span class="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-500/15 text-amber-500 font-black text-xs uppercase tracking-wider">
                <span class="material-symbols-outlined text-xs">help</span> ĐỀ BÀI: DEFINITION (ĐỊNH NGHĨA)
              </span>
              <p class="font-display-md text-lg sm:text-2xl font-bold text-on-surface leading-relaxed pt-2">
                "${currentItem.en || currentItem.definition || currentItem.example}"
              </p>
            </div>

            <!-- Typing Input Area -->
            <div class="space-y-3">
              <div class="relative">
                <input 
                  type="text" 
                  id="seee-quiz-input"
                  autocomplete="off"
                  spellcheck="false"
                  ${isChecked ? 'disabled' : ''}
                  value="${currentAns ? currentAns.userAnswer : ''}"
                  placeholder="Gõ chính xác thuật ngữ tiếng Anh vào đây..."
                  class="w-full px-5 py-4 text-base sm:text-lg rounded-2xl bg-surface-container-lowest border-2 ${isChecked ? (currentAns?.isCorrect ? 'border-green-500 bg-green-50/10' : 'border-red-500 bg-red-50/10') : 'border-primary/50 focus:border-amber-500'} font-bold text-on-surface focus:outline-none transition-all shadow-inner"
                />
                <div class="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-outline hidden sm:flex items-center gap-1">
                  <span class="font-mono bg-surface-container px-1.5 py-0.5 rounded text-[10px]">Enter</span>
                </div>
              </div>

              <!-- Instant Feedback Box if Checked -->
              ${isChecked ? `
                <div class="p-5 rounded-2xl ${currentAns?.isCorrect ? 'bg-green-500/15 border border-green-500/40 text-green-700 dark:text-green-300' : 'bg-red-500/15 border border-red-500/40 text-red-700 dark:text-red-300'} animate-fade-in space-y-2.5">
                  <div class="flex items-center justify-between">
                    <div class="flex items-center gap-2 font-black text-sm">
                      <span class="material-symbols-outlined">${currentAns?.isCorrect ? 'check_circle' : 'cancel'}</span>
                      <span>${currentAns?.isCorrect ? 'CHÍNH XÁC! (+1 ĐIỂM)' : 'CHƯA CHÍNH XÁC!'}</span>
                    </div>
                    <button onclick="App.audioService.speak('${escapeJsString(currentItem.term)}')" class="p-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary flex items-center gap-1 text-xs font-bold" title="Nghe phát âm">
                      <span class="material-symbols-outlined text-base">volume_up</span> Nghe
                    </button>
                  </div>

                  ${!currentAns?.isCorrect ? `
                    <p class="text-xs">Bạn đã nhập: <strong class="line-through">${escapeHtml(currentAns?.userAnswer || '(để trống)')}</strong></p>
                  ` : ''}

                  <div class="pt-2 border-t border-current/20 flex flex-wrap items-center gap-3 text-xs">
                    <span>Thuật ngữ chuẩn: <strong class="text-base text-amber-500 underline">${escapeHtml(currentItem.term)}</strong></span>
                    ${currentItem.phonetics ? `<span class="font-mono text-outline">[${escapeHtml(currentItem.phonetics)}]</span>` : ''}
                    <span>• Nghĩa tiếng Việt: <strong>${escapeHtml(currentItem.vi || currentItem.meaning)}</strong></span>
                  </div>
                </div>
              ` : ''}

              <!-- Action Submit / Next Button -->
              <div>
                ${!isChecked ? `
                  <button onclick="App.seeeqzCheck()" class="w-full bg-amber-500 hover:bg-amber-600 text-black font-black text-sm py-4 rounded-2xl btn-press shadow-lg flex items-center justify-center gap-2">
                    <span class="material-symbols-outlined text-lg">check</span> Kiểm Tra Đáp Án (Enter)
                  </button>
                ` : `
                  <button id="seee-btn-next" onclick="App.seeeqzNext()" class="w-full bg-primary text-on-primary font-black text-sm py-4 rounded-2xl btn-press shadow-lg flex items-center justify-center gap-2">
                    <span>${currentIndex < deck.length - 1 ? 'Câu Tiếp Theo (Enter)' : 'Xem Kết Quả Tổng Kết (Enter)'}</span>
                    <span class="material-symbols-outlined text-lg">arrow_forward</span>
                  </button>
                `}
              </div>
            </div>

          </div>
        </div>
      `;
    }

    // MODE 5: END / SUMMARY SCREEN
    if (mode === 'END') {
      const score = state.seee.score || 0;
      const total = deck.length || 1;
      const pct = Math.round((score / total) * 100);
      const wrongList = state.seee.wrongTerms || [];

      return `
        <div class="flex-1 flex flex-col gap-stack-lg max-w-container-max mx-auto w-full">
          ${headerHtml}

          <div class="max-w-xl mx-auto w-full text-center space-y-6">
            <div class="p-8 rounded-3xl bg-surface-container-lowest ambient-shadow border border-outline-variant/30 space-y-4">
              <div class="w-20 h-20 rounded-full ${pct >= 80 ? 'bg-amber-500 text-black' : pct >= 50 ? 'bg-primary text-on-primary' : 'bg-red-500 text-white'} mx-auto flex items-center justify-center font-black text-2xl shadow-lg">
                ${pct}%
              </div>
              <div>
                <h3 class="font-display-lg text-2xl font-black text-on-surface">
                  ${pct >= 90 ? 'Xuất Sắc! Nắm Vững Thuật Ngữ!' : pct >= 70 ? 'Khá Tốt! Tiếp Tục Phát Huy!' : 'Cần Ôn Luyện Thêm!'}
                </h3>
                <p class="text-xs text-outline mt-1">
                  Đúng <strong class="text-on-surface">${score}</strong> / ${total} câu (${pct}%)
                </p>
              </div>

              ${wrongList.length > 0 ? `
                <div class="pt-4 border-t border-outline-variant/30">
                  <button onclick="App.redoSEEEWrongTerms()" class="w-full bg-rose-600 hover:bg-rose-700 text-white font-black text-xs sm:text-sm py-3.5 rounded-2xl btn-press shadow-md flex items-center justify-center gap-2">
                    <span class="material-symbols-outlined text-base">repeat</span> 🔥 Làm Lại ${wrongList.length} Thuật Ngữ Bị Sai Ngay
                  </button>
                </div>
              ` : ''}

              <div class="grid grid-cols-2 gap-3 pt-2">
                <button onclick="App.state.seee.mode = 'MENU'; App.render();" class="py-3 rounded-2xl bg-surface-container hover:bg-surface-container-high text-on-surface font-bold text-xs flex items-center justify-center gap-1.5">
                  <span class="material-symbols-outlined text-base">dashboard</span> Về Menu SEEE
                </button>
                <button onclick="App.openSEEEStudy()" class="py-3 rounded-2xl bg-primary text-on-primary font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm">
                  <span class="material-symbols-outlined text-base">refresh</span> Ôn Luyện Tiếp
                </button>
              </div>
            </div>

            <!-- List of Wrong Terms (Review details) -->
            ${wrongList.length > 0 ? `
              <div class="text-left space-y-3">
                <h4 class="font-headline-md text-sm font-bold text-on-surface flex items-center gap-2">
                  <span class="material-symbols-outlined text-rose-500 text-base">warning</span>
                  Chi Tiết ${wrongList.length} Thuật Ngữ Cần Ghi Nhớ
                </h4>
                <div class="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                  ${wrongList.map(item => `
                    <div class="p-4 rounded-2xl bg-surface-container-lowest border border-rose-500/30 space-y-1.5 text-xs">
                      <div class="flex items-center justify-between">
                        <span class="font-black text-amber-500 text-sm">${item.term}</span>
                        <span class="font-mono text-outline text-[11px]">[${item.phonetics || ''}]</span>
                      </div>
                      <p class="text-on-surface-variant font-medium">"${item.en || item.definition || item.example}"</p>
                      <p class="text-outline text-[11px] font-bold">👉 Nghĩa: ${item.vi || item.meaning}</p>
                    </div>
                  `).join('')}
                </div>
              </div>
            ` : ''}
          </div>
        </div>
      `;
    }

    return '';
  },

  // 11. Settings View
  renderSettingsView() {
    const user = state.currentUser;
    const roleLabel = (user.role === 'host' || user.role === 'teacher')
      ? 'Quản trị viên (Host)'
      : user.role === 'assistant_teacher'
        ? 'Trợ giảng / Giáo viên phụ'
        : 'Học sinh';
    const permissionLabel = (user.role === 'host' || user.role === 'teacher')
      ? 'Quyền Quản trị viên toàn hệ thống'
      : user.role === 'assistant_teacher'
        ? 'Quản lý các lớp học được phân công'
        : 'Giới hạn trong Lớp học cá nhân';

    return `
      <div class="flex-1 min-w-0 max-w-full flex flex-col gap-stack-lg max-w-container-max mx-auto w-full">
        <div>
          <h2 class="font-display-lg text-headline-lg md:text-display-lg text-on-surface">Cài đặt & Tài khoản Cá nhân</h2>
          <p class="font-body-md text-sm text-on-surface-variant">Quản lý bảo mật tài khoản và thông tin hệ thống.</p>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-gutter">
          
          <!-- User Profile & Password Change Card -->
          <div class="bg-surface-container-lowest p-6 rounded-2xl ambient-shadow border border-outline-variant/30 space-y-4">
            <h3 class="font-headline-md text-base font-bold text-on-surface flex items-center gap-2">
              <span class="material-symbols-outlined text-primary">badge</span> Tài khoản của bạn
            </h3>
            <div class="space-y-2 text-xs">
              <p><span class="font-bold text-outline">Họ và tên:</span> ${escapeHtml(user.full_name)}</p>
              <p><span class="font-bold text-outline">Tên đăng nhập:</span> @${escapeHtml(user.username)}</p>
              <p><span class="font-bold text-outline">Vai trò:</span> ${roleLabel}</p>
            </div>
            <div class="pt-3 border-t border-outline-variant/30">
              <button onclick="App.openChangeMyPasswordModal()" class="w-full bg-primary text-on-primary py-2.5 rounded-xl font-bold text-xs btn-press flex items-center justify-center gap-1.5 hover-lift">
                <span class="material-symbols-outlined text-base">key</span> Đổi Mật Khẩu Của Bạn
              </button>
            </div>
          </div>

          <div class="bg-surface-container-lowest p-6 rounded-2xl ambient-shadow border border-outline-variant/30 space-y-3">
            <h3 class="font-headline-md text-base font-bold text-on-surface flex items-center gap-2">
              <span class="material-symbols-outlined text-green-700">security</span> Bảo mật & Phiên làm việc
            </h3>
            <div class="space-y-2 text-xs">
              <p class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-green-500"></span> <strong>Bản quyền:</strong> ${escapeHtml(CONFIG.BRAND.FOOTER_COPYRIGHT)}</p>
              <p class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-green-500"></span> <strong>Phiên đăng nhập:</strong> Lưu vào Cookies 30 ngày</p>
              <p class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-green-500"></span> <strong>Phân quyền:</strong> ${permissionLabel}</p>
            </div>
            <div class="pt-3 border-t border-outline-variant/30">
              <button onclick="App.handleLogout()" class="w-full bg-error text-on-error py-2.5 rounded-xl font-bold text-xs btn-press flex items-center justify-center gap-1.5 hover:bg-red-700">
                <span class="material-symbols-outlined text-base">logout</span> Đăng Xuất Khỏi Hệ Thống
              </button>
            </div>
          </div>
          ${(user.role === 'host' || user.role === 'teacher') ? `
          <!-- Gemini AI Shared Database Key Configuration Card -->
          <div class="bg-surface-container-lowest p-6 rounded-2xl ambient-shadow border border-primary/20 space-y-4 md:col-span-2">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <h3 class="font-headline-md text-base font-bold text-on-surface flex items-center gap-2">
                <span class="material-symbols-outlined text-primary">psychology</span> Cấu Hình Gemini AI Dùng Chung (Đồng bộ Database Supabase)
              </h3>
              <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-primary/10 text-primary border border-primary/20">
                Toàn Hệ Thống
              </span>
            </div>
            <p class="text-xs text-on-surface-variant leading-relaxed">
              Khóa API này được lưu trực tiếp vào <strong>Database đám mây (Supabase Cloud)</strong>. Khi Host cập nhật khóa này, tất cả các học sinh và thành viên khi truy cập web trên bất kỳ máy tính hay điện thoại nào đều sẽ tự động dùng chung để phân tích từ vựng, trích xuất PDF/Excel và dịch nghĩa mà không cần cấu hình thủ công từng máy!
            </p>
            <div class="flex flex-col sm:flex-row gap-3 pt-2">
              <div class="relative flex-1">
                <span class="absolute left-3 top-1/2 -translate-y-1/2 material-symbols-outlined text-outline text-base">key</span>
                <input 
                  type="password" 
                  id="shared-gemini-key-input" 
                  autocomplete="off"
                  placeholder="Nhập hoặc dán Gemini API Key mới tại đây..." 
                  class="w-full bg-surface-container pl-9 pr-10 py-2 rounded-xl border border-outline-variant/50 text-xs text-on-surface focus:outline-none focus:border-primary font-mono"
                  value="${escapeHtml(CONFIG.GEMINI.API_KEY || '')}"
                />
                <button type="button" onclick="const i = document.getElementById('shared-gemini-key-input'); i.type = i.type === 'password' ? 'text' : 'password';" class="absolute right-3 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface text-xs" title="Hiện/ẩn khóa API">
                  <span class="material-symbols-outlined text-base">visibility</span>
                </button>
              </div>
              <button 
                id="btn-save-gemini-key"
                onclick="App.handleSaveGeminiApiKeyToDatabase()" 
                class="bg-primary text-on-primary px-5 py-2 rounded-xl font-bold text-xs btn-press flex items-center justify-center gap-1.5 hover-lift whitespace-nowrap shadow-sm"
              >
                <span class="material-symbols-outlined text-base">save</span> Lưu Vào Database Chung
              </button>
            </div>
          </div>
          ` : ''}
        </div>
      </div>
    `;
  },

  async handleSaveGeminiApiKeyToDatabase() {
    const input = document.getElementById('shared-gemini-key-input');
    if (!input) return;
    const key = input.value.trim();
    if (!key) {
      alert("Vui lòng nhập API Key!");
      return;
    }
    const btn = document.getElementById('btn-save-gemini-key');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = `<span class="animate-spin material-symbols-outlined text-xs">progress_activity</span> Đang lưu...`;
    }
    try {
      await SupabaseService.updateSystemConfig(key);
      CONFIG.GEMINI.API_KEY = key;
      GeminiService.setApiKey(key);
      alert("✅ Đã lưu cấu hình Gemini API Key vào Database chung thành công! Tất cả người dùng và thiết bị khác đều sẽ sử dụng khóa này.");
      this.render();
    } catch (e) {
      alert("Lỗi lưu API Key vào Database: " + e.message);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = `<span class="material-symbols-outlined text-base">save</span> Lưu Vào Database Chung`;
      }
    }
  }
};

// Initialize on DOM Ready
if (typeof document !== "undefined") {
  document.addEventListener('DOMContentLoaded', () => {
    window.App.init();
  });
}
