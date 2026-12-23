const STORAGE_KEY = "archivestream_v2_state";
const LEGACY_FAVS_KEY = "archive_stream_list";
const LEGACY_PROG_KEY = "archive_stream_progress";
const ARCHIVE_BASE = "https://archive.org";
const PROXY_BASE = "https://api.allorigins.win/raw?url=";

let appState = loadAppState();
let currentCategory = "all";
let currentItem = null;
let playlistTracks = [];
let currentTrackIdx = 0;
let isAudioOnlyVideo = false;
let playbackSpeed = 1;
let activeMediaEl = null;
let wakeLock = null;
let selectedEmoji = "🖖";

let audioCtx = null;
let delayNode = null;
let mediaSourceNode = null;
let delayAttachedToEl = null;

function loadAppState() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (parsed && parsed.profiles && parsed.activeProfileId) return parsed;
  } catch (e) {}
  return {
    activeProfileId: "prof_default",
    profiles: {
      prof_default: {
        id: "prof_default",
        name: "Captain",
        emoji: "🖖",
        favorites: [],
        progress: {}
      }
    },
    settings: {
      themeMode: "auto",
      accentColor: "#e4007c",
      lcarsUnlocked: false,
      useCorsProxy: true
    }
  };
}

function saveAppState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
}

function getActiveProfile() {
  return appState.profiles[appState.activeProfileId] || Object.values(appState.profiles)[0];
}

function getProgressMap() {
  return getActiveProfile().progress || {};
}

function saveProgress(id, data) {
  const prof = getActiveProfile();
  prof.progress = prof.progress || {};
  prof.progress[id] = { ...data, updatedAt: Date.now() };
  saveAppState();
}

function isFavorite(id) {
  return (getActiveProfile().favorites || []).some(f => f.identifier === id);
}

function toggleFavorite(item) {
  const prof = getActiveProfile();
  prof.favorites = prof.favorites || [];
  const idx = prof.favorites.findIndex(f => f.identifier === item.identifier);
  if (idx >= 0) {
    prof.favorites.splice(idx, 1);
  } else {
    prof.favorites.unshift(item);
  }
  saveAppState();
  updateFavBtn();
}

function applyThemeAndAccent() {
  const { themeMode, accentColor, lcarsUnlocked } = appState.settings;
  document.body.classList.remove("theme-christmas", "theme-lcars");

  if (themeMode === "lcars") {
    document.body.classList.add("theme-lcars");
  } else if (themeMode === "auto" && new Date().getMonth() === 11) {
    document.body.classList.add("theme-christmas");
  } else {
    document.documentElement.style.setProperty("--accent", accentColor || "#e4007c");
    document.documentElement.style.setProperty("--accent-hover", accentColor || "#ff1e96");
  }

  const engageBtn = document.getElementById("engageBtn");
  engageBtn.textContent = themeMode === "lcars" ? "🖖 LCARS Active" : (lcarsUnlocked ? "🖖 LCARS" : "🖖 Engage!");
  engageBtn.classList.toggle("btn-primary", themeMode === "lcars");

  const prof = getActiveProfile();
  document.getElementById("activeProfileEmoji").textContent = prof.emoji;
  document.getElementById("activeProfileName").textContent = prof.name;
}

document.getElementById("engageBtn").onclick = () => {
  appState.settings.lcarsUnlocked = true;
  appState.settings.themeMode = appState.settings.themeMode === "lcars" ? "auto" : "lcars";
  saveAppState();
  applyThemeAndAccent();
  if (appState.settings.themeMode === "lcars") {
    alert("🖖 LCARS Tactical Interface Engaged! Tracy fixar biffen!");
  }
};

function renderProfileGrid() {
  const grid = document.getElementById("profileGrid");
  grid.innerHTML = "";
  const list = Object.values(appState.profiles);

  list.forEach(prof => {
    const card = document.createElement("div");
    card.className = "profile-card" + (prof.id === appState.activeProfileId ? " active" : "");

    const emojiSpan = document.createElement("span");
    emojiSpan.className = "profile-emoji";
    emojiSpan.textContent = prof.emoji;

    const nameDiv = document.createElement("div");
    nameDiv.style.fontWeight = "700";
    nameDiv.textContent = prof.name;

    const countDiv = document.createElement("div");
    countDiv.style.fontSize = "0.75rem";
    countDiv.style.color = "var(--muted)";
    countDiv.textContent = `${(prof.favorites || []).length} saved`;

    card.appendChild(emojiSpan);
    card.appendChild(nameDiv);
    card.appendChild(countDiv);

    if (list.length > 1) {
      const delBtn = document.createElement("button");
      delBtn.className = "btn btn-sm";
      delBtn.style.marginTop = "6px";
      delBtn.style.padding = "2px 8px";
      delBtn.style.fontSize = "0.7rem";
      delBtn.textContent = "Delete";
      delBtn.onclick = e => {
        e.stopPropagation();
        if (confirm(`Delete profile "${prof.name}"?`)) {
          delete appState.profiles[prof.id];
          if (appState.activeProfileId === prof.id) {
            appState.activeProfileId = Object.keys(appState.profiles)[0];
          }
          saveAppState();
          applyThemeAndAccent();
          renderProfileGrid();
          loadCategory(currentCategory);
        }
      };
      card.appendChild(delBtn);
    }

    card.onclick = () => {
      appState.activeProfileId = prof.id;
      saveAppState();
      applyThemeAndAccent();
      renderProfileGrid();
      loadCategory(currentCategory);
    };

    grid.appendChild(card);
  });
}

function openSettings() {
  renderProfileGrid();
  document.getElementById("corsProxyToggle").checked = appState.settings.useCorsProxy !== false;
  document.getElementById("customColorPicker").value = appState.settings.accentColor || "#e4007c";
  document.getElementById("settingsStatusMsg").textContent = "";
  document.getElementById("settingsModal").classList.add("open");
}

document.getElementById("profileSwitcherBtn").onclick = openSettings;
document.getElementById("openSettingsBtn").onclick = openSettings;
document.getElementById("closeSettingsBtn").onclick = () => {
  document.getElementById("settingsModal").classList.remove("open");
};

document.querySelectorAll(".emoji-opt").forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll(".emoji-opt").forEach(x => x.classList.remove("selected"));
    btn.classList.add("selected");
    selectedEmoji = btn.dataset.emoji;
  };
});

document.getElementById("createProfileBtn").onclick = () => {
  const inp = document.getElementById("newProfileName");
  const name = inp.value.trim();
  if (!name) return;
  const id = "prof_" + Date.now();
  appState.profiles[id] = { id, name, emoji: selectedEmoji, favorites: [], progress: {} };
  appState.activeProfileId = id;
  inp.value = "";
  saveAppState();
  applyThemeAndAccent();
  renderProfileGrid();
  loadCategory(currentCategory);
};

document.getElementById("themeAutoBtn").onclick = () => {
  appState.settings.themeMode = "auto";
  saveAppState();
  applyThemeAndAccent();
};
document.getElementById("themeStandardBtn").onclick = () => {
  appState.settings.themeMode = "standard";
  saveAppState();
  applyThemeAndAccent();
};
document.getElementById("themeLcarsBtn").onclick = () => {
  appState.settings.lcarsUnlocked = true;
  appState.settings.themeMode = "lcars";
  saveAppState();
  applyThemeAndAccent();
};

document.querySelectorAll(".swatch").forEach(sw => {
  sw.onclick = () => {
    appState.settings.accentColor = sw.dataset.color;
    if (appState.settings.themeMode === "lcars") appState.settings.themeMode = "standard";
    saveAppState();
    applyThemeAndAccent();
  };
});

document.getElementById("customColorPicker").oninput = e => {
  appState.settings.accentColor = e.target.value;
  appState.settings.themeMode = "standard";
  saveAppState();
  applyThemeAndAccent();
};

document.getElementById("corsProxyToggle").onchange = e => {
  appState.settings.useCorsProxy = e.target.checked;
  saveAppState();
};

document.getElementById("migrateLegacyBtn").onclick = () => {
  const st = document.getElementById("settingsStatusMsg");
  try {
    const oldF = JSON.parse(localStorage.getItem(LEGACY_FAVS_KEY) || "null") || [];
    const oldP = JSON.parse(localStorage.getItem(LEGACY_PROG_KEY) || "{}");
    const prof = getActiveProfile();
    let fc = 0;
    let pc = 0;

    if (Array.isArray(oldF)) {
      oldF.forEach(it => {
        if (it && it.identifier && !prof.favorites.some(f => f.identifier === it.identifier)) {
          prof.favorites.push(it);
          fc++;
        }
      });
    }
    if (oldP && typeof oldP === "object") {
      Object.entries(oldP).forEach(([k, v]) => {
        if (!prof.progress[k]) {
          prof.progress[k] = v;
          pc++;
        }
      });
    }
    saveAppState();
    renderProfileGrid();
    loadCategory(currentCategory);
    st.textContent = `✅ Imported ${fc} favorites & ${pc} watch history items into "${prof.name}"!`;
  } catch (e) {
    st.textContent = "⚠️ No legacy data found.";
  }
};

document.getElementById("exportDataBtn").onclick = () => {
  const blob = new Blob([JSON.stringify(appState, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `archivestream-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
};

document.getElementById("importDataBtn").onclick = () => {
  document.getElementById("importFileInput").click();
};

document.getElementById("importFileInput").onchange = e => {
  const f = e.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const d = JSON.parse(r.result);
      if (d && d.profiles) {
        appState = d;
        saveAppState();
        applyThemeAndAccent();
        renderProfileGrid();
        loadCategory(currentCategory);
        document.getElementById("settingsStatusMsg").textContent = "✅ Backup restored!";
      }
    } catch (err) {
      document.getElementById("settingsStatusMsg").textContent = "❌ Invalid JSON file.";
    }
  };
  r.readAsText(f);
};

const CATEGORY_CONFIG = {
  all: { query: "collection:(feature_films OR classic_tv) AND mediatype:(movies)", sort: "downloads+desc", title: "🔥 Featured Movies & TV" },
  movies: { query: "collection:(feature_films) AND mediatype:(movies)", sort: "downloads+desc", title: "🎬 Popular Movies" },
  tv: { query: "collection:(classic_tv OR television) AND mediatype:(movies)", sort: "downloads+desc", title: "📺 Classic TV Shows" },
  audiobooks: { query: "collection:(librivoxaudio OR audio_bookspoetry) AND mediatype:(audio)", sort: "downloads+desc", title: "🎧 Audiobooks" },
  recent: { query: "collection:(feature_films OR classic_tv OR librivoxaudio) AND mediatype:(movies OR audio)", sort: "publicdate+desc", title: "🆕 Recent Releases" }
};

async function fetchCatalog(query, sort = "downloads+desc") {
  const url = `${ARCHIVE_BASE}/advancedsearch.php?q=${encodeURIComponent(query)}&fl[]=identifier&fl[]=title&fl[]=year&fl[]=mediatype&fl[]=creator&sort[]=${sort}&rows=24&page=1&output=json`;
  const res = await fetch(url);
  const data = await res.json();
  return (data.response && data.response.docs) || [];
}

function createCard(item, prog = null) {
  const card = document.createElement("div");
  card.className = "card";
  const img = document.createElement("img");
  img.className = "card-thumb";
  img.src = `${ARCHIVE_BASE}/services/img/${encodeURIComponent(item.identifier)}`;
  img.loading = "lazy";
  card.appendChild(img);

  if (prog && prog.duration > 0) {
    const pct = Math.min(100, Math.round((prog.time / prog.duration) * 100));
    const barWrap = document.createElement("div");
    barWrap.className = "progress-bar-wrap";
    const barFill = document.createElement("div");
    barFill.className = "progress-bar-fill";
    barFill.style.width = `${pct}%`;
    barWrap.appendChild(barFill);
    card.appendChild(barWrap);
  }

  const body = document.createElement("div");
  body.className = "card-body";
  const titleDiv = document.createElement("div");
  titleDiv.className = "card-title";
  titleDiv.textContent = item.title || item.identifier;

  const metaDiv = document.createElement("div");
  metaDiv.className = "card-meta";
  const yearSpan = document.createElement("span");
  yearSpan.textContent = item.year || "";
  const typeSpan = document.createElement("span");
  typeSpan.textContent = item.mediatype === "audio" ? "🎧 Audio" : "🎬 Video";

  metaDiv.appendChild(yearSpan);
  metaDiv.appendChild(typeSpan);
  body.appendChild(titleDiv);
  body.appendChild(metaDiv);
  card.appendChild(body);

  card.onclick = () => openItem(item.identifier, item.title || item.identifier, item.year || "", item.mediatype || "movies", "Catalog");
  return card;
}

async function loadCategory(cat) {
  currentCategory = cat;
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.dataset.cat === cat));
  const main = document.getElementById("mainContent");
  main.innerHTML = "";
  const progMap = getProgressMap();

  if (cat === "all") {
    const cw = Object.values(progMap)
      .filter(p => p && p.identifier && p.time > 5)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, 6);
    if (cw.length) {
      const cwHead = document.createElement("div");
      cwHead.className = "section-header";
      const cwTitle = document.createElement("h2");
      cwTitle.textContent = `⏯️ Continue Watching (${getActiveProfile().name})`;
      cwHead.appendChild(cwTitle);
      main.appendChild(cwHead);

      const cwGrid = document.createElement("div");
      cwGrid.className = "grid";
      cw.forEach(p => cwGrid.appendChild(createCard(p, p)));
      main.appendChild(cwGrid);
    }
  }

  if (cat === "mylist") {
    const favs = getActiveProfile().favorites || [];
    const head = document.createElement("div");
    head.className = "section-header";
    const h2 = document.createElement("h2");
    h2.textContent = `★ ${getActiveProfile().name}'s My List (${favs.length})`;
    head.appendChild(h2);
    main.appendChild(head);

    if (!favs.length) {
      const empty = document.createElement("p");
      empty.style.color = "var(--muted)";
      empty.textContent = "No favorites saved in this profile yet. Open any title and tap Add to My List!";
      main.appendChild(empty);
      return;
    }
    const grid = document.createElement("div");
    grid.className = "grid";
    favs.forEach(f => grid.appendChild(createCard(f, progMap[f.identifier])));
    main.appendChild(grid);
    return;
  }

  const cfg = CATEGORY_CONFIG[cat] || CATEGORY_CONFIG.all;
  const head = document.createElement("div");
  head.className = "section-header";
  const h2 = document.createElement("h2");
  h2.textContent = cfg.title;
  head.appendChild(h2);
  main.appendChild(head);

  const grid = document.createElement("div");
  grid.className = "grid";
  const loadingMsg = document.createElement("p");
  loadingMsg.style.color = "var(--muted)";
  loadingMsg.textContent = "Loading Archive.org catalog...";
  grid.appendChild(loadingMsg);
  main.appendChild(grid);

  try {
    const docs = await fetchCatalog(cfg.query, cfg.sort);
    grid.innerHTML = "";
    docs.forEach(d => grid.appendChild(createCard(d, progMap[d.identifier])));
  } catch (e) {
    loadingMsg.textContent = "Failed to load catalog.";
  }
}

document.querySelectorAll(".tab").forEach(t => {
  t.onclick = () => loadCategory(t.dataset.cat);
});

document.getElementById("homeLogo").onclick = () => {
  document.getElementById("searchInput").value = "";
  loadCategory("all");
};

document.getElementById("searchForm").onsubmit = async e => {
  e.preventDefault();
  const q = document.getElementById("searchInput").value.trim();
  if (!q) return loadCategory("all");

  const m = q.match(/archive\.org\/(?:details|download)\/([^/?#]+)/i);
  if (m) return openItem(m[1], m[1], "", "movies", "Link");

  const main = document.getElementById("mainContent");
  main.innerHTML = "";
  const head = document.createElement("div");
  head.className = "section-header";
  const h2 = document.createElement("h2");
  h2.textContent = `🔍 Search Results for "${q}"`;
  head.appendChild(h2);
  main.appendChild(head);

  const grid = document.createElement("div");
  grid.className = "grid";
  const msg = document.createElement("p");
  msg.style.color = "var(--muted)";
  msg.textContent = "Searching...";
  grid.appendChild(msg);
  main.appendChild(grid);

  try {
    const docs = await fetchCatalog(`(${q}) AND mediatype:(movies OR audio)`);
    const pm = getProgressMap();
    grid.innerHTML = "";
    if (!docs.length) {
      msg.textContent = "No playable video or audio results found.";
      grid.appendChild(msg);
      return;
    }
    docs.forEach(d => grid.appendChild(createCard(d, pm[d.identifier])));
  } catch (err) {
    msg.textContent = "Search failed.";
  }
};

function encodeArchivePath(p) {
  return p.split("/").map(s => encodeURIComponent(s)).join("/");
}

function extractUniqueTracks(files, extList) {
  const exts = Array.isArray(extList) ? extList : [extList];
  const raw = files.filter(f => exts.some(ext => f.name.toLowerCase().endsWith(ext)));
  const groups = new Map();

  for (const f of raw) {
    const stem = f.name
      .replace(/\.(mp4|mp3|m4v|mkv|webm|ogg|m4a|avi)$/i, "")
      .replace(/(_512kb|_64kb|_128kb|\.ia|_h264|_mpeg4)$/i, "");
    const ex = groups.get(stem);
    const isD = /(_512kb|_64kb|\.ia)/i.test(f.name);
    if (!ex || (!isD && /(_512kb|_64kb|\.ia)/i.test(ex.name)) || (Number(f.size) || 0) > (Number(ex.size) || 0)) {
      groups.set(stem, f);
    }
  }
  return Array.from(groups.values()).sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
  );
}

async function fetchHtmlWithCorsFallback(url) {
  try {
    const r = await fetch(url);
    if (r.ok) return await r.text();
  } catch (e) {}
  if (appState.settings.useCorsProxy !== false) {
    try {
      const pr = await fetch(`${PROXY_BASE}${encodeURIComponent(url)}`);
      if (pr.ok) return await pr.text();
    } catch (e) {}
  }
  return null;
}

async function extractZipTracks(id, zipFiles, wantedExts) {
  const found = [];
  for (const zf of zipFiles) {
    try {
      const html = await fetchHtmlWithCorsFallback(`${ARCHIVE_BASE}/download/${encodeURIComponent(id)}/${encodeArchivePath(zf.name)}/`);
      if (!html) continue;
      const doc = new DOMParser().parseFromString(html, "text/html");
      for (const a of doc.querySelectorAll("a")) {
        const href = a.getAttribute("href") || "";
        if (!href || href.startsWith("?") || href.startsWith("/") || href === "../") continue;
        const dec = decodeURIComponent(href);
        if (wantedExts.some(ext => dec.toLowerCase().endsWith(ext))) {
          found.push({
            name: `${zf.name}/${dec}`,
            title: dec.split("/").pop().replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "),
            size: 0
          });
        }
      }
    } catch (e) {}
  }
  return extractUniqueTracks(found, wantedExts);
}

function cleanTrackTitle(file, idx, isAudio) {
  if (file.title && file.title.trim()) return file.title.trim();
  return file.name
    .split("/")
    .pop()
    .replace(/\.(mp4|mp3|m4v|mkv|webm|ogg|m4a|avi)$/i, "")
    .replace(/(_512kb|_64kb|_128kb|\.ia)$/i, "")
    .replace(/[_-]+/g, " ")
    .trim() || `${isAudio ? "Chapter" : "Episode"} ${idx + 1}`;
}

function renderPlaylistUI(isAudio) {
  const panel = document.getElementById("playlistPanel");
  const listEl = document.getElementById("chapterList");
  if (playlistTracks.length <= 1) {
    panel.style.display = "none";
    return;
  }
  panel.style.display = "flex";
  document.getElementById("epCounter").textContent = `${isAudio ? "Chapter" : "Episode"} ${currentTrackIdx + 1} of ${playlistTracks.length}`;
  document.getElementById("prevEpBtn").disabled = currentTrackIdx <= 0;
  document.getElementById("nextEpBtn").disabled = currentTrackIdx >= playlistTracks.length - 1;

  listEl.innerHTML = "";
  playlistTracks.forEach((tr, idx) => {
    const row = document.createElement("div");
    row.className = "chapter-item" + (idx === currentTrackIdx ? " active" : "");

    const titleSpan = document.createElement("span");
    titleSpan.textContent = `${idx + 1}. ${cleanTrackTitle(tr, idx, isAudio)}`;
    const lenSpan = document.createElement("span");
    lenSpan.style.opacity = "0.75";
    lenSpan.textContent = tr.length || "";

    row.appendChild(titleSpan);
    row.appendChild(lenSpan);
    row.onclick = () => {
      document.getElementById("resumeNote").style.display = "none";
      switchTrack(idx, 0);
    };
    listEl.appendChild(row);
  });

  if (listEl.children[currentTrackIdx]) {
    listEl.children[currentTrackIdx].scrollIntoView({ block: "nearest" });
  }
}

async function resolveDirectStreamUrl(raw) {
  try {
    const r = await fetch(raw, { method: "HEAD" });
    return r.url || raw;
  } catch (e) {
    return raw;
  }
}

function formatTime(s) {
  s = Math.floor(s || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

function updateFavBtn() {
  const b = document.getElementById("favBtn");
  if (!currentItem) return;
  const fav = isFavorite(currentItem.identifier);
  b.textContent = fav ? "★ In My List" : "☆ Add to My List";
  b.classList.toggle("btn-primary", fav);
}

async function switchTrack(idx, seekSec = 0) {
  if (idx < 0 || idx >= playlistTracks.length || !currentItem) return;
  currentTrackIdx = idx;
  const isAudio = currentItem.mediatype === "audio";
  const track = playlistTracks[idx];
  const rawUrl = `${ARCHIVE_BASE}/download/${encodeURIComponent(currentItem.identifier)}/${encodeArchivePath(track.name)}`;
  const resumeNote = document.getElementById("resumeNote");
  renderPlaylistUI(isAudio);

  const mediaEl = isAudio ? document.getElementById("audioPlayer") : document.getElementById("videoPlayer");
  activeMediaEl = mediaEl;
  mediaEl.dataset.userPaused = "false";

  const streamUrl = await resolveDirectStreamUrl(rawUrl);
  mediaEl.src = streamUrl;
  mediaEl.playbackRate = playbackSpeed;

  let lastSaved = 0;
  mediaEl.onplay = () => {
    mediaEl.dataset.userPaused = "false";
    if ("wakeLock" in navigator && !wakeLock) {
      navigator.wakeLock.request("screen").then(w => (wakeLock = w)).catch(() => {});
    }
  };
  mediaEl.onpause = () => {
    if (!document.hidden) mediaEl.dataset.userPaused = "true";
  };
  mediaEl.onloadedmetadata = () => {
    mediaEl.playbackRate = playbackSpeed;
    if (seekSec > 5 && seekSec < (mediaEl.duration - 10 || Infinity)) {
      mediaEl.currentTime = seekSec;
      resumeNote.textContent = `Resumed ${playlistTracks.length > 1 ? `${isAudio ? "Chapter" : "Episode"} ${idx + 1} at ` : "from "}${formatTime(seekSec)}`;
      resumeNote.style.display = "block";
    }
    mediaEl.play().catch(() => {});
  };
  mediaEl.ontimeupdate = () => {
    const now = Math.floor(mediaEl.currentTime);
    if (Math.abs(now - lastSaved) >= 4) {
      lastSaved = now;
      saveProgress(currentItem.identifier, {
        ...currentItem,
        trackIndex: idx,
        trackCount: playlistTracks.length,
        time: mediaEl.currentTime,
        duration: mediaEl.duration || 0
      });
    }
  };
  mediaEl.onended = () => {
    if (idx + 1 < playlistTracks.length) {
      saveProgress(currentItem.identifier, {
        ...currentItem,
        trackIndex: idx + 1,
        trackCount: playlistTracks.length,
        time: 0,
        duration: 0
      });
      switchTrack(idx + 1, 0);
    }
  };
  document.getElementById("vlcBtn").href = `intent:${streamUrl}#Intent;type=${isAudio ? "audio/mpeg" : "video/mp4"};end`;
}

// VLC-Style Player Tweaks
const tweaks = { aspect: "default", zoom: 100, brightness: 100, contrast: 100, saturate: 100, sepia: 0 };

function applyVideoTweaks() {
  const v = document.getElementById("videoPlayer");
  const st = document.getElementById("videoStage");
  if (tweaks.aspect === "default") {
    st.style.aspectRatio = "16 / 9";
    v.style.objectFit = "contain";
  } else if (tweaks.aspect === "stretch") {
    st.style.aspectRatio = "16 / 9";
    v.style.objectFit = "fill";
  } else {
    st.style.aspectRatio = tweaks.aspect.replace(":", " / ");
    v.style.objectFit = "cover";
  }
  v.style.transform = `scale(${tweaks.zoom / 100})`;
  v.style.filter = `brightness(${tweaks.brightness}%) contrast(${tweaks.contrast}%) saturate(${tweaks.saturate}%) sepia(${tweaks.sepia}%)`;
}

document.getElementById("tweaksToggleBtn").onclick = () => {
  document.getElementById("tweaksDrawer").classList.toggle("open");
};

document.querySelectorAll("#aspectBtns button").forEach(b => {
  b.onclick = () => {
    document.querySelectorAll("#aspectBtns button").forEach(x => x.classList.remove("btn-primary"));
    b.classList.add("btn-primary");
    tweaks.aspect = b.dataset.aspect;
    applyVideoTweaks();
  };
});

document.getElementById("zoomRange").oninput = e => {
  tweaks.zoom = +e.target.value;
  document.getElementById("zoomVal").textContent = tweaks.zoom + "%";
  applyVideoTweaks();
};

document.querySelectorAll("#colorPresetBtns button").forEach(b => {
  b.onclick = () => {
    document.querySelectorAll("#colorPresetBtns button").forEach(x => x.classList.remove("btn-primary"));
    b.classList.add("btn-primary");
    const p = b.dataset.profile;
    Object.assign(
      tweaks,
      p === "cinema"
        ? { brightness: 95, contrast: 115, saturate: 90, sepia: 10 }
        : p === "vivid"
        ? { brightness: 105, contrast: 115, saturate: 135, sepia: 0 }
        : p === "night"
        ? { brightness: 85, contrast: 95, saturate: 85, sepia: 35 }
        : { brightness: 100, contrast: 100, saturate: 100, sepia: 0 }
    );
    document.getElementById("brightnessRange").value = tweaks.brightness;
    document.getElementById("contrastRange").value = tweaks.contrast;
    document.getElementById("brightVal").textContent = tweaks.brightness + "%";
    document.getElementById("contrastVal").textContent = tweaks.contrast + "%";
    applyVideoTweaks();
  };
});

document.getElementById("brightnessRange").oninput = e => {
  tweaks.brightness = +e.target.value;
  document.getElementById("brightVal").textContent = tweaks.brightness + "%";
  applyVideoTweaks();
};

document.getElementById("contrastRange").oninput = e => {
  tweaks.contrast = +e.target.value;
  document.getElementById("contrastVal").textContent = tweaks.contrast + "%";
  applyVideoTweaks();
};

document.getElementById("audioDelayRange").oninput = e => {
  const sec = +e.target.value;
  document.getElementById("delayVal").textContent = `${sec >= 0 ? "+" : ""}${sec.toFixed(2)}s`;
  if (!activeMediaEl || (sec === 0 && !audioCtx)) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    if (delayAttachedToEl !== activeMediaEl) {
      activeMediaEl.crossOrigin = "anonymous";
      mediaSourceNode = audioCtx.createMediaElementSource(activeMediaEl);
      delayNode = audioCtx.createDelay(5);
      mediaSourceNode.connect(delayNode);
      delayNode.connect(audioCtx.destination);
      delayAttachedToEl = activeMediaEl;
    }
    if (delayNode) delayNode.delayTime.value = Math.max(0, sec);
  } catch (err) {}
};

document.getElementById("resetTweaksBtn").onclick = () => {
  Object.assign(tweaks, { aspect: "default", zoom: 100, brightness: 100, contrast: 100, saturate: 100, sepia: 0 });
  document.getElementById("zoomRange").value = 100;
  document.getElementById("zoomVal").textContent = "100%";
  document.getElementById("brightnessRange").value = 100;
  document.getElementById("brightVal").textContent = "100%";
  document.getElementById("contrastRange").value = 100;
  document.getElementById("contrastVal").textContent = "100%";
  document.getElementById("audioDelayRange").value = 0;
  document.getElementById("delayVal").textContent = "0.00s";
  applyVideoTweaks();
};

document.getElementById("favBtn").onclick = () => {
  if (currentItem) toggleFavorite(currentItem);
};

document.getElementById("speedSelect").onchange = e => {
  playbackSpeed = +e.target.value || 1;
  if (activeMediaEl) activeMediaEl.playbackRate = playbackSpeed;
};

document.getElementById("prevEpBtn").onclick = () => switchTrack(currentTrackIdx - 1, 0);
document.getElementById("nextEpBtn").onclick = () => switchTrack(currentTrackIdx + 1, 0);

document.getElementById("pipBtn").onclick = async () => {
  const v = document.getElementById("videoPlayer");
  if (document.pictureInPictureElement) {
    await document.exitPictureInPicture();
  } else {
    await v.requestPictureInPicture().catch(() => alert("Tap Play first before popping out."));
  }
};

document.getElementById("bgAudioBtn").onclick = () => {
  if (!currentItem || currentItem.mediatype === "audio") return;
  isAudioOnlyVideo = !isAudioOnlyVideo;
  document.getElementById("videoStage").style.display = isAudioOnlyVideo ? "none" : "flex";
  document.getElementById("audioBox").style.display = isAudioOnlyVideo ? "flex" : "none";
  document.getElementById("audioPlayer").style.display = isAudioOnlyVideo ? "none" : "block";
  document.getElementById("audioCover").src = `${ARCHIVE_BASE}/services/img/${encodeURIComponent(currentItem.identifier)}`;
  const b = document.getElementById("bgAudioBtn");
  b.classList.toggle("btn-primary", isAudioOnlyVideo);
  b.textContent = isAudioOnlyVideo ? "🎬 Show Video" : "🎧 Audio Only";
};

document.getElementById("castBtn").onclick = async () => {
  if (!activeMediaEl || !activeMediaEl.src) return alert("Start playing a video or audiobook first.");
  if (typeof activeMediaEl.webkitShowPlaybackTargetPicker === "function") {
    return activeMediaEl.webkitShowPlaybackTargetPicker();
  }
  if (activeMediaEl.remote && typeof activeMediaEl.remote.prompt === "function") {
    activeMediaEl.remote.prompt().catch(() => alert("Use Chrome's menu (⋮) -> Cast, or tap 🎬 VLC / External."));
  } else {
    alert("Use Chrome's menu (⋮) -> Cast, or tap 🎬 VLC / External.");
  }
};

async function openItem(identifier, fallbackTitle, fallbackYear, mediatype, kind) {
  currentItem = { identifier, title: fallbackTitle, year: fallbackYear, mediatype, kind };
  playlistTracks = [];
  currentTrackIdx = 0;
  isAudioOnlyVideo = false;
  updateFavBtn();

  document.getElementById("playerModal").classList.add("open");
  document.getElementById("movieTitle").textContent = fallbackTitle;
  document.getElementById("movieMeta").textContent = "Loading streams...";
  document.getElementById("movieDesc").textContent = "";
  document.getElementById("archiveLink").href = `${ARCHIVE_BASE}/details/${encodeURIComponent(identifier)}`;
  document.getElementById("playlistPanel").style.display = "none";
  document.getElementById("resumeNote").style.display = "none";

  const saved = getProgressMap()[identifier] || null;
  try {
    const res = await fetch(`${ARCHIVE_BASE}/metadata/${encodeURIComponent(identifier)}`);
    const meta = await res.json();
    const files = meta.files || [];
    const info = meta.metadata || {};
    let isAudio = (info.mediatype || mediatype) === "audio";

    currentItem.title = info.title || fallbackTitle;
    currentItem.year = info.year || fallbackYear || "";
    currentItem.creator = Array.isArray(info.creator) ? info.creator.join(", ") : (info.creator || "");
    document.getElementById("movieTitle").textContent = currentItem.title;

    const vExts = [".mp4", ".m4v", ".webm"];
    const aExts = [".mp3", ".m4a", ".ogg"];
    playlistTracks = isAudio ? extractUniqueTracks(files, aExts) : extractUniqueTracks(files, vExts);

    if (!playlistTracks.length) {
      const alt = isAudio ? extractUniqueTracks(files, vExts) : extractUniqueTracks(files, aExts);
      if (alt.length) {
        isAudio = !isAudio;
        playlistTracks = alt;
      }
    }

    if (!playlistTracks.length) {
      const zips = files.filter(f => f.name.toLowerCase().endsWith(".zip"));
      if (zips.length) {
        document.getElementById("movieMeta").textContent = "Scanning ZIP archive...";
        const zv = await extractZipTracks(identifier, zips, [".mp4", ".m4v", ".webm", ".mkv", ".avi"]);
        if (zv.length) {
          isAudio = false;
          playlistTracks = zv;
        } else {
          const za = await extractZipTracks(identifier, zips, aExts);
          if (za.length) {
            isAudio = true;
            playlistTracks = za;
          }
        }
      }
    }

    currentItem.mediatype = isAudio ? "audio" : "movies";
    document.getElementById("videoStage").style.display = isAudio ? "none" : "flex";
    document.getElementById("audioBox").style.display = isAudio ? "flex" : "none";
    document.getElementById("audioPlayer").style.display = isAudio ? "block" : "none";
    document.getElementById("bgAudioBtn").style.display = isAudio ? "none" : "inline-flex";
    document.getElementById("pipBtn").style.display = isAudio ? "none" : "inline-flex";
    document.getElementById("playerLabel").textContent = isAudio ? "Listening to Audiobook" : "Now Playing";
    if (isAudio) {
      document.getElementById("audioCover").src = `${ARCHIVE_BASE}/services/img/${encodeURIComponent(identifier)}`;
    }

    const countLabel = playlistTracks.length > 1 ? `${playlistTracks.length} ${isAudio ? "Chapters" : "Episodes"}` : "";
    const metaSummary = [currentItem.year, countLabel, info.runtime || "", currentItem.creator].filter(Boolean).join(" • ");

    if (playlistTracks.length) {
      const sIdx = saved && typeof saved.trackIndex === "number" && saved.trackIndex < playlistTracks.length ? saved.trackIndex : 0;
      const sSec = saved && saved.trackIndex === sIdx ? (saved.time || 0) : 0;
      document.getElementById("movieMeta").textContent = metaSummary;
      switchTrack(sIdx, sSec);
    } else {
      document.getElementById("movieMeta").textContent = "No direct stream found—tap 🔗 Archive Page.";
    }
    document.getElementById("movieDesc").innerHTML = info.description || "No description available.";
  } catch (err) {
    document.getElementById("movieMeta").textContent = "Error loading metadata.";
  }
}

document.getElementById("closeModal").onclick = () => {
  const v = document.getElementById("videoPlayer");
  const a = document.getElementById("audioPlayer");
  if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
  if (currentItem) {
    const el = currentItem.mediatype === "audio" ? a : v;
    if (el.currentTime > 5) {
      saveProgress(currentItem.identifier, {
        ...currentItem,
        trackIndex: currentTrackIdx,
        trackCount: playlistTracks.length,
        time: el.currentTime,
        duration: el.duration || 0
      });
    }
  }
  if (wakeLock) {
    wakeLock.release().catch(() => {});
    wakeLock = null;
  }
  v.pause();
  v.removeAttribute("src");
  v.load();
  a.pause();
  a.removeAttribute("src");
  a.load();
  document.getElementById("playerModal").classList.remove("open");
  if (!document.getElementById("searchInput").value.trim()) loadCategory(currentCategory);
};

applyThemeAndAccent();
loadCategory("all");
