import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getFirestore, initializeFirestore, doc, getDoc, setDoc, deleteDoc, collection, getDocs, serverTimestamp, arrayUnion, arrayRemove } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getStorage, ref, uploadBytes, getDownloadURL, deleteObject } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js";
import { firebaseConfig } from "./firebase-config.js";

const USERS = [
  { id: "moga-marian", name: "MOGA MARIAN", admin: true },
  { id: "biri-bianca", name: "BIRI BIANCA" },
  { id: "leancu-costin", name: "LEANCU COSTIN" },
  { id: "bacila-georgiana", name: "BĂCILĂ GEORGIANA" },
  { id: "judele-david", name: "JUDELE DAVID" },
  { id: "ramba-dinu", name: "RAMBA DINU" }
]; 

const GROUPS = [
  { key: "V", label: "Clasa a V-a", sections: ["A", "B", "C"] },
  { key: "VI", label: "Clasa a VI-a", sections: ["A", "B", "C", "D", "E"] },
  { key: "VII", label: "Clasa a VII-a", sections: ["A", "B", "C", "D"] },
  { key: "VIII", label: "Clasa a VIII-a", sections: ["A", "B", "C", "D"] },
  { key: "IX", label: "Clasa a IX-a", sections: ["A", "B", "C", "D", "E"] },
  { key: "X", label: "Clasa a X-a", sections: ["A", "B", "C", "D", "E"] },
  { key: "XI", label: "Clasa a XI-a", sections: ["A", "B", "C", "D", "E"] },
  { key: "XII", label: "Clasa a XII-a", sections: ["A", "B", "C", "D", "E"] }
];

const CATEGORIES = [
  { id: "creativitate", name: "Creativitate", max: 20 },
  { id: "poveste", name: "Povestea Clasei", max: 15 },
  { id: "sustenabilitate", name: "Sustenabilitate și materiale reciclabile", max: 20 },
  { id: "originalitate", name: "Originalitate", max: 15 },
  { id: "detalii", name: "Atenție la detalii", max: 15 },
  { id: "handmade", name: "Gradul de realizare handmade", max: 10 },
  { id: "instalare", name: "Instalare omogenă și siguranță", max: 5 }
];

const app = document.getElementById("app");
const toastEl = document.getElementById("toast");
let db = null;
let storage = null;
let session = sessionStorage.getItem("uid");

const userById = id => USERS.find(u => u.id === id);
const initials = name => name.split(" ").map(w => w[0]).slice(0, 2).join("");
const fmt = n => (Math.round(n * 100) / 100).toString().replace(".", ",");
const classLabel = id => {
  const [g, s] = id.split("-");
  return GROUPS.find(x => x.key === g).label + " " + s;
};

function toast(msg, err) {
  toastEl.textContent = msg;
  toastEl.className = "show" + (err ? " err" : "");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (toastEl.className = ""), 2400);
}

function loading() {
  app.innerHTML = '<div class="loading">Se încarcă…</div>';
}

function initDb() {
  if (firebaseConfig.apiKey.startsWith("PASTE")) return false;
  const fbApp = initializeApp(firebaseConfig);
  db = initializeFirestore(fbApp, { experimentalForceLongPolling: true, useFetchStreams: false }, "default");
  try {
    storage = getStorage(fbApp);
  } catch (e) {
    storage = null;
  }
  return true;
}

function compressImage(file, maxSide = 1400, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      if (width > maxSide || height > maxSide) {
        if (width >= height) {
          height = Math.round((height * maxSide) / width);
          width = maxSide;
        } else {
          width = Math.round((width * maxSide) / height);
          height = maxSide;
        }
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d").drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        blob => (blob ? resolve(blob) : reject(new Error("Compresie eșuată"))),
        "image/jpeg",
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Imagine invalidă"));
    };
    img.src = url;
  });
}

async function fetchAllScores() {
  const snap = await getDocs(collection(db, "scores"));
  return snap.docs.map(d => d.data());
}

function showUsers() {
  session = null;
  sessionStorage.removeItem("uid");
  app.innerHTML = `
    <section class="hero">
      <h1>Decorarea claselor</h1>
      <p>Alege-ți numele ca să intri în jurizare</p>
    </section>
    <div class="users">
      ${USERS.map(u => `
        <button class="user-card ${u.admin ? "admin" : ""}" data-id="${u.id}">
          <span class="avatar">${initials(u.name)}</span><span>${u.name}</span>
        </button>`).join("")}
    </div>`;
  app.querySelectorAll(".user-card").forEach(b => b.addEventListener("click", () => showPin(b.dataset.id)));
}

async function showPin(uid) {
  const user = userById(uid);
  loading();
  let data;
  try {
    const snap = await getDoc(doc(db, "users", uid));
    data = snap.exists() ? snap.data() : {};
  } catch (e) {
    toast("Eroare: " + (e.code || e.message), true);
    return showUsers();
  }
  const setup = !data.pin;
  const st = { length: 4, step: 1, first: "", error: "", value: "" };
  const length = () => (setup ? st.length : data.length || String(data.pin).length);

  function render() {
    const len = length();
    let title, sub;
    if (setup) {
      title = st.step === 1 ? "Setează-ți un pin" : "Confirmă pin-ul";
      sub = st.step === 1 ? "Este prima ta autentificare. Alege un pin pe care să ți-l amintești." : "Introdu din nou același pin.";
    } else {
      title = "Introdu pin-ul";
      sub = "Scrie pin-ul tău ca să continui.";
    }
    app.innerHTML = `
      <button class="back" id="back">← Înapoi</button>
      <div class="panel">
        <div class="avatar">${initials(user.name)}</div>
        <h2>${user.name}</h2>
        <p>${sub}</p>
        ${setup && st.step === 1 ? `
          <div class="seg">
            <button data-len="4" class="${st.length === 4 ? "on" : ""}">4 cifre</button>
            <button data-len="6" class="${st.length === 6 ? "on" : ""}">6 cifre</button>
          </div>` : ""}
        <div class="dots" id="dots">${Array.from({ length: len }, (_, i) => `<span class="${i < st.value.length ? "f" : ""}"></span>`).join("")}</div>
        <input id="pin" class="hidden-input" type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="off" maxlength="${len}" value="${st.value}" aria-label="${title}">
        <p class="error" id="err">${st.error}</p>
        ${setup ? "" : '<p class="forgot">Ai uitat pin-ul? Contactează-l pe Marian ca să ți-l reseteze.</p>'}
      </div>`;
    const input = document.getElementById("pin");
    const dots = document.getElementById("dots");
    document.getElementById("back").addEventListener("click", showUsers);
    dots.addEventListener("click", () => input.focus());
    app.querySelectorAll(".seg button").forEach(b =>
      b.addEventListener("click", () => {
        st.length = Number(b.dataset.len);
        st.value = "";
        st.error = "";
        render();
      })
    );
    input.addEventListener("input", () => {
      input.value = input.value.replace(/\D/g, "").slice(0, len);
      st.value = input.value;
      dots.querySelectorAll("span").forEach((s, i) => s.classList.toggle("f", i < st.value.length));
      document.getElementById("err").textContent = "";
      if (st.value.length === len) submit();
    });
    input.focus();
  }

  function wrong(msg) {
    st.value = "";
    st.error = msg;
    render();
    const dots = document.getElementById("dots");
    dots.classList.add("shake");
  }

  async function submit() {
    const pin = st.value;
    if (setup) {
      if (st.step === 1) {
        st.first = pin;
        st.value = "";
        st.error = "";
        st.step = 2;
        return render();
      }
      if (pin !== st.first) {
        st.step = 1;
        st.first = "";
        return wrong("Pin-urile nu se potrivesc. Încearcă din nou.");
      }
      try {
        await setDoc(doc(db, "users", uid), { pin, length: pin.length, setAt: serverTimestamp() });
      } catch (e) {
        return wrong("Nu am putut salva pin-ul. Încearcă din nou.");
      }
      return enter(uid);
    }
    if (pin === String(data.pin)) return enter(uid);
    wrong("Pin greșit. Încearcă din nou.");
  }

  render();
}

function enter(uid) {
  session = uid;
  sessionStorage.setItem("uid", uid);
  showClasses();
}

async function showClasses() {
  const user = userById(session);
  loading();
  let mine = new Set();
  try {
    const all = await fetchAllScores();
    mine = new Set(all.filter(s => s.user === session).map(s => s.cls));
  } catch (e) {
    toast("Nu am putut încărca punctajele tale", true);
  }
  app.innerHTML = `
    <div class="topbar">
      <div><span class="muted">Autentificat ca</span><strong>${user.name}</strong></div>
      <button class="ghost" id="logout">Ieși din cont</button>
    </div>
    <button class="primary" id="rank">🏆 Clasament</button>
    ${user.admin ? '<button class="admin-btn" id="admin">Panou admin · pin-uri</button>' : ""}
    ${GROUPS.map(g => `
      <section class="group">
        <h3>${g.label}</h3>
        <div class="class-grid">
          ${g.sections.map(s => {
            const id = g.key + "-" + s;
            return `<button class="class-btn ${mine.has(id) ? "done" : ""}" data-cls="${id}" aria-label="${g.label} ${s}">${s}</button>`;
          }).join("")}
        </div>
      </section>`).join("")}
    <p class="legend">Clasele bifate sunt cele pe care le-ai notat deja. Poți reveni oricând să schimbi punctajul.</p>`;
  document.getElementById("logout").addEventListener("click", showUsers);
  document.getElementById("rank").addEventListener("click", showLeaderboard);
  if (user.admin) document.getElementById("admin").addEventListener("click", showAdmin);
  app.querySelectorAll(".class-btn").forEach(b => b.addEventListener("click", () => showScore(b.dataset.cls)));
}

async function showScore(cls) {
  loading();
  const vals = {};
  CATEGORIES.forEach(c => (vals[c.id] = 0));
  let hasSaved = false;
  let photos = [];
  try {
    const [scoreSnap, mediaSnap] = await Promise.all([
      getDoc(doc(db, "scores", session + "_" + cls)),
      getDoc(doc(db, "classMedia", cls))
    ]);
    if (scoreSnap.exists()) {
      hasSaved = true;
      Object.assign(vals, scoreSnap.data().scores);
    }
    if (mediaSnap.exists() && Array.isArray(mediaSnap.data().photos)) {
      photos = mediaSnap.data().photos;
    }
  } catch (e) {
    toast("Nu am putut încărca datele clasei", true);
  }
  const total = () => CATEGORIES.reduce((a, c) => a + (Number(vals[c.id]) || 0), 0);

  app.innerHTML = `
    <div class="score-wrap">
      <button class="back" id="back">← Înapoi la clase</button>
      <div class="score-head">
        <h2>${classLabel(cls)}</h2>
        <p class="muted">Vezi pozele clasei, apoi derulează jos pentru a acorda punctajele.</p>
      </div>

      <section class="photo-box">
        <div class="photo-top">
          <div>
            <h3>Poze clasă <span class="photo-count" id="photo-count">(${photos.length})</span></h3>
            <p class="muted">Pozele încărcate sunt vizibile pentru toți evaluatorii.</p>
          </div>
          <label class="add-photo-btn" id="add-photo-lbl">
            + Adaugă poze
            <input type="file" id="photo-input" accept="image/*" multiple class="hidden-input">
          </label>
        </div>
        <div class="upload-status" id="upload-status"></div>
        <div id="photo-gallery"></div>
      </section>

      <h3 class="score-sec-title">Punctaj pe categorii</h3>
      ${CATEGORIES.map(c => `
        <div class="cat">
          <div class="cat-head"><span>${c.name}</span><span class="max">max ${c.max} p</span></div>
          <div class="cat-ctl">
            <input type="range" min="0" max="${c.max}" step="1" value="${vals[c.id]}" data-id="${c.id}" aria-label="${c.name}">
            <input type="number" min="0" max="${c.max}" step="1" inputmode="numeric" value="${vals[c.id]}" data-id="${c.id}" aria-label="${c.name} puncte">
          </div>
        </div>`).join("")}
      <div class="total-bar">
        <div class="num"><span id="total">${total()}</span> <small>/ 100 p</small></div>
        <div class="score-actions">
          ${hasSaved ? '<button type="button" class="reset-score" id="reset-score">Resetează</button>' : ""}
          <button class="save" id="save">Salvează punctajul</button>
        </div>
      </div>
    </div>
    <div class="lightbox" id="lightbox" hidden>
      <button type="button" class="lb-close" id="lb-close" aria-label="Închide">×</button>
      <button type="button" class="lb-nav lb-prev" id="lb-prev" aria-label="Poză anterioară">‹</button>
      <img id="lb-img" alt="Poză clasă">
      <button type="button" class="lb-nav lb-next" id="lb-next" aria-label="Poză următoare">›</button>
      <div class="lb-counter" id="lb-counter"></div>
    </div>`;

  const galleryEl = document.getElementById("photo-gallery");
  const countEl = document.getElementById("photo-count");
  const statusEl = document.getElementById("upload-status");
  const photoInput = document.getElementById("photo-input");
  const addLbl = document.getElementById("add-photo-lbl");
  const lightbox = document.getElementById("lightbox");
  const lbImg = document.getElementById("lb-img");
  const lbPrev = document.getElementById("lb-prev");
  const lbNext = document.getElementById("lb-next");
  const lbCounter = document.getElementById("lb-counter");
  let lbIndex = 0;

  function openLightbox(idx) {
    if (!photos.length) return;
    lbIndex = (idx + photos.length) % photos.length;
    lbImg.src = photos[lbIndex].url;
    lbCounter.textContent = `${lbIndex + 1} / ${photos.length}`;
    const multi = photos.length > 1;
    lbPrev.hidden = !multi;
    lbNext.hidden = !multi;
    lightbox.hidden = false;
  }

  function closeLightbox() {
    lightbox.hidden = true;
    lbImg.src = "";
  }

  function renderGallery() {
    countEl.textContent = `(${photos.length})`;
    if (!photos.length) {
      galleryEl.innerHTML = '<div class="photo-empty">Încă nu a fost adăugată nicio poză pentru această clasă.</div>';
      return;
    }
    galleryEl.innerHTML = `
      <div class="photo-grid">
        ${photos.map((p, idx) => `
          <div class="photo-item">
            <img src="${p.url}" alt="Poză ${classLabel(cls)} ${idx + 1}" loading="lazy" data-idx="${idx}">
            <button type="button" class="photo-del" data-idx="${idx}" title="Șterge poza" aria-label="Șterge poza">×</button>
          </div>`).join("")}
      </div>`;

    galleryEl.querySelectorAll("img").forEach(img =>
      img.addEventListener("click", () => openLightbox(Number(img.dataset.idx)))
    );

    galleryEl.querySelectorAll(".photo-del").forEach(btn =>
      btn.addEventListener("click", async e => {
        e.stopPropagation();
        const idx = Number(btn.dataset.idx);
        const target = photos[idx];
        if (!target || !confirm("Ștergi această poză?")) return;
        btn.disabled = true;
        try {
          await setDoc(doc(db, "classMedia", cls), { photos: arrayRemove(target) }, { merge: true });
          if (target.path) {
            deleteObject(ref(storage, target.path)).catch(() => {});
          }
          photos = photos.filter((_, i) => i !== idx);
          renderGallery();
          toast("Poză ștearsă");
        } catch (err) {
          btn.disabled = false;
          toast("Nu am putut șterge poza", true);
        }
      })
    );
  }

  renderGallery();

lbPrev.addEventListener("click", e => {
    e.stopPropagation();
    openLightbox(lbIndex - 1);
  });
  lbNext.addEventListener("click", e => {
    e.stopPropagation();
    openLightbox(lbIndex + 1);
  });
  lightbox.addEventListener("click", e => {
    if (e.target === lightbox || e.target.id === "lb-close") {
      closeLightbox();
    }
  });
  const onKeyDown = e => {
    if (lightbox.hidden) return;
    if (e.key === "Escape") closeLightbox();
    else if (e.key === "ArrowLeft") openLightbox(lbIndex - 1);
    else if (e.key === "ArrowRight") openLightbox(lbIndex + 1);
  };
  document.addEventListener("keydown", onKeyDown);
  document.getElementById("back").addEventListener("click", () => document.removeEventListener("keydown", onKeyDown), { once: true });

  photoInput.addEventListener("change", async () => {
    const files = Array.from(photoInput.files || []);
    photoInput.value = "";
    if (!files.length) return;

    photoInput.disabled = true;
    addLbl.classList.add("disabled");
    let uploaded = 0;

    for (let i = 0; i < files.length; i++) {
      statusEl.textContent = `Se încarcă poza ${i + 1} din ${files.length}…`;
      try {
        const blob = await compressImage(files[i]);
        const path = `classes/${cls}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;
        const storageRef = ref(storage, path);
        await uploadBytes(storageRef, blob, { contentType: "image/jpeg" });
        const url = await getDownloadURL(storageRef);
        const entry = { url, path, by: session, at: Date.now() };
        await setDoc(doc(db, "classMedia", cls), { photos: arrayUnion(entry) }, { merge: true });
        photos.push(entry);
        uploaded++;
        renderGallery();
      } catch (err) {
        toast(`Eroare la încărcarea pozei ${i + 1}`, true);
      }
    }

    statusEl.textContent = "";
    photoInput.disabled = false;
    addLbl.classList.remove("disabled");
    if (uploaded) toast(uploaded === 1 ? "Poză adăugată" : `${uploaded} poze adăugate`);
  });

  const totalEl = document.getElementById("total");
  const clamp = (c, v) => Math.min(c.max, Math.max(0, Math.round(v)));
  CATEGORIES.forEach(c => {
    const range = app.querySelector(`input[type=range][data-id="${c.id}"]`);
    const num = app.querySelector(`input[type=number][data-id="${c.id}"]`);
    range.addEventListener("input", () => {
      vals[c.id] = Number(range.value);
      num.value = vals[c.id];
      totalEl.textContent = total();
    });
    num.addEventListener("input", () => {
      if (num.value === "") {
        vals[c.id] = 0;
      } else {
        const v = clamp(c, parseFloat(num.value));
        vals[c.id] = isNaN(v) ? 0 : v;
        if (String(v) !== num.value) num.value = v;
      }
      range.value = vals[c.id];
      totalEl.textContent = total();
    });
    num.addEventListener("blur", () => (num.value = vals[c.id]));
  });
  document.getElementById("back").addEventListener("click", showClasses);
  const resetBtn = document.getElementById("reset-score");
  if (resetBtn) {
    resetBtn.addEventListener("click", async () => {
      if (!confirm("Resetezi punctajul acordat pentru " + classLabel(cls) + "?")) return;
      resetBtn.disabled = true;
      const saveBtn = document.getElementById("save");
      if (saveBtn) saveBtn.disabled = true;
      try {
        await deleteDoc(doc(db, "scores", session + "_" + cls));
        toast("Punctaj resetat");
        showClasses();
      } catch (err) {
        resetBtn.disabled = false;
        if (saveBtn) saveBtn.disabled = false;
        toast("Nu am putut reseta punctajul. Încearcă din nou.", true);
      }
    });
  }
  document.getElementById("save").addEventListener("click", async e => {
    e.target.disabled = true;
    if (resetBtn) resetBtn.disabled = true;
    try {
      await setDoc(doc(db, "scores", session + "_" + cls), {
        user: session,
        cls,
        scores: { ...vals },
        updatedAt: serverTimestamp()
      });
      toast("Punctaj salvat");
      showClasses();
    } catch (err) {
      e.target.disabled = false;
      if (resetBtn) resetBtn.disabled = false;
      toast("Nu am putut salva. Încearcă din nou.", true);
    }
  });
}

async function showLeaderboard() {
  loading();
  let all;
  try {
    all = await fetchAllScores();
  } catch (e) {
    toast("Nu am putut încărca clasamentul", true);
    return showClasses();
  }
  const byClass = {};
  all.forEach(s => (byClass[s.cls] = byClass[s.cls] || []).push(s));
  const rows = Object.entries(byClass).map(([cls, list]) => {
    const n = list.length;
    const avgs = CATEGORIES.map(c => list.reduce((a, s) => a + (Number(s.scores[c.id]) || 0), 0) / n);
    return { cls, n, avgs, total: avgs.reduce((a, b) => a + b, 0) };
  }).sort((a, b) => b.total - a.total);

  const GIMNAZIU_KEYS = new Set(["V", "VI", "VII", "VIII"]);
  const sections = [
    {
      title: "Gimnaziu",
      sub: "Clasele V – VIII",
      items: rows.filter(r => GIMNAZIU_KEYS.has(r.cls.split("-")[0]))
    },
    {
      title: "Liceu",
      sub: "Clasele IX – XII",
      items: rows.filter(r => !GIMNAZIU_KEYS.has(r.cls.split("-")[0]))
    }
  ];
  const prizes = ["🏆 Premiul I", "🥈 Premiul II", "🥉 Premiul III"];

  const renderBoard = items => items.length ? `<div class="board">${items.map((r, i) => `
    <article class="rank-card ${i === 0 ? "top1" : ""}">
      <div class="rank-top">
        <div class="pos">${i + 1}</div>
        <div class="rank-name">
          <div class="rank-title">
            <h3>${classLabel(r.cls)}</h3>
            ${i < 3 ? `<span class="prize p${i + 1}">${prizes[i]}</span>` : ""}
          </div>
          <span>${r.n} din ${USERS.length} evaluatori</span>
        </div>
        <div class="rank-total">${fmt(r.total)}<small>din 100 p</small></div>
      </div>
      <div class="bars">
        ${CATEGORIES.map((c, k) => `
          <div class="bar-row">
            <span>${c.name}</span>
            <div class="track"><div class="fill" style="width:${(r.avgs[k] / c.max) * 100}%"></div></div>
            <b>${fmt(r.avgs[k])} / ${c.max}</b>
          </div>`).join("")}
      </div>
    </article>`).join("")}</div>` : '<div class="empty">Încă nu a fost acordat niciun punctaj la această categorie.</div>';

  app.innerHTML = `
    <div class="topbar">
      <button class="back" id="back" style="margin:0">← Înapoi la clase</button>
      <button class="ghost" id="refresh">Reîncarcă</button>
    </div>
    <section class="hero" style="margin-bottom:24px;text-align:left">
      <h1 style="font-size:clamp(2rem,5vw,2.8rem)">Clasament</h1>
      <p>Media punctajelor acordate de evaluatori, împărțită pe Gimnaziu și Liceu.</p>
    </section>
    ${sections.map(sec => `
      <section class="board-sec">
        <div class="sec-head">
          <h2>${sec.title}</h2>
          <span class="muted">${sec.sub}</span>
        </div>
        ${renderBoard(sec.items)}
      </section>`).join("")}`;
  document.getElementById("back").addEventListener("click", showClasses);
  document.getElementById("refresh").addEventListener("click", showLeaderboard);
}

async function showAdmin() {
  loading();
  let pins = {};
  try {
    const snap = await getDocs(collection(db, "users"));
    snap.docs.forEach(d => (pins[d.id] = d.data()));
  } catch (e) {
    toast("Nu am putut încărca pin-urile", true);
    return showClasses();
  }
  app.innerHTML = `
    <div class="topbar"><button class="back" id="back" style="margin:0">← Înapoi la clase</button></div>
    <section class="hero" style="margin-bottom:10px;text-align:left">
      <h1 style="font-size:clamp(2rem,5vw,2.8rem)">Panou admin</h1>
      <p>Resetezi un pin, iar la următoarea autentificare persoana își setează unul nou.</p>
    </section>
    <div class="admin-list">
      ${USERS.map(u => {
        const p = pins[u.id] && pins[u.id].pin;
        return `
        <div class="admin-row">
          <div class="avatar" style="width:42px;height:42px;font-size:.95rem">${initials(u.name)}</div>
          <div class="who">${u.name}</div>
          <div class="pin-val ${p ? "" : "none"}">${p ? p : "nesetat"}</div>
          <button class="reset" data-id="${u.id}" ${p ? "" : "disabled"}>Resetează</button>
        </div>`;
      }).join("")}
    </div>`;
  document.getElementById("back").addEventListener("click", showClasses);
  app.querySelectorAll(".reset").forEach(b =>
    b.addEventListener("click", async () => {
      const u = userById(b.dataset.id);
      if (!confirm("Resetezi pin-ul pentru " + u.name + "?")) return;
      try {
        await deleteDoc(doc(db, "users", u.id));
        toast("Pin resetat pentru " + u.name);
        showAdmin();
      } catch (e) {
        toast("Nu am putut reseta pin-ul", true);
      }
    })
  );
}

function setupLights() {
  const box = document.querySelector(".lights");
  const colors = ["#d62839", "#f0c869", "#3fa37a", "#4aa3ff", "#ff8a3d"];
  const n = Math.ceil(window.innerWidth / 54);
  box.innerHTML = "";
  for (let i = 0; i < n; i++) {
    const el = document.createElement("i");
    const c = colors[i % colors.length];
    const x = (i + 0.5) / n;
    el.style.left = x * 100 + "%";
    el.style.top = 10 + Math.sin(x * Math.PI) * 10 + "px";
    el.style.background = c;
    el.style.boxShadow = `0 0 14px 3px ${c}`;
    el.style.animationDelay = (i % 5) * 0.55 + "s";
    box.appendChild(el);
  }
}

function setupSnow() {
  const canvas = document.getElementById("snow");
  const ctx = canvas.getContext("2d");
  let w, h, flakes;
  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
    flakes = Array.from({ length: Math.round(w / 18) }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 2 + 0.6,
      v: Math.random() * 0.6 + 0.25,
      d: Math.random() * Math.PI * 2
    }));
  }
  function tick() {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(255,255,255,.75)";
    flakes.forEach(f => {
      f.y += f.v;
      f.d += 0.01;
      f.x += Math.sin(f.d) * 0.35;
      if (f.y > h + 4) {
        f.y = -4;
        f.x = Math.random() * w;
      }
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    });
    requestAnimationFrame(tick);
  }
  resize();
  window.addEventListener("resize", () => {
    resize();
    setupLights();
  });
  tick();
}

setupLights();
setupSnow();

if (!initDb()) {
  app.innerHTML = `
    <div class="panel">
      <h2>Configurare lipsă</h2>
      <p>Completează datele Firebase în fișierul <b>firebase-config.js</b>, apoi reîncarcă pagina.</p>
    </div>`;
} else if (session && userById(session)) {
  showClasses();
} else {
  showUsers();
}
