"use strict";

(() => {
  function parisOpeningDate(value) {
    const date = new Date(value);
    if (!value || !Number.isFinite(date.getTime())) return "01/01/2027 à 8H";
    const day = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris" }).format(date);
    const time = new Intl.DateTimeFormat("fr-FR", {
      timeZone: "Europe/Paris", hour: "numeric", minute: "2-digit", hourCycle: "h23"
    }).formatToParts(date);
    const hour = Number(time.find((part) => part.type === "hour").value);
    const minute = time.find((part) => part.type === "minute").value;
    return `${day} à ${hour}H${minute === "00" ? "" : minute}`;
  }

  function create({ api, receipt, getGuest, onLock }) {
    const get = (id) => document.getElementById(id);
    const grid = get("galleryGrid");
    const previous = get("previousPhotos");
    const next = get("morePhotos");
    const status = get("galleryNotice");
    const modal = get("photoModal");
    const image = get("photoGrande");
    const photoStatus = get("photoNotice");
    const download = get("downloadPhoto");
    const withdraw = get("withdrawPhoto");
    const share = get("sharePhoto");
    const search = get("rechercheGalerie");
    let history = [null];
    let page = 0;
    let nextCursor;
    let revision = 0;
    let previewRevision = 0;
    let selected;
    let debounce;
    let mine = false;

    function resetPage() {
      history = [null];
      page = 0;
      nextCursor = null;
    }

    async function showError(error, element, message) {
      if (error.code === "GALLERY_LOCKED") {
        close();
        grid.replaceChildren();
        const latest = await api.getGalleryStatus().catch(() => ({}));
        onLock(latest);
      } else {
        element.textContent = message;
      }
    }

    function safeUrl(value) {
      const url = new URL(value);
      if (url.protocol === "https:" || (url.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) return url.href;
      throw new Error("URL de photo invalide.");
    }

    function card(photo) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "gallery-item";
      button.setAttribute("aria-label", `Voir la photo de ${photo.guestName}`);
      button.addEventListener("click", () => preview(photo));
      const thumbnail = document.createElement("img");
      thumbnail.loading = "lazy";
      thumbnail.decoding = "async";
      thumbnail.alt = "";
      thumbnail.src = safeUrl(photo.thumbnailUrl);
      thumbnail.addEventListener("error", async () => {
        if (!thumbnail.isConnected) return;
        try {
          const access = await api.getPhotoAccess(photo.id, "thumbnail");
          if (thumbnail.isConnected) thumbnail.src = safeUrl(access.url);
        } catch (error) {
          await showError(error, status, "Une miniature est indisponible.");
        }
      }, { once: true });
      button.append(thumbnail);
      return button;
    }

    async function load(target = page) {
      const request = ++revision;
      status.textContent = "Chargement des photos…";
      previous.disabled = next.disabled = true;
      const guest = search.value.trim();
      const names = getGuest();
      if (mine && !names) {
        grid.replaceChildren();
        status.textContent = "Identifiez-vous pour afficher Mes Photos.";
        return;
      }

      try {
        const result = await api.listGallery({
          cursor: history[target], limit: 40, guest,
          mine: mine ? `${names.prenom} ${names.nom}` : undefined
        });
        if (request !== revision) return;
        const cards = result.photos.map(card);
        grid.replaceChildren(...cards);
        page = target;
        nextCursor = result.nextCursor;
        status.textContent = cards.length ? "" : "Aucune photo trouvée.";
        previous.disabled = page === 0;
        next.disabled = !nextCursor;
      } catch (error) {
        if (request !== revision) return;
        if (target === 0) grid.replaceChildren();
        await showError(error, status, "La galerie est indisponible. Réessayez.");
        next.disabled = !nextCursor;
        previous.disabled = page === 0;
      }
    }

    function refresh(mode = mine) {
      mine = mode;
      resetPage();
      load();
    }

    function clearWithdrawal() {
      withdraw.hidden = true;
      withdraw.onclick = null;
    }

    async function checkOwnership(id, request) {
      const key = await receipt(id);
      if (!key || request !== previewRevision) return;
      const { nonce } = await api.ownership(id, key);
      if (!nonce || request !== previewRevision) return;
      withdraw.hidden = false;
      withdraw.onclick = async () => {
        if (!window.confirm("Retirer cette photo de la galerie ? L’original sera conservé. Seul l’administrateur pourra la rétablir.")) return;
        clearWithdrawal();
        try {
          if (await receipt(id) !== key || request !== previewRevision) throw new Error();
          await api.withdraw(id, key, nonce);
          if (request === previewRevision) {
            close();
            refresh();
          }
        } catch {
          if (request === previewRevision) photoStatus.textContent = "Retrait impossible. Actualisez la galerie.";
        }
      };
    }

    async function preview(photo) {
      const request = ++previewRevision;
      selected = photo;
      clearWithdrawal();
      checkOwnership(photo.id, request).catch(() => { /* Lecture seule sans preuve. */ });
      if (!modal.open) modal.showModal();
      image.removeAttribute("src");
      download.hidden = share.hidden = true;
      download.style.display = "none";
      photoStatus.textContent = "Chargement de l’aperçu…";

      async function show(retried) {
        const access = await api.getPhotoAccess(photo.id, "consultation");
        if (request !== previewRevision) return;
        image.onload = () => {
          photoStatus.textContent = "";
          download.hidden = false;
          download.style.display = "block";
          share.hidden = !navigator.canShare;
        };
        image.onerror = () => {
          if (!retried) {
            show(true).catch((error) => showError(error, photoStatus, "L’aperçu est indisponible."));
          } else {
            photoStatus.textContent = "L’aperçu est indisponible.";
          }
        };
        image.src = safeUrl(access.url);
      }

      try {
        await show(false);
      } catch (error) {
        if (request === previewRevision) await showError(error, photoStatus, "L’aperçu est indisponible.");
      }
    }

    async function original(asShare = false) {
      const photo = selected;
      if (!photo) return;
      download.disabled = share.disabled = true;
      try {
        const access = await api.getPhotoAccess(photo.id, "original");
        if (selected !== photo) return;
        const href = safeUrl(access.url);
        if (asShare) {
          const response = await fetch(href, { cache: "no-store" });
          if (!response.ok) throw new Error("Téléchargement interrompu.");
          const file = new File([await response.blob()], access.fileName, { type: access.contentType });
          if (navigator.canShare?.({ files: [file] })) {
            await navigator.share({ files: [file] });
            return;
          }
        }
        const link = document.createElement("a");
        link.href = href;
        link.download = access.fileName;
        link.rel = "noreferrer";
        link.click();
      } catch (error) {
        if (error.name !== "AbortError") await showError(error, photoStatus, "Téléchargement interrompu. Réessayez.");
      } finally {
        download.disabled = share.disabled = false;
      }
    }

    function close() {
      clearWithdrawal();
      previewRevision++;
      selected = null;
      if (modal.open) modal.close();
      image.onload = image.onerror = null;
      image.removeAttribute("src");
      photoStatus.textContent = "";
      share.hidden = true;
    }

    function leave() {
      clearTimeout(debounce);
      revision++;
      close();
      grid.replaceChildren();
    }

    previous.addEventListener("click", () => load(page - 1));
    next.addEventListener("click", () => {
      history[page + 1] = nextCursor;
      load(page + 1);
    });
    get("refreshPhotos").addEventListener("click", () => load());
    share.addEventListener("click", () => original(true));

    return {
      refresh, original, close, leave,
      search() {
        clearTimeout(debounce);
        revision++;
        debounce = setTimeout(refresh, 250);
      }
    };
  }

  window.OGGallery = Object.freeze({ create, parisOpeningDate });
})();
