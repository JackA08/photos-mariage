"use strict";

(() => {
  // L’iPad peut se présenter comme un Mac en mode ordinateur.
  function appleMobile() {
    return /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  let saving = false;
  let nextSave = 0;
  async function saveOriginal(load, current) {
    if (saving || Date.now() < nextSave) return;
    saving = true;
    nextSave = Date.now() + 500;
    try {
      const { blob, name, type } = await load();
      if (!current()) return;
      if (appleMobile() && typeof navigator.share === "function" && typeof navigator.canShare === "function") {
        try {
          const files = [new File([blob], name, { type: type || blob.type })];
          if (navigator.canShare({ files })) {
            await navigator.share({ files });
            return;
          }
        } catch (error) {
          if (error.name === "AbortError" || !current()) return;
          // Partage indisponible pour ce fichier ou ce navigateur.
        }
      }
      const link = document.createElement("a");
      const url = URL.createObjectURL(blob);
      link.href = url;
      link.download = name;
      link.hidden = true;
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    } finally {
      saving = false;
    }
  }

  // Limites O&G, indépendantes des limites du navigateur.
  const maxBytes = 100_000_000;
  const maxPhotos = 20;
  class TooLarge extends Error {}

  async function readOriginal(response, remaining, type) {
    const length = Number(response.headers.get("Content-Length"));
    if (length > remaining) {
      await response.body?.cancel();
      throw new TooLarge();
    }
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > remaining) {
        await reader.cancel();
        throw new TooLarge();
      }
      chunks.push(value);
    }
    if (!size || (length && size !== length && !response.headers.get("Content-Encoding"))) {
      throw new Error("Fichier incomplet");
    }
    return new Blob(chunks, { type });
  }

  function createSelection({ get, grid, api, safeUrl, showError, status }) {
    const toggle = get("selectPhotos");
    const save = get("saveSelection");
    const dialog = get("batchDialog");
    const message = get("batchStatus");
    const actions = get("batchActions");
    const cancel = get("cancelBatch");
    const choices = new Map();
    const cards = new WeakMap();
    let active = false;
    let operation;

    function paint(button) {
      const photo = cards.get(button);
      button.setAttribute("aria-label", `${active ? "Sélectionner" : "Voir"} la photo de ${photo.guestName}`);
      if (active) button.setAttribute("aria-pressed", choices.has(photo.id));
      else button.removeAttribute("aria-pressed");
    }

    function update() {
      const count = choices.size;
      toggle.textContent = active ? "Annuler" : "Sélectionner";
      get("selectionCount").textContent = active ? `${count} / ${maxPhotos}` : "";
      get("selectionHint").textContent = count === maxPhotos ? "Limite de 20 photos atteinte." : "";
      get("selectionBar").hidden = !active;
      get("galerie").classList.toggle("selecting", active);
      save.disabled = !count;
      save.textContent = `Enregistrer (${count})`;
      for (const button of grid.querySelectorAll(".gallery-item")) paint(button);
    }

    function bind(button, photo, preview) {
      cards.set(button, photo);
      paint(button);
      button.addEventListener("click", () => {
        if (!active) return preview();
        if (!choices.delete(photo.id) && choices.size < maxPhotos) choices.set(photo.id, photo.fileName);
        update();
      });
    }

    function stop() {
      if (operation) {
        operation.controller.abort();
        clearInterval(operation.watch);
        clearTimeout(operation.expiry);
        operation.files.clear();
        operation = null;
      }
      actions.replaceChildren();
      if (dialog.open) dialog.close();
    }

    function reset() {
      stop();
      active = false;
      choices.clear();
      update();
    }

    function screen(text, busy = false) {
      actions.replaceChildren();
      message.textContent = text;
      cancel.textContent = busy ? "Annuler la préparation" : "Retour à la sélection";
      dialog.scrollTop = 0;
    }

    function action(label, run, primary = false) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = primary ? "gallery-tab active" : "gallery-tab";
      button.textContent = label;
      button.onclick = () => {
        if (button.isConnected && !button.disabled) run(button);
      };
      actions.append(button);
    }

    function fail(job, error, id = job.current) {
      if (operation !== job) return;
      if (error.code === "GALLERY_LOCKED" || error.status === 423) {
        showError({ code: "GALLERY_LOCKED" }, status);
      } else if ([401, 403, 404, 410].includes(error.status) || error.code === "PHOTO_NOT_FOUND") {
        choices.delete(id);
        stop();
        update();
        get("selectionHint").textContent = "Photo inaccessible retirée de la sélection.";
      } else if (error instanceof TooLarge) {
        screen("Limite de 100 Mo dépassée. Réduisez la sélection ou procédez par petits lots.");
        job.files.clear();
        clearInterval(job.watch);
      } else {
        screen(`Préparation interrompue pour ${choices.get(job.current) || "cette photo"}. Vérifiez votre connexion.`);
        action("Réessayer", () => prepare(job), true);
      }
    }

    async function retrieve(job, id) {
      const signal = job.controller.signal;
      for (let attempt = 0; attempt < 2; attempt++) {
        const access = await api.getPhotoAccess(id, "original");
        if (signal.aborted) return;
        const response = await fetch(safeUrl(access.url), { cache: "no-store", signal });
        if (!response.ok) {
          await response.body?.cancel();
          if (!attempt && [401, 403].includes(response.status)) continue;
          throw new Error("Original indisponible");
        }
        const blob = await readOriginal(response, maxBytes - job.bytes, access.contentType);
        if (signal.aborted) return;
        job.files.set(id, new File([blob], access.fileName, { type: blob.type }));
        job.bytes += blob.size;
        return;
      }
    }

    function download(file) {
      const link = document.createElement("a");
      const url = URL.createObjectURL(file);
      link.href = url;
      link.download = file.name;
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    }

    async function share(job) {
      screen("Partage en cours…");
      try {
        // Aucun await avant le partage : Safari exige le geste de ce clic.
        await navigator.share({ files: [...job.files.values()] });
        if (operation === job) reset();
      } catch (error) {
        if (operation !== job) return;
        if (error.name === "AbortError") stop();
        else alternatives(job, "Partage impossible. Essayez un petit lot ou enregistrez séparément.");
      }
    }

    function alternatives(job, text) {
      screen(text);
      let compatible = false;
      try {
        compatible = navigator.share && navigator.canShare?.({ files: [...job.files.values()] });
      } catch { /* Formats non pris en charge. */ }
      if (compatible) {
        const n = job.files.size;
        const label = n === 1 ? "Enregistrer la photo" : `Enregistrer les ${n} photos`;
        action(appleMobile() ? label : "Partager le lot", () => share(job), true);
      } else if (appleMobile()) {
        message.textContent += " Partage indisponible. Essayez un petit lot ou téléchargez séparément.";
      }
      action("Télécharger une par une", () => {
        screen("Touchez uniquement les fichiers manquants. Vérifiez vos téléchargements.");
        let number = 0;
        for (const file of job.files.values()) {
          action(`${++number} · ${file.name}`, button => {
            try {
              download(file);
              button.disabled = true;
              button.textContent = "Demandé · " + button.textContent;
            } catch {
              message.textContent = "Téléchargement impossible. Réessayez.";
            }
          });
        }
      });
    }

    async function dispatch(job) {
      if (appleMobile()) {
        alternatives(job, "Dans le menu de partage, choisissez l’enregistrement des images si proposé.");
        return;
      }
      let sent = 0;
      for (const file of job.files.values()) {
        if (operation !== job) return;
        try {
          download(file);
        } catch {
          alternatives(job, `Échec pour ${file.name}. Vérifiez les fichiers déjà reçus.`);
          return;
        }
        screen(`Téléchargements demandés… ${++sent}/${job.files.size}`);
        await new Promise(resolve => setTimeout(resolve, 400));
      }
      if (operation === job) alternatives(job,
        "Vérifiez vos téléchargements. Le navigateur peut en bloquer certains. En cas de manque, partagez le lot ou reprenez les fichiers manquants.");
    }

    async function prepare(job) {
      const progress = () => screen(`Préparation des photos… ${job.files.size}/${choices.size}`, true);
      progress();
      try {
        for (const id of choices.keys()) {
          job.current = id;
          if (!job.files.has(id)) await retrieve(job, id);
          if (operation !== job) return;
          expireAfterInactivity(job);
          progress();
        }
        // Une URL signée peut rester valide après un retrait. Recontrôler le lot.
        for (const id of choices.keys()) {
          job.current = id;
          await api.getPhotoAccess(id, "original");
          if (operation !== job) return;
        }
        expireAfterInactivity(job);
        job.ready = [...choices.keys()];
        await dispatch(job);
      } catch (error) {
        fail(job, error);
      }
    }

    function expireAfterInactivity(job) {
      clearTimeout(job.expiry);
      job.expiry = setTimeout(() => {
        if (operation !== job) return;
        stop();
        get("selectionHint").textContent = "Délai dépassé. Relancez la préparation.";
      }, 180000);
    }

    function start() {
      if (operation || !choices.size) return;
      const job = { controller: new AbortController(), files: new Map(), bytes: 0, index: 0 };
      operation = job;
      dialog.showModal();
      expireAfterInactivity(job);
      job.watch = setInterval(async () => {
        if (job.checking) return;
        job.checking = true;
        // Même contrôle de verrouillage et de visibilité pendant un transfert lent.
        const id = job.ready ? job.ready[job.index++ % job.ready.length] : job.current;
        try {
          await api.getPhotoAccess(id, "original");
        } catch (error) {
          if ([401, 403, 404, 410, 423].includes(error.status) || error.code === "GALLERY_LOCKED") {
            fail(job, error, id);
          }
        } finally {
          job.checking = false;
        }
      }, 5000);
      prepare(job);
    }

    toggle.hidden = false;
    toggle.onclick = () => {
      if (active) return reset();
      active = true;
      update();
    };
    save.onclick = start;
    cancel.onclick = stop;
    dialog.oncancel = stop;
    window.addEventListener("pagehide", stop);
    return { bind, reset };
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
        selection.reset();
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

    const selection = createSelection({ get, grid, api, safeUrl, showError, status });

    function card(photo) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "gallery-item";
      selection.bind(button, photo, () => preview(photo));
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
      download.hidden = true;
      download.style.display = "none";
      photoStatus.textContent = "Chargement de l’aperçu…";

      async function show(retried) {
        const access = await api.getPhotoAccess(photo.id, "consultation");
        if (request !== previewRevision) return;
        image.onload = () => {
          photoStatus.textContent = "";
          download.hidden = false;
          download.style.display = "block";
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

    async function original() {
      const photo = selected;
      const revision = previewRevision;
      const current = () => revision === previewRevision && selected === photo;
      if (!photo || download.hidden) return;
      try {
        await saveOriginal(async () => {
          photoStatus.textContent = "";
          const access = await api.getPhotoAccess(photo.id, "original");
          if (!current()) return {};
          const response = await fetch(safeUrl(access.url), { cache: "no-store" });
          if (!response.ok) throw new Error("Téléchargement interrompu.");
          return { blob: await response.blob(), name: access.fileName, type: access.contentType };
        }, current);
      } catch (error) {
        if (current()) await showError(error, photoStatus, "Téléchargement interrompu. Réessayez.");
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
    }

    function leave() {
      selection.reset();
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

    return {
      refresh, original, close, leave,
      search() {
        clearTimeout(debounce);
        revision++;
        debounce = setTimeout(refresh, 250);
      }
    };
  }

  window.OGGallery = Object.freeze({ create, saveOriginal });
})();
