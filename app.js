const statusText = document.querySelector("#status");
const loginBox = document.querySelector("#loginBox");
const dashboard = document.querySelector("#dashboard");
document.querySelector("#year").textContent = new Date().getFullYear();
document.querySelector("#whatsapp").href = "https://wa.me/265997480655";

async function request(url, options = {}) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

function setStatus(message) {
  statusText.textContent = message;
}

async function loadPublic() {
  const { tracks, artists, news } = await request("/api/catalogue");
  document.querySelector("#tracks").innerHTML = tracks.length ? tracks.map((track) => `
    <article class="card">
      ${track.cover ? `<img src="${track.cover}" alt="${escapeHtml(track.title)} cover">` : `<div class="placeholder">${escapeHtml(track.artist.slice(0, 1))}</div>`}
      <h3>${escapeHtml(track.title)}</h3>
      <p class="muted">${escapeHtml(track.artist)}</p>
      <audio controls preload="none" src="${track.audio}"></audio>
      <a class="download" href="${track.audio}" download>Download MP3</a>
    </article>`).join("") : `<p class="muted">No releases published yet.</p>`;

  document.querySelector("#artistsList").innerHTML = artists.length ? artists.map((artist) => `
    <article class="card">
      ${artist.image ? `<img src="${artist.image}" alt="${escapeHtml(artist.name)}">` : `<div class="placeholder">${escapeHtml(artist.name.slice(0, 1))}</div>`}
      <h3>${escapeHtml(artist.name)}</h3>
      <p class="muted">${escapeHtml(artist.bio)}</p>
    </article>`).join("") : `<p class="muted">No artists listed yet.</p>`;

  document.querySelector("#newsList").innerHTML = news.length ? news.map((item) => `
    <article class="card"><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.body)}</p></article>`).join("") : `<p class="muted">No news published yet.</p>`;
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[character]);
}

async function updateAdmin() {
  const { authenticated } = await request("/api/session");
  loginBox.classList.toggle("hidden", authenticated);
  dashboard.classList.toggle("hidden", !authenticated);
  if (authenticated) await loadManage();
}

async function loadManage() {
  const [{ tracks, artists, news }, royalties] = await Promise.all([
    request("/api/catalogue"),
    request("/api/royalties")
  ]);
  const rows = [
    ...tracks.map((item) => ({ type: "tracks", id: item.id, name: `${item.title} — ${item.artist}` })),
    ...artists.map((item) => ({ type: "artists", id: item.id, name: item.name })),
    ...news.map((item) => ({ type: "news", id: item.id, name: item.title }))
  ];
  document.querySelector("#manageList").innerHTML = rows.length ? rows.map((item) => `
    <div class="rowitem"><span>${escapeHtml(item.name)}</span><button type="button" data-delete="${item.type}/${item.id}">Delete</button></div>`).join("") : `<p class="muted">Nothing published.</p>`;
  document.querySelector("#royaltyList").innerHTML = royalties.length ? royalties.map((item) => `
    <div class="rowitem"><span><b>${escapeHtml(item.period)}</b><br>${escapeHtml(item.description)}<br>MWK ${Number(item.amount).toLocaleString()} / paid MWK ${Number(item.paid).toLocaleString()}</span></div>`).join("") : `<p class="muted">No royalty records.</p>`;
}

document.querySelector("#loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  try {
    await request("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(form))) });
    setStatus("Signed in.");
    form.reset();
    await updateAdmin();
  } catch (error) { setStatus(error.message); }
});

document.querySelector("#logout").addEventListener("click", async () => {
  await request("/api/logout", { method: "POST" });
  setStatus("Signed out.");
  await updateAdmin();
});

for (const [formId, url] of [["trackForm", "/api/tracks"], ["artistForm", "/api/artists"], ["newsForm", "/api/news"], ["royaltyForm", "/api/royalties"]]) {
  document.querySelector(`#${formId}`).addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    try {
      const formData = formId === "royaltyForm" || formId === "newsForm"
        ? new FormData(form)
        : new FormData(form);
      const options = formId === "royaltyForm" || formId === "newsForm"
        ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(formData)) }
        : { method: "POST", body: formData };
      await request(url, options);
      setStatus("Saved.");
      form.reset();
      await loadPublic();
      await loadManage();
    } catch (error) { setStatus(error.message); }
  });
}

document.querySelector("#manageList").addEventListener("click", async (event) => {
  const deleteTarget = event.target.dataset.delete;
  if (!deleteTarget) return;
  if (!confirm("Delete this published item?")) return;
  try {
    await request(`/api/${deleteTarget}`, { method: "DELETE" });
    await loadPublic();
    await loadManage();
  } catch (error) { setStatus(error.message); }
});

loadPublic().catch((error) => setStatus(error.message));
updateAdmin().catch((error) => setStatus(error.message));
