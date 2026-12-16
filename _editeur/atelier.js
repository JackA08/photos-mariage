"use strict";
const $ = (id) => document.getElementById(id);
const frame = $("front"),
  scene = $("scene"),
  box = $("box"),
  panel = $("panel");
const sizes = () => [$("w").valueAsNumber, $("h").valueAsNumber];
const size = () => sizes().join("x");
const scope = () => ($("scope").value === "all" ? "all" : size());
const types = {
  "image/png": "png",
  "image/jpeg": "jpeg",
  "image/webp": "webp",
  "image/svg+xml": "svg",
};
const accept = Object.keys(types).join(",");
const fields = {
  x: "Décalage X",
  y: "Décalage Y",
  width: "Largeur",
  height: "Hauteur",
  rotate: "Rotation °",
  "z-index": "Plan",
  "font-family": "Police",
  "font-size": "Corps",
  "font-weight": "Graisse",
  "line-height": "Interligne",
  "letter-spacing": "Approche",
  color: "Texte",
  "background-color": "Fond",
  "border-color": "Contour",
  "border-width": "Épaisseur",
  "border-style": "Trait",
  "border-radius": "Rayon",
  gap: "Espacement",
  ...Object.fromEntries(
    ["margin", "padding"].flatMap((p, i) =>
      ["top", "right", "bottom", "left"].map((s, j) => [
        p + "-" + s,
        (i ? "Int. " : "Marge ") + ["haut", "droite", "bas", "gauche"][j],
      ]),
    ),
  ),
};
let project = {
  version: 1,
  base: "4279f88",
  rules: { all: {} },
  assets: {},
  references: {},
};
let doc,
  style,
  db,
  selected = "",
  editing = true,
  zoom = 1,
  drag,
  originals = new Map();
const past = [],
  future = [];
const target = (key) => doc.querySelector(key.split("::")[0]);
const pseudo = (key) => (key.includes("::") ? "::" + key.split("::")[1] : null);
const computed = (key) =>
  frame.contentWindow.getComputedStyle(target(key), pseudo(key));
const effective = (key, s = size()) => ({
  ...project.rules.all[key],
  ...project.rules[s]?.[key],
});
const num = (n) => Math.round(n * 100) / 100;
function selector(el) {
  if (el.matches("main > section")) return "#" + el.id;
  return (
    selector(el.parentElement) +
    " > " +
    (el.id
      ? "#" + el.id
      : el.localName +
        ":nth-child(" +
        ([...el.parentElement.children].indexOf(el) + 1) +
        ")")
  );
}
function directText(el) {
  return [...el.childNodes].filter((n) => n.nodeType === 3 && n.data.trim());
}
function css(live = false) {
  let out = "";
  for (const s of [
    "all",
    ...Object.keys(project.rules).filter((k) => k !== "all"),
  ]) {
    let block = "";
    for (const [key, rule] of Object.entries(project.rules[s])) {
      const r = effective(key, s),
        props = {};
      for (const [p, v] of Object.entries(rule)) {
        if (p === "x" || p === "y")
          props.translate = (r.x || 0) + "px " + (r.y || 0) + "px";
        else if (p === "rotate") props.rotate = v + "deg";
        else if (p === "image") {
          const url = 'url("' + (live ? project.assets[v] : v) + '")';
          if (
            key.split(" > ").at(-1).startsWith("img:") ||
            target(key)?.tagName === "IMG"
          )
            props.content = url;
          else {
            props["background-image"] = url;
            props["background-size"] = "contain";
            props["background-repeat"] = "no-repeat";
            props["background-position"] = "center";
          }
        } else if (Object.hasOwn(fields, p) || p === "object-fit") props[p] = v;
      }
      if ("z-index" in props && rule.relative) props.position = "relative";
      if (Object.keys(props).length)
        block +=
          key +
          " {\n" +
          Object.entries(props)
            .map(([p, v]) => "  " + p + ": " + v + " !important;")
            .join("\n") +
          "\n}\n";
    }
    const [w, h] = s.split("x");
    if (block)
      out +=
        s === "all"
          ? block
          : "@media (width: " +
            w +
            "px) and (height: " +
            h +
            "px) {\n" +
            block +
            "}\n";
  }
  return out;
}
function apply() {
  style.textContent = "html { scrollbar-width: none }\n" + css(true);
  for (const [node, value] of originals)
    if (node.isConnected) {
      if (node.nodeType === 3) node.data = value;
      else node.placeholder = value;
    } else originals.delete(node);
  for (const key of new Set([
    ...Object.keys(project.rules.all),
    ...Object.keys(project.rules[size()] || {}),
  ])) {
    const el = target(key),
      { text } = effective(key);
    if (!el || text === undefined) continue;
    if (el.tagName === "INPUT") {
      originals.set(el, el.placeholder);
      el.placeholder = text;
    } else {
      const nodes = [...el.childNodes].filter(
        (n) => n.nodeType === 3 && (originals.has(n) || n.data.trim()),
      );
      nodes.forEach((n, i) => {
        originals.set(n, n.data);
        n.data = text.split("\n")[i] ?? "";
      });
    }
  }
  outline();
}
function snapshot() {
  return {
    ...project,
    view: {
      scene: scene.value,
      size: size(),
      mode: $("mode").value,
      opacity: $("opacity").value,
      scope: $("scope").value,
    },
  };
}
function save() {
  if (!db) return;
  const tx = db.transaction("work", "readwrite");
  tx.objectStore("work").put(snapshot(), 1);
  $("status").textContent = "Enregistrement…";
  tx.oncomplete = () => ($("status").textContent = "Enregistré en local");
  tx.onabort = () =>
    ($("status").textContent = "Échec local · exporter le JSON");
}
function remember() {
  past.push(project);
  if (past.length > 80) past.shift();
  future.length = 0;
}
function commit() {
  apply();
  inspect();
  layers();
  save();
}
function change(values, record = true) {
  if (record) remember();
  const s = scope(),
    group = { ...project.rules[s] };
  if (values) group[selected] = { ...group[selected], ...values };
  else delete group[selected];
  project = { ...project, rules: { ...project.rules, [s]: group } };
  if (record) commit();
  else apply();
}
function historyStep(from, to) {
  if (!from.length) return;
  to.push(project);
  project = from.pop();
  layout();
  commit();
}
$("undo").onclick = () => historyStep(past, future);
$("redo").onclick = () => historyStep(future, past);
function layout() {
  const [w, h] = sizes(),
    desk = $("desk"),
    ref = project.references[scene.value];
  $("removeRef").hidden = !ref;
  const side = ref && $("mode").value === "side",
    width = side ? w * 2 + 24 : w;
  zoom =
    +$("zoom").value ||
    Math.max(
      0.1,
      Math.min(
        1,
        (desk.clientHeight - 50) / h,
        (desk.clientWidth - 50) / width,
      ),
    );
  for (const [id, a, b] of [
    ["space", width * zoom, h * zoom],
    ["canvas", w, h],
  ]) {
    Object.assign($(id).style, { width: a + "px", height: b + "px" });
  }
  $("canvas").style.transform = "scale(" + zoom + ")";
  $("scale").textContent =
    w + " × " + h + " · " + Math.round(zoom * 100) + " %";
  $("target").hidden = !ref || $("mode").value === "off";
  if (ref && $("target").getAttribute("src") !== ref) $("target").src = ref;
  $("target").style.left = side ? w + 24 + "px" : "0";
  $("percent").value = $("opacity").value + " %";
  $("target").style.opacity = side ? 1 : $("opacity").value / 100;
  $("axes").hidden = !$("guides").checked;
  outline();
}
function dimensions(value) {
  [$("w").value, $("h").value] = value.split("x");
  $("preset").value = [...$("preset").options].some((o) => o.value === value)
    ? value
    : "";
}
for (const id of [
  "w",
  "h",
  "preset",
  "zoom",
  "mode",
  "opacity",
  "scope",
  "guides",
]) {
  $(id).onchange = () => {
    if (id === "preset" && $("preset").value) dimensions($("preset").value);
    for (const p of ["w", "h"])
      if (!$(p).value || !$(p).validity.valid) $(p).value = $(p).min;
    if (id === "w" || id === "h") dimensions(size());
    layout();
    commit();
  };
}
$("opacity").oninput = layout;
window.onresize = layout;
function navigate(id) {
  scene.value = id;
  selected = "";
  frame.contentWindow.show(id);
  layout();
  commit();
}
window.navigate = navigate;
scene.onchange = () => navigate(scene.value);
function outline() {
  const el = selected && target(selected);
  box.hidden = !editing || !el || !!pseudo(selected);
  if (box.hidden) return;
  const r = el.getBoundingClientRect();
  box.hidden = r.bottom < 0 || r.top > sizes()[1];
  Object.assign(box.style, {
    left: r.left + "px",
    top: r.top + "px",
    width: r.width + "px",
    height: r.height + "px",
  });
}
function make(tag, parent, text) {
  const el = document.createElement(tag);
  parent.append(el);
  if (text) el.textContent = text;
  return el;
}
function button(parent, name, fn) {
  const b = make("button", parent, name);
  b.onclick = fn;
  return b;
}
function select(key) {
  panel.parentElement.scrollTop = 0;
  selected = key;
  outline();
  inspect();
  layers();
}
function layers() {
  $("layers").replaceChildren();
  const root = $("scene").value,
    section = doc.getElementById(root);
  function layer(key, label) {
    const b = button($("layers"), label, () => {
      target(key).scrollIntoView({ block: "nearest" });
      select(key);
    });
    b.classList.toggle("active", selected === key);
    b.title = key;
  }
  for (const p of ["before", "after"]) {
    const k = "#" + root + "::" + p;
    if (computed(k).content !== "none")
      layer(k, p === "before" ? "Botanique · haut" : "Botanique · bas");
  }
  for (const el of [section, ...section.querySelectorAll("*")]) {
    if (!el.getClientRects().length || el.tagName === "BR") continue;
    const key = selector(el);
    layer(
      key,
      (Object.keys(effective(key)).length ? "• " : "") +
        (el.id || el.classList[0] || el.localName) +
        " " +
        directText(el)
          .map((n) => n.data.trim())
          .join(" "),
    );
  }
}
function geometry(el) {
  const r = el.getBoundingClientRect();
  return {
    x: r.x + r.width / 2,
    y: r.y + r.height / 2,
    w: el.offsetWidth,
    h: el.offsetHeight,
  };
}
function resize(w, h) {
  const result = {
    width: num(Math.max(1, w)) + "px",
    height: num(Math.max(1, h)) + "px",
  };
  if (target(selected).tagName === "IMG") result["object-fit"] = "contain";
  return result;
}
function inspect() {
  $("undo").disabled = !past.length;
  $("redo").disabled = !future.length;
  panel.replaceChildren();
  const el = selected && target(selected);
  if (!el || !editing) {
    make(
      "p",
      panel,
      editing
        ? "Cliquez sur un élément ou choisissez un calque."
        : "Navigation locale active. Revenez à Modifier pour ajuster le rendu.",
    );
    return;
  }
  const r = effective(selected),
    c = computed(selected),
    g = geometry(el);
  make("small", panel, selected);
  if (project.rules[size()]?.[selected])
    make("small", panel, "Ajustement présent à " + size() + " · prioritaire");
  button(panel, "Réinitialiser", () => change(null));
  if (!pseudo(selected) && !el.matches("section"))
    button(panel, "Parent", () => select(selector(el.parentElement)));
  if (!pseudo(selected)) {
    for (const [axis, center, extent] of [
      ["x", g.x, sizes()[0]],
      ["y", g.y, sizes()[1]],
    ]) {
      button(panel, "Centrer " + axis.toUpperCase(), () =>
        change({ [axis]: num((r[axis] || 0) + extent / 2 - center) }),
      );
    }
  }
  const nodes = directText(el);
  if (
    !pseudo(selected) &&
    (nodes.length || r.text !== undefined || el.tagName === "INPUT")
  ) {
    make("h2", panel, "Texte");
    const area = make("textarea", panel);
    area.rows = Math.max(2, nodes.length);
    area.value =
      r.text ?? (el.placeholder || nodes.map((n) => n.data).join("\n"));
    area.onchange = () => {
      const count = [...el.childNodes].filter(
        (n) => n.nodeType === 3 && (originals.has(n) || n.data.trim()),
      ).length;
      if (area.value.split("\n").length > Math.max(1, count))
        return alert("Conservez le nombre de lignes du composant.");
      change({ text: area.value });
    };
    if (nodes.length > 1)
      make(
        "small",
        panel,
        "Une ligne par fragment HTML (" + nodes.length + ").",
      );
  }
  make("h2", panel, "Ressource");
  const upload = make("input", panel);
  upload.type = "file";
  upload.accept = accept;
  upload.id = "image";
  upload.onchange = () => readImage(upload, false);
  const isImage = el.tagName === "IMG" || pseudo(selected);
  if (isImage)
    make(
      "small",
      panel,
      "Proportions conservées · redimensionner par la largeur",
    );
  let grid;
  for (const [p, label] of Object.entries(fields)) {
    const title = {
      x: "Géométrie · px",
      "font-family": "Typographie",
      "background-color": "Fond et bordure",
      gap: "Espacements",
    }[p];
    if (title) {
      make("h2", panel, title);
      grid = make("div", panel);
      grid.className = "pair";
    }
    const input = make("input", make("label", grid, label));
    input.id = "f-" + p;
    const numeric = ["x", "y", "rotate"].includes(p);
    let value = numeric ? r[p] || 0 : c.getPropertyValue(p);
    if (numeric) {
      input.type = "number";
      input.step = "any";
    }
    if (p.endsWith("color") && /^rgb\(/.test(value)) {
      input.type = "color";
      value =
        "#" +
        value
          .match(/\d+/g)
          .map((n) => (+n).toString(16).padStart(2, "0"))
          .join("");
    }
    input.value = value;
    input.title = value;
    if (p === "font-family") input.setAttribute("list", "fonts");
    input.onchange = () => {
      let v = input.value.trim();
      if (numeric) return change({ [p]: Number(v) });
      if (/^-?[\d.]+$/.test(v) && !["z-index", "font-weight"].includes(p))
        v += "px";
      if (!validCss(p, v)) {
        input.value = value;
        alert("Valeur CSS invalide pour " + label);
        return;
      }
      const props = { [p]: v };
      if (p === "z-index" && c.position === "static") props.relative = true;
      if (p === "border-width" && c.borderStyle === "none")
        props["border-style"] = "solid";
      if (isImage && ["width", "height"].includes(p)) {
        props[p === "width" ? "height" : "width"] = "auto";
        if (!pseudo(selected)) props["object-fit"] = "contain";
      }
      change(props);
    };
  }
}
function validCss(p, v) {
  return (
    typeof v === "string" && !/[{};\\]|url\s*\(/i.test(v) && CSS.supports(p, v)
  );
}
function begin(e, kind) {
  if (!editing || e.button !== 0) return;
  const inside = e.view === frame.contentWindow;
  if (inside) {
    if (!e.target.closest("main > section")) return;
    select(selector(e.target));
  }
  e.preventDefault();
  e.stopImmediatePropagation();
  e.target.setPointerCapture(e.pointerId);
  const g = geometry(target(selected)),
    rect = frame.getBoundingClientRect();
  const cx = rect.left + g.x * zoom,
    cy = rect.top + g.y * zoom;
  drag = {
    kind,
    inside,
    startX: e.clientX,
    startY: e.clientY,
    g,
    r: effective(selected),
    cx,
    cy,
    angle: Math.atan2(e.clientY - cy, e.clientX - cx),
    started: false,
  };
}
function move(e) {
  if (!drag) return;
  const { kind, inside, startX, startY, g, r, cx, cy, angle } = drag;
  const dx = (e.clientX - startX) / (inside ? 1 : zoom),
    dy = (e.clientY - startY) / (inside ? 1 : zoom);
  if (!drag.started) {
    if (Math.hypot(dx, dy) < 2) return;
    remember();
    drag.started = true;
  }
  if (kind === "move")
    change({ x: num((r.x || 0) + dx), y: num((r.y || 0) + dy) }, false);
  if (kind === "turn")
    change(
      {
        rotate: num(
          (r.rotate || 0) +
            ((Math.atan2(e.clientY - cy, e.clientX - cx) - angle) * 180) /
              Math.PI,
        ),
      },
      false,
    );
  if (kind === "resize") {
    const w = Math.max(1, g.w + dx);
    change(
      resize(
        w,
        target(selected).tagName === "IMG" || e.shiftKey
          ? (w * g.h) / g.w
          : g.h + dy,
      ),
      false,
    );
  }
}
function end() {
  const changed = drag?.started;
  drag = null;
  if (changed) commit();
}
function interact(value) {
  editing = value;
  $("edit").classList.toggle("primary", value);
  $("play").classList.toggle("primary", !value);
  select("");
}
$("edit").onclick = () => interact(true);
$("play").onclick = () => interact(false);
function bind() {
  doc = frame.contentDocument;
  style = make("style", doc.head);
  doc.addEventListener("pointerdown", (e) => begin(e, "move"), true);
  doc.addEventListener(
    "click",
    (e) => {
      if (editing) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true,
  );
  for (const id of ["resize", "turn"])
    $(id).onpointerdown = (e) => begin(e, id);
  for (const d of [document, doc]) {
    d.addEventListener("pointermove", move);
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
      d.addEventListener(event, end);
    d.addEventListener("keydown", (e) => {
      if (e.target.matches("input,textarea,select")) return;
      if (
        (e.ctrlKey || e.metaKey) &&
        ["z", "y"].includes(e.key.toLowerCase())
      ) {
        e.preventDefault();
        $(e.shiftKey || e.key === "y" ? "redo" : "undo").click();
      }
    });
  }
  doc.addEventListener("scroll", outline, true);
  new ResizeObserver(outline).observe(doc.body);
  new MutationObserver(() => {
    apply();
    layers();
  }).observe(doc.getElementById("galleryGrid"), { childList: true });
  doc.fonts.ready.then(outline);
  restore(project);
}
function restore(data) {
  const { version, base, rules, assets, references, view } = data;
  project = { version, base, rules, assets, references };
  if (view) {
    dimensions(view.size);
    for (const id of ["mode", "opacity", "scope"]) $(id).value = view[id];
  }
  navigate(view?.scene || "accueil");
}
function readImage(input, reference) {
  const f = input.files[0];
  input.value = "";
  if (!f) return;
  if (!Object.hasOwn(types, f.type)) return alert("Format non pris en charge");
  const key = selected,
    id = scene.value,
    s = scope();
  const reader = new FileReader();
  reader.onload = async () => {
    const img = new Image();
    img.src = reader.result;
    try {
      await img.decode();
    } catch {
      return alert("Image illisible");
    }
    if (
      id !== scene.value ||
      (!reference && (key !== selected || s !== scope()))
    )
      return;
    remember();
    if (reference) {
      project = {
        ...project,
        references: { ...project.references, [id]: img.src },
      };
      $("mode").value = "over";
      layout();
    } else {
      let i = 1,
        name;
      do {
        name = "image-" + i++ + "." + types[f.type];
      } while (project.assets[name]);
      project = { ...project, assets: { ...project.assets, [name]: img.src } };
      change(
        {
          image: name,
          ...(target(key).tagName === "IMG" ? { "object-fit": "contain" } : {}),
        },
        false,
      );
    }
    commit();
  };
  reader.readAsDataURL(f);
}
$("ref").accept = accept;
$("ref").onchange = () => readImage($("ref"), true);
function validate(data) {
  function check(value) {
    if (!value) throw Error("Projet invalide");
  }
  const image = (url) =>
    /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(url);
  const validSize = (s) =>
    /^\d{3,4}x\d{3,4}$/.test(s) &&
    s.split("x").every((n, i) => +n >= 240 && +n <= (i ? 3000 : 2400));
  const screens = [...scene.options].map((o) => o.value);
  for (const map of [data.rules, data.rules.all, data.references, data.assets])
    check(map && typeof map === "object" && !Array.isArray(map));
  check(
    data.version === 1 &&
      ["all", "size"].includes(data.view.scope) &&
      ["over", "off", "side"].includes(data.view.mode) &&
      data.base === project.base &&
      data.rules.all &&
      validSize(data.view.size) &&
      screens.includes(data.view.scene),
  );
  for (const [name, url] of Object.entries(data.assets))
    check(/^image-\d+\.(png|jpeg|webp|svg)$/.test(name) && image(url));
  for (const [id, url] of Object.entries(data.references))
    check(screens.includes(id) && image(url));
  for (const [s, group] of Object.entries(data.rules)) {
    check(s === "all" || validSize(s));
    check(group && typeof group === "object" && !Array.isArray(group));
    for (const [key, rule] of Object.entries(group)) {
      check(
        screens.includes(key.split(/ |::/)[0].slice(1)) &&
          /^#[\w-]+( > (#[\w-]+|[a-z0-9-]+:nth-child\(\d+\)))*(::before|::after)?$/.test(
            key,
          ),
      );
      for (const [p, v] of Object.entries(rule)) {
        if (p === "image")
          check(typeof v === "string" && Object.hasOwn(data.assets, v));
        else if (p === "text") check(typeof v === "string");
        else if (p === "relative") check(v === true);
        else if (["x", "y", "rotate"].includes(p)) check(Number.isFinite(v));
        else
          check(
            (Object.hasOwn(fields, p) || p === "object-fit") && validCss(p, v),
          );
      }
    }
  }
}
$("open").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    validate(data);
    remember();
    restore(data);
  } catch {
    alert("Projet JSON incompatible ou incomplet");
  }
};
function download(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
function exported() {
  const diff = [
    "O&G · écarts au front " +
      project.base +
      " (propriétés non citées inchangées)",
  ];
  for (const [s, group] of Object.entries(project.rules))
    for (const [key, rule] of Object.entries(group)) {
      diff.push("\n" + (s === "all" ? "Toutes tailles" : s) + " · " + key);
      for (const [p, v] of Object.entries(rule))
        diff.push("  " + p + " → " + JSON.stringify(v));
    }
  const used = new Set(
    Object.values(project.rules).flatMap((group) =>
      Object.values(group).map((r) => r.image),
    ),
  );
  const assets = Object.fromEntries(
    Object.entries(project.assets).filter(([k]) => used.has(k)),
  );
  return { ...snapshot(), assets, css: css(), diff: diff.join("\n") };
}
$("json").onclick = () =>
  download(
    new Blob([JSON.stringify(exported(), null, 2)], {
      type: "application/json",
    }),
    "projet.json",
  );
$("zip").onclick = async () => {
  try {
    const res = await fetch("/zip", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(exported()),
    });
    if (!res.ok) throw Error();
    download(await res.blob(), "OG.zip");
  } catch {
    alert(
      "Export ZIP impossible. Vérifiez le serveur et la limite de 128 Mio. Le JSON reste disponible.",
    );
  }
};
function start() {
  frame.onload = bind;
  frame.src = "/front";
}
const request = indexedDB.open("og-atelier", 1);
request.onupgradeneeded = () => request.result.createObjectStore("work");
request.onerror = () => {
  $("status").textContent = "Stockage indisponible";
  start();
};
request.onsuccess = () => {
  db = request.result;
  const read = db.transaction("work").objectStore("work").get(1);
  read.onsuccess = () => {
    if (read.result) project = read.result;
    start();
  };
  read.onerror = start;
};
$("removeRef").onclick = () => {
  if (!project.references[scene.value]) return;
  remember();
  const references = { ...project.references };
  delete references[scene.value];
  project = { ...project, references };
  layout();
  commit();
};
$("clear").onclick = () => {
  if (
    !confirm(
      "Repartir du front initial ? Exportez le projet actuel pour en garder une copie.",
    )
  )
    return;
  remember();
  project = {
    version: 1,
    base: project.base,
    rules: { all: {} },
    references: {},
    assets: {},
  };
  $("scope").value = "all";
  $("mode").value = "off";
  navigate("accueil");
};
