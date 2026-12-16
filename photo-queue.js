"use strict";

(() => {
  const uploadLock = "og-uploads";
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

  function openDatabase(onBlocked, failIfBlocked = false) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open("PhotosInvitesDB", 3);
      let blocked = false;
      open.onblocked = () => {
        if (!failIfBlocked) return onBlocked();
        blocked = true;
        reject(new Error("Ouverture bloquée"));
      };
      open.onerror = () => reject(open.error);
      open.onupgradeneeded = (event) => {
        if (blocked) return open.transaction.abort();
        const db = open.result;
        const tx = open.transaction;
        const photos = db.objectStoreNames.contains("photos")
          ? tx.objectStore("photos")
          : db.createObjectStore("photos", { keyPath: "id", autoIncrement: true });

        if (event.oldVersion < 2) {
          if (!photos.indexNames.contains("nextAttempt")) photos.createIndex("nextAttempt", "nextAttempt");
          if (!photos.indexNames.contains("legacyCompressed")) photos.createIndex("legacyCompressed", "legacyCompressed");
          const receipts = db.objectStoreNames.contains("receipts")
            ? tx.objectStore("receipts")
            : db.createObjectStore("receipts", { keyPath: "photoId" });
          if (!receipts.indexNames.contains("status")) receipts.createIndex("status", "status");
        }

        // Les fichiers restent dans 'photos'. Les relances et checkpoints
        // vivent dans une seconde table : plus aucune réécriture du Blob.
        const states = db.objectStoreNames.contains("queueStates")
          ? tx.objectStore("queueStates")
          : db.createObjectStore("queueStates", { keyPath: "id" });
        if (!states.indexNames.contains("nextAttempt")) states.createIndex("nextAttempt", "nextAttempt");
        if (!states.indexNames.contains("legacyCompressed")) states.createIndex("legacyCompressed", "legacyCompressed");

        // Migration des photos existantes sans modifier leur Blob.
        const cursor = photos.openCursor();
        cursor.onsuccess = () => {
          const current = cursor.result;
          if (!current) return;
          const photo = current.value;
          const legacy = Boolean(photo.legacyCompressed || typeof photo.photo === "string");
          states.put({
            id: photo.id,
            uploadId: photo.uploadId || crypto.randomUUID(),
            attempts: photo.attempts || 0,
            nextAttempt: Number.isFinite(photo.nextAttempt) ? photo.nextAttempt : 0,
            retryPolicyVersion: photo.retryPolicyVersion ?? 2,
            legacyCompressed: legacy ? 1 : 0,
            ...(photo.original && { original: photo.original }),
            ...(photo.uploadGrantId && { uploadGrantId: photo.uploadGrantId }),
            putCompleted: Boolean(photo.putCompleted)
          });
          current.continue();
        };
      };
      open.onsuccess = () => blocked ? open.result.close() : resolve(open.result);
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
    // Une photo dont l'écriture locale a échoué est mise en repos en mémoire :
    // on peut traiter les autres sans la relire en boucle ni modifier son blob.
    const localWriteCooldown = new Map();
    const LOCAL_WRITE_RETRY_MS = 15_000;

    function localWriteFailure(error, stage, id) {
      localWriteCooldown.set(id, Date.now() + LOCAL_WRITE_RETRY_MS);
      const kind = typeof error?.name === "string" && /^[A-Za-z]+Error$/.test(error.name)
        ? error.name : "Erreur inconnue";
      console.warn("O&G local write failed", { stage, errorName: kind });
      onError(`Stockage local : ${kind} pendant ${stage}. La photo reste sur l'appareil ; nouvelle tentative automatique.`);
    }

    // Conserve uniquement les identifiants en mémoire pendant la recherche.
    // Les fichiers volumineux ne sont chargés qu'au moment du transfert.
    function scanQueue(now = Date.now()) {
      return new Promise((resolve, reject) => {
        let earliest = Infinity;
        let settled = false;
        const tx = db.transaction("queueStates", "readonly");
        const request = tx.objectStore("queueStates").index("nextAttempt").openKeyCursor();
        const fail = () => {
          if (!settled) { settled = true; reject(tx.error || request.error || new Error("Lecture de la file interrompue.")); }
        };
        tx.onabort = fail;
        request.onerror = fail;
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) {
            settled = true;
            resolve({ id: null, due: earliest });
            return;
          }
          if (cursor.key === Number.MAX_SAFE_INTEGER) {
            settled = true;
            resolve({ id: null, due: earliest });
            return;
          }
          const until = localWriteCooldown.get(cursor.primaryKey) || 0;
          if (until && until <= now) localWriteCooldown.delete(cursor.primaryKey);
          const due = Math.max(cursor.key, until);
          if (due <= now) {
            settled = true;
            resolve({ id: cursor.primaryKey, due: now });
            return;
          }
          earliest = Math.min(earliest, due);
          cursor.continue();
        };
      });
    }

    function updateState(state) {
      return write(db, ["queueStates"], (tx) => tx.objectStore("queueStates").put(state));
    }

    async function counts() {
      const [waiting, legacy, failures, permanent, secured, stored, processing, ready, rejected] = await Promise.all([
        read(db, "queueStates", (store) => store.count()),
        read(db, "queueStates", (store) => store.index("legacyCompressed").count(1)),
        read(db, "queueStates", (store) => store.index("nextAttempt").count(IDBKeyRange.lowerBound(1))),
        // Une erreur 400/413/415 ne se relance jamais automatiquement.
        // La distinguer des erreurs temporaires sans lire les blobs des photos.
        read(db, "queueStates", (store) => store.index("nextAttempt").count(IDBKeyRange.only(Number.MAX_SAFE_INTEGER))),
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

    async function upload(entry, state) {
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
        const legacy = Boolean(state.legacyCompressed || entry.photo);
        const blob = entry.blob || await (await fetch(entry.photo)).blob();
        const type = entry.contentType || blob.type;
        const original = state.original || {
          fileName: entry.nom, sizeBytes: blob.size, contentType: type, sha256: await digest(blob)
        };
        // Mémoriser l'empreinte dès son calcul : une reprise ne doit pas relire
        // inutilement un fichier volumineux si la réservation ou le PUT échoue.
        if (!state.original) {
          state.original = original;
          try {
            await updateState(state);
          } catch (error) {
            localWriteFailure(error, "mémorisation de l'empreinte", entry.id);
          }
        }
        step("reservation");
        const reservation = await api.reserveUpload({
          idempotencyKey: state.uploadId,
          guest: { firstName: entry.prenom, lastName: entry.nomUtilisateur },
          original,
          legacyCompressed: legacy
        });
        const confirmation = { sizeBytes: original.sizeBytes, sha256: original.sha256 };
        let proof = reservation;
        if (!reservation.durable) {
          if (reservation.uploadGrantId && reservation.uploadGrantId !== state.uploadGrantId) {
            state.putCompleted = false;
            state.uploadGrantId = reservation.uploadGrantId;
          }
          if (!state.putCompleted) {
            step("transfert");
            await putOriginal(reservation, blob, (bytes, total) => {
              inFlight.set(entry.id, { bytes, total, stage });
              onChange({ transfers: [...inFlight.values()] });
            });
            state.putCompleted = true;
            state.original = original;
            // Le checkpoint léger ne réécrit plus le fichier photo.
            try {
              await updateState(state);
            } catch (error) {
              localWriteFailure(error, "mémorisation du transfert", entry.id);
            }
          }
          try {
            step("confirmation");
            proof = await api.confirmStored(reservation.photoId, confirmation, state.uploadId);
          } catch (error) {
            if (error.code === "UPLOAD_NOT_FOUND" || error.code === "UPLOAD_INTEGRITY_MISMATCH") {
              state.putCompleted = false;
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
        await write(db, ["photos", "queueStates", "receipts"], (tx) => {
          tx.objectStore("receipts").put({
            photoId: proof.photoId, uploadId: state.uploadId, status: proof.status,
            fileName: entry.nom, legacyCompressed: legacy, securedAt: Date.now()
          });
          tx.objectStore("photos").delete(entry.id);
          tx.objectStore("queueStates").delete(entry.id);
        });
        localWriteCooldown.delete(entry.id);
        schedulePoll();
        stages[stage] = Math.round(performance.now() - stageSince);
        console.info("O&G upload timings (ms)", stages);
      } catch (error) {
        stages[stage] = Math.round(performance.now() - stageSince);
        state.attempts = (state.attempts || 0) + 1;
        const invalid = [400, 413, 415].includes(error.status);
        const delay = invalid ? null : retryDelay(state.attempts, error.status);
        state.nextAttempt = invalid ? Number.MAX_SAFE_INTEGER : Date.now() + delay;
        state.retryPolicyVersion = 2;
        // Diagnostic technique sans nom d'invité, nom de fichier ou empreinte.
        console.warn("O&G upload retry", {
          stage, status: error.status ?? null, code: error.code ?? "NETWORK_OR_UNKNOWN",
          attempt: state.attempts, retryDelayMs: delay, timingsMs: stages
        });
        try {
          await updateState(state);
          localWriteCooldown.delete(entry.id);
          onError(invalid
            ? `Photo conservée sur cet appareil. ${error.message}`
            : "Un envoi a été interrompu. La photo est conservée et l’envoi reprendra.");
        } catch (writeError) {
          localWriteFailure(writeError, stage, entry.id);
          // La date de reprise en mémoire protège les autres photos de la file.
          // L'entrée originale est toujours présente dans IndexedDB.
        }
      } finally {
        inFlight.delete(entry.id);
        report();
      }
    }

    async function drain() {
      while (db && navigator.onLine && document.visibilityState !== "hidden") {
        const candidate = await scanQueue();
        if (candidate.id === null) return;
        const [entry, state] = await Promise.all([
          read(db, "photos", (store) => store.get(candidate.id)),
          read(db, "queueStates", (store) => store.get(candidate.id))
        ]);
        if (!state) continue;
        if (!entry) {
          // Réparation d'une éventuelle métadonnée orpheline.
          try {
            await write(db, ["queueStates"], (tx) => tx.objectStore("queueStates").delete(candidate.id));
          } catch (error) {
            localWriteFailure(error, "nettoyage d'un état orphelin", candidate.id);
          }
          continue;
        }
        await upload(entry, state);
      }
    }

    async function scheduleNext() {
      clearTimeout(timer);
      if (!db) return;
      const candidate = await scanQueue();
      if (!Number.isFinite(candidate.due)) return;
      const delay = Math.min(120_000, Math.max(1000, candidate.due - Date.now()));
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
        await navigator.locks.request(uploadLock, { signal: controller.signal }, async () => {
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
            // Une réponse tardive ne doit pas recréer un reçu effacé.
            await write(db, ["receipts"], (tx) => {
              const store = tx.objectStore("receipts");
              const current = store.get(receipt.photoId);
              current.onsuccess = () => {
                if (current.result && current.result.uploadId === receipt.uploadId) {
                  store.put({ ...current.result, status: state.status });
                }
              };
            });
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
        const uploadId = crypto.randomUUID();
        await write(db, ["photos", "queueStates"], (tx) => {
          const request = tx.objectStore("photos").add({
            blob: file, nom: file.name, prenom: guest.prenom, nomUtilisateur: guest.nom,
            date: Date.now(), contentType
          });
          request.onsuccess = () => {
            tx.objectStore("queueStates").add({
              id: request.result, uploadId, attempts: 0, nextAttempt: 0,
              retryPolicyVersion: 2, putCompleted: false, legacyCompressed: 0
            });
          };
        });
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
        // La migration v2->v3 est atomique lors de l'ouverture. Ici,
        // seules les métadonnées peuvent être actualisées, jamais les Blobs.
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
      async receipt(id) {
        return db ? (await read(db, "receipts", store => store.get(id)))?.uploadId : null;
      },
      enqueue
    };
  }

  // Retirer ce bloc et son export après la recette. Minuit à Paris (UTC+1).
  const testsEnabled = () => new URLSearchParams(location.search).get("test") === "1" &&
    Date.now() < Date.parse("2026-12-31T00:00:00+01:00");

  async function resetTests() {
    if (!testsEnabled()) return "expired";
    if (!navigator.locks?.request) return "unsupported";
    return navigator.locks.request(uploadLock, { ifAvailable: true }, async lock => {
      if (!lock) return "busy";
      const db = await openDatabase(null, true);
      try {
        let result = "busy";
        await write(db, ["photos", "queueStates", "receipts"], tx => {
          // Les ajouts sont sérialisés avec le contrôle et la suppression.
          const photos = tx.objectStore("photos").count();
          const states = tx.objectStore("queueStates").count();
          states.onsuccess = () => {
            if (photos.result || states.result) return;
            if (!testsEnabled()) {
              result = "expired";
              return;
            }
            const cleared = tx.objectStore("receipts").clear();
            cleared.onsuccess = () => {
              if (!testsEnabled()) return tx.abort();
              try {
                sessionStorage.removeItem("og-confirmed-reset-tests");
                sessionStorage.removeItem("og-upload-screen-wake-start");
                sessionStorage.removeItem("og-last-guest-screen");
                localStorage.removeItem("photosInvitesEnvoyees");
                localStorage.removeItem("photosInvitesUtilisateur");
                result = "done";
              } catch {
                tx.abort();
              }
            };
          };
        });
        return result;
      } finally {
        db.close();
      }
    });
  }

  window.OGPhotoQueue = Object.freeze({ create, testsEnabled, resetTests });
})();
