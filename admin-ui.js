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

    function clearSession() {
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
