const CACHE_PREFIX = "photos-mariage-";
const CACHE_NAME = `${CACHE_PREFIX}v8-front-six-ecrans-20261224`;

const FICHIERS_A_METTRE_EN_CACHE = [
  "./",
  "./index.html",
  "./manifest.json",
  "./api-client.js",
  "./photo-queue.js",
  "./gallery-ui.js",
  "./admin-ui.js",
  "./app-ui.js",
  "./style.css",
  "./accueil-v2.css",
  "./assets/identite/font-8f21ae1369e26c877484.ttf",
  "./assets/identite/og-monogramme-v2.svg",
  "./assets/identite/og-fond-ombres-v2.svg",
  "./assets/identite/botanique.webp",
  "./assets/identite/cmunrm.ttf",
  "./assets/identite/GreatVibes-Regular.ttf",
  "./assets/icone-back.svg",
  "./assets/icone-calendar.svg",
  "./assets/icone-camera.svg",
  "./assets/icone-check.svg",
  "./assets/icone-clock.svg",
  "./assets/icone-error.svg",
  "./assets/icone-info.svg",
  "./assets/icone-lock.svg",
  "./assets/icone-person.svg",
  "./assets/icone-photos.svg",
  "./assets/icone-play.svg",
  "./assets/icone-search.svg",
  "./assets/icone-upload.svg"
];


// ======================================
// INSTALLATION
// ======================================

self.addEventListener(
  "install",
  function(event) {

    event.waitUntil(

      caches
        .open(CACHE_NAME)

        .then(function(cache) {

          return cache.addAll(
            FICHIERS_A_METTRE_EN_CACHE.map(path => new Request(path, { cache: "reload" }))
          );

        })

    );

    self.skipWaiting();

  }
);


// ======================================
// ACTIVATION
// ======================================

self.addEventListener(
  "activate",
  function(event) {

    event.waitUntil(

      caches
        .keys()

        .then(function(nomsCaches) {

          return Promise.all(

            nomsCaches.map(
              function(nomCache) {

                if (
                  nomCache.startsWith(CACHE_PREFIX) &&
                  nomCache !== CACHE_NAME
                ) {

                  return caches.delete(
                    nomCache
                  );

                }

              }
            )

          );

        })

    );

    self.clients.claim();

  }
);


// ======================================
// MODE HORS CONNEXION
// ======================================

self.addEventListener(
  "fetch",
  function(event) {

    /*
     * On ne gère que les requêtes GET.
     *
     * Les uploads de photos ne doivent
     * surtout pas être mis en cache.
     */

    if (
      event.request.method !== "GET" ||
      new URL(event.request.url).origin !== self.location.origin
    ) {

      return;

    }


    event.respondWith(

      fetch(event.request)

        .then(function(reponse) {

          /*
           * Si Internet fonctionne,
           * on renvoie la version réseau.
           */

          return reponse;

        })

        .catch(function() {

          /*
           * Sinon on utilise
           * notre cache local.
           */

          return caches.open(CACHE_NAME).then((cache) => cache.match(event.request))

            .then(function(reponseCache) {

              if (reponseCache) {

                return reponseCache;

              }


              /*
               * Pour une navigation,
               * on renvoie index.html.
               */

              if (
                event.request.mode ===
                "navigate"
              ) {

                return caches.open(CACHE_NAME).then((cache) => cache.match("./index.html"));

              }

            });

        })

    );

  }
);



