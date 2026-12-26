const API = "https://api.pexels.com/v1";
const PER_PAGE = 24;
const DEBOUNCE_MS = 450;
const $ = (id) => document.getElementById(id);

const state = { query: "", page: 1, photos: [], hasMore: false, index: 0 };
const cache = new Map();
let controller;
let timer;

let apiKey = "";
try {
  apiKey = localStorage.getItem("pexelsKey") || "";
} catch {}
$("keyPanel").open = !apiKey;

function debounce(fn, delay) {
  return () => {
    clearTimeout(timer);
    timer = setTimeout(fn, delay);
  };
}

async function request(url) {
  if (cache.has(url)) return cache.get(url);

  let res;
  try {
    res = await fetch(url, {
      headers: { Authorization: apiKey },
      signal: controller.signal,
    });
  } catch (err) {
    if (err.name === "AbortError") throw err;
    throw new Error(
      "Couldn’t reach Pexels. Check your connection and try again.",
    );
  }

  if (res.status === 401 || res.status === 403) {
    $("keyPanel").open = true;
    throw new Error("Pexels rejected the API key. Check it and save it again.");
  }
  if (res.status === 429)
    throw new Error("Request limit reached. Wait a while, then try again.");
  if (!res.ok)
    throw new Error(`Pexels returned an error (${res.status}). Try again.`);

  const data = await res.json();
  cache.set(url, data);
  return data;
}

function setStatus(message, isError = false) {
  $("status").textContent = message;
  $("status").classList.toggle("error", isError);
}

async function load(append = false) {
  // Cancel the previous request so a slow, stale response can't overwrite a newer one
  controller?.abort();
  controller = new AbortController();

  $("retry").hidden = true;
  $("more").hidden = true;

  if (!append) {
    state.query = $("query").value.trim();
    state.page = 1;
    state.photos = [];
    $("grid").replaceChildren();
  }

  if (!apiKey) {
    $("keyPanel").open = true;
    setStatus("Add your Pexels API key to start searching.");
    return;
  }

  setStatus("Loading photos…");

  const params = new URLSearchParams({ per_page: PER_PAGE, page: state.page });
  let endpoint = "curated";
  if (state.query) {
    endpoint = "search";
    params.set("query", state.query);
    if ($("orientation").value)
      params.set("orientation", $("orientation").value);
  }

  try {
    const data = await request(`${API}/${endpoint}?${params}`);
    const seen = new Set(state.photos.map((p) => p.id));
    const fresh = data.photos.filter((p) => !seen.has(p.id));
    render(fresh);
    state.hasMore = Boolean(data.next_page);
    $("more").hidden = !state.hasMore;

    if (!state.photos.length) {
      setStatus(`No photos found for “${state.query}”. Try a broader word.`);
    } else if (state.query) {
      setStatus(
        `Showing ${state.photos.length} of ${data.total_results.toLocaleString()} results for “${state.query}”`,
      );
    } else {
      setStatus("Popular photos right now");
    }
  } catch (err) {
    if (err.name === "AbortError") return;
    setStatus(err.message, true);
    $("retry").hidden = false;
  }
}

function render(photos) {
  const fragment = document.createDocumentFragment();

  for (const photo of photos) {
    const index = state.photos.push(photo) - 1;

    const tile = document.createElement("button");
    tile.className = "tile";
    tile.style.setProperty("--ratio", photo.width / photo.height);
    tile.style.background = photo.avg_color;
    tile.addEventListener("click", () => openLightbox(index));

    const img = document.createElement("img");
    img.src = photo.src.large;
    img.alt = photo.alt || `Photo by ${photo.photographer}`;
    img.loading = "lazy";

    tile.append(img);
    fragment.append(tile);
  }

  $("grid").append(fragment);
}

function openLightbox(index) {
  state.index = index;
  const photo = state.photos[index];

  $("bigImage").src = photo.src.large2x;
  $("bigImage").alt = photo.alt || "";
  $("caption").textContent = photo.alt || "";
  $("author").textContent = `Photo by ${photo.photographer}`;
  $("author").href = photo.photographer_url;
  $("source").href = photo.url;
  $("prev").disabled = index === 0;
  $("next").disabled = index === state.photos.length - 1;

  if (!$("lightbox").open) $("lightbox").showModal();
}

function step(delta) {
  const next = state.index + delta;
  if (next >= 0 && next < state.photos.length) openLightbox(next);
}

const liveSearch = debounce(() => load(), DEBOUNCE_MS);

function searchNow(event) {
  event?.preventDefault();
  clearTimeout(timer);
  load();
}

$("query").addEventListener("input", liveSearch);
$("searchForm").addEventListener("submit", searchNow);
$("orientation").addEventListener("change", () => searchNow());
$("retry").addEventListener("click", () => load(state.page > 1));
$("more").addEventListener("click", () => {
  state.page += 1;
  load(true);
});

$("keyForm").addEventListener("submit", (event) => {
  event.preventDefault();
  apiKey = $("apiKey").value.trim();
  try {
    localStorage.setItem("pexelsKey", apiKey);
  } catch {}
  $("apiKey").value = "";
  $("keyPanel").open = false;
  cache.clear();
  searchNow();
});

$("close").addEventListener("click", () => $("lightbox").close());
$("prev").addEventListener("click", () => step(-1));
$("next").addEventListener("click", () => step(1));
$("lightbox").addEventListener("click", (event) => {
  if (event.target === $("lightbox")) $("lightbox").close();
});
$("lightbox").addEventListener("keydown", (event) => {
  if (event.key === "ArrowLeft") step(-1);
  if (event.key === "ArrowRight") step(1);
});

load();
