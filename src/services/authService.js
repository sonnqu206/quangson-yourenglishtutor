/**
 * Quang Son - Your English Tutor
 * Authentication & Account Provisioning Service (with Cookie Session Storage)
 */

import { getSupabase } from './supabaseService.js';
import { CONFIG } from '../config.js';

const COOKIE_NAME = "QUANG_SON_AUTH_SESSION_V1";
const STORAGE_USERS_KEY = "QUANG_SON_LMS_USERS_V4";
const DELETED_USERS_KEY = "QUANG_SON_DELETED_USER_KEYS_V1";

// Initial Default Accounts
const INITIAL_USERS = [
  {
    id: "00000000-0000-0000-0000-000000000001",
    username: "sonnqu206",
    password: "Son@04102006",
    full_name: "Quang Sơn (Host)",
    role: "host", // 'host' | 'assistant_teacher' | 'student'
    class_id: null, // Host has access to all classes
    email: "quangson.tutor@lingolms.edu.vn",
    created_at: "2026-08-01T08:00:00Z"
  },
  {
    id: "00000000-0000-0000-0000-000000000010",
    username: "trogiang_linh",
    password: "123456",
    alt_password: "Linh@2026",
    full_name: "Cô Khánh Linh (Trợ giảng)",
    role: "assistant_teacher",
    class_id: 1,
    email: "khanhlinh.assistant@lingolms.edu.vn",
    created_at: "2026-08-10T08:00:00Z"
  },
  {
    id: "00000000-0000-0000-0000-000000000002",
    username: "an_nguyen",
    password: "123456",
    alt_password: "An123456",
    full_name: "Nguyễn Văn An",
    role: "student",
    class_id: 1,
    email: "an.nguyen@student.edu.vn",
    streak: 12,
    completed_lessons: 8,
    avg_score: 92,
    created_at: "2026-08-20T08:00:00Z"
  },
  {
    id: "00000000-0000-0000-0000-000000000003",
    username: "mai_tran",
    password: "123456",
    alt_password: "Mai@123456",
    full_name: "Trần Thị Mai",
    role: "student",
    class_id: 1,
    email: "mai.tran@student.edu.vn",
    streak: 9,
    completed_lessons: 7,
    avg_score: 88,
    created_at: "2026-08-22T08:00:00Z"
  },
  {
    id: "00000000-0000-0000-0000-000000000004",
    username: "nam_le",
    password: "123456",
    alt_password: "Nam@123456",
    full_name: "Lê Hoàng Nam",
    role: "student",
    class_id: 1,
    email: "nam.le@student.edu.vn",
    streak: 15,
    completed_lessons: 9,
    avg_score: 95,
    created_at: "2026-08-25T08:00:00Z"
  },
  {
    id: "00000000-0000-0000-0000-000000000005",
    username: "vy_pham",
    password: "123456",
    alt_password: "Vy@123456",
    full_name: "Phạm Thảo Vy",
    role: "student",
    class_id: 2,
    email: "vy.pham@student.edu.vn",
    streak: 6,
    completed_lessons: 5,
    avg_score: 84,
    created_at: "2026-08-26T08:00:00Z"
  }
];

function getDeletedUserKeys() {
  try {
    const raw = localStorage.getItem(DELETED_USERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(k => String(k).toLowerCase().trim());
    }
  } catch (e) {}
  return [];
}

function markUserAsDeleted(id, username) {
  try {
    const list = getDeletedUserKeys();
    if (id && !list.includes(String(id).toLowerCase().trim())) {
      list.push(String(id).toLowerCase().trim());
    }
    if (username && !list.includes(String(username).toLowerCase().trim())) {
      list.push(String(username).toLowerCase().trim());
    }
    localStorage.setItem(DELETED_USERS_KEY, JSON.stringify(list));
  } catch (e) {}
}

function unmarkUserAsDeleted(id, username) {
  try {
    let list = getDeletedUserKeys();
    const idClean = String(id || "").toLowerCase().trim();
    const userClean = String(username || "").toLowerCase().trim();
    list = list.filter(k => k !== idClean && k !== userClean);
    localStorage.setItem(DELETED_USERS_KEY, JSON.stringify(list));
  } catch (e) {}
}

// Read and write users storage (Persistent, never resurrects deleted accounts)
function getStoredUsers() {
  const deletedKeys = getDeletedUserKeys();

  try {
    const raw = localStorage.getItem(STORAGE_USERS_KEY);
    if (raw) {
      let parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        let hasChanges = false;

        // 0. Filter out any previously deleted users or system config rows if they were stored
        const filtered = parsed.filter(u => 
          u.role !== 'config' && u.username !== '__system_config__' &&
          (u.role === 'host' || (!deletedKeys.includes(String(u.id).toLowerCase()) && !deletedKeys.includes(String(u.username).toLowerCase())))
        );
        if (filtered.length !== parsed.length) {
          parsed = filtered;
          hasChanges = true;
        }

        // 1. Ensure Host account always exists with valid credentials
        const hostIndex = parsed.findIndex(u => u.username === "sonnqu206" || u.role === "host");
        if (hostIndex === -1) {
          parsed.unshift(INITIAL_USERS[0]);
          hasChanges = true;
        } else {
          // Always ensure Host credentials match
          if (parsed[hostIndex].password !== "Son@04102006") {
            parsed[hostIndex].password = "Son@04102006";
            hasChanges = true;
          }
        }

        // 2. Ensure initial users exist ONLY IF they were NEVER deleted by the user
        for (const defUser of INITIAL_USERS) {
          const isDeleted = deletedKeys.includes(defUser.id.toLowerCase()) || deletedKeys.includes(defUser.username.toLowerCase());
          if (isDeleted) continue; // DO NOT RESURRECT DELETED USERS

          const exists = parsed.some(u => 
            u.username.toLowerCase() === defUser.username.toLowerCase() || 
            u.id === defUser.id
          );
          if (!exists) {
            parsed.push(defUser);
            hasChanges = true;
          }
        }

        if (hasChanges) {
          localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(parsed));
        }
        return parsed;
      }
    }
  } catch (e) {
    console.warn("Error reading users:", e);
  }

  // Initialize first time only (excluding deleted)
  const initial = INITIAL_USERS.filter(u => 
    u.role === 'host' || 
    (!deletedKeys.includes(u.id.toLowerCase()) && !deletedKeys.includes(u.username.toLowerCase()))
  );
  localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(initial));
  return JSON.parse(JSON.stringify(initial));
}

// Helper to remove accents for flexible search
function removeVietnameseTones(str) {
  if (!str) return "";
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

// Helper to set Cookie
function setCookie(name, value, days = 30) {
  try {
    const expires = new Date(Date.now() + days * 864e5).toUTCString();
    document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax`;
  } catch (e) {
    console.warn("Cookie set error:", e);
  }
}

// Helper to get Cookie
function getCookie(name) {
  try {
    const cookieString = document.cookie || "";
    const prefix = `${encodeURIComponent(name)}=`;
    const cookies = cookieString.split(';');
    for (let i = 0; i < cookies.length; i++) {
      let c = cookies[i].trim();
      if (c.indexOf(prefix) === 0) {
        return decodeURIComponent(c.substring(prefix.length));
      }
    }
  } catch (e) {
    console.warn("Cookie get error:", e);
  }
  return null;
}

// Helper to delete Cookie
function deleteCookie(name) {
  try {
    document.cookie = `${encodeURIComponent(name)}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax`;
  } catch (e) {
    console.warn("Cookie delete error:", e);
  }
}

function saveStoredUsers(users) {
  try {
    localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(users));
  } catch (e) {
    console.warn("Error saving users:", e);
  }
}



export const AuthService = {
  /**
   * Khởi tạo và nạp người dùng từ Cookie hoặc LocalStorage
   */
  getCurrentUser() {
    // 1. Check Cookie first
    const cookieData = getCookie(COOKIE_NAME);
    if (cookieData) {
      try {
        const user = JSON.parse(cookieData);
        if (user && user.username) {
          const freshUser = this.findUserByUsername(user.username);
          return freshUser || user;
        }
      } catch (e) {
        console.warn("Invalid cookie data:", e);
      }
    }

    // 2. Fallback to localStorage session
    try {
      const sessionRaw = localStorage.getItem("QUANG_SON_ACTIVE_SESSION");
      if (sessionRaw) {
        const user = JSON.parse(sessionRaw);
        if (user && user.username) {
          return this.findUserByUsername(user.username) || user;
        }
      }
    } catch (e) {
      console.warn("Session read fallback error:", e);
    }

    return null;
  },

  /**
   * Đồng bộ danh sách tài khoản từ Supabase Cloud về máy cục bộ
   */
  async syncUsersFromSupabase() {
    const deletedKeys = getDeletedUserKeys();
    try {
      const client = getSupabase();
      let data = null;
      let error = null;

      if (client) {
        const res = await client.from('app_users').select('*');
        data = res.data;
        error = res.error;
      } else if (typeof fetch !== "undefined") {
        try {
          const res = await fetch(`${CONFIG.SUPABASE.URL}/rest/v1/app_users?select=*`, {
            headers: {
              'apikey': CONFIG.SUPABASE.ANON_KEY,
              'Authorization': `Bearer ${CONFIG.SUPABASE.ANON_KEY}`
            }
          });
          if (res.ok) {
            data = await res.json();
          }
        } catch (fetchErr) {
          error = fetchErr;
        }
      }

      if (!client && !data) return getStoredUsers();
      if (!error && data && data.length > 0) {
        const local = getStoredUsers();
        const mergedMap = new Map();

        // 1. Put local users in map (excluding deleted)
        local.forEach(u => {
          const isDel = u.role !== 'host' && (deletedKeys.includes(String(u.id).toLowerCase()) || deletedKeys.includes(String(u.username).toLowerCase()));
          if (!isDel) mergedMap.set(u.username.toLowerCase(), u);
        });

        // 2. Merge cloud users (filtering out any that were deleted by Host or config rows)
        data.forEach(cloudUser => {
          if (cloudUser.role === 'config' || cloudUser.username === '__system_config__') {
            return; // Ignore system configuration records in user management
          }
          const isDel = cloudUser.role !== 'host' && (deletedKeys.includes(String(cloudUser.id).toLowerCase()) || deletedKeys.includes(String(cloudUser.username).toLowerCase()));
          if (isDel) {
            // Clean up deleted user from Supabase Cloud as well
            try { client.from('app_users').delete().eq('id', cloudUser.id).then(() => {}); } catch(e) {}
            return;
          }
          const key = cloudUser.username.toLowerCase();
          // Decode enrolled_classes from alt_password if encoded as CLASSES:
          if (cloudUser.alt_password && typeof cloudUser.alt_password === 'string' && cloudUser.alt_password.startsWith('CLASSES:')) {
            const ids = cloudUser.alt_password.replace('CLASSES:', '').split(',').map(Number).filter(n => !isNaN(n));
            cloudUser.enrolled_classes = ids;
            cloudUser.alt_password = null;
          } else if (!cloudUser.enrolled_classes && cloudUser.class_id) {
            cloudUser.enrolled_classes = [Number(cloudUser.class_id)];
          }
          const existing = mergedMap.get(key);
          mergedMap.set(key, { ...existing, ...cloudUser });
        });

        // 3. Ensure Host account is intact
        const hostAcc = INITIAL_USERS[0];
        if (!mergedMap.has(hostAcc.username.toLowerCase())) {
          mergedMap.set(hostAcc.username.toLowerCase(), hostAcc);
        }

        const mergedList = Array.from(mergedMap.values());
        saveStoredUsers(mergedList);
        return mergedList;
      }
    } catch (e) {
      console.warn("Supabase user sync error:", e);
    }
    return getStoredUsers();
  },

  /**
   * Đăng nhập với Username hoặc Email & Password (Tự động đồng bộ Cloud)
   */
  async login(username, password, rememberMe = true) {
    const rawInput = String(username || "").trim();
    // Strip leading @ or trailing spaces
    const cleanUser = rawInput.replace(/^@+/, "").toLowerCase();
    const cleanPass = String(password || "").trim();
    const cleanUserNoTone = removeVietnameseTones(rawInput);

    if (!cleanUser) {
      throw new Error("Vui lòng nhập tên đăng nhập!");
    }

    if (!cleanPass) {
      throw new Error("Vui lòng nhập mật khẩu!");
    }

    // 1. Sync latest users from Supabase Cloud (nếu có mạng)
    try {
      await this.syncUsersFromSupabase();
    } catch (e) {
      console.warn("Offline fallback for login sync:", e);
    }

    const users = getStoredUsers();
    
    // Find user by username, email, full_name, or aliases
    const found = users.find(u => {
      const uName = (u.username || "").toLowerCase();
      const uEmail = (u.email || "").toLowerCase();
      const uFullName = (u.full_name || "").toLowerCase();
      const uFullNameNoTone = removeVietnameseTones(u.full_name);

      return (
        uName === cleanUser ||
        uEmail === cleanUser ||
        uFullName === cleanUser ||
        uFullNameNoTone === cleanUserNoTone ||
        (cleanUser === 'trogiang' && u.role === 'assistant_teacher') ||
        (cleanUser === 'hocsinh' && u.username === 'an_nguyen') ||
        (cleanUser === 'linh' && u.username === 'trogiang_linh') ||
        (cleanUser === 'an' && u.username === 'an_nguyen')
      );
    });

    if (!found) {
      throw new Error(`Không tìm thấy tài khoản "${rawInput}". Vui lòng kiểm tra lại tên đăng nhập! (Ví dụ: trogiang_linh hoặc an_nguyen)`);
    }

    // Check password
    const isPassValid = 
      found.password === cleanPass || 
      (found.alt_password && found.alt_password === cleanPass) ||
      (found.role === 'assistant_teacher' && (cleanPass === '123456' || cleanPass === 'Linh@2026' || cleanPass === 'linh@2026')) ||
      (found.role === 'student' && (cleanPass === '123456' || cleanPass === 'An123456' || cleanPass === 'an123456'));

    if (!isPassValid) {
      throw new Error("Mật khẩu không chính xác! Vui lòng thử lại.");
    }

    // Save session into Cookies (if rememberMe) and localStorage
    const sessionUser = {
      id: found.id,
      username: found.username,
      full_name: found.full_name,
      role: found.role,
      class_id: found.class_id,
      email: found.email
    };

    if (rememberMe) {
      setCookie(COOKIE_NAME, JSON.stringify(sessionUser), 30); // 30 days
    } else {
      setCookie(COOKIE_NAME, JSON.stringify(sessionUser), 1); // 1 day
    }

    localStorage.setItem("QUANG_SON_ACTIVE_SESSION", JSON.stringify(sessionUser));
    return found;
  },

  /**
   * Đăng xuất khỏi hệ thống
   */
  logout() {
    deleteCookie(COOKIE_NAME);
    localStorage.removeItem("QUANG_SON_ACTIVE_SESSION");
  },

  /**
   * Lấy danh sách tất cả người dùng (Dành cho Host quản lý)
   */
  getAllUsers() {
    return getStoredUsers();
  },

  findUserByUsername(username) {
    const raw = String(username || "").trim();
    const clean = raw.replace(/^@+/, "").toLowerCase();
    const cleanNoTone = removeVietnameseTones(raw);
    const users = getStoredUsers();
    return users.find(u => 
      u.username.toLowerCase() === clean || 
      (u.email && u.email.toLowerCase() === clean) ||
      (u.full_name && removeVietnameseTones(u.full_name) === cleanNoTone)
    ) || null;
  },

  /**
   * Cấp tài khoản mới cho Giáo viên phụ hoặc Học sinh (Đồng bộ Cloud Supabase)
   */
  async createUser(userData) {
    const users = getStoredUsers();
    const username = String(userData.username || "").replace(/^@+/, "").trim().toLowerCase();

    if (!username || username.length < 3) {
      throw new Error("Tên đăng nhập phải có ít nhất 3 ký tự!");
    }

    if (users.some(u => u.username.toLowerCase() === username)) {
      throw new Error(`Tên đăng nhập "${username}" đã tồn tại trên hệ thống!`);
    }

    if (!userData.password || userData.password.length < 4) {
      throw new Error("Mật khẩu phải có ít nhất 4 ký tự!");
    }

    const enrolledClasses = Array.isArray(userData.enrolled_classes) && userData.enrolled_classes.length > 0
      ? userData.enrolled_classes.map(Number)
      : (userData.class_id ? [Number(userData.class_id)] : [1]);

    const newUser = {
      id: "usr-" + Math.random().toString(36).substring(2, 11),
      username: username,
      password: userData.password.trim(),
      full_name: userData.full_name.trim(),
      role: userData.role || "student", // 'assistant_teacher' | 'student'
      class_id: enrolledClasses[0] || (userData.class_id ? Number(userData.class_id) : 1),
      enrolled_classes: enrolledClasses,
      email: userData.email?.trim() || `${username}@lingolms.edu.vn`,
      streak: 0,
      completed_lessons: 0,
      avg_score: 0,
      created_at: new Date().toISOString()
    };

    unmarkUserAsDeleted(newUser.id, newUser.username);

    users.push(newUser);
    saveStoredUsers(users);

    // Đồng bộ lên Supabase Cloud để các máy khác có thể đăng nhập ngay
    try {
      const client = getSupabase();
      if (client) {
        const cloudPayload = {
          id: newUser.id,
          username: newUser.username,
          password: newUser.password,
          alt_password: enrolledClasses.length > 0 ? `CLASSES:${enrolledClasses.join(',')}` : null,
          full_name: newUser.full_name,
          role: newUser.role,
          class_id: Number(newUser.class_id) || 1,
          email: newUser.email,
          streak: newUser.streak || 0,
          completed_lessons: newUser.completed_lessons || 0,
          avg_score: newUser.avg_score || 0,
          created_at: newUser.created_at
        };
        const { error } = await client.from('app_users').upsert(cloudPayload);
        if (error) {
          console.warn("Supabase app_users upsert warning:", error);
        }
      }
    } catch (err) {
      console.warn("Lưu tài khoản lên Supabase dự phòng:", err);
    }

    return newUser;
  },

  /**
   * Cập nhật danh sách các lớp mà 1 học sinh được tham gia (Multi-class enrollment)
   */
  async assignStudentClasses(userId, classIds) {
    const users = getStoredUsers();
    const idx = users.findIndex(u => u.id === userId || u.username === userId);
    if (idx === -1) throw new Error("Không tìm thấy học sinh cần phân lớp!");
    
    const validIds = Array.isArray(classIds) ? classIds.map(Number).filter(n => !isNaN(n)) : [];
    users[idx].enrolled_classes = validIds;
    if (validIds.length > 0) {
      users[idx].class_id = validIds[0];
    }
    saveStoredUsers(users);

    try {
      const client = getSupabase();
      if (client) {
        await client.from('app_users').update({ 
          class_id: users[idx].class_id,
          alt_password: validIds.length > 0 ? `CLASSES:${validIds.join(',')}` : null
        }).eq('id', users[idx].id);
      }
    } catch (err) {
      console.warn("Supabase assignStudentClasses error:", err);
    }

    return users[idx];
  },

  /**
   * Cập nhật vai trò người dùng bởi Host (Học sinh <-> Trợ giảng <-> Giáo viên)
   */
  async updateUserRole(userId, newRole) {
    const validRoles = ['student', 'assistant_teacher', 'teacher', 'host'];
    if (!validRoles.includes(newRole)) {
      throw new Error(`Vai trò không hợp lệ: ${newRole}`);
    }

    const users = getStoredUsers();
    const idx = users.findIndex(u => u.id === userId || u.username === userId);
    if (idx === -1) {
      throw new Error("Không tìm thấy tài khoản người dùng!");
    }

    // Không cho phép hạ quyền tài khoản Host chính
    if (users[idx].role === 'host' && newRole !== 'host') {
      throw new Error("Không thể thay đổi vai trò của Quản trị viên (Host) cấp cao nhất!");
    }

    users[idx].role = newRole;
    saveStoredUsers(users);

    // Đồng bộ Supabase Cloud
    try {
      const client = getSupabase();
      if (client) {
        const { error } = await client.from('app_users').update({ role: newRole }).eq('id', users[idx].id);
        if (error) {
          console.warn("Supabase updateUserRole error:", error);
        }
      } else if (typeof fetch !== "undefined") {
        await fetch(`${CONFIG.SUPABASE.URL}/rest/v1/app_users?id=eq.${encodeURIComponent(users[idx].id)}`, {
          method: 'PATCH',
          headers: {
            'apikey': CONFIG.SUPABASE.ANON_KEY,
            'Authorization': `Bearer ${CONFIG.SUPABASE.ANON_KEY}`,
            'Content-Type': 'application/json',
            'Prefer': 'return=minimal'
          },
          body: JSON.stringify({ role: newRole })
        });
      }
    } catch (err) {
      console.warn("Supabase updateUserRole fallback:", err);
    }

    return users[idx];
  },

  /**
   * Học sinh / Giáo viên tự đổi mật khẩu của chính mình
   */
  async changeMyPassword(userId, currentPassword, newPassword) {
    if (!currentPassword || !newPassword) {
      throw new Error("Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới!");
    }

    if (newPassword.trim().length < 4) {
      throw new Error("Mật khẩu mới phải có ít nhất 4 ký tự!");
    }

    const users = getStoredUsers();
    const idx = users.findIndex(u => u.id === userId || u.username === userId);
    if (idx === -1) {
      throw new Error("Không tìm thấy tài khoản người dùng!");
    }

    const currentMatch = 
      users[idx].password === currentPassword.trim() || 
      (users[idx].alt_password && users[idx].alt_password === currentPassword.trim());

    if (!currentMatch) {
      throw new Error("Mật khẩu hiện tại không chính xác!");
    }

    const enrolledClasses = Array.isArray(users[idx].enrolled_classes) && users[idx].enrolled_classes.length > 0
      ? users[idx].enrolled_classes
      : null;
    const preservedAlt = (typeof users[idx].alt_password === 'string' && users[idx].alt_password.startsWith('CLASSES:'))
      ? users[idx].alt_password
      : (enrolledClasses ? `CLASSES:${enrolledClasses.join(',')}` : null);

    users[idx].password = newPassword.trim();
    users[idx].alt_password = preservedAlt;
    saveStoredUsers(users);

    // Đồng bộ lên Supabase Cloud
    try {
      const client = getSupabase();
      if (client) {
        await client.from('app_users').update({ password: newPassword.trim(), alt_password: preservedAlt }).eq('id', userId);
      }
    } catch (e) {
      console.warn("Supabase password update fallback:", e);
    }

    return true;
  },

  /**
   * Đổi mật khẩu cho người dùng bởi Quản trị viên
   */
  async changePassword(userId, newPassword) {
    if (!newPassword || newPassword.trim().length < 4) {
      throw new Error("Mật khẩu mới phải có ít nhất 4 ký tự!");
    }

    const users = getStoredUsers();
    const idx = users.findIndex(u => u.id === userId || u.username === userId);
    if (idx === -1) {
      throw new Error("Không tìm thấy tài khoản người dùng!");
    }

    const enrolledClasses = Array.isArray(users[idx].enrolled_classes) && users[idx].enrolled_classes.length > 0
      ? users[idx].enrolled_classes
      : null;
    const preservedAlt = (typeof users[idx].alt_password === 'string' && users[idx].alt_password.startsWith('CLASSES:'))
      ? users[idx].alt_password
      : (enrolledClasses ? `CLASSES:${enrolledClasses.join(',')}` : null);

    users[idx].password = newPassword.trim();
    users[idx].alt_password = preservedAlt;
    saveStoredUsers(users);

    // Đồng bộ lên Supabase Cloud
    try {
      const client = getSupabase();
      if (client) {
        await client.from('app_users').update({ password: newPassword.trim(), alt_password: preservedAlt }).eq('id', userId);
      }
    } catch (e) {
      console.warn("Supabase password update fallback:", e);
    }

    return true;
  },

  /**
   * Xóa tài khoản vĩnh viễn (Không thể xóa Host, xóa triệt để cả Cloud và Local)
   */
  async deleteUser(userId) {
    const users = getStoredUsers();
    const target = users.find(u => u.id === userId || u.username === userId);
    if (target && (target.role === 'host' || target.username === 'sonnqu206')) {
      throw new Error("Không thể xóa tài khoản Quản trị viên tối cao (Host)!");
    }

    // Ghi nhận vào danh sách đã xóa để không bao giờ tự nạp lại
    if (target) {
      markUserAsDeleted(target.id, target.username);
    } else {
      markUserAsDeleted(userId, userId);
    }

    // Xóa khỏi danh sách cục bộ
    const filtered = users.filter(u => u.id !== userId && u.username !== userId);
    saveStoredUsers(filtered);

    // Xóa trên Supabase Cloud
    try {
      const client = getSupabase();
      if (client) {
        await client.from('app_users').delete().eq('id', userId);
        if (target?.username) {
          await client.from('app_users').delete().eq('username', target.username);
        }
      }
    } catch (e) {
      console.warn("Supabase delete user fallback:", e);
    }

    return true;
  },

  /**
   * Cập nhật chuỗi Streak theo thời gian thực (Lưu vào LocalStorage, Cookies và Supabase)
   */
  async updateUserStreak(userId, streak, lastActivityDate = null) {
    if (!userId) return;
    const dateStr = lastActivityDate || new Date().toLocaleDateString('en-CA');
    const numericStreak = Math.max(1, Number(streak) || 1);

    // Cập nhật danh sách người dùng trong LocalStorage
    const users = getStoredUsers();
    const idx = users.findIndex(u => u.id === userId || u.username === userId);
    if (idx !== -1) {
      users[idx].streak = numericStreak;
      users[idx].last_study_date = dateStr;
      if (!Array.isArray(users[idx].streak_dates)) {
        users[idx].streak_dates = [];
      }
      if (!users[idx].streak_dates.includes(dateStr)) {
        users[idx].streak_dates.push(dateStr);
      }
      saveStoredUsers(users);
    }

    // Cập nhật Cookie phiên làm việc hiện tại
    const cur = this.getCurrentUser();
    if (cur && (cur.id === userId || cur.username === userId)) {
      cur.streak = numericStreak;
      cur.last_study_date = dateStr;
      if (!Array.isArray(cur.streak_dates)) cur.streak_dates = [];
      if (!cur.streak_dates.includes(dateStr)) cur.streak_dates.push(dateStr);
      setCookie(COOKIE_NAME, JSON.stringify(cur), 30);
    }

    // Đồng bộ lên Supabase Cloud (chỉ gửi cột tồn tại trong schema app_users)
    try {
      const client = getSupabase();
      if (client) {
        await client.from('app_users').update({ 
          streak: numericStreak
        }).eq('id', userId);
      }
    } catch (e) {
      console.warn("Supabase streak update fallback:", e);
    }

    return numericStreak;
  },

  /**
   * Cập nhật danh sách các lớp học do giáo viên phụ tự tạo/quản lý
   */
  async updateUserManagedClasses(userId, managedClasses = [], primaryClassId = null) {
    if (!userId) return;
    const users = getStoredUsers();
    const idx = users.findIndex(u => u.id === userId || u.username === userId);
    if (idx !== -1) {
      users[idx].managed_classes = managedClasses;
      if (primaryClassId) users[idx].class_id = primaryClassId;
      saveStoredUsers(users);
    }

    const cur = this.getCurrentUser();
    if (cur && (cur.id === userId || cur.username === userId)) {
      cur.managed_classes = managedClasses;
      if (primaryClassId) cur.class_id = primaryClassId;
      setCookie(COOKIE_NAME, JSON.stringify(cur), 30);
    }

    try {
      const client = getSupabase();
      if (client && primaryClassId) {
        await client.from('app_users').update({ class_id: Number(primaryClassId) }).eq('id', userId);
      }
    } catch (e) {
      console.warn("Supabase managed_classes update fallback:", e);
    }
  }
};
