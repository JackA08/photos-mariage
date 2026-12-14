"use strict";

(() => {
  const formatParis = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  });

  function parisInputDate(date) {
    const parts = Object.fromEntries(formatParis.formatToParts(date).map(({ type, value }) => [type, value]));
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  }

  function parisInstant(value) {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error("Indiquez une date et une heure.");
    const utc = Date.parse(value + ":00Z");
    if (!Number.isFinite(utc)) throw new Error("Date invalide.");
    const candidates = [1, 2].map((hours) => new Date(utc - hours * 3_600_000))
      .filter((date) => parisInputDate(date) === value);
    if (candidates.length !== 1) {
      throw new Error("Cette heure est ambiguë ou inexistante à Paris lors du changement d’heure. Choisissez une autre heure.");
    }
    return candidates[0].toISOString();
  }

  function create(api) {
    const get = (id) => document.getElementById(id);
    const login = get("adminLogin");
    const panel = get("adminPanel");
    const date = get("adminDate");
    const notice = get("adminNotice");
    const state = get("adminState");
    let session;
    let expiryTimer;
    let busy = false;

    const removed = get("withdrawals");
    const list = get("withdrawList");
    const more = get("withdrawMore");
    const message = get("withdrawStatus");
    let cursor;
    function resetPhotos() {
      list.replaceChildren();
      cursor = null;
      message.textContent = "";
      more.hidden = true;
    }

    function clearSession() {
      if (removed) {
        removed.open = false;
        resetPhotos();
      }
      session = null;
      clearTimeout(expiryTimer);
      login.hidden = false;
      panel.hidden = true;
      state.textContent = "";
    }

    function settings(status) {
      const opening = new Date(status.opensAt);
      date.value = parisInputDate(opening);
      get("adminTimeZone").textContent = "Heure de Paris · " +
        new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }).format(opening);
      if (status.opened) state.textContent = "La galerie est actuellement ouverte.";
      else if (status.forcedLocked) state.textContent = "La galerie est verrouillée manuellement. Programmez une nouvelle ouverture ou ouvrez-la maintenant.";
      else state.textContent = "La galerie est actuellement verrouillée et s’ouvrira automatiquement à la date définie.";
      if (status.backup) {
        const { pending, errors, lastRun, outcome } = status.backup;
        const last = lastRun ? new Date(lastRun).toLocaleString("fr-FR", { timeZone: "Europe/Paris" }) : "aucun";
        const warning = errors || !lastRun || outcome === "failed" || Date.now() - Date.parse(lastRun) > 15 * 60_000;
        state.textContent += ` ${warning ? "Sauvegarde à contrôler." : "Sauvegarde."} ${pending} en attente, ${errors} en erreur. Dernier passage terminé (Paris) : ${last}.`;
      }
    }

    async function run(operation, buttons) {
      if (busy) return;
      busy = true;
      buttons.forEach((button) => { button.disabled = true; });
      notice.textContent = "";
      try {
        await operation();
      } catch (error) {
        if (error.status === 401) {
          const hadSession = !!session;
          clearSession();
          notice.textContent = hadSession ? "Session expirée. Connectez-vous de nouveau." : "Mot de passe incorrect.";
        } else {
          notice.textContent = error.message || "Action indisponible. Réessayez.";
        }
      } finally {
        buttons.forEach((button) => { button.disabled = false; });
        busy = false;
      }
    }

    login.addEventListener("submit", (event) => {
      event.preventDefault();
      run(async () => {
        const input = get("adminPassword");
        const loginRequest = api.createAdminSession(input.value);
        input.value = "";
        session = await loginRequest;
        expiryTimer = setTimeout(() => {
          clearSession();
          notice.textContent = "Votre session a expiré.";
        }, Math.max(0, Date.parse(session.expiresAt) - Date.now()));
        settings(await api.getAdminGallery(session.token));
        login.hidden = true;
        panel.hidden = false;
      }, [...login.querySelectorAll("button")]);
    });

    const actions = [...panel.querySelectorAll("button")];
    if (removed && api.getWithdrawals && api.restorePhoto) {
      removed.hidden = false;
      const paris = new Intl.DateTimeFormat("fr-FR", {
        timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short"
      });

      function card(photo) {
        const article = document.createElement("article");
        const name = photo.guest || "Invité";
        const detail = document.createElement("p");
        detail.textContent = name + " · Retrait le " + paris.format(new Date(photo.hiddenAt)) + " (Paris)";
        if (photo.thumbnail && /^https:\/\//i.test(photo.thumbnail)) {
          const image = document.createElement("img");
          image.alt = "Photo retirée de " + name;
          image.referrerPolicy = "no-referrer";
          image.onerror = () => { image.replaceWith("Aperçu indisponible. Actualisez la liste."); };
          image.src = photo.thumbnail;
          article.append(image);
        } else {
          article.append("Aperçu indisponible.");
        }
        article.append(detail);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "big-button";
        button.textContent = photo.eligible ? "Restaurer" : "Restauration indisponible";
        button.disabled = !photo.eligible;
        button.onclick = () => {
          if (busy || !session || !window.confirm("Restaurer la photo de " + name +
              " ? Elle sera visible aux invités dès que la galerie sera ouverte.")) return;
          run(async () => {
            const current = session;
            message.textContent = "Vérification de l’original…";
            try {
              await api.restorePhoto(photo.id, current.token);
            } catch (error) {
              if (session === current) message.textContent = "Restauration non confirmée. Actualisez la liste.";
              throw error;
            }
            if (session !== current || !removed.open) return;
            article.remove();
            message.textContent = "Photo restaurée." +
              (!list.childElementCount && !cursor ? " Aucune autre photo retirée." : "");
          }, [...actions, button]);
        };
        article.append(button);
        return article;
      }

      function loadPhotos(append) {
        run(async () => {
          const current = session;
          if (!current) return;
          if (!append) resetPhotos();
          message.textContent = "Chargement…";
          try {
            const page = await api.getWithdrawals(current.token, cursor);
            if (current !== session || !removed.open) return;
            list.append(...page.photos.map(card));
            cursor = page.next;
            more.hidden = !cursor;
            message.textContent = list.childElementCount ? "" : "Aucune photo retirée.";
          } catch (error) {
            if (session === current) message.textContent = "Liste indisponible. Réessayez.";
            throw error;
          }
        }, actions);
      }

      removed.addEventListener("toggle", () => {
        if (removed.open) loadPhotos(false);
        else resetPhotos();
      });
      get("withdrawRefresh").onclick = () => loadPhotos(false);
      more.onclick = () => loadPhotos(true);
    }

    const change = (operation, resultMessage) => run(async () => {
      if (!session) return;
      settings(await operation(session.token));
      notice.textContent = resultMessage;
    }, actions);

    get("adminSchedule").addEventListener("submit", (event) => {
      event.preventDefault();
      change((token) => api.updateAdminGallery({ opensAt: parisInstant(date.value) }, token), "Date enregistrée.");
    });
    get("adminOpen").addEventListener("click", () =>
      change((token) => api.openAdminGallery(token), "Galerie ouverte."));
    get("adminLock").addEventListener("click", () =>
      change((token) => api.lockAdminGallery(token), "Galerie verrouillée."));
    get("adminLogout").addEventListener("click", () => run(async () => {
      const token = session?.token;
      clearSession();
      if (token) await api.revokeAdminSession(token);
      notice.textContent = "Vous êtes déconnecté(e).";
    }, actions));
    window.addEventListener("pagehide", clearSession);
  }

  window.OGAdmin = Object.freeze({ create });
})();
