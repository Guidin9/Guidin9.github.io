/*
  america-ui.js: framework-free behaviour for plain HTML pages. It is a classic script (no
  import/export), so it also works when a page is opened from file://. Load it at the end of
  <body> or with `defer`:  <script src="america-ui.js" defer></script>
  React and Svelte projects use the components instead and do not need this file.

  It wires up, by attribute:
    [data-theme-switch]      .au-segmented group with buttons data-value="system|light|dark"
    form[data-composer]      grows with text, enables send, Enter sends (IME-safe), Shift+Enter
                             adds a line. Without an `action` attribute the form does not reload;
                             it fires a "au:submit" event with detail { text } and clears itself.
    .au-dock                 hides (inert) while a .au-composer--hero is on screen, as on the site
    [data-open-dialog="id"]  opens <dialog id="id"> with showModal(); a click outside the box closes it
    svg[data-fit-wordmark]   sets the viewBox to the text's bounding box, so any name fills the width
    [data-au-carousel]       hero slideshow (usually on .au-hero-frame; value = ms per slide, default
                             4000). Inside: .au-carousel__slide items in an .au-carousel element, and
                             optionally [data-au-prev] [data-au-next] [data-au-play] (.au-play with
                             .au-play__play / .au-play__pause glyphs; data-label-play/-pause),
                             .au-hero-frame__tint-layer per slide, [data-au-ticker] + [data-au-ticker-sr]
                             (shows the slide's data-caption word by word), [data-au-caption-link]
                             (gets the slide's data-href) and [data-au-placeholder] (a textarea whose
                             placeholder becomes the slide's data-caption)
    [data-au-words]          big statement revealed word by word on scroll ("once" to keep it shown)
    [data-au-reveal]         block that rises once on entering the viewport ("soft" for large media;
                             stagger with style="--au-delay: 80ms")
  and exposes window.auToast(message) for transient confirmations. With reduced motion the
  carousel does not autoplay, slides change without movement and nothing is hidden or split.
*/
(function () {
  "use strict";
  var doc = document;
  var root = doc.documentElement;

  /* Theme switch (same storage key and attributes as theme-init.js / theme.js) */
  var KEY = "au-theme";
  var COLORS = { light: "#ffffff", dark: "#0b0d12" };
  var media = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function getPref() {
    try {
      var s = localStorage.getItem(KEY);
      return s === "light" || s === "dark" ? s : "system";
    } catch (e) {
      return "system";
    }
  }
  function applyTheme(pref) {
    var theme = pref === "dark" || (pref === "system" && media && media.matches) ? "dark" : "light";
    root.setAttribute("data-theme", theme);
    root.setAttribute("data-theme-pref", pref);
    var meta = doc.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", COLORS[theme]);
  }
  function bindThemeSwitch(group) {
    function sync() {
      var pref = getPref();
      group.querySelectorAll("button[data-value]").forEach(function (b) {
        b.setAttribute("aria-pressed", String(b.getAttribute("data-value") === pref));
      });
    }
    group.addEventListener("click", function (event) {
      var button = event.target.closest("button[data-value]");
      if (!button || !group.contains(button)) return;
      var pref = button.getAttribute("data-value");
      try {
        if (pref === "system") localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, pref);
      } catch (e) { /* storage blocked: this page only */ }
      applyTheme(pref);
      sync();
    });
    if (media && media.addEventListener) {
      media.addEventListener("change", function () {
        if (getPref() === "system") applyTheme("system");
        sync();
      });
    }
    sync();
  }

  /* Composer */
  function bindComposer(form) {
    var input = form.querySelector("textarea, input[type='text'], input[type='search']");
    var send = form.querySelector('[type="submit"]');
    if (!input) return;
    function sync() {
      if (input.tagName === "TEXTAREA") {
        input.style.height = "auto";
        input.style.height = Math.min(input.scrollHeight, 200) + "px";
      }
      if (send) send.disabled = input.value.trim() === "";
    }
    input.addEventListener("input", sync);
    input.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing && input.tagName === "TEXTAREA") {
        event.preventDefault();
        if (input.value.trim() !== "") form.requestSubmit();
      }
    });
    form.addEventListener("submit", function (event) {
      var text = input.value.trim();
      if (!text) { event.preventDefault(); return; }
      if (form.hasAttribute("action")) return; // real navigation
      event.preventDefault();
      form.dispatchEvent(new CustomEvent("au:submit", { bubbles: true, detail: { text: text } }));
      input.value = "";
      sync();
    });
    form.addEventListener("click", function (event) {
      if (!event.target.closest("button, a")) input.focus();
    });
    sync();
  }

  /* Dock yields while the hero composer is visible */
  function bindDock(dock) {
    var hero = doc.querySelector(".au-composer--hero");
    if (!hero || !("IntersectionObserver" in window)) return;
    new IntersectionObserver(function (entries) {
      var visible = entries[0].isIntersecting;
      dock.toggleAttribute("data-yielded", visible);
      dock.inert = visible;
    }).observe(hero);
  }

  /* Dialogs */
  function bindDialogTrigger(trigger) {
    trigger.addEventListener("click", function () {
      var dialog = doc.getElementById(trigger.getAttribute("data-open-dialog"));
      if (dialog && typeof dialog.showModal === "function" && !dialog.open) dialog.showModal();
    });
  }
  function bindDialogBackdrop(dialog) {
    dialog.addEventListener("click", function (event) {
      if (event.target !== dialog) return;
      var r = dialog.getBoundingClientRect();
      var inside = event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom;
      if (!inside) dialog.close();
    });
  }

  /* Footer wordmark: fit the viewBox to the rendered text */
  function fitWordmark(svg) {
    var text = svg.querySelector("text");
    if (!text) return;
    function fit() {
      var b = text.getBBox();
      if (b.width > 0) svg.setAttribute("viewBox", [b.x, b.y, b.width, b.height].map(function (n) { return Math.round(n * 100) / 100; }).join(" "));
    }
    fit();
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(fit);
  }

  /* Motion helpers. Timings are the site's, measured 2026-12-05 (see references/motion.md). */
  var motionOK = !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var phoneMQ = window.matchMedia ? window.matchMedia("(width < 768px)") : { matches: false };
  function outQuint(t) { return 1 - Math.pow(1 - t, 5); }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function toArray(list) { return Array.prototype.slice.call(list); }

  /* Hero carousel: slides side by side on a loop, ~1 s out-quint per move, the leaving slide dims
     to 50% black, backdrop layers cross-fade, an optional ticker swaps the caption word by word.
     Autoplay every 4 s; prev/next/swipe/arrow keys pause it (as on the site); no autoplay with
     reduced motion, and none while the carousel is off screen or the tab is hidden. */
  function bindCarousel(box) {
    var slides = toArray(box.querySelectorAll(".au-carousel__slide"));
    var count = slides.length;
    if (count < 2) return;
    var stage = box.querySelector(".au-carousel") || slides[0].parentNode;
    var tints = toArray(box.querySelectorAll(".au-hero-frame__tint-layer"));
    var ticker = box.querySelector("[data-au-ticker]");
    var tickerSr = box.querySelector("[data-au-ticker-sr]");
    var link = box.querySelector("[data-au-caption-link]");
    var placeholder = box.querySelector("[data-au-placeholder]");
    var prev = box.querySelector("[data-au-prev]");
    var next = box.querySelector("[data-au-next]");
    var play = box.querySelector("[data-au-play]");
    var labels = play ? [play.getAttribute("data-label-play") || "Play", play.getAttribute("data-label-pause") || "Pause"] : null;
    var interval = Number(box.getAttribute("data-au-carousel")) || 4000;
    var slideWord = box.getAttribute("data-au-slide-label") || "slide";
    var index = 0, timer = 0, paused = !motionOK, inView = true, held = false;
    // Manual changes are announced politely; autoplay stays silent.
    var live = doc.createElement("span");
    live.className = "au-sr-only";
    live.setAttribute("aria-live", "polite");
    box.appendChild(live);
    slides.forEach(function (slide, i) {
      slide.setAttribute("role", "group");
      slide.setAttribute("aria-roledescription", slideWord);
      slide.setAttribute("aria-label", (i + 1) + " / " + count);
      toArray(slide.querySelectorAll("img")).forEach(function (img) { img.draggable = false; });
    });

    function offsetOf(i, current) {
      var d = (((i - current) % count) + count) % count;
      return d >= count / 2 ? d - count : d;
    }
    function layout(previous, instant) {
      slides.forEach(function (slide, i) {
        var off = offsetOf(i, index);
        var was = previous == null ? off : offsetOf(i, previous);
        // Only moves next to the frame animate; wrap-around jumps happen off screen, instantly.
        slide.toggleAttribute("data-instant", instant || Math.abs(off - was) > 1);
        slide.style.setProperty("--au-off", off);
        slide.style.setProperty("--au-dim", off === 0 ? 0 : 0.5);
        slide.setAttribute("aria-hidden", String(off !== 0));
      });
    }
    function line(text) {
      var el = doc.createElement("span");
      el.className = "au-ticker__line";
      var cut = text.indexOf(": ");
      var parts = cut > 0 ? [[text.slice(0, cut + 1), "b"], [text.slice(cut + 2), "span"]] : [[text, "span"]];
      var n = 0;
      parts.forEach(function (part) {
        part[0].split(/\s+/).forEach(function (word) {
          if (!word) return;
          if (n) el.appendChild(doc.createTextNode(" "));
          var w = doc.createElement(part[1]);
          w.className = "au-ticker__word";
          w.style.setProperty("--au-i", n++);
          w.textContent = word;
          el.appendChild(w);
        });
      });
      return el;
    }
    function caption(slide, animate) {
      var text = slide.getAttribute("data-caption");
      if (link && slide.hasAttribute("data-href")) link.setAttribute("href", slide.getAttribute("data-href"));
      if (placeholder && text) placeholder.setAttribute("placeholder", text);
      if (!ticker || !text) return;
      if (tickerSr) tickerSr.textContent = text;
      var fresh = line(text);
      var old = toArray(ticker.children);
      if (!animate) { ticker.textContent = ""; ticker.appendChild(fresh); return; }
      fresh.setAttribute("data-state", "below");
      ticker.appendChild(fresh);
      void fresh.offsetWidth; // commit the start position before moving in
      fresh.removeAttribute("data-state");
      old.forEach(function (o) {
        o.setAttribute("data-state", "above");
        setTimeout(function () { if (o.parentNode) o.parentNode.removeChild(o); }, 1400);
      });
    }
    function schedule() {
      clearTimeout(timer);
      if (!paused && !held && inView && !doc.hidden) timer = setTimeout(function () { go(index + 1, false); }, interval);
    }
    function setPaused(value) {
      paused = value;
      if (play) {
        play.setAttribute("data-paused", String(value));
        play.setAttribute("aria-label", labels[value ? 0 : 1]);
      }
      schedule();
    }
    function go(to, byUser) {
      var previous = index;
      index = ((to % count) + count) % count;
      layout(previous, !motionOK);
      tints.forEach(function (t, i) { t.toggleAttribute("data-active", i === index); });
      caption(slides[index], motionOK);
      if (byUser) {
        live.textContent = (index + 1) + " / " + count + (slides[index].getAttribute("data-caption") ? ": " + slides[index].getAttribute("data-caption") : "");
        setPaused(true);
      } else schedule();
    }
    if (prev) prev.addEventListener("click", function () { go(index - 1, true); });
    if (next) next.addEventListener("click", function () { go(index + 1, true); });
    if (play) play.addEventListener("click", function () { setPaused(!paused); });
    [prev, play, next].forEach(function (b) {
      if (!b) return;
      b.addEventListener("keydown", function (e) {
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        if (e.key === "ArrowLeft") { e.preventDefault(); go(index - 1, true); }
        if (e.key === "ArrowRight") { e.preventDefault(); go(index + 1, true); }
      });
    });
    var startX = null, startY = 0;
    stage.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      startX = e.clientX; startY = e.clientY;
    });
    stage.addEventListener("pointerup", function (e) {
      if (startX === null) return;
      var dx = e.clientX - startX, dy = e.clientY - startY;
      startX = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) go(index + (dx < 0 ? 1 : -1), true);
    });
    stage.addEventListener("pointercancel", function () { startX = null; });
    // Hold autoplay while the pointer or focus is on the picture, the caption or the controls, so
    // what you are about to click cannot change under you (WCAG 2.2.2).
    var controlsBox = (prev || next || play) ? (prev || next || play).parentNode : null;
    [stage, link, placeholder && placeholder.form, controlsBox].forEach(function (el) {
      if (!el) return;
      el.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") { held = true; schedule(); } });
      el.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") { held = false; schedule(); } });
      el.addEventListener("focusin", function () { held = true; schedule(); });
      el.addEventListener("focusout", function (e) { if (!el.contains(e.relatedTarget)) { held = false; schedule(); } });
    });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        inView = entries[entries.length - 1].isIntersecting;
        schedule();
      }).observe(stage);
    }
    doc.addEventListener("visibilitychange", schedule);
    layout(null, true);
    tints.forEach(function (t, i) { t.toggleAttribute("data-active", i === 0); });
    caption(slides[0], false);
    setPaused(paused);
  }

  /* Word reveal: a big statement rises word by word out of a blur once its top passes 80% of the
     viewport (95% on phones). Progress runs 0 → 1 over 1.8 s, out-quint; each word owns a 0.3 slice:
     opacity 0 → 1, 8px rise, scale 0.95 → 1, blur 6px → 0. Default: hides again when scrolled
     back above (the site's manifesto); data-au-words="once" keeps it shown. Screen readers get the
     sentence once, from a visually hidden copy. */
  var wordChecks = [];
  function bindWords(el) {
    var once = el.getAttribute("data-au-words") === "once";
    var spoken = doc.createElement("span");
    spoken.className = "au-sr-only";
    spoken.textContent = el.textContent.replace(/\s+/g, " ").trim();
    var shown = doc.createElement("span");
    shown.setAttribute("aria-hidden", "true");
    var units = [];
    toArray(el.childNodes).forEach(function (node) {
      if (node.nodeType === 3) {
        node.textContent.split(/(\s+)/).forEach(function (part) {
          if (!part) return;
          if (!part.trim()) { shown.appendChild(doc.createTextNode(" ")); return; }
          var w = doc.createElement("span");
          w.className = "au-word";
          w.textContent = part;
          shown.appendChild(w);
          units.push(w);
        });
      } else if (node.nodeType === 1) {
        shown.appendChild(node); // an inline chip fades and scales, without blur
        units.push(node);
      }
    });
    el.textContent = "";
    el.appendChild(spoken);
    el.appendChild(shown);
    var n = units.length, p = 0, from = 0, to = 0, t0 = 0, duration = 0, raf = 0, done = false;
    var blurScale = parseFloat(getComputedStyle(root).getPropertyValue("--au-blur-scale"));
    if (isNaN(blurScale)) blurScale = 1;
    function paint() {
      units.forEach(function (u, i) {
        var start = n > 1 ? (i / (n - 1)) * 0.7 : 0;
        var a = clamp01((p - start) / 0.3);
        var rest = a === 1;
        var scale = (0.95 + 0.05 * a).toFixed(4);
        u.style.opacity = rest ? "" : a;
        if (u.className === "au-word") {
          u.style.transform = rest ? "" : "translateY(" + (8 * (1 - a)).toFixed(2) + "px) scale(" + scale + ")";
          u.style.filter = rest || !blurScale ? "" : "blur(" + (6 * blurScale * (1 - a)).toFixed(2) + "px)";
        } else {
          u.style.transform = rest ? "" : "scale(" + scale + ")";
        }
      });
    }
    function frame(now) {
      var k = duration ? clamp01((now - t0) / duration) : 1;
      p = from + (to - from) * outQuint(k);
      paint();
      raf = k < 1 ? requestAnimationFrame(frame) : 0;
    }
    function target(value) {
      if (value === to) return;
      from = p; to = value;
      duration = Math.abs(to - from) * 1800;
      t0 = performance.now();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(frame);
    }
    paint();
    wordChecks.push(function (lineY) {
      if (done) return;
      if (el.getBoundingClientRect().top < lineY) { target(1); if (once) done = true; }
      else if (!once) target(0);
    });
  }
  function watchWords() {
    var queued = false;
    function run() {
      queued = false;
      var lineY = window.innerHeight * (phoneMQ.matches ? 0.95 : 0.8);
      wordChecks.forEach(function (check) { check(lineY); });
    }
    function queue() { if (!queued) { queued = true; requestAnimationFrame(run); } }
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    run();
  }

  /* Reveal: [data-au-reveal] blocks rise once as they enter the viewport. html.au-motion (set here,
     only when motion is welcome) hides them until then, so the page stays complete without JS. */
  function bindReveals(blocks) {
    if (!("IntersectionObserver" in window)) {
      blocks.forEach(function (b) { b.classList.add("is-in"); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-in");
        io.unobserve(entry.target);
      });
    }, { rootMargin: "0px 0px -12% 0px" });
    blocks.forEach(function (b) { io.observe(b); });
    doc.addEventListener("focusin", function (e) {
      var block = e.target.closest && e.target.closest("[data-au-reveal]");
      if (block && !block.classList.contains("is-in")) { block.classList.add("is-in"); io.unobserve(block); }
    });
  }

  /* Toasts */
  function toast(message, ms) {
    var region = doc.querySelector(".au-toast-region");
    if (!region) {
      region = doc.createElement("div");
      region.className = "au-toast-region";
      region.setAttribute("role", "status");
      region.setAttribute("aria-live", "polite");
      doc.body.appendChild(region);
    }
    var item = doc.createElement("div");
    item.className = "au-toast";
    item.textContent = message;
    region.appendChild(item);
    setTimeout(function () { item.remove(); }, ms || 4000);
  }
  window.auToast = toast;

  function init() {
    doc.querySelectorAll("[data-theme-switch]").forEach(bindThemeSwitch);
    doc.querySelectorAll("form[data-composer]").forEach(bindComposer);
    doc.querySelectorAll(".au-dock").forEach(bindDock);
    doc.querySelectorAll("[data-open-dialog]").forEach(bindDialogTrigger);
    doc.querySelectorAll("dialog.au-dialog").forEach(bindDialogBackdrop);
    doc.querySelectorAll("svg[data-fit-wordmark]").forEach(fitWordmark);
    doc.querySelectorAll("[data-au-carousel]").forEach(bindCarousel);
    if (motionOK) {
      root.classList.add("au-motion");
      var words = doc.querySelectorAll("[data-au-words]");
      if (words.length) { words.forEach(bindWords); watchWords(); }
      bindReveals(toArray(doc.querySelectorAll("[data-au-reveal]")));
    }
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", init);
  else init();
})();
