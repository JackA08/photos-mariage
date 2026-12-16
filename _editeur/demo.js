"use strict";
const get = (id) => document.getElementById(id);
const photos = Array.from({ length: 24 }, (_, id) => ({
  id: String(id),
  guestName: id % 2 ? "Lou Rose" : "Camille Martin",
  thumbnailUrl: location.origin + "/photo/" + (id % 8),
  fileName: "demo-" + id + ".svg",
}));
const gallery = OGGallery.create({
  api: {
    async listGallery({ guest, mine }) {
      return {
        photos: photos.filter(
          (p) =>
            (!mine || p.guestName === mine) &&
            p.guestName.toLowerCase().includes(guest.toLowerCase()),
        ),
      };
    },
    async getPhotoAccess(id) {
      return {
        url: photos[id].thumbnailUrl,
        fileName: photos[id].fileName,
        contentType: "image/svg+xml",
      };
    },
  },
  receipt: async () => null,
  getGuest: () => ({ prenom: "Camille", nom: "Martin" }),
});
function filter(mine) {
  for (const tab of [get("tabToutes"), get("tabMes")]) {
    const active = (tab.id === "tabMes") === mine;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-pressed", active);
  }
  gallery.refresh(mine);
}
window.show = (id) => {
  gallery.leave();
  document
    .querySelectorAll("main > section")
    .forEach((s) => (s.hidden = s.id !== id));
  window.scrollTo(0, 0);
  if (id === "galerie") {
    get("galleryPagination").hidden = false;
    get("rechercheGalerie").value = "";
    filter(false);
  }
};
get("rechercheGalerie").oninput = () => gallery.search();
document.onclick = (e) => {
  const action = e.target.closest("[data-action]")?.dataset.action;
  if (action === "gallery") parent.navigate("galerie");
  if (action === "close-gallery") parent.navigate("accueil");
  if (action === "all" || action === "mine") filter(action === "mine");
  if (action === "close-photo") gallery.close();
  if (action === "download") gallery.original();
  if (action === "start") alert("Ajout désactivé dans l’atelier local.");
};
