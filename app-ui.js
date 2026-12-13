"use strict";

// =====================================================
// CONFIGURATION
// =====================================================

const API_URL =
  document.querySelector(
    'meta[name="og-api-base-url"]'
  ).content;

const API_ADAPTER =
  document.querySelector(
    'meta[name="og-api-adapter"]'
  ).content;

const apiClient =
  window.OGApiClient.create({
    provider: API_ADAPTER,
    baseUrl: API_URL,
    fetchImpl: window.fetch.bind(window)
  });

const TAILLE_LOT = 5;

const MAX_DIMENSION = 2000;

const QUALITE_JPEG = 0.82;


// =====================================================
// VARIABLES
// =====================================================

let db = null;

let utilisateur = null;

let envoiEnCours = false;

let compteurEnvoyees =
  parseInt(
    localStorage.getItem(
      "photosInvitesEnvoyees"
    ) || "0"
  );


const camera =
  document.getElementById("camera");

const phototheque =
  document.getElementById("phototheque");

const message =
  document.getElementById("message");

const info =
  document.getElementById("info");

const offline =
  document.getElementById("offline");

const uploadStatus =
  document.getElementById("uploadStatus");

const etatConnexion =
  document.getElementById("etatConnexion");


// =====================================================
// SERVICE WORKER
// =====================================================

if ("serviceWorker" in navigator) {

  window.addEventListener(
    "load",
    function() {

      navigator.serviceWorker
        .register("./service-worker.js")
        .then(function() {

          console.log(
            "Service Worker actif."
          );

        })
        .catch(function(erreur) {

          console.error(
            "Erreur Service Worker :",
            erreur
          );

        });

    }
  );

}


// =====================================================
// IDENTIFICATION
// =====================================================

function chargerIdentite() {

  const sauvegarde =
    localStorage.getItem(
      "photosInvitesUtilisateur"
    );


  if (sauvegarde) {

    try {

      utilisateur =
        JSON.parse(sauvegarde);

    }

    catch(e) {

      localStorage.removeItem(
        "photosInvitesUtilisateur"
      );

    }
  }

}


const LAST_SCREEN_KEY = "og-last-guest-screen";
const GUEST_SCREENS = new Set([
  "accueil", "identification", "application", "suivi", "galerie", "galerieVerrouillee"
]);

function showScreen(id) {
  if (!GUEST_SCREENS.has(id) && id !== "administration") return;
  const active = document.getElementById(id);
  if (!active) return;
  document.querySelectorAll("main > .container").forEach((screen) => {
    screen.hidden = screen !== active;
  });
  if (GUEST_SCREENS.has(id)) {
    try { sessionStorage.setItem(LAST_SCREEN_KEY, id); } catch { /* Stockage facultatif. */ }
  }
  active.querySelector("h1").focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function restaurerEcranInvite() {
  if (new URLSearchParams(location.search).get("admin") === "1") return;
  let previous;
  try { previous = sessionStorage.getItem(LAST_SCREEN_KEY); } catch { return; }
  if (!GUEST_SCREENS.has(previous) || previous === "accueil") return;
  if (previous === "galerie" || previous === "galerieVerrouillee") {
    // Ne jamais contourner le contrôle d'ouverture de la galerie.
    ouvrirGalerie();
  } else if (previous === "application" || previous === "suivi") {
    showScreen(utilisateur ? previous : "identification");
  } else {
    showScreen(previous);
  }
}

function afficherApplication() {
  showScreen("application");
}

function commencerAjout() {
  if (utilisateur) afficherApplication();
  else showScreen("identification");
}

function enregistrerIdentite() {

  const prenom =
    document
      .getElementById("prenom")
      .value
      .trim();

  const nom =
    document
      .getElementById("nom")
      .value
      .trim();


  if (!prenom || !nom) {

    document
      .getElementById(
        "erreur-identite"
      )
      .innerText =
      "Merci d'indiquer votre prénom et votre nom.";

    return;

  }


  utilisateur = {
    prenom: prenom,
    nom: nom
  };


  localStorage.setItem(
    "photosInvitesUtilisateur",
    JSON.stringify(utilisateur)
  );


  afficherApplication();

}


// =====================================================
// NOM DES PHOTOS
// =====================================================

function nettoyerNom(texte) {

  return texte
    .normalize("NFD")
    .replace(
      /[\u0300-\u036f]/g,
      ""
    )
    .replace(
      /[^a-zA-Z0-9]/g,
      "_"
    )
    .toLowerCase();

}


function creerNomFichier() {

  return (
    nettoyerNom(
      utilisateur.prenom
    )

    + "_"

    + nettoyerNom(
      utilisateur.nom
    )

    + "_photo_"

    + Date.now()

    + "_"

    + Math.random()
        .toString(36)
        .substring(2,7)

    + ".jpg"
  );

}


// =====================================================
// INDEXED DB
// =====================================================

// Prévenir la veille automatique pendant un envoi (5 minutes maximum par lot).
// La durée est conservée pendant une actualisation ; elle n'est pas renouvelée
// tant que la file n'est pas entièrement terminée.
const WAKE_MAX_MS = 5 * 60 * 1000;
const WAKE_START_KEY = "og-upload-screen-wake-start";
let wakeStart = null;
let wakeHeld = null;
let wakePending = false;
let wakeTimeout = null;
let wakeWanted = false;
let wakeWaiting = 0;
let wakeSelecting = false;
let wakeGeneration = 0;
let wakeLastFailure = 0;

function wakeNotice(message) {
  for (const id of ["wakeUploadNotice", "wakeTrackingNotice"]) {
    const element = document.getElementById(id);
    if (element && element.textContent !== message) element.textContent = message;
  }
}

function releaseWake() {
  const held = wakeHeld;
  wakeHeld = null;
  if (held && !held.released) held.release().catch(() => {});
}

function updateWakeLock(waiting) {
  if (new URLSearchParams(location.search).get("admin") === "1") return;
  wakeWaiting = waiting;
  // Une sélection commencée par un geste utilisateur permet de demander
  // le Wake Lock sans attendre l'écriture asynchrone des fichiers en IndexedDB.
  wakeWanted = waiting > 0 || wakeSelecting;
  if (!wakeWanted) {
    wakeGeneration++;
    wakeStart = null;
    clearTimeout(wakeTimeout);
    try { sessionStorage.removeItem(WAKE_START_KEY); } catch { /* Facultatif. */ }
    releaseWake();
    wakeNotice("");
    return;
  }

  if (wakeStart === null) {
    let saved = null;
    try { saved = Number(sessionStorage.getItem(WAKE_START_KEY)); } catch { /* Facultatif. */ }
    wakeStart = Number.isFinite(saved) && saved > 0 && saved <= Date.now() ? saved : Date.now();
    try { sessionStorage.setItem(WAKE_START_KEY, String(wakeStart)); } catch { /* Facultatif. */ }
  }

  const remaining = WAKE_MAX_MS - (Date.now() - wakeStart);
  clearTimeout(wakeTimeout);
  if (remaining <= 0) {
    releaseWake();
    wakeNotice("5 minutes écoulées : la mise en veille normale du téléphone est réactivée. Les photos restent en attente si l'écran se verrouille.");
    return;
  }
  wakeTimeout = setTimeout(() => updateWakeLock(wakeWaiting), remaining);

  if (document.visibilityState !== "visible") {
    releaseWake();
    return;
  }
  if (!navigator.wakeLock?.request) {
    wakeNotice("Maintien de l'écran indisponible sur ce navigateur. Gardez O&G ouvert pour terminer l'envoi.");
    return;
  }
  if (wakeHeld && !wakeHeld.released) {
    wakeNotice("");
    return;
  }
  if (wakePending || Date.now() - wakeLastFailure < 15000) return;
  wakePending = true;
  const generation = wakeGeneration;
  navigator.wakeLock.request("screen").then((sentinel) => {
    wakePending = false;
    if (generation !== wakeGeneration || !wakeWanted || document.visibilityState !== "visible" ||
        Date.now() - wakeStart >= WAKE_MAX_MS) {
      sentinel.release().catch(() => {});
      return;
    }
    wakeHeld = sentinel;
    sentinel.addEventListener("release", () => {
      if (wakeHeld === sentinel) {
        wakeHeld = null;
        wakeNotice("Le maintien de l'écran a été interrompu par le téléphone. Gardez O&G ouvert pour terminer l'envoi.");
      }
    });
    wakeNotice("");
  }).catch(() => {
    wakePending = false;
    wakeLastFailure = Date.now();
    wakeNotice("Le téléphone ne permet pas de maintenir l'écran allumé. Gardez O&G ouvert pour terminer l'envoi.");
  });
}

// Appelé directement dans le gestionnaire du clic utilisateur, avant l'ouverture
// de la photothèque ou de l'appareil photo. Aucun bouton supplémentaire.
function prepareWakeForSelection() {
  if (!directUploads) return;
  // Un nouveau geste explicite peut débloquer un refus précédent de Safari.
  wakeLastFailure = 0;
  wakeSelecting = true;
  updateWakeLock(wakeWaiting);
}

function finishWakeSelection() {
  wakeSelecting = false;
  updateWakeLock(wakeWaiting);
}

// Le clic explicite sur « Suivi des envois » sert de nouveau geste utilisateur
// pour Safari et ouvre une fenêtre de maintien d'écran de 5 minutes maximum.
function openTrackingWithWake() {
  if (directUploads && uploadWaiting > 0) {
    wakeLastFailure = 0;
    wakeStart = Date.now();
    try { sessionStorage.setItem(WAKE_START_KEY, String(wakeStart)); } catch { /* Facultatif. */ }
    updateWakeLock(uploadWaiting);
  }
  showScreen("suivi");
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") releaseWake();
  else if (wakeWanted) updateWakeLock(wakeWaiting);
});
window.addEventListener("pagehide", releaseWake);

const directUploads = API_ADAPTER === "scaleway";
let uploadWaiting = 0;
const uploadStageLabels = {
  preparation: "Préparation de la photo",
  reservation: "Préparation du transfert",
  transfert: "Transfert de la photo",
  confirmation: "Vérification et sécurisation de la photo",
  recu: "Enregistrement du reçu de stockage"
};
const queue = directUploads && window.OGPhotoQueue.create({
  api: apiClient,
  concurrency: Math.min(6, Math.max(1,
    Number(document.querySelector('meta[name="og-upload-concurrency"]').content) || 3)),
  onError(text) {
    info.textContent = text;
    document.getElementById("trackingNotice").textContent = text;
  },
  onChange(state) {
    const { transfers } = state;
    if (state.waiting !== undefined) {
      uploadWaiting = state.waiting;
      updateWakeLock(state.waiting);
      document.getElementById("attente").textContent = state.waiting;
      document.getElementById("envoyees").textContent = state.secured;
      const details = [];
      if (state.legacy) details.push(`${state.legacy} photo(s) déjà compressée(s) dans l’ancienne file`);
      document.getElementById("failuresRow").hidden = false;
      document.getElementById("failedUploads").textContent = state.failures;
      if (state.retryable > 0) {
        details.push(`${state.retryable} photo(s) en reprise automatique`);
      }
      if (state.permanent > 0) {
        details.push(`${state.permanent} photo(s) refusée(s) : vérifiez le format ou la taille. Fichiers conservés sur ce téléphone.`);
      }
      if (state.stored) details.push(`${state.stored} original(aux) sécurisé(s)`);
      if (state.processing) details.push(`${state.processing} en cours de traitement`);
      if (state.ready) details.push(`${state.ready} disponible(s)`);
      if (state.rejected) details.push(`${state.rejected} original(aux) sauvegardé(s), aperçu indisponible`);
      document.getElementById("uploadDetails").textContent = details.join(" · ");
    }
    const progress = document.getElementById("uploadProgress");
    const measured = transfers.filter(({ total }) => total > 0);
    document.getElementById("uploadMeter").hidden = !measured.length;
    if (measured.length) {
      progress.max = measured.reduce((sum, item) => sum + item.total, 0);
      progress.value = measured.reduce((sum, item) => sum + item.bytes, 0);
      document.getElementById("uploadPercent").textContent = Math.floor(progress.position * 100) + " %";
    }
    uploadStatus.textContent = transfers.length
      ? (uploadStageLabels[transfers[0].stage] || `${transfers.length} en cours d’envoi`)
      : (uploadWaiting ? "En attente de la prochaine étape ou tentative d’envoi" : "");
  }
});

if (directUploads) {
  let resetTests = false;
  try { resetTests = sessionStorage.getItem("og-confirmed-reset-tests") === "1"; }
  catch { /* SessionStorage facultatif. */ }
  queue.start({ resetTests }).then(() => {
    if (resetTests) {
      try { sessionStorage.removeItem("og-confirmed-reset-tests"); } catch { /* Facultatif. */ }
      info.textContent = "Photos de test locales réinitialisées.";
      document.getElementById("trackingNotice").textContent = info.textContent;
    }
  }).catch((error) => {
    const kind = typeof error?.name === "string" ? error.name : "Erreur inconnue";
    info.textContent = `Stockage local indisponible (${kind}). Les données existantes ne sont pas effacées.`;
    document.getElementById("trackingNotice").textContent = info.textContent;
  });
} else {
  // Opening without a version keeps GAS usable following a Scaleway rollback.
  const requestDB = indexedDB.open("PhotosInvitesDB");
  requestDB.onupgradeneeded = () => {
    requestDB.result.createObjectStore("photos", { keyPath: "id", autoIncrement: true });
  };
  requestDB.onsuccess = () => {
    db = requestDB.result;
    db.onversionchange = () => { db.close(); db = null; };
    mettreAJourCompteurs();
    traiterFile();
  };
  requestDB.onerror = () => {
    message.textContent = "Le stockage local n’est pas disponible.";
  };
}

async function ajouterOriginaux(files) {
  let added = 0;
  let failure = "";
  info.textContent = "";
  for (const file of files) {
    try {
      await queue.enqueue(file, utilisateur);
      added++;
    } catch (error) {
      failure = error.message;
    }
  }
  message.textContent = `${added} photo(s) mise(s) en attente sur cet appareil.`;
  if (failure) info.textContent = `${files.length - added} non ajoutée(s). ${failure}`;
}

// =====================================================
// COMPRESSION
// =====================================================

function compresserPhoto(fichier) {

  return new Promise(
    function(resolve, reject) {

      if (
        !fichier ||
        !fichier.type.startsWith(
          "image/"
        )
      ) {

        reject(
          new Error(
            "Fichier image invalide."
          )
        );

        return;

      }


      const url =
        URL.createObjectURL(
          fichier
        );


      const image =
        new Image();


      image.onload =
        function() {

          try {

            let largeur =
              image.naturalWidth ||
              image.width;

            let hauteur =
              image.naturalHeight ||
              image.height;


            if (
              largeur > hauteur &&
              largeur > MAX_DIMENSION
            ) {

              hauteur =
                Math.round(
                  hauteur *
                  MAX_DIMENSION /
                  largeur
                );

              largeur =
                MAX_DIMENSION;

            }

            else if (
              hauteur > MAX_DIMENSION
            ) {

              largeur =
                Math.round(
                  largeur *
                  MAX_DIMENSION /
                  hauteur
                );

              hauteur =
                MAX_DIMENSION;

            }


            const canvas =
              document.createElement(
                "canvas"
              );

            canvas.width =
              largeur;

            canvas.height =
              hauteur;


            const ctx =
              canvas.getContext(
                "2d"
              );


            ctx.drawImage(
              image,
              0,
              0,
              largeur,
              hauteur
            );


            const photo =
              canvas.toDataURL(
                "image/jpeg",
                QUALITE_JPEG
              );


            URL.revokeObjectURL(
              url
            );


            resolve(photo);

          }

          catch(erreur) {

            URL.revokeObjectURL(
              url
            );

            reject(erreur);

          }

        };


      image.onerror =
        function() {

          URL.revokeObjectURL(
            url
          );

          reject(
            new Error(
              "Photo illisible."
            )
          );

        };


      image.src =
        url;

    }
  );

}


// =====================================================
// SAUVEGARDE LOCALE
// =====================================================

function sauvegarderPhoto(photo) {

  return new Promise(
    function(resolve, reject) {

      if (
        !db ||
        !utilisateur
      ) {

        reject(
          new Error(
            "Stockage local indisponible."
          )
        );

        return;

      }


      const transaction =
        db.transaction(
          ["photos"],
          "readwrite"
        );


      const store =
        transaction.objectStore(
          "photos"
        );


      store.add({

        photo: photo,

        nom:
          creerNomFichier(),

        prenom:
          utilisateur.prenom,

        nomUtilisateur:
          utilisateur.nom,

        date:
          Date.now()

      });


      transaction.oncomplete =
        function() {

          mettreAJourCompteurs();

          resolve();

        };


      transaction.onerror =
        function() {

          reject(
            transaction.error
          );

        };

    }
  );

}


// La requête Wake Lock doit commencer dans l'interaction utilisateur ;
// la demander seulement après la mise en file perd ce contexte sur Safari.
for (const input of [camera, phototheque]) {
  input.addEventListener("click", prepareWakeForSelection);
  input.addEventListener("cancel", finishWakeSelection);
}

// =====================================================
// CAMERA
// =====================================================

camera.addEventListener(
  "change",
  async function() {

    const fichier =
      this.files[0];


    if (!fichier) {
      if (directUploads) finishWakeSelection();
      return;
    }

    if (directUploads) {
      try { await ajouterOriginaux([fichier]); }
      finally { finishWakeSelection(); this.value = ""; }
      return;
    }

    message.innerHTML =
      "⚙️ Préparation de la photo...";


    try {

      const photo =
        await compresserPhoto(
          fichier
        );


      await sauvegarderPhoto(
        photo
      );


      if (navigator.onLine) {

        message.innerHTML =
          "✅ Photo sécurisée !";

      }

      else {

        message.innerHTML =
          "📵 Photo sécurisée sur ce téléphone !";

      }


      traiterFile();

    }

    catch(erreur) {

      console.error(erreur);

      message.innerHTML =
        "❌ Impossible de traiter cette photo.";

      info.textContent =
        erreur.message;

    }


    camera.value = "";


    setTimeout(
      nettoyerMessage,
      2200
    );

  }
);


// =====================================================
// PHOTOTHEQUE
// =====================================================

phototheque.addEventListener(
  "change",
  async function() {

    const fichiers =
      Array.from(
        this.files
      );


    if (
      fichiers.length === 0
    ) {
      if (directUploads) finishWakeSelection();
      return;
    }


    if (directUploads) {
      try { await ajouterOriginaux(fichiers); }
      finally { finishWakeSelection(); this.value = ""; }
      return;
    }

    let ajoutees = 0;

    let erreurs = 0;

    const TAILLE_COMPRESSION = 3;


    for (
      let debut = 0;
      debut < fichiers.length;
      debut += TAILLE_COMPRESSION
    ) {

      const groupe =
        fichiers.slice(
          debut,
          debut + TAILLE_COMPRESSION
        );


      message.innerHTML =
        "⚙️ Préparation "

        + Math.min(
            debut + TAILLE_COMPRESSION,
            fichiers.length
          )

        + " / "

        + fichiers.length

        + "...";


      const resultats =
        await Promise.allSettled(

          groupe.map(
            async function(fichier) {

              const photo =
                await compresserPhoto(
                  fichier
                );

              await sauvegarderPhoto(
                photo
              );

            }
          )

        );


      resultats.forEach(
        function(resultat) {

          if (
            resultat.status ===
            "fulfilled"
          ) {

            ajoutees++;

          }

          else {

            erreurs++;

            console.error(
              resultat.reason
            );

          }

        }
      );


      /*
       * Les premières photos peuvent
       * commencer à partir pendant que
       * les autres sont préparées.
       */

      traiterFile();

    }


    phototheque.value = "";


    if (
      ajoutees > 0 &&
      erreurs === 0
    ) {

      if (navigator.onLine) {

        message.innerHTML =
          "✅ "
          + ajoutees
          + " photo(s) sécurisée(s) !";

      }

      else {

        message.innerHTML =
          "📵 "
          + ajoutees
          + " photo(s) sécurisée(s) sur ce téléphone !";

      }

    }

    else if (
      ajoutees > 0
    ) {

      message.innerHTML =
        "⚠️ "
        + ajoutees
        + " ajoutée(s), "
        + erreurs
        + " non traitée(s).";

    }

    else {

      message.innerHTML =
        "❌ Aucune photo n'a pu être ajoutée.";

    }


    traiterFile();


    setTimeout(
      nettoyerMessage,
      3500
    );

  }
);


// =====================================================
// RECUPERATION LOT
// =====================================================

function obtenirProchainLot() {

  return new Promise(
    function(resolve, reject) {

      const transaction =
        db.transaction(
          ["photos"],
          "readonly"
        );


      const store =
        transaction.objectStore(
          "photos"
        );


      const photos = [];


      const cursorRequest =
        store.openCursor();


      cursorRequest.onsuccess =
        function(event) {

          const cursor =
            event.target.result;


          if (
            cursor &&
            photos.length < TAILLE_LOT
          ) {

            if (typeof cursor.value.photo !== "string") {
              cursor.continue();
              return;
            }

            photos.push({

              id:
                cursor.primaryKey,

              nom:
                cursor.value.nom,

              data:
                cursor.value.photo

            });


            cursor.continue();

          }

          else {

            resolve(photos);

          }

        };


      cursorRequest.onerror =
        function() {

          reject(
            cursorRequest.error
          );

        };

    }
  );

}


// =====================================================
// ENVOI API
// =====================================================

let historicalDrain = false;

function traiterFile() {
  if (directUploads || !db || historicalDrain) return;
  historicalDrain = true;
  const send = async () => {
    while (await traiterFileHistorique()) {
      // The historical endpoint acknowledges each group of five.
    }
  };
  const drain = navigator.locks ? navigator.locks.request("og-uploads", send) : send();
  drain.catch(() => { info.textContent = "File d’envoi historique indisponible."; }).finally(() => {
    historicalDrain = false;
  });
}

async function traiterFileHistorique() {

  if (
    !db ||
    envoiEnCours ||
    !navigator.onLine
  ) {

    return;

  }


  let lot;


  try {

    lot =
      await obtenirProchainLot();

  }

  catch(erreur) {

    console.error(erreur);

    return;

  }


  if (
    lot.length === 0
  ) {

    uploadStatus.innerHTML = "";

    return;

  }


  envoiEnCours = true;


  uploadStatus.innerHTML =
    "☁️ Envoi de "
    + lot.length
    + " photo(s)...";


  const photosServeur =
    lot.map(
      function(photo) {

        return {
          nom: photo.nom,
          data: photo.data
        };

      }
    );


  try {

    const resultat =
      await apiClient.uploadPhotos(
        photosServeur
      );


    if (!resultat.ok) {

      throw new Error(
        resultat.erreur ||
        "Erreur lors de l'envoi."
      );

    }


    await supprimerLotLocal(
      lot.map(
        function(photo) {
          return photo.id;
        }
      )
    );

    return true;
  }

  catch(erreur) {

    console.error(
      "Erreur upload :",
      erreur
    );


    envoiEnCours = false;


    uploadStatus.innerHTML =
      "⚠️ Photos conservées en attente";


    /*
     * On ne supprime absolument rien.
     */

  }

}


// =====================================================
// SUPPRESSION APRES CONFIRMATION
// =====================================================

function supprimerLotLocal(ids) {

  return new Promise(
    function(resolve, reject) {

      const transaction =
        db.transaction(
          ["photos"],
          "readwrite"
        );


      const store =
        transaction.objectStore(
          "photos"
        );


      ids.forEach(
        function(id) {

          store.delete(id);

        }
      );


      transaction.oncomplete =
        function() {

          compteurEnvoyees +=
            ids.length;


          localStorage.setItem(
            "photosInvitesEnvoyees",
            compteurEnvoyees
          );


          document
            .getElementById(
              "envoyees"
            )
            .innerText =
            compteurEnvoyees;


          envoiEnCours =
            false;


          mettreAJourCompteurs();


          resolve();


        };


      transaction.onerror =
        function() {

          envoiEnCours = false;

          reject(
            transaction.error
          );

        };

    }
  );

}


// =====================================================
// COMPTEURS
// =====================================================

function mettreAJourCompteurs() {

  if (!db)
    return;


  document
    .getElementById(
      "envoyees"
    )
    .innerText =
    compteurEnvoyees;


  const transaction =
    db.transaction(
      ["photos"],
      "readonly"
    );


  const store =
    transaction.objectStore(
      "photos"
    );


  const count =
    store.count();


  count.onsuccess =
    function() {

      document
        .getElementById(
          "attente"
        )
        .innerText =
        count.result;


      if (
        count.result === 0 &&
        !envoiEnCours
      ) {

        uploadStatus.innerHTML = "";

      }

    };

}


// =====================================================
// CONNEXION
// =====================================================

function statutConnexion() {

  if (navigator.onLine) {

    offline.style.display =
      "none";


    etatConnexion.innerHTML =
      '<span class="online">'
      + '● En ligne'
      + '</span>';

  }

  else {

    offline.style.display =
      "block";


    etatConnexion.innerHTML =
      '<span class="hors-ligne">'
      + '● Hors connexion'
      + '</span>';


    uploadStatus.innerHTML =
      "📱 Photos conservées sur ce téléphone";

  }

}


window.addEventListener(
  "online",
  function() {

    statutConnexion();


    message.innerHTML =
      "🌐 Connexion retrouvée — envoi des photos...";


    traiterFile();


    setTimeout(
      nettoyerMessage,
      2500
    );

  }
);


window.addEventListener(
  "offline",
  function() {

    statutConnexion();

  }
);


// =====================================================
// MESSAGES
// =====================================================

function nettoyerMessage() {

  message.innerHTML = "";

  info.innerHTML = "";

}
// =====================================================
// GALERIE
// =====================================================

let photosGalerie = [];
let photoActuelle = null;
const cachePhotos = new Map();
let filtreGalerie =
  "toutes";


const galerieDirecte = directUploads && window.OGGallery.create({
  api: apiClient, receipt: queue.receipt, getGuest: () => utilisateur, onLock: afficherVerrouillage
});

function afficherVerrouillage(status) {
  const sansDate = status.forcedLocked;
  document.getElementById("openingDate").textContent = window.OGGallery.parisOpeningDate(status.opensAt);
  document.getElementById("lockInvitation").hidden = sansDate;
  document.getElementById("lockedManually").hidden = !sansDate;
  showScreen("galerieVerrouillee");
}

async function ouvrirGalerie() {
  const notice = document.getElementById("homeNotice");
  notice.textContent = "Vérification de la galerie…";
  try {
    const status = await apiClient.getGalleryStatus();
    if (!status.ok) throw new Error("Galerie indisponible.");
    notice.textContent = "";
    if (!status.ouverte) {
      afficherVerrouillage(status);
      return;
    }
    showScreen("galerie");
    filtreGalerie = "toutes";
    document.getElementById("rechercheGalerie").value = "";
    mettreAJourOngletsGalerie();
    if (galerieDirecte) {
      document.getElementById("galleryPagination").hidden = false;
      galerieDirecte.refresh(false);
    } else {
      await chargerGalerie();
    }
  } catch {
    notice.textContent = "Impossible de vérifier l’accès à la galerie. Réessayez.";
  }
}

function fermerGalerieVerrouillee() {
  showScreen("accueil");
}

function fermerGalerie() {
  if (galerieDirecte) galerieDirecte.leave();
  showScreen("accueil");
}

function rechercherGalerie() {
  if (galerieDirecte) galerieDirecte.search();
  else afficherGalerie();
}

async function chargerGalerie() {

  const grid =
    document.getElementById(
      "galleryGrid"
    );


  if (!navigator.onLine) {

    grid.innerHTML =
      '<div class="gallery-loading">'
      + '📵 La galerie nécessite une connexion Internet.'
      + '</div>';

    return;

  }


  grid.innerHTML =
    '<div class="gallery-loading">'
    + '⏳ Chargement des photos...'
    + '</div>';


  try {

    const resultat =
      await apiClient.listPhotos();


    if (!resultat.ok) {

      throw new Error(
        resultat.erreur ||
        "Erreur galerie"
      );

    }


    photosGalerie =
      resultat.photos || [];


    afficherGalerie();

  }


  catch(erreur) {

    console.error(
      erreur
    );


    grid.innerHTML =
      '<div class="gallery-loading">'
      + '⚠️ Impossible de charger la galerie.'
      + '</div>';

  }

}


function afficherToutesPhotos() {
  filtreGalerie = "toutes";
  mettreAJourOngletsGalerie();
  if (galerieDirecte) galerieDirecte.refresh(false);
  else afficherGalerie();
}

function afficherMesPhotos() {
  filtreGalerie = "mes";
  mettreAJourOngletsGalerie();
  if (galerieDirecte) galerieDirecte.refresh(true);
  else afficherGalerie();
}

function mettreAJourOngletsGalerie() {
  for (const [id, filtre] of [["tabToutes", "toutes"], ["tabMes", "mes"]]) {
    const button = document.getElementById(id);
    const active = filtre === filtreGalerie;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
}

function obtenirPhotosFiltrees() {

  let photos;


  /*
   * ONGLET
   * Toutes les photos / Mes photos
   */

  if (
    filtreGalerie ===
    "toutes"
  ) {

    photos =
      photosGalerie;

  }

  else {

    if (!utilisateur) {

      return [];

    }


    const prefixe =

      nettoyerNom(
        utilisateur.prenom
      )

      + "_"

      + nettoyerNom(
        utilisateur.nom
      )

      + "_photo_";


    photos =
      photosGalerie.filter(

        function(photo) {

          return photo.nom
            .toLowerCase()
            .startsWith(
              prefixe
            );

        }

      );

  }


  /*
   * RECHERCHE
   */

  const champ =
    document.getElementById(
      "rechercheGalerie"
    );


  if (!champ) {

    return photos;

  }


const termes =
  champ.value
    .trim()
    .split(/\s+/)
    .map(
      function(terme) {
        return nettoyerNom(terme);
      }
    )
    .filter(Boolean);


 if (
  termes.length === 0
) {

  return photos;

}


return photos.filter(

  function(photo) {

    const nomPhoto =
      nettoyerNom(
        photo.nom
      );


    return termes.every(

      function(terme) {

        return nomPhoto.includes(
          terme
        );

      }

    );

  }

);

}


function afficherGalerie() {

  const grid =
    document.getElementById(
      "galleryGrid"
    );


  const photos =
    obtenirPhotosFiltrees();


  if (
    photos.length === 0
  ) {

    if (
      filtreGalerie ===
      "mes"
    ) {

      grid.innerHTML =
        '<div class="gallery-loading">'
        + '📷 Vous n’avez pas encore envoyé de photo.'
        + '</div>';

    }

    else {

      grid.innerHTML =
        '<div class="gallery-loading">'
        + '📷 La galerie est encore vide.'
        + '</div>';

    }

    return;

  }


  grid.innerHTML = "";


  photos.forEach(

    function(photo) {

      const element =
        document.createElement(
          "div"
        );


      element.className =
        "gallery-item";


      element.innerHTML =
        '<div class="gallery-loading">'
        + '⏳'
        + '</div>';


      element.onclick =
        function() {

          ouvrirPhoto(
            photo
          );

        };


      grid.appendChild(
        element
      );


      chargerMiniature(
        photo,
        element
      );

    }

  );

}


async function chargerMiniature(
  photo,
  element
) {

  try {

    const resultat =
      await recupererPhotoAPI(
        photo.id
      );


    const image =
      document.createElement(
        "img"
      );


    image.src =
      resultat.data;


    image.alt =
      "Photo";


    element.innerHTML =
      "";


    element.appendChild(
      image
    );

  }

  catch(erreur) {

    console.error(
      erreur
    );


    element.innerHTML =
      "⚠️";

  }

}


async function recupererPhotoAPI(id) {

  if (cachePhotos.has(id)) {
    return cachePhotos.get(id);
  }

  const resultat =
    await apiClient.getPhoto(id);

  if (!resultat.ok) {
    throw new Error(
      resultat.erreur || "Photo inaccessible."
    );
  }

  cachePhotos.set(id, resultat);
  return resultat;
}


async function ouvrirPhoto(photo) {
  photoActuelle = photo;

  const modal =
    document.getElementById(
      "photoModal"
    );


  const grande =
    document.getElementById(
      "photoGrande"
    );


  const download =
    document.getElementById(
      "downloadPhoto"
    );


  if (!modal.open) modal.showModal();


  grande.removeAttribute(
    "src"
  );


  download.style.display =
    "none";


  try {

    const resultat =
      await recupererPhotoAPI(
        photo.id
      );


    grande.src =
      resultat.data;

    download.style.display =
      "block";

  }

  catch(erreur) {

    console.error(
      erreur
    );

  }

}

async function enregistrerPhotoTelephone() {
  if (galerieDirecte) return galerieDirecte.original();

  if (!photoActuelle) {
    return;
  }


  const bouton =
    document.getElementById(
      "downloadPhoto"
    );

  const texteInitial =
    bouton.innerHTML;


  bouton.innerHTML =
    "⏳ Préparation...";

  bouton.disabled =
    true;


  try {

    /*
     * Récupération de la photo.
     */

    const resultat =
      await recupererPhotoAPI(
        photoActuelle.id
      );


    const reponse =
      await fetch(
        resultat.data
      );


    const blob =
      await reponse.blob();


    /*
     * Détection iPhone / iPad.
     */

    const estIOS =
      /iPad|iPhone|iPod/.test(
        navigator.userAgent
      );


    /*
     * ==================================
     * IPHONE
     * ==================================
     *
     * On conserve le partage natif,
     * qui permet "Enregistrer l'image".
     */

    if (
      estIOS &&
      navigator.share
    ) {

      const fichier =
        new File(
          [blob],
          resultat.nom,
          {
            type:
              resultat.mimeType ||
              "image/jpeg"
          }
        );


      if (
        !navigator.canShare ||
        navigator.canShare({
          files: [fichier]
        })
      ) {

        await navigator.share({

          files:
            [fichier],

          title:
            "Photo du mariage"

        });


        return;

      }

    }


    /*
     * ==================================
     * ANDROID / SAMSUNG / PC
     * ==================================
     *
     * Téléchargement direct du JPG.
     */

    const url =
      URL.createObjectURL(
        blob
      );


    const lien =
      document.createElement(
        "a"
      );


    lien.href =
      url;

    lien.download =
      resultat.nom;

    lien.style.display =
      "none";


    document.body.appendChild(
      lien
    );


    lien.click();


    document.body.removeChild(
      lien
    );


    /*
     * On attend avant de supprimer
     * l'URL temporaire.
     */

    setTimeout(
      function() {

        URL.revokeObjectURL(
          url
        );

      },
      10000
    );

  }


  catch(erreur) {

    if (
      erreur.name !==
      "AbortError"
    ) {

      console.error(
        erreur
      );


      alert(
        "Impossible d'enregistrer cette photo."
      );

    }

  }


  finally {

    bouton.innerHTML =
      texteInitial;

    bouton.disabled =
      false;

  }

}


function fermerPhoto() {
  if (galerieDirecte) return galerieDirecte.close();

  const modal =
    document.getElementById(
      "photoModal"
    );


  if (modal.open) modal.close();


  document
    .getElementById(
      "photoGrande"
    )
    .removeAttribute(
      "src"
    );

}

// =====================================================
// DEMARRAGE
// =====================================================

chargerIdentite();
if (!directUploads) document.getElementById("downloadPhoto").textContent = "Enregistrer / Partager";
document.getElementById("photoModal").addEventListener("cancel", (event) => {
  event.preventDefault();
  fermerPhoto();
});
statutConnexion();

const actions = {
  start: commencerAjout, gallery: ouvrirGalerie, home: () => showScreen("accueil"),
  tracking: openTrackingWithWake, addition: afficherApplication,
  "reset-tests": () => {
    if (!directUploads) return;
    if (!window.confirm("Supprimer définitivement toutes les photos en attente et les reçus de test sur cet appareil ? Vous perdrez le droit de retrait associé. Cette opération ne supprime RIEN sur Scaleway.")) return;
    try {
      sessionStorage.setItem("og-confirmed-reset-tests", "1");
      // La nouvelle page efface les données avant de démarrer la file :
      // aucun envoi actif ne peut réécrire la file après la remise à zéro.
      location.reload();
    } catch {
      document.getElementById("trackingNotice").textContent =
        "Réinitialisation indisponible : la session Safari n'autorise pas cette opération.";
    }
  },
  "close-gallery": fermerGalerie, all: afficherToutesPhotos, mine: afficherMesPhotos,
  "close-photo": fermerPhoto, download: enregistrerPhotoTelephone
};

const resetTestsButton = document.querySelector('[data-action="reset-tests"]');
// Un outil de recette destructif ne doit jamais être visible aux invités.
// Ouvrir explicitement le site avec ?test=1 pour l'afficher dans le suivi.
if (resetTestsButton) resetTestsButton.hidden = new URLSearchParams(location.search).get("test") !== "1";

document.querySelectorAll("[data-action]").forEach((button) => {
  button.addEventListener("click", actions[button.dataset.action]);
});
document.getElementById("identityForm").addEventListener("submit", (event) => {
  event.preventDefault();
  enregistrerIdentite();
});
document.getElementById("rechercheGalerie").addEventListener("input", rechercherGalerie);

if (directUploads && new URLSearchParams(location.search).get("admin") === "1") {
  window.OGAdmin.create(apiClient);
  showScreen("administration");
} else {
  restaurerEcranInvite();
}
