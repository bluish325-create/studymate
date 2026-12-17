/* ==========================================================================
   StudyMate IB — Persistent Storage (IndexedDB for Notes + localStorage for Subjects/Settings)
   ========================================================================== */

(function (global) {
  'use strict';

  global.StudyApp = global.StudyApp || {};

  const DB_NAME = 'StudyMateDB';
  const DB_VERSION = 1;
  const STORE_NOTES = 'notes';

  const LS_KEYS = {
    USERS: 'studymate_users',
    AUTH_SESSION: 'studymate_auth_session_v1',
    API_KEY: 'studymate_gemini_api_key',
    MODEL: 'studymate_gemini_model',
    CACHED_MODELS: 'studymate_gemini_cached_models_v1',
    QUOTA: 'studymate_gemini_quota_v1',
    WEAKNESSES: 'studymate_weaknesses_v1',
    WEAKNESS_SUMMARIES: 'studymate_weakness_summaries_v1',
    SCORE_RECORDS: 'studymate_score_records_v1',
    STUDY_TIME: 'studymate_study_time_v1',
    IA_DATA: 'studymate_ia_workspace_v1',
    EA_DATA: 'studymate_ea_workspace_v1',
    CURRICULUM_TRACK: 'studyTrack',
    GENERAL_SUBJECTS: 'studymate_general_subjects_v1',
    GENERAL_LAST_STATE: 'studymate_general_last_state_v1',
    SETEUK_DATA: 'studymate_seteuk_workspace_v1',
    CSAT_DATA: 'studymate_csat_trainer_v1',
    DIFFICULTY: 'studymate_ai_difficulty_v1',
    SCORE_WEIGHTS: 'studymate_score_weights_v1',
    GEN_STRATEGY: 'studymate_gen_strategy_v1',
    ASSIGNMENTS: 'studymate_assignments_v1',
    FIREBASE_URL: 'studymate_firebase_url_v1',
    CHAT_NICKNAME: 'studymate_chat_nickname_v1',
    UI_THEME_COLOR: 'studymate_ui_theme_color_v1',
    ONBOARDING_DISMISSED: 'studymate_onboarding_dismissed_v1',
    THEME: 'studymate_theme',
    LAST_STATE: 'studymate_ib_last_state_v2',
    SUBJECTS: 'studymate_ib_subjects_v2',
    SEEDED: 'studymate_ib_seeded_v2',
  };

  const DEFAULT_UI_THEME_COLOR = '#059669';

  const DEFAULT_IB_SUBJECTS = [
    {
      id: 'ib-math-aa-hl',
      name: 'Mathematics AA',
      level: 'HL',
      category: 'math',
      color: 'emerald',
      bgColor: '#059669',
      createdAt: 1,
    },
    {
      id: 'ib-physics-hl',
      name: 'Physics',
      level: 'HL',
      category: 'science',
      color: 'blue',
      bgColor: '#2563eb',
      createdAt: 2,
    },
    {
      id: 'ib-chemistry-sl',
      name: 'Chemistry',
      level: 'SL',
      category: 'science',
      color: 'violet',
      bgColor: '#7c3aed',
      createdAt: 3,
    },
    {
      id: 'ib-history-hl',
      name: 'History',
      level: 'HL',
      category: 'humanities',
      color: 'amber',
      bgColor: '#d97706',
      createdAt: 4,
    },
    {
      id: 'ib-english-sl',
      name: 'English A: Lang & Lit',
      level: 'SL',
      category: 'language',
      color: 'rose',
      bgColor: '#e11d48',
      createdAt: 5,
    },
  ];

  const DEFAULT_GENERAL_SUBJECTS = [
    { id: 'gen-korean', name: '공통국어', level: '공통', category: 'language', color: 'rose', bgColor: '#e11d48', createdAt: 1 },
    { id: 'gen-math', name: '공통수학', level: '공통', category: 'math', color: 'emerald', bgColor: '#059669', createdAt: 2 },
    { id: 'gen-english', name: '공통영어', level: '공통', category: 'language', color: 'indigo', bgColor: '#6366f1', createdAt: 3 },
    { id: 'gen-social', name: '통합사회', level: '공통', category: 'humanities', color: 'amber', bgColor: '#d97706', createdAt: 4 },
    { id: 'gen-science', name: '통합과학', level: '공통', category: 'science', color: 'blue', bgColor: '#2563eb', createdAt: 5 },
    { id: 'gen-history', name: '한국사', level: '공통', category: 'humanities', color: 'violet', bgColor: '#7c3aed', createdAt: 6 },
  ];

  let dbInstance = null;

  function openDB() {
    if (dbInstance) return Promise.resolve(dbInstance);

    return new Promise((resolve, reject) => {
      if (!global.indexedDB) {
        reject(new Error('이 브라우저는 IndexedDB를 지원하지 않습니다.'));
        return;
      }

      const request = global.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_NOTES)) {
          const store = db.createObjectStore(STORE_NOTES, { keyPath: 'id' });
          store.createIndex('subject', 'subject', { unique: false });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
      };

      request.onsuccess = (event) => {
        dbInstance = event.target.result;
        dbInstance.onversionchange = () => {
          dbInstance.close();
          dbInstance = null;
        };
        resolve(dbInstance);
      };

      request.onerror = () => {
        reject(request.error || new Error('IndexedDB 열기에 실패했습니다.'));
      };
    });
  }

  async function withStore(mode, callback) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NOTES, mode);
      const store = tx.objectStore(STORE_NOTES);
      let result;

      try {
        result = callback(store, tx);
      } catch (err) {
        reject(err);
        return;
      }

      if (result && typeof result.onsuccess !== 'undefined') {
        result.onsuccess = () => resolve(result.result);
        result.onerror = () => reject(result.error);
      } else {
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error);
      }
    });
  }

  function getStoredSession() {
    try {
      const localRaw = localStorage.getItem(LS_KEYS.AUTH_SESSION);
      if (localRaw) {
        const parsed = JSON.parse(localRaw);
        if (parsed && parsed.id) return parsed;
      }
      const sessRaw = sessionStorage.getItem(LS_KEYS.AUTH_SESSION);
      if (sessRaw) {
        const parsed = JSON.parse(sessRaw);
        if (parsed && parsed.id) return parsed;
      }
    } catch (_) {}
    return null;
  }

  function isGuestActive() {
    const user = getStoredSession();
    return !user || Boolean(user.isGuest);
  }

  function getActiveOwnerId() {
    const user = getStoredSession();
    if (!user || user.isGuest) return 'guest';
    return String(user.id);
  }

  const GUEST_PREFIX = 'studymate_guest_';

  function getUserKey(suffix) {
    const owner = getActiveOwnerId();
    if (owner === 'guest') {
      return `${GUEST_PREFIX}${suffix}`;
    }
    return `studymate_user_${owner}_${suffix}`;
  }

  function readUserRaw(suffix) {
    try {
      const key = getUserKey(suffix);
      if (isGuestActive()) {
        return sessionStorage.getItem(key);
      }
      return localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function writeUserRaw(suffix, val) {
    try {
      const key = getUserKey(suffix);
      const store = isGuestActive() ? sessionStorage : localStorage;
      if (val === null || val === undefined) {
        store.removeItem(key);
      } else {
        store.setItem(key, String(val));
      }
    } catch (_) {}
  }

  function nsKey(baseKey) {
    return getUserKey(baseKey);
  }

  function hashPasswordSimple(raw) {
    const str = `StudyMate::v1::${String(raw || '')}`;
    let h1 = 0xdeadbeef ^ str.length;
    let h2 = 0x41c6ce57 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }

  const Storage = {
    // =========================================================================
    // User Authentication & Account Isolation (localStorage: studymate_users)
    // =========================================================================
    getUsers() {
      try {
        const raw = localStorage.getItem(LS_KEYS.USERS);
        const list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list : [];
      } catch (_) {
        return [];
      }
    },

    saveUsers(users) {
      try {
        localStorage.setItem(LS_KEYS.USERS, JSON.stringify(Array.isArray(users) ? users : []));
      } catch (_) {}
    },

    getCurrentUser() {
      return getStoredSession();
    },

    registerUser({ nickname, userId, password, defaultTrack }) {
      const cleanNick = String(nickname || '').trim();
      const cleanId = String(userId || '').trim().toLowerCase();
      const cleanPw = String(password || '');
      const track = defaultTrack === 'general' ? 'general' : 'ib';

      if (!cleanNick || cleanNick.length < 1) {
        return { ok: false, error: '닉네임(이름)을 입력해 주세요.' };
      }
      if (!cleanId || cleanId.length < 3) {
        return { ok: false, error: '아이디(또는 이메일)는 3자 이상 입력해 주세요.' };
      }
      if (!cleanPw || cleanPw.length < 4) {
        return { ok: false, error: '비밀번호는 4자 이상 입력해 주세요.' };
      }

      const users = this.getUsers();
      if (users.some((u) => String(u.id || '').toLowerCase() === cleanId)) {
        return { ok: false, error: '이미 사용 중인 아이디입니다. 다른 아이디를 입력하거나 기존 계정으로 로그인해 주세요.' };
      }

      const newUser = {
        id: cleanId,
        nickname: cleanNick,
        passwordHash: hashPasswordSimple(cleanPw),
        defaultTrack: track,
        createdAt: Date.now(),
      };
      users.push(newUser);
      this.saveUsers(users);

      const sessionObj = {
        id: newUser.id,
        nickname: newUser.nickname,
        defaultTrack: newUser.defaultTrack,
        isGuest: false,
        loginAt: Date.now(),
      };
      try {
        sessionStorage.removeItem(LS_KEYS.AUTH_SESSION);
        localStorage.setItem(LS_KEYS.AUTH_SESSION, JSON.stringify(sessionObj));
      } catch (_) {}

      // Initialize permanent localStorage keys for the new member
      this.setCurriculumTrack(track);
      this.getSubjects(track);
      return { ok: true, user: sessionObj };
    },

    async migrateGuestToUser(newUserId, fallbackTrack) {
      if (!newUserId || newUserId === 'guest') return;
      const suffixes = [
        'studyTrack',
        'subjects_ib',
        'subjects_general',
        'last_state_ib',
        'last_state_general',
        'assignments',
        'seeded',
        'weaknesses',
        'weakness_summaries',
        'score_records',
        'study_time',
        'gen_strategy',
        'ia_data',
        'ea_data',
        'seteuk_data',
        'csat_data',
        'score_weights',
        'canvas_map',
        'auto_review',
        'notif_prefs',
        'header_mode',
        'custom_study_links',
      ];
      try {
        suffixes.forEach((suf) => {
          const val = sessionStorage.getItem(`${GUEST_PREFIX}${suf}`);
          if (val !== null) {
            localStorage.setItem(`studymate_user_${newUserId}_${suf}`, val);
          }
        });
        if (!localStorage.getItem(`studymate_user_${newUserId}_studyTrack`) && fallbackTrack) {
          localStorage.setItem(`studymate_user_${newUserId}_studyTrack`, fallbackTrack === 'general' ? 'general' : 'ib');
        }
      } catch (_) {}

      try {
        const allNotes = await withStore('readonly', (store) => store.getAll());
        const guestNotes = (allNotes || []).filter((n) => !n.ownerId || String(n.ownerId) === 'guest');
        if (guestNotes.length > 0) {
          const db = await openDB();
          await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NOTES, 'readwrite');
            const store = tx.objectStore(STORE_NOTES);
            for (const gn of guestNotes) {
              const newId = `${newUserId}::${String(gn.id).replace(/^guest::/, '')}`;
              store.put(Object.assign({}, gn, { id: newId, ownerId: newUserId }));
              store.delete(gn.id);
            }
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          });
        }
      } catch (_) {}

      await this.clearGuestData();
    },

    loginUser({ userId, password, remember }) {
      const cleanId = String(userId || '').trim().toLowerCase();
      const cleanPw = String(password || '');
      if (!cleanId || !cleanPw) {
        return { ok: false, error: '아이디와 비밀번호를 모두 입력해 주세요.' };
      }

      const users = this.getUsers();
      const matched = users.find((u) => String(u.id || '').toLowerCase() === cleanId);
      if (!matched) {
        return { ok: false, error: '존재하지 않는 계정입니다.' };
      }
      if (matched.passwordHash !== hashPasswordSimple(cleanPw)) {
        return { ok: false, error: '비밀번호가 일치하지 않습니다.' };
      }

      const sessionObj = {
        id: matched.id,
        nickname: matched.nickname,
        defaultTrack: matched.defaultTrack || 'ib',
        isGuest: false,
        loginAt: Date.now(),
      };
      try {
        localStorage.removeItem(LS_KEYS.AUTH_SESSION);
        sessionStorage.removeItem(LS_KEYS.AUTH_SESSION);
        if (remember) {
          localStorage.setItem(LS_KEYS.AUTH_SESSION, JSON.stringify(sessionObj));
        } else {
          sessionStorage.setItem(LS_KEYS.AUTH_SESSION, JSON.stringify(sessionObj));
        }
      } catch (_) {}

      if (!this.hasSelectedTrack() && matched.defaultTrack) {
        this.setCurriculumTrack(matched.defaultTrack);
      }
      return { ok: true, user: sessionObj };
    },

    clearGuestDataSync() {
      try {
        // Safely remove only guest keys from sessionStorage (and never localStorage.clear()!)
        const sessKeys = [];
        for (let i = 0; i < sessionStorage.length; i++) {
          const k = sessionStorage.key(i);
          if (k && k.startsWith(GUEST_PREFIX)) sessKeys.push(k);
        }
        sessKeys.forEach((k) => sessionStorage.removeItem(k));

        // Remove guest auth session if current session is guest
        const sessRaw = sessionStorage.getItem(LS_KEYS.AUTH_SESSION);
        if (sessRaw) {
          const parsed = JSON.parse(sessRaw);
          if (!parsed || parsed.isGuest) sessionStorage.removeItem(LS_KEYS.AUTH_SESSION);
        }

        // Remove any stray studymate_guest_* keys from localStorage without touching studymate_users or studymate_user_*
        const lsGuestKeys = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(GUEST_PREFIX)) lsGuestKeys.push(k);
        }
        lsGuestKeys.forEach((k) => localStorage.removeItem(k));
      } catch (_) {}
    },

    async clearGuestData() {
      this.clearGuestDataSync();
      try {
        const allNotes = await withStore('readonly', (store) => store.getAll());
        const guestNotes = (allNotes || []).filter((n) => !n.ownerId || String(n.ownerId) === 'guest');
        if (guestNotes.length > 0) {
          const db = await openDB();
          await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NOTES, 'readwrite');
            const store = tx.objectStore(STORE_NOTES);
            for (const gn of guestNotes) {
              store.delete(gn.id);
            }
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          });
        }
      } catch (_) {}
    },

    async loginAsGuest() {
      await this.clearGuestData();
      const guestSession = {
        id: 'guest',
        nickname: '게스트',
        isGuest: true,
        loginAt: Date.now(),
      };
      try {
        localStorage.removeItem(LS_KEYS.AUTH_SESSION);
        sessionStorage.setItem(LS_KEYS.AUTH_SESSION, JSON.stringify(guestSession));
      } catch (_) {}
      return guestSession;
    },

    async logoutUser() {
      const wasGuest = isGuestActive();
      try {
        localStorage.removeItem(LS_KEYS.AUTH_SESSION);
        sessionStorage.removeItem(LS_KEYS.AUTH_SESSION);
      } catch (_) {}
      if (wasGuest) {
        await this.clearGuestData();
      }
    },

    async deleteCurrentAccount(passwordOrConfirm) {
      const current = this.getCurrentUser();
      if (!current || current.isGuest) {
        return { ok: false, error: '게스트 계정은 별도 삭제가 필요하지 않습니다.' };
      }

      const cleanId = String(current.id || '').trim().toLowerCase();
      const users = this.getUsers();
      const matched = users.find((u) => String(u.id || '').toLowerCase() === cleanId);

      if (matched && matched.passwordHash) {
        const cleanPw = String(passwordOrConfirm || '');
        if (!cleanPw || matched.passwordHash !== hashPasswordSimple(cleanPw)) {
          return { ok: false, error: '현재 비밀번호가 일치하지 않습니다.' };
        }
      } else {
        const confirmText = String(passwordOrConfirm || '').trim();
        if (confirmText.toLowerCase() !== cleanId && confirmText !== '삭제') {
          return { ok: false, error: '아이디 또는 "삭제"를 정확히 입력해 주세요.' };
        }
      }

      // 1. Remove user from studymate_users
      const remainingUsers = users.filter((u) => String(u.id || '').toLowerCase() !== cleanId);
      this.saveUsers(remainingUsers);

      // 2. Remove current session
      try {
        localStorage.removeItem(LS_KEYS.AUTH_SESSION);
        sessionStorage.removeItem(LS_KEYS.AUTH_SESSION);
      } catch (_) {}

      // 3. Remove all namespaced keys for this user (never localStorage.clear())
      try {
        const prefix = `studymate_user_${current.id}_`;
        const prefixLower = `studymate_user_${cleanId}_`;
        const keysToRemove = Object.keys(localStorage).filter(
          (k) => k.startsWith(prefix) || k.toLowerCase().startsWith(prefixLower)
        );
        keysToRemove.forEach((k) => localStorage.removeItem(k));
      } catch (_) {}

      // 4. Remove user's IndexedDB notes if any
      try {
        const allNotes = await withStore('readonly', (store) => store.getAll());
        const targetIds = (allNotes || [])
          .filter((n) => n && String(n.userId || '').toLowerCase() === cleanId)
          .map((n) => n.id);
        if (targetIds.length > 0) {
          await withStore('readwrite', (store) => {
            targetIds.forEach((id) => store.delete(id));
          });
        }
      } catch (_) {}

      return { ok: true, deletedUserId: current.id };
    },

    hasSelectedTrack() {
      try {
        const saved = readUserRaw('studyTrack');
        return saved === 'ib' || saved === 'general';
      } catch (_) {
        return false;
      }
    },

    getCurriculumTrack() {
      try {
        const saved = readUserRaw('studyTrack');
        return saved === 'general' ? 'general' : 'ib';
      } catch (_) {
        return 'ib';
      }
    },

    setCurriculumTrack(track) {
      writeUserRaw('studyTrack', track === 'general' ? 'general' : 'ib');
    },

    getHeaderMode() {
      try {
        const saved = readUserRaw('header_mode');
        return saved === 'expanded' ? 'expanded' : 'unified';
      } catch (_) {
        return 'unified';
      }
    },

    setHeaderMode(mode) {
      writeUserRaw('header_mode', mode === 'expanded' ? 'expanded' : 'unified');
    },

    getCustomStudyLinks() {
      try {
        const raw = readUserRaw('custom_study_links');
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch (_) {
        return [];
      }
    },

    saveCustomStudyLinks(list) {
      try {
        writeUserRaw('custom_study_links', JSON.stringify(Array.isArray(list) ? list : []));
      } catch (_) {}
    },

    getDefaultSubjects(track) {
      const t = track || this.getCurriculumTrack();
      const src = t === 'general' ? DEFAULT_GENERAL_SUBJECTS : DEFAULT_IB_SUBJECTS;
      return src.map((s) => Object.assign({}, s));
    },

    getSubjects(track) {
      const t = track || this.getCurriculumTrack();
      const suffix = t === 'general' ? 'subjects_general' : 'subjects_ib';
      try {
        const raw = readUserRaw(suffix);
        if (!raw) {
          const defaults = this.getDefaultSubjects(t);
          this.saveSubjects(defaults, t);
          return defaults;
        }
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed;
        }
        return this.getDefaultSubjects(t);
      } catch (_) {
        return this.getDefaultSubjects(t);
      }
    },

    saveSubjects(subjects, track) {
      const t = track || this.getCurriculumTrack();
      const suffix = t === 'general' ? 'subjects_general' : 'subjects_ib';
      writeUserRaw(suffix, JSON.stringify(subjects || []));
    },

    async init() {
      await openDB();
    },

    async getAllNotes() {
      const notes = await withStore('readonly', (store) => store.getAll());
      const owner = getActiveOwnerId();
      const owned = (notes || []).filter((n) => {
        const noteOwner = n && n.ownerId ? String(n.ownerId) : 'guest';
        return noteOwner === owner;
      });
      return owned.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    },

    async getNote(id) {
      return withStore('readonly', (store) => store.get(id));
    },

    async saveNote(note) {
      const record = Object.assign({}, note, {
        ownerId: note && note.ownerId ? String(note.ownerId) : getActiveOwnerId(),
        updatedAt: Date.now(),
      });
      await withStore('readwrite', (store) => store.put(record));
      return record;
    },

    async deleteNote(id) {
      await withStore('readwrite', (store) => store.delete(id));
    },

    async deleteNotesBySubject(subjectId) {
      const notes = await this.getAllNotes();
      const targets = notes.filter((n) => n.subject === subjectId);
      if (targets.length === 0) return 0;

      const db = await openDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NOTES, 'readwrite');
        const store = tx.objectStore(STORE_NOTES);
        for (const n of targets) {
          store.delete(n.id);
        }
        tx.oncomplete = () => resolve(targets.length);
        tx.onerror = () => reject(tx.error);
      });
    },

    async clearAllNotes() {
      await withStore('readwrite', (store) => store.clear());
    },

    async bulkImportNotes(notes) {
      const db = await openDB();
      const owner = getActiveOwnerId();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NOTES, 'readwrite');
        const store = tx.objectStore(STORE_NOTES);
        for (const note of notes) {
          if (note && note.id && note.subject) {
            const scopedId = owner === 'guest' || String(note.id).startsWith(`${owner}::`) ? note.id : `${owner}::${note.id}`;
            store.put(Object.assign({}, note, { id: scopedId, ownerId: owner }));
          }
        }
        tx.oncomplete = () => resolve(notes.length);
        tx.onerror = () => reject(tx.error);
      });
    },

    // localStorage Helpers
    getApiKey() {
      try {
        return localStorage.getItem(LS_KEYS.API_KEY) || '';
      } catch (_) {
        return '';
      }
    },

    setApiKey(key) {
      try {
        const trimmed = (key || '').trim();
        if (trimmed) {
          localStorage.setItem(LS_KEYS.API_KEY, trimmed);
        } else {
          localStorage.removeItem(LS_KEYS.API_KEY);
        }
      } catch (_) {}
    },

    getModel() {
      try {
        const saved = localStorage.getItem(LS_KEYS.MODEL);
        // Auto-migrate retired 2.5 models to active default gemini-3.5-flash-lite
        if (!saved || /^gemini-2\.5-(flash|pro|flash-lite)$/i.test(saved.trim())) {
          localStorage.setItem(LS_KEYS.MODEL, 'gemini-3.5-flash-lite');
          return 'gemini-3.5-flash-lite';
        }
        return saved.trim();
      } catch (_) {
        return 'gemini-3.5-flash-lite';
      }
    },

    setModel(model) {
      try {
        localStorage.setItem(LS_KEYS.MODEL, (model || 'gemini-3.5-flash-lite').trim());
      } catch (_) {}
    },

    getCachedModels() {
      try {
        const raw = localStorage.getItem(LS_KEYS.CACHED_MODELS);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
      } catch (_) {
        return null;
      }
    },

    setCachedModels(models) {
      try {
        if (Array.isArray(models) && models.length > 0) {
          localStorage.setItem(LS_KEYS.CACHED_MODELS, JSON.stringify(models));
        } else {
          localStorage.removeItem(LS_KEYS.CACHED_MODELS);
        }
      } catch (_) {}
    },

    // =========================================================================
    // AI Free Tier Quota Tracking (localStorage, auto-resets at Pacific midnight)
    // =========================================================================
    getPacificDateKey() {
      try {
        return new Intl.DateTimeFormat('en-CA', {
          timeZone: 'America/Los_Angeles',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date());
      } catch (_) {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      }
    },

    getModelFreeTierLimits(modelId) {
      const m = String(modelId || '').toLowerCase();
      if (m.includes('flash-lite') || m.includes('lite')) {
        return { rpm: 15, rpd: 1000 };
      }
      if (m.includes('2.0-flash')) {
        return { rpm: 15, rpd: 1500 };
      }
      if (m.includes('pro')) {
        return { rpm: 5, rpd: 100 };
      }
      if (m.includes('3-flash') || m.includes('2.5-flash')) {
        return { rpm: 10, rpd: 250 };
      }
      return { rpm: 10, rpd: 250 };
    },

    createEmptyQuota(dateKey) {
      return {
        dateKey: dateKey || this.getPacificDateKey(),
        rpdCount: 0,
        promptTokens: 0,
        candidatesTokens: 0,
        totalTokens: 0,
        recentTimestamps: [],
        last429At: 0,
        last429Type: null,
      };
    },

    getQuotaData() {
      const todayKey = this.getPacificDateKey();
      const now = Date.now();
      try {
        const raw = localStorage.getItem(LS_KEYS.QUOTA);
        if (!raw) {
          const empty = this.createEmptyQuota(todayKey);
          localStorage.setItem(LS_KEYS.QUOTA, JSON.stringify(empty));
          return empty;
        }
        const parsed = JSON.parse(raw);
        if (!parsed || parsed.dateKey !== todayKey) {
          const reset = this.createEmptyQuota(todayKey);
          localStorage.setItem(LS_KEYS.QUOTA, JSON.stringify(reset));
          return reset;
        }
        // Prune RPM timestamps older than 60 seconds
        parsed.recentTimestamps = (Array.isArray(parsed.recentTimestamps) ? parsed.recentTimestamps : []).filter(
          (ts) => now - ts < 60000
        );
        // Clear stale RPM 429 flag after 60s
        if (parsed.last429Type === 'rpm' && now - (parsed.last429At || 0) >= 60000) {
          parsed.last429At = 0;
          parsed.last429Type = null;
        }
        return parsed;
      } catch (_) {
        return this.createEmptyQuota(todayKey);
      }
    },

    saveQuotaData(quota) {
      try {
        localStorage.setItem(LS_KEYS.QUOTA, JSON.stringify(quota));
      } catch (_) {}
      try {
        global.dispatchEvent(new CustomEvent('studymate:quota-updated', { detail: quota }));
      } catch (_) {}
    },

    recordApiUsage({ usageMetadata, rateLimited, rateLimitType, countRequest = true } = {}) {
      const quota = this.getQuotaData();
      const now = Date.now();

      if (countRequest) {
        quota.rpdCount = (quota.rpdCount || 0) + 1;
        quota.recentTimestamps.push(now);
      }

      if (usageMetadata) {
        const prompt = Number(usageMetadata.promptTokenCount || 0);
        const candidates = Number(usageMetadata.candidatesTokenCount || 0);
        const total = Number(usageMetadata.totalTokenCount || prompt + candidates);
        quota.promptTokens = (quota.promptTokens || 0) + prompt;
        quota.candidatesTokens = (quota.candidatesTokens || 0) + candidates;
        quota.totalTokens = (quota.totalTokens || 0) + total;
      }

      if (rateLimited) {
        quota.last429At = now;
        quota.last429Type = rateLimitType || 'rpm';
      } else if (!rateLimited && quota.last429Type === 'rpm') {
        quota.last429At = 0;
        quota.last429Type = null;
      }

      this.saveQuotaData(quota);
      return quota;
    },

    resetQuotaData() {
      const fresh = this.createEmptyQuota(this.getPacificDateKey());
      this.saveQuotaData(fresh);
      return fresh;
    },

    // =========================================================================
    // Weakness Clinic (오답 클리닉) Persistence in localStorage
    // =========================================================================
    getAllWeaknessesMap() {
      try {
        const raw = readUserRaw('weaknesses');
        return raw ? JSON.parse(raw) : {};
      } catch (_) {
        return {};
      }
    },

    saveAllWeaknessesMap(map) {
      writeUserRaw('weaknesses', JSON.stringify(map || {}));
    },

    getWeaknesses(subjectId) {
      if (!subjectId) return [];
      const map = this.getAllWeaknessesMap();
      return Array.isArray(map[subjectId]) ? map[subjectId] : [];
    },

    recordWeaknesses(subjectId, note, wrongQuestions) {
      if (!subjectId || !Array.isArray(wrongQuestions) || wrongQuestions.length === 0) return [];
      const map = this.getAllWeaknessesMap();
      const list = Array.isArray(map[subjectId]) ? map[subjectId] : [];
      const now = Date.now();

      for (const q of wrongQuestions) {
        const normKey = String(q.question || '')
          .toLowerCase()
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 140);
        if (!normKey) continue;

        const importance = ['high', 'medium', 'low'].includes(q.importance)
          ? q.importance
          : /(show that|hence|evaluate|to what extent|derive|paper 1b)/i.test(
                `${q.commandTerm || ''} ${q.paperTag || ''}`
              )
            ? 'high'
            : 'medium';

        const keywords = Array.isArray(q.markschemeKeywords)
          ? q.markschemeKeywords.filter(Boolean).map(String)
          : [];

        const existing = list.find((item) => item.normKey === normKey);
        if (existing) {
          existing.mistakeCount = (existing.mistakeCount || 1) + 1;
          existing.lastMissedAt = now;
          existing.importance = importance;
          const mergedKw = new Set([...(existing.missedKeywords || []), ...keywords]);
          existing.missedKeywords = Array.from(mergedKw);
          if (note && note.title) existing.noteTitle = note.title;
        } else {
          list.push({
            id: `wk-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
            normKey,
            subjectId,
            noteId: note?.id || '',
            noteTitle: note?.title || '',
            question: String(q.question || ''),
            correctAnswer: String(q.correctAnswer || ''),
            explanation: String(q.explanation || ''),
            paperTag: String(q.paperTag || ''),
            commandTerm: String(q.commandTerm || ''),
            missedKeywords: keywords,
            importance,
            mistakeCount: 1,
            lastMissedAt: now,
          });
        }
      }

      map[subjectId] = list;
      this.saveAllWeaknessesMap(map);
      return list;
    },

    removeWeakness(subjectId, weaknessId) {
      const map = this.getAllWeaknessesMap();
      if (!Array.isArray(map[subjectId])) return;
      map[subjectId] = map[subjectId].filter((item) => item.id !== weaknessId);
      this.saveAllWeaknessesMap(map);
    },

    clearWeaknesses(subjectId) {
      const map = this.getAllWeaknessesMap();
      delete map[subjectId];
      this.saveAllWeaknessesMap(map);
    },

    getWeaknessSummary(subjectId) {
      try {
        const raw = readUserRaw('weakness_summaries');
        const map = raw ? JSON.parse(raw) : {};
        return map[subjectId] || null;
      } catch (_) {
        return null;
      }
    },

    saveWeaknessSummary(subjectId, summaryObj) {
      try {
        const raw = readUserRaw('weakness_summaries');
        const map = raw ? JSON.parse(raw) : {};
        if (summaryObj) map[subjectId] = summaryObj;
        else delete map[subjectId];
        writeUserRaw('weakness_summaries', JSON.stringify(map));
      } catch (_) {}
    },

    // =========================================================================
    // 100-Point Score Converter Records (per user)
    // =========================================================================
    getScoreRecords(subjectId) {
      if (!subjectId) return [];
      try {
        const raw = readUserRaw('score_records');
        const map = raw ? JSON.parse(raw) : {};
        return Array.isArray(map[subjectId]) ? map[subjectId] : [];
      } catch (_) {
        return [];
      }
    },

    addScoreRecord(subjectId, record) {
      if (!subjectId || !record) return [];
      try {
        const raw = readUserRaw('score_records');
        const map = raw ? JSON.parse(raw) : {};
        const list = Array.isArray(map[subjectId]) ? map[subjectId] : [];
        list.unshift(record);
        map[subjectId] = list.slice(0, 100);
        writeUserRaw('score_records', JSON.stringify(map));
        return map[subjectId];
      } catch (_) {
        return [];
      }
    },

    deleteScoreRecord(subjectId, recordId) {
      if (!subjectId) return;
      try {
        const raw = readUserRaw('score_records');
        const map = raw ? JSON.parse(raw) : {};
        if (Array.isArray(map[subjectId])) {
          map[subjectId] = map[subjectId].filter((r) => r.id !== recordId);
          writeUserRaw('score_records', JSON.stringify(map));
        }
      } catch (_) {}
    },

    async estimateStorage() {
      if (navigator.storage && typeof navigator.storage.estimate === 'function') {
        try {
          const est = await navigator.storage.estimate();
          const usage = est.usage || 0;
          const quota = est.quota || 0;
          const remaining = Math.max(0, quota - usage);
          const percent = quota > 0 ? Math.min(100, (usage / quota) * 100) : 0;
          return { supported: true, usage, quota, remaining, percent };
        } catch (_) {}
      }
      return { supported: false, usage: 0, quota: 0, remaining: 0, percent: 0 };
    },

    getTheme() {
      try {
        const saved = localStorage.getItem(LS_KEYS.THEME);
        if (saved === 'dark' || saved === 'light') return saved;
        if (global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches) {
          return 'dark';
        }
        return 'light';
      } catch (_) {
        return 'light';
      }
    },

    setTheme(theme) {
      try {
        localStorage.setItem(LS_KEYS.THEME, theme);
      } catch (_) {}
    },

    getLastState(track) {
      const t = track || this.getCurriculumTrack();
      const suffix = t === 'general' ? 'last_state_general' : 'last_state_ib';
      const fallbackId = t === 'general' ? 'gen-korean' : 'ib-math-aa-hl';
      try {
        const raw = readUserRaw(suffix);
        if (!raw) return { subjectId: fallbackId, noteId: null };
        const parsed = JSON.parse(raw);
        return {
          subjectId: parsed.subjectId || null,
          noteId: parsed.noteId || null,
        };
      } catch (_) {
        return { subjectId: fallbackId, noteId: null };
      }
    },

    setLastState(state, track) {
      const t = track || this.getCurriculumTrack();
      const suffix = t === 'general' ? 'last_state_general' : 'last_state_ib';
      writeUserRaw(suffix, JSON.stringify(state));
    },

    isSeeded() {
      try {
        return readUserRaw('seeded') === 'true';
      } catch (_) {
        return false;
      }
    },

    markSeeded() {
      writeUserRaw('seeded', 'true');
    },

    getFirebaseUrl() {
      try {
        return localStorage.getItem(LS_KEYS.FIREBASE_URL) || '';
      } catch (_) {
        return '';
      }
    },

    setFirebaseUrl(url) {
      try {
        const trimmed = (url || '').trim();
        if (trimmed) localStorage.setItem(LS_KEYS.FIREBASE_URL, trimmed);
        else localStorage.removeItem(LS_KEYS.FIREBASE_URL);
      } catch (_) {}
    },

    getChatNickname() {
      try {
        return localStorage.getItem(LS_KEYS.CHAT_NICKNAME) || '';
      } catch (_) {
        return '';
      }
    },

    setChatNickname(nick) {
      try {
        const trimmed = (nick || '').trim();
        if (trimmed) localStorage.setItem(LS_KEYS.CHAT_NICKNAME, trimmed);
        else localStorage.removeItem(LS_KEYS.CHAT_NICKNAME);
      } catch (_) {}
    },

    getDefaultUiThemeColor() {
      return DEFAULT_UI_THEME_COLOR;
    },

    getUiThemeColor() {
      try {
        const saved = localStorage.getItem(LS_KEYS.UI_THEME_COLOR);
        return saved && /^#[0-9a-f]{6}$/i.test(saved) ? saved.toLowerCase() : DEFAULT_UI_THEME_COLOR;
      } catch (_) {
        return DEFAULT_UI_THEME_COLOR;
      }
    },

    setUiThemeColor(hex) {
      try {
        if (hex && /^#[0-9a-f]{6}$/i.test(hex)) {
          localStorage.setItem(LS_KEYS.UI_THEME_COLOR, hex.toLowerCase());
        } else {
          localStorage.setItem(LS_KEYS.UI_THEME_COLOR, DEFAULT_UI_THEME_COLOR);
        }
      } catch (_) {}
    },

    getAllScoreRecordsMap() {
      try {
        const raw = readUserRaw('score_records');
        return raw ? JSON.parse(raw) : {};
      } catch (_) {
        return {};
      }
    },

    saveAllScoreRecordsMap(map) {
      writeUserRaw('score_records', JSON.stringify(map || {}));
    },

    // =========================================================================
    // Study / Rest Time Tracker (per user by Date & Subject)
    // =========================================================================
    getLocalDateKey() {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    },

    getStudyTimeStore() {
      try {
        const raw = readUserRaw('study_time');
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed && parsed.byDate && typeof parsed.byDate === 'object') {
          return parsed;
        }
      } catch (_) {}
      return { byDate: {} };
    },

    saveStudyTimeStore(store) {
      writeUserRaw('study_time', JSON.stringify(store || { byDate: {} }));
    },

    getTodayStudyTime() {
      const key = this.getLocalDateKey();
      const store = this.getStudyTimeStore();
      const entry = store.byDate[key];
      if (!entry) {
        return { dateKey: key, studySec: 0, restSec: 0, bySubject: {} };
      }
      return {
        dateKey: key,
        studySec: Number(entry.studySec || 0),
        restSec: Number(entry.restSec || 0),
        bySubject: entry.bySubject && typeof entry.bySubject === 'object' ? entry.bySubject : {},
      };
    },

    addStudyTimeDelta({ studySec = 0, restSec = 0, subjectId = null }) {
      if (studySec <= 0 && restSec <= 0) return this.getTodayStudyTime();
      const key = this.getLocalDateKey();
      const store = this.getStudyTimeStore();
      if (!store.byDate[key]) {
        store.byDate[key] = { studySec: 0, restSec: 0, bySubject: {} };
      }
      const today = store.byDate[key];
      if (studySec > 0) {
        today.studySec = (today.studySec || 0) + studySec;
        if (subjectId) {
          today.bySubject = today.bySubject || {};
          today.bySubject[subjectId] = (today.bySubject[subjectId] || 0) + studySec;
        }
      }
      if (restSec > 0) {
        today.restSec = (today.restSec || 0) + restSec;
      }
      this.saveStudyTimeStore(store);
      return this.getTodayStudyTime();
    },

    resetStudyTime(scope) {
      if (scope === 'all') {
        this.saveStudyTimeStore({ byDate: {} });
        return;
      }
      const key = this.getLocalDateKey();
      const store = this.getStudyTimeStore();
      delete store.byDate[key];
      this.saveStudyTimeStore(store);
    },

    isOnboardingDismissed() {
      try {
        return localStorage.getItem(LS_KEYS.ONBOARDING_DISMISSED) === 'true';
      } catch (_) {
        return false;
      }
    },

    setOnboardingDismissed(val) {
      try {
        localStorage.setItem(LS_KEYS.ONBOARDING_DISMISSED, val ? 'true' : 'false');
      } catch (_) {}
    },

    async blobToDataUrl(blob) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error || new Error('Blob 변환 실패'));
        reader.readAsDataURL(blob);
      });
    },

    async serializeNoteForExport(note) {
      const copy = Object.assign({}, note);
      if (Array.isArray(note.attachments) && note.attachments.length > 0) {
        copy.attachments = [];
        for (const att of note.attachments) {
          const attCopy = Object.assign({}, att);
          if (attCopy.blob instanceof Blob && !attCopy.dataUrl) {
            attCopy.dataUrl = await this.blobToDataUrl(attCopy.blob);
          }
          delete attCopy.blob;
          copy.attachments.push(attCopy);
        }
      }
      return copy;
    },

    getIAData(subjectId) {
      if (!subjectId) return null;
      try {
        const raw = localStorage.getItem(LS_KEYS.IA_DATA);
        const map = raw ? JSON.parse(raw) : {};
        return map[subjectId] || null;
      } catch (_) {
        return null;
      }
    },

    saveIAData(subjectId, data) {
      if (!subjectId) return;
      try {
        const raw = localStorage.getItem(LS_KEYS.IA_DATA);
        const map = raw ? JSON.parse(raw) : {};
        map[subjectId] = { ...(map[subjectId] || {}), ...(data || {}), updatedAt: Date.now() };
        localStorage.setItem(LS_KEYS.IA_DATA, JSON.stringify(map));
      } catch (_) {}
    },

    getEAData(subjectId) {
      if (!subjectId) return null;
      try {
        const raw = localStorage.getItem(LS_KEYS.EA_DATA);
        const map = raw ? JSON.parse(raw) : {};
        return map[subjectId] || null;
      } catch (_) {
        return null;
      }
    },

    saveEAData(subjectId, data) {
      if (!subjectId) return;
      try {
        const raw = localStorage.getItem(LS_KEYS.EA_DATA);
        const map = raw ? JSON.parse(raw) : {};
        map[subjectId] = { ...(map[subjectId] || {}), ...(data || {}), updatedAt: Date.now() };
        localStorage.setItem(LS_KEYS.EA_DATA, JSON.stringify(map));
      } catch (_) {}
    },

    getSeteukData(subjectId) {
      if (!subjectId) return null;
      try {
        const raw = localStorage.getItem(LS_KEYS.SETEUK_DATA);
        const map = raw ? JSON.parse(raw) : {};
        return map[subjectId] || null;
      } catch (_) {
        return null;
      }
    },

    saveSeteukData(subjectId, data) {
      if (!subjectId) return;
      try {
        const raw = localStorage.getItem(LS_KEYS.SETEUK_DATA);
        const map = raw ? JSON.parse(raw) : {};
        map[subjectId] = { ...(map[subjectId] || {}), ...(data || {}), updatedAt: Date.now() };
        localStorage.setItem(LS_KEYS.SETEUK_DATA, JSON.stringify(map));
      } catch (_) {}
    },

    getCsatData(subjectId) {
      if (!subjectId) return null;
      try {
        const raw = localStorage.getItem(LS_KEYS.CSAT_DATA);
        const map = raw ? JSON.parse(raw) : {};
        return map[subjectId] || null;
      } catch (_) {
        return null;
      }
    },

    saveCsatData(subjectId, data) {
      if (!subjectId) return;
      try {
        const raw = localStorage.getItem(LS_KEYS.CSAT_DATA);
        const map = raw ? JSON.parse(raw) : {};
        map[subjectId] = { ...(map[subjectId] || {}), ...(data || {}), updatedAt: Date.now() };
        localStorage.setItem(LS_KEYS.CSAT_DATA, JSON.stringify(map));
      } catch (_) {}
    },

    getDifficulty() {
      try {
        const saved = localStorage.getItem(LS_KEYS.DIFFICULTY);
        if (saved === 'basic' || saved === 'standard' || saved === 'advanced') return saved;
        return 'standard';
      } catch (_) {
        return 'standard';
      }
    },

    setDifficulty(level) {
      try {
        const valid = level === 'basic' || level === 'advanced' ? level : 'standard';
        localStorage.setItem(LS_KEYS.DIFFICULTY, valid);
      } catch (_) {}
    },

    getDefaultScoreWeights() {
      return {
        writtenPct: 60,
        perfPct: 40,
        writtenItems: [
          { id: 'w1', name: '중간고사', weight: 30, max: 100, score: '' },
          { id: 'w2', name: '기말고사', weight: 30, max: 100, score: '' },
        ],
        perfItems: [
          { id: 'p1', name: '수행평가 1', weight: 20, max: 100, score: '' },
          { id: 'p2', name: '수행평가 2', weight: 20, max: 100, score: '' },
        ],
      };
    },

    getScoreWeights(subjectId) {
      if (!subjectId) return this.getDefaultScoreWeights();
      try {
        const raw = localStorage.getItem(LS_KEYS.SCORE_WEIGHTS);
        const map = raw ? JSON.parse(raw) : {};
        if (map[subjectId] && Array.isArray(map[subjectId].writtenItems) && Array.isArray(map[subjectId].perfItems)) {
          return map[subjectId];
        }
        return this.getDefaultScoreWeights();
      } catch (_) {
        return this.getDefaultScoreWeights();
      }
    },

    saveScoreWeights(subjectId, cfg) {
      if (!subjectId || !cfg) return;
      try {
        const raw = localStorage.getItem(LS_KEYS.SCORE_WEIGHTS);
        const map = raw ? JSON.parse(raw) : {};
        map[subjectId] = cfg;
        localStorage.setItem(LS_KEYS.SCORE_WEIGHTS, JSON.stringify(map));
      } catch (_) {}
    },

    getGenStrategyData() {
      try {
        const raw = readUserRaw('gen_strategy');
        return raw ? JSON.parse(raw) : {};
      } catch (_) {
        return {};
      }
    },

    saveGenStrategyData(patch) {
      try {
        const cur = this.getGenStrategyData();
        const next = { ...cur, ...(patch || {}), updatedAt: Date.now() };
        writeUserRaw('gen_strategy', JSON.stringify(next));
      } catch (_) {}
    },

    getAssignments(trackOverride) {
      const track = trackOverride || this.getCurriculumTrack();
      try {
        const raw = readUserRaw('assignments');
        const map = raw ? JSON.parse(raw) : {};
        return Array.isArray(map[track]) ? map[track] : [];
      } catch (_) {
        return [];
      }
    },

    saveAssignments(list, trackOverride) {
      const track = trackOverride || this.getCurriculumTrack();
      try {
        const raw = readUserRaw('assignments');
        const map = raw ? JSON.parse(raw) : {};
        map[track] = Array.isArray(list) ? list : [];
        writeUserRaw('assignments', JSON.stringify(map));
      } catch (_) {}
    },

    getNoteCanvas(noteId) {
      if (!noteId) return null;
      try {
        const raw = readUserRaw('canvas_map');
        const map = raw ? JSON.parse(raw) : {};
        return map[noteId] || null;
      } catch (_) {
        return null;
      }
    },

    saveNoteCanvas(noteId, payload) {
      if (!noteId) return;
      try {
        const raw = readUserRaw('canvas_map');
        const map = raw ? JSON.parse(raw) : {};
        if (!payload || !payload.dataUrl) {
          delete map[noteId];
        } else {
          map[noteId] = {
            dataUrl: String(payload.dataUrl),
            grid: payload.grid || 'grid',
            updatedAt: Date.now(),
          };
        }
        writeUserRaw('canvas_map', JSON.stringify(map));
      } catch (_) {}
    },

    deleteNoteCanvas(noteId) {
      if (!noteId) return;
      try {
        const raw = readUserRaw('canvas_map');
        const map = raw ? JSON.parse(raw) : {};
        if (map[noteId]) {
          delete map[noteId];
          writeUserRaw('canvas_map', JSON.stringify(map));
        }
      } catch (_) {}
    },

    getAutoReviewState() {
      try {
        const raw = readUserRaw('auto_review');
        return raw ? JSON.parse(raw) : null;
      } catch (_) {
        return null;
      }
    },

    saveAutoReviewState(stateObj) {
      try {
        writeUserRaw('auto_review', JSON.stringify(stateObj || {}));
      } catch (_) {}
    },

    getFsrsCalibration() {
      const st = this.getAutoReviewState();
      return st && st.calibration && typeof st.calibration === 'object' ? st.calibration : null;
    },

    saveFsrsCalibration(cal) {
      const st = this.getAutoReviewState() || {};
      this.saveAutoReviewState({ ...st, calibration: cal || null });
    },

    getDefaultNotificationPrefs() {
      return {
        notifications_blocked: false,
        categories: {
          assignmentDeadline: true,
          studyTimer: true,
          dailyReminder: true,
          muteInAppToasts: false,
        },
      };
    },

    getNotificationPrefs() {
      const def = this.getDefaultNotificationPrefs();
      try {
        const raw = readUserRaw('notif_prefs');
        if (!raw) return def;
        const parsed = JSON.parse(raw);
        return {
          notifications_blocked: Boolean(parsed && parsed.notifications_blocked),
          categories: {
            ...def.categories,
            ...(parsed && parsed.categories ? parsed.categories : {}),
          },
        };
      } catch (_) {
        return def;
      }
    },

    saveNotificationPrefs(patch) {
      const cur = this.getNotificationPrefs();
      const next = {
        notifications_blocked:
          patch && typeof patch.notifications_blocked === 'boolean'
            ? patch.notifications_blocked
            : cur.notifications_blocked,
        categories: {
          ...cur.categories,
          ...(patch && patch.categories ? patch.categories : {}),
        },
      };
      try {
        writeUserRaw('notif_prefs', JSON.stringify(next));
      } catch (_) {}
      return next;
    },

    isNotificationBlocked(category) {
      const prefs = this.getNotificationPrefs();
      if (prefs.notifications_blocked) return true;
      if (category && prefs.categories && prefs.categories[category] === false) return true;
      return false;
    },

    async exportAllData(scopeSubjectId) {
      const allNotes = await this.getAllNotes();
      const allSubjects = this.getSubjects();

      let targetSubjects = allSubjects;
      let targetNotes = allNotes;

      if (scopeSubjectId && scopeSubjectId !== 'all') {
        targetSubjects = allSubjects.filter((s) => s.id === scopeSubjectId);
        targetNotes = allNotes.filter((n) => n.subject === scopeSubjectId);
      }

      const serializedNotes = [];
      for (const n of targetNotes) {
        serializedNotes.push(await this.serializeNoteForExport(n));
      }

      const allWeaknesses = this.getAllWeaknessesMap();
      const allScores = this.getAllScoreRecordsMap();
      let targetWeaknesses = allWeaknesses;
      let targetScores = allScores;

      if (scopeSubjectId && scopeSubjectId !== 'all') {
        targetWeaknesses = allWeaknesses[scopeSubjectId] ? { [scopeSubjectId]: allWeaknesses[scopeSubjectId] } : {};
        targetScores = allScores[scopeSubjectId] ? { [scopeSubjectId]: allScores[scopeSubjectId] } : {};
      }

      return {
        app: 'StudyMateIB',
        version: 3,
        scope: scopeSubjectId && scopeSubjectId !== 'all' ? scopeSubjectId : 'all',
        exportedAt: new Date().toISOString(),
        subjects: targetSubjects,
        notes: serializedNotes,
        weaknesses: targetWeaknesses,
        scoreRecords: targetScores,
      };
    },
  };

  global.StudyApp.Storage = Storage;
})(window);
