/*
  Portfolio demo extras (classic script, works from file://). The carousel, caption ticker and the
  word/section reveals come from america-ui.js; this file only adds:
  1. a short blue ring on the project the hero caption sends you to;
  2. menu links that close the menu popover and move focus to the chosen section.
*/
(function () {
  "use strict";
  var doc = document;
  var motionOK = !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  var caption = doc.getElementById("hero-caption");
  if (caption) {
    caption.addEventListener("click", function () {
      var target = doc.querySelector(caption.getAttribute("href"));
      if (!target) return;
      setTimeout(function () {
        target.setAttribute("data-hit", "");
        setTimeout(function () { target.removeAttribute("data-hit"); }, 2200);
      }, motionOK ? 650 : 0);
    });
  }

  // Closing the popover would send focus back to the Menu button at the top; move it to the
  // chosen section instead, so the next Tab continues from there.
  var menu = doc.getElementById("menu");
  Array.prototype.forEach.call(doc.querySelectorAll("[data-close-menu]"), function (a) {
    a.addEventListener("click", function (event) {
      var target = doc.querySelector(a.getAttribute("href"));
      if (menu && menu.hidePopover) menu.hidePopover();
      if (!target) return;
      event.preventDefault();
      if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
      target.scrollIntoView({ behavior: motionOK ? "smooth" : "auto", block: "start" });
      target.focus({ preventScroll: true });
      if (history.pushState) history.pushState(null, "", a.getAttribute("href"));
    });
  });
})();
