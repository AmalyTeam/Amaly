// ============================================================
//  AMALY — auth.js  (v2 — final)
//  تسجيل الدخول + Firestore + نتايج + فيدباك + أمان
// ============================================================

import { auth, db, storage, googleProvider } from "./firebase.js";

import {
  signInWithPopup, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.8.1/firebase-auth.js";

import {
  doc, setDoc, getDoc, updateDoc,
  collection, addDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.8.1/firebase-firestore.js";

import {
  ref, uploadBytes, getDownloadURL
} from "https://www.gstatic.com/firebasejs/11.8.1/firebase-storage.js";


// ════════════════════════════════════════════════════════════
//  HELPERS (داخلي)
// ════════════════════════════════════════════════════════════

function _uid() {
  return auth.currentUser?.uid || localStorage.getItem("amalyUserId") || null;
}

function _fillUI(data) {
  if (!data) return;

  // ── الاسم ──
  const nameEl = document.getElementById("display-name");
  if (nameEl) nameEl.innerText = data.name || "";

  // ── رقم الموبايل / الإيميل ──
  const phoneEl = document.getElementById("home-phone-display");
  if (phoneEl) phoneEl.innerText = data.phone || data.email || "";

  // ── الصورة ──
  if (data.photoURL) {
    ["avatar-preview","home-avatar-img"].forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.src = data.photoURL; el.style.display = "block"; }
    });
    ["avatar-placeholder","home-avatar-placeholder"].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.style.display = "none";
    });
  }

  // ── حفظ محلي ──
  if (data.uid)  localStorage.setItem("amalyUserId",   data.uid);
  if (data.name) localStorage.setItem("amalyUserName", data.name);
}

async function _uploadAvatar(userId, file) {
  const ext     = file.name.split(".").pop() || "jpg";
  const storRef = ref(storage, `avatars/${userId}.${ext}`);
  await uploadBytes(storRef, file);
  return getDownloadURL(storRef);
}


// ════════════════════════════════════════════════════════════
//  1. مراقبة حالة الدخول — بيحمّل بيانات المستخدم تلقائياً
// ════════════════════════════════════════════════════════════

onAuthStateChanged(auth, async (user) => {
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists()) {
      _fillUI(snap.data());
      // لو كان في شاشة register أو splash، روّح للهوم
      const activeScreen = document.querySelector(".screen:not(.hidden)");
      if (activeScreen && ["splash","register"].includes(activeScreen.id)) {
        if (typeof go === "function") go(activeScreen.id, "home");
      }
    }
  } catch(e) { console.warn("onAuthStateChanged fetch error:", e); }
});


// ════════════════════════════════════════════════════════════
//  2. تسجيل الدخول اليدوي (اسم + تليفون)
// ════════════════════════════════════════════════════════════

window.manualLogin = async function () {
  const nameInput  = document.getElementById("uName");
  const phoneInput = document.getElementById("uPhone");
  const name  = nameInput?.value?.trim()  || "";
  const phone = phoneInput?.value?.trim() || "";

  if (!name || name.split(" ").filter(Boolean).length < 2) {
    alert("من فضلك اكتب اسمك ثلاثي كامل (الاسم + اسم الأب + العيلة)");
    return;
  }
  if (!phone || phone.length < 10) {
    alert("من فضلك اكتب رقم تليفون صحيح");
    return;
  }

  const userId = "manual_" + phone.replace(/\D/g, "");

  const userData = {
    uid:       userId,
    name,
    phone,
    email:     "",
    photoURL:  null,
    provider:  "manual",
    joinedAt:  serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  // ── رفع الصورة لو موجودة ──
  const avatarInput = document.getElementById("avatar-input");
  if (avatarInput?.files?.[0]) {
    try {
      userData.photoURL = await _uploadAvatar(userId, avatarInput.files[0]);
    } catch(e) { console.warn("avatar upload failed:", e); }
  }

  try {
    await setDoc(doc(db, "users", userId), userData, { merge: true });
  } catch(e) { console.error("manualLogin Firestore error:", e); }

  _fillUI(userData);
  if (typeof go === "function") go("register", "home");
};


// ════════════════════════════════════════════════════════════
//  3. تسجيل الدخول بـ Google
// ════════════════════════════════════════════════════════════

window.googleLogin = async function () {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const user   = result.user;

    const snap = await getDoc(doc(db, "users", user.uid));

    if (!snap.exists()) {
      // مستخدم جديد — احفظ بياناته
      await setDoc(doc(db, "users", user.uid), {
        uid:       user.uid,
        name:      user.displayName || "",
        email:     user.email       || "",
        photoURL:  user.photoURL    || null,
        phone:     "",
        provider:  "google",
        joinedAt:  serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (typeof go === "function") go("register", "add-phone");
    } else {
      _fillUI(snap.data());
      if (typeof go === "function") go("register", "home");
    }
  } catch(err) {
    if (err.code !== "auth/popup-closed-by-user") {
      console.error("googleLogin error:", err);
      alert("حصل خطأ في تسجيل الدخول بـ Google. جرب تاني!");
    }
  }
};


// ════════════════════════════════════════════════════════════
//  4. حفظ / تخطي رقم التليفون بعد Google login
// ════════════════════════════════════════════════════════════

window.saveGooglePhone = async function () {
  const phone = document.getElementById("gPhone")?.value?.trim() || "";
  const user  = auth.currentUser;
  if (!user) return;

  if (phone) {
    try {
      await updateDoc(doc(db, "users", user.uid), {
        phone,
        updatedAt: serverTimestamp(),
      });
    } catch(e) { console.warn("saveGooglePhone error:", e); }
  }

  const snap = await getDoc(doc(db, "users", user.uid));
  if (snap.exists()) _fillUI(snap.data());
  if (typeof go === "function") go("add-phone", "home");
};

window.skipGooglePhone = async function () {
  const user = auth.currentUser;
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists()) _fillUI(snap.data());
  } catch(e) {}
  if (typeof go === "function") go("add-phone", "home");
};


// ════════════════════════════════════════════════════════════
//  5. تسجيل الخروج
// ════════════════════════════════════════════════════════════

window.logoutUser = async function () {
  const msg = (typeof t === "function" && t("confirmLogout")) || "هتمسح بياناتك ونتايجك. متأكد؟";
  if (!confirm(msg)) return;
  try { await signOut(auth); } catch(_) {}
  localStorage.clear();
  location.reload();
};


// ════════════════════════════════════════════════════════════
//  6. حفظ نتيجة الاختبار في Firestore
//  الاستخدام من script.js:
//    await window.saveTestResult("college", { title: "IT", scores: {...} });
//    await window.saveTestResult("skills",  { title: "مطور", sub: "Developer", ... });
// ════════════════════════════════════════════════════════════

window.saveTestResult = async function (type, resultData) {
  const userId = _uid();
  if (!userId) return;

  const payload = {
    ...resultData,
    type,
    savedAt: serverTimestamp(),
  };

  try {
    // حفظ في: users/{uid}/results/{type}
    await setDoc(doc(db, "users", userId, "results", type), payload, { merge: true });

    // تحديث خلاصة في document الرئيسي
    await updateDoc(doc(db, "users", userId), {
      [`lastResult_${type}`]: resultData.title || resultData.name || "",
      updatedAt: serverTimestamp(),
    }).catch(() => {}); // قد يكون manual user بدون updateDoc

    console.log(`✅ تم حفظ نتيجة ${type} في Firestore`);
  } catch(err) {
    console.warn("saveTestResult error (non-blocking):", err);
  }
};


// ════════════════════════════════════════════════════════════
//  7. جيب نتيجة اختبار سابقة
//  const result = await window.getTestResult("college");
// ════════════════════════════════════════════════════════════

window.getTestResult = async function (type) {
  const userId = _uid();
  if (!userId) return null;
  try {
    const snap = await getDoc(doc(db, "users", userId, "results", type));
    return snap.exists() ? snap.data() : null;
  } catch(err) {
    console.warn("getTestResult error:", err);
    return null;
  }
};


// ════════════════════════════════════════════════════════════
//  8. حفظ الفيدباك في Firestore
//  يُستدعى داخل _submitFeedback() في script.js
// ════════════════════════════════════════════════════════════

// نحتفظ بدالة script.js الأصلية ونضيف حفظ Cloud
const _origSaveFeedback = window._saveFeedback;
window._saveFeedback = function (entry) {
  // الأصلية: تحفظ محلياً في localStorage
  if (typeof _origSaveFeedback === "function") _origSaveFeedback(entry);

  // Cloud: حفظ في Firestore بدون انتظار
  const userId = _uid();
  addDoc(collection(db, "feedback"), {
    userId:    userId || "anonymous",
    stars:     entry.stars  || 0,
    type:      entry.type   || "",
    text:      entry.text   || "",
    createdAt: serverTimestamp(),
  }).catch(e => console.warn("feedback cloud save error:", e));
};


// ════════════════════════════════════════════════════════════
//  9. رفع / تحديث صورة البروفايل
//  window.updateAvatar(file) — من أي مكان
// ════════════════════════════════════════════════════════════

window.updateAvatar = async function (file) {
  const userId = _uid();
  if (!userId || !file) return;
  try {
    const url = await _uploadAvatar(userId, file);

    // تحديث Firestore (Google users)
    if (auth.currentUser) {
      await updateDoc(doc(db, "users", userId), {
        photoURL: url,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }

    // تحديث واجهة المستخدم
    ["avatar-preview","home-avatar-img"].forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.src = url; el.style.display = "block"; }
    });
    ["avatar-placeholder","home-avatar-placeholder"].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.style.display = "none";
    });

    return url;
  } catch(err) {
    console.error("updateAvatar error:", err);
  }
};


// ════════════════════════════════════════════════════════════
//  10. ربط _saveToHistory بـ Firestore
//  script.js بيستخدم _saveToHistory داخلياً — هنعمل override
// ════════════════════════════════════════════════════════════

// ننتظر script.js يحمّل الدالة الأصلية ثم نلفّها
window.addEventListener("load", () => {
  const _origSaveToHistory = window._saveToHistory;
  if (typeof _origSaveToHistory !== "function") return;

  window._saveToHistory = function (entry) {
    // الأصلية: localStorage
    _origSaveToHistory(entry);

    // Cloud: حفظ في Firestore بدون انتظار
    const userId = _uid();
    if (!userId) return;
    addDoc(collection(db, "users", userId, "history"), {
      ...entry,
      savedAt: serverTimestamp(),
    }).catch(e => console.warn("history cloud save error:", e));
  };
});
