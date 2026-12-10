"use strict";

(() => {
  const limits = { bytes: 52_428_800, timeout: 120_000 };
  const supported = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);
  const extensions = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
    webp: "image/webp", heic: "image/heic", heif: "image/heif" };
  // Délais validés pour les interruptions ordinaires : 0 ; 1-2 ; 4-5 ;
  // 6-7 ; 8-9 ; 10-11 ; environ 15 secondes à partir du 7e échec.
  const quickRetryBase = [0, 0, 1000, 4000, 6000, 8000, 10000, 15000];
  const quickPause = (attempt) => {
    if (attempt <= 1) return 0;
    return quickRetryBase[Math.min(attempt, 7)] + Math.random() * 1000;
  };
  // En cas de surcharge/indisponibilité serveur, conserver un recul
  // progressif pour ne pas saturer Scaleway lors d'une panne collective.
  const serverPause = (attempt) =>
    Math.min(120_000, 1500 * 2 ** Math.min(attempt, 7)) + Math.random() * 1000;
  const retryDelay = (attempt, status) =>
    [429, 503].includes(status) ? serverPause(attempt) : quickPause(attempt);

  function openDatabase(onBlocked) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open("PhotosInvitesDB", 2);
      open.onblocked = onBlocked;
      open.onerror = () => reject(open.error);
      open.onupgradeneeded = () => {
        const db = open.result;
        const photos = db.objectStoreNames.contains("photos")
          ? open.transaction.objectStore("photos")
          : db.createObjectStore("photos", { keyPath: "id", autoIncrement: true });

        photos.createIndex("nextAttempt", "nextAttempt");
        photos.createIndex("legacyCompressed", "legacyCompressed");
        const receipts = db.createObjectStore("receipts", { keyPath: "photoId" });
        receipts.createIndex("status", "status");

        const cursor = photos.openCursor();
        cursor.onsuccess = () => {
          const entry = cursor.result;
          if (!entry) return;
          const photo = entry.value;
          entry.update({ ...photo, legacyCompressed: 1, uploadId: crypto.randomUUID(), nextAttempt: 0 });
          entry.continue();
        };
      };
      open.onsuccess = () => resolve(open.result);
    });
  }

  function write(db, names, operation) {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(names, "readwrite");
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error ?? new Error("Stockage local interrompu."));
      operation(transaction);
    });
  }

  function read(db, store, operation) {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(store, "readonly");
      const request = operation(transaction.objectStore(store));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function putOriginal(reservation, blob, progress) {
    return new Promise((resolve, reject) => {
      const transfer = new XMLHttpRequest();
      transfer.open("PUT", reservation.uploadUrl);
      transfer.timeout = limits.timeout;
      for (const [name, value] of Object.entries(reservation.uploadHeaders)) {
        transfer.setRequestHeader(name, value);
      }
      transfer.upload.onprogress = (event) => {
        if (event.lengthComputable) progress(event.loaded, event.total);
      };
      transfer.onload = () => {
        if ((transfer.status >= 200 && transfer.status < 300) || transfer.status === 412) resolve();
        else reject(new Error("Le stockage a refusé le transfert. Une nouvelle tentative est prévue."));
      };
      transfer.onerror = transfer.ontimeout = transfer.onabort = () =>
        reject(new Error("Transfert interrompu. La photo est toujours sur cet appareil."));
      transfer.send(blob);
    });
  }

  function create({ api, concurrency, onChange, onError }) {
    let db;
    let active = false;
    let timer;
    let pollTimer;
    let polling = false;
    let hashTurn = Promise.resolve();
    let waitingForLock = null;
    const inFlight = new Map();

    function updatePhotos(operation) {
      return write(db, ["photos"], (tx) => operation(tx.objectStore("photos")));
    }

    async function counts() {
      const [waiting, legacy, failures, permanent, secured, stored, processing, ready, rejected] = await Promise.all([
        read(db, "photos", (store) => store.count()),
        read(db, "photos", (store) => store.index("legacyCompressed").count(1)),
        read(db, "photos", (store) => store.index("nextAttempt").count(IDBKeyRange.lowerBound(1))),
        // Une erreur 400/413/415 ne se relance jamais automatiquement.
        // La distinguer des erreurs temporaires sans lire les blobs des photos.
        read(db, "photos", (store) => store.index("nextAttempt").count(IDBKeyRange.only(Number.MAX_SAFE_INTEGER))),
        read(db, "receipts", (store) => store.count()),
        ...["stored", "processing", "ready", "rejected"].map((status) =>
          read(db, "receipts", (store) => store.index("status").count(status)))
      ]);
      onChange({ waiting, legacy, failures, retryable: failures - permanent, permanent,
        secured, stored, processing, ready, rejected,
        transfers: [...inFlight.values()] });
    }

    function report() {
      if (db) counts().catch(() => onError("Le suivi du stockage local est indisponible."));
    }

    function digest(blob) {
      const task = hashTurn.then(async () => {
        const result = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
        return Array.from(new Uint8Array(result), (value) => value.toString(16).padStart(2, "0")).join("");
      });
      hashTurn = task.catch(() => {});
      return task;
    }

    async function upload(entry) {
      inFlight.set(entry.id, { bytes: 0, total: 0 });
      report();
      let stage = "preparation";
      let stageSince = performance.now();
      const stages = {};
      function step(next) {
        stages[stage] = Math.round(performance.now() - stageSince);
        stage = next;
        stageSince = performance.now();
        const transfer = inFlight.get(entry.id);
        if (transfer) {
          inFlight.set(entry.id, { ...transfer, stage });
          onChange({ transfers: [...inFlight.values()] });
        }
      }
      inFlight.set(entry.id, { bytes: 0, total: 0, stage });
      onChange({ transfers: [...inFlight.values()] });
      try {
        const legacy = Boolean(entry.legacyCompressed || entry.photo);
        const blob = entry.blob || await (await fetch(entry.photo)).blob();
        const type = entry.contentType || blob.type;
        const original = entry.original || {
          fileName: entry.nom, sizeBytes: blob.size, contentType: type, sha256: await digest(blob)
        };
        // Mémoriser l'empreinte dès son calcul : une reprise ne doit pas relire
        // inutilement un fichier volumineux si la réservation ou le PUT échoue.
        if (!entry.original) {
          entry.original = original;
          await updatePhotos((photos) => photos.put(entry));
        }
        step("reservation");
        const reservation = await api.reserveUpload({
          idempotencyKey: entry.uploadId,
          guest: { firstName: entry.prenom, lastName: entry.nomUtilisateur },
          original,
          legacyCompressed: legacy
        });
        const confirmation = { sizeBytes: original.sizeBytes, sha256: original.sha256 };
        let proof = reservation;
        if (!reservation.durable) {
          if (reservation.uploadGrantId && reservation.uploadGrantId !== entry.uploadGrantId) {
            entry.putCompleted = false;
            entry.uploadGrantId = reservation.uploadGrantId;
          }
          if (!entry.putCompleted) {
            step("transfert");
            await putOriginal(reservation, blob, (bytes, total) => {
              inFlight.set(entry.id, { bytes, total, stage });
              onChange({ transfers: [...inFlight.values()] });
            });
            entry.putCompleted = true;
            entry.original = original;
            await updatePhotos((photos) => photos.put(entry));
          }
          try {
            step("confirmation");
            proof = await api.confirmStored(reservation.photoId, confirmation, entry.uploadId);
          } catch (error) {
            if (error.code === "UPLOAD_NOT_FOUND" || error.code === "UPLOAD_INTEGRITY_MISMATCH") {
              entry.putCompleted = false;
            }
            throw error;
          }
        }

        if (proof.durable !== true || proof.photoId !== reservation.photoId ||
            proof.sha256 !== original.sha256 || proof.sizeBytes !== original.sizeBytes ||
            !["stored", "processing", "ready", "rejected"].includes(proof.status)) {
          throw new Error("La preuve de stockage est incomplète. La photo reste sur cet appareil.");
        }

        step("recu");
        await write(db, ["photos", "receipts"], (tx) => {
          tx.objectStore("receipts").put({
            photoId: proof.photoId, uploadId: entry.uploadId, status: proof.status,
            fileName: entry.nom, legacyCompressed: legacy, securedAt: Date.now()
          });
          tx.objectStore("photos").delete(entry.id);
        });
        schedulePoll();
        stages[stage] = Math.round(performance.now() - stageSince);
        console.info("O&G upload timings (ms)", stages);
      } catch (error) {
        stages[stage] = Math.round(performance.now() - stageSince);
        entry.attempts = (entry.attempts || 0) + 1;
        const invalid = [400, 413, 415].includes(error.status);
        const delay = invalid ? null : retryDelay(entry.attempts, error.status);
        entry.nextAttempt = invalid ? Number.MAX_SAFE_INTEGER : Date.now() + delay;
        entry.retryPolicyVersion = 2;
        // Diagnostic technique sans nom d'invité, nom de fichier ou empreinte.
        console.warn("O&G upload retry", {
          stage, status: error.status ?? null, code: error.code ?? "NETWORK_OR_UNKNOWN",
          attempt: entry.attempts, retryDelayMs: delay, timingsMs: stages
        });
        await updatePhotos((photos) => photos.put(entry));
        onError(invalid
          ? `Photo conservée sur cet appareil. ${error.message}`
          : "Un envoi a été interrompu. La photo est conservée et l’envoi reprendra.");
      } finally {
        inFlight.delete(entry.id);
        report();
      }
    }

    async function drain() {
      while (navigator.onLine && document.visibilityState !== "hidden") {
        const entries = await read(db, "photos", (store) =>
          store.index("nextAttempt").getAll(IDBKeyRange.upperBound(Date.now()), concurrency));
        if (!entries.length) return;
        const results = await Promise.allSettled(entries.map(upload));
        if (results.some((result) => result.status === "rejected")) {
          onError("Écriture locale impossible. Les photos en attente sont conservées.");
          return;
        }
      }
    }

    async function scheduleNext() {
      // Programmer la prochaine reprise au bon moment, sans ajouter
      // systématiquement jusqu'à quatre secondes à la temporisation.
      clearTimeout(timer);
      const cursor = await read(db, "photos", (store) => store.index("nextAttempt").openCursor());
      // Les erreurs non récupérables (400/413/415) restent conservées en base.
      // Elles ne doivent pas empêcher la planification des autres photos.
      if (!cursor || cursor.value.nextAttempt === Number.MAX_SAFE_INTEGER) return;
      const delay = Math.min(120_000, Math.max(1000, cursor.value.nextAttempt - Date.now()));
      timer = setTimeout(trigger, delay);
    }

    async function runWithUploadLock() {
      if (!navigator.locks?.request) return drain();
      // Sans ifAvailable : Safari peut garder brièvement le verrou après un
      // rafraîchissement. Ne jamais abandonner silencieusement l'envoi.
      const controller = new AbortController();
      waitingForLock = controller;
      let acquired = false;
      const deadline = setTimeout(() => {
        if (!acquired) controller.abort();
      }, 10_000);
      try {
        await navigator.locks.request("og-uploads", { signal: controller.signal }, async () => {
          acquired = true;
          clearTimeout(deadline);
          waitingForLock = null;
          if (!db || !navigator.onLine || document.visibilityState === "hidden") return;
          await drain();
        });
      } catch (error) {
        if (error?.name === "AbortError") {
          if (document.visibilityState !== "hidden" && navigator.onLine) {
            console.warn("O&G upload lock wait timed out; retry scheduled");
          }
          return;
        }
        throw error;
      } finally {
        clearTimeout(deadline);
        if (waitingForLock === controller) waitingForLock = null;
      }
    }

    function trigger() {
      if (!db || active || !navigator.onLine || document.visibilityState === "hidden") return;
      clearTimeout(timer);
      active = true;
      runWithUploadLock().catch(() => {
        onError("La file d’envoi est momentanément indisponible. Une reprise est prévue.");
      }).finally(() => {
        active = false;
        scheduleNext().catch(() => { timer = setTimeout(trigger, 4000); });
      });
    }

    function suspendLockWait() {
      if (waitingForLock) waitingForLock.abort();
    }

    async function refreshReceipts() {
      if (!db || !navigator.onLine || polling || document.visibilityState === "hidden") return;
      polling = true;
      try {
        const recent = await Promise.all(["stored", "processing"].map((status) =>
          read(db, "receipts", (store) => store.index("status").getAll(status, 20))));
        const results = await Promise.allSettled(recent.flat().slice(0, 6).map(async (receipt) => {
          const state = await api.getProcessingStatus(receipt.photoId, receipt.uploadId);
          if (state.durable && state.status !== receipt.status) {
            await write(db, ["receipts"], (tx) =>
              tx.objectStore("receipts").put({ ...receipt, status: state.status }));
          }
        }));
        if (results.length) schedulePoll();
      } catch {
        schedulePoll();
      } finally {
        polling = false;
        report();
      }
    }

    function schedulePoll() {
      clearTimeout(pollTimer);
      pollTimer = setTimeout(refreshReceipts, 15_000);
    }

    async function enqueue(file, guest) {
      if (!db || !guest) throw new Error("Le stockage local ou l’identification est indisponible.");
      const contentType = supported.has(file.type) ? file.type : extensions[file.name.split(".").pop().toLowerCase()];
      if (!contentType || file.size < 1 || file.size > limits.bytes) {
        throw new Error("Choisissez une photo JPEG, PNG, WebP, HEIC ou HEIF de 50 Mio maximum.");
      }
      try {
        await updatePhotos((photos) => photos.add({
          blob: file, nom: file.name, prenom: guest.prenom, nomUtilisateur: guest.nom,
          uploadId: crypto.randomUUID(), date: Date.now(), nextAttempt: 0, contentType
        }));
      } catch (error) {
        if (error.name === "QuotaExceededError") {
          throw new Error("Stockage local saturé. Libérez de l’espace ou laissez les envois en attente se terminer.");
        }
        throw error;
      }
      report();
      trigger();
    }

    return {
      async start() {
        db = await openDatabase(() => onError("Fermez les autres onglets de l’application, puis réessayez."));
        db.onversionchange = () => {
          db.close();
          db = null;
          onError("Rechargez la page pour terminer la mise à jour.");
        };
        // GAS may have queued legacy rows after this database was upgraded.
        await write(db, ["photos"], (tx) => {
          const cursor = tx.objectStore("photos").openCursor();
          cursor.onsuccess = () => {
            const entry = cursor.result;
            if (!entry) return;
            const photo = entry.value;
            let revised = photo;
            if (!photo.uploadId && typeof photo.photo === "string") {
              revised = { ...revised, uploadId: crypto.randomUUID(), nextAttempt: 0, legacyCompressed: 1 };
            }
            // Les photos mises en attente sous l'ancienne politique pouvaient
            // encore patienter jusqu'à 120 secondes. Recaler UNE SEULE FOIS
            // leur prochaine échéance sans supprimer le fichier ni réinitialiser
            // le nombre de tentatives ou la clé d'idempotence.
            if (photo.attempts > 0 && photo.retryPolicyVersion !== 2 &&
                Number.isFinite(photo.nextAttempt) &&
                photo.nextAttempt > 0 && photo.nextAttempt !== Number.MAX_SAFE_INTEGER) {
              const cap = Date.now() + quickPause(photo.attempts);
              revised = { ...revised, nextAttempt: Math.min(photo.nextAttempt, cap), retryPolicyVersion: 2 };
            }
            if (revised !== photo) entry.update(revised);
            entry.continue();
          };
        });
        report();
        trigger();
        refreshReceipts();
        window.addEventListener("online", trigger);
        window.addEventListener("online", refreshReceipts);
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "hidden") suspendLockWait();
          else trigger();
        });
        document.addEventListener("visibilitychange", refreshReceipts);
        window.addEventListener("pagehide", suspendLockWait);
        // Safari peut restaurer une page après verrouillage sans nouvel événement online.
        window.addEventListener("pageshow", trigger);
        window.addEventListener("focus", trigger);
        window.addEventListener("pageshow", refreshReceipts);
      },
      enqueue
    };
  }

  window.OGPhotoQueue = Object.freeze({ create });
})();
