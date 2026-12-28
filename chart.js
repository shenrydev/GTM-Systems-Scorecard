// Draws the six area scores as bars, in plain SVG. No library. Each bar's
// length is a number set as an SVG attribute, and its area and score are
// written beside it as text. Colors come from classes in style.css.
(function (root) {
  "use strict";

  var SVG = "http://www.w3.org/2000/svg";

  function el(name, attrs) {
    var node = document.createElementNS(SVG, name);
    Object.keys(attrs || {}).forEach(function (key) {
      node.setAttribute(key, attrs[key]);
    });
    return node;
  }

  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // A whole number from 0 to 100, whatever was passed in.
  function clamp(percent) {
    var value = Math.round(Number(percent));
    return isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
  }

  // `areas` is the list from score(): { short, name, percent, level }.
  // `levels` gives the marks where each level starts.
  function draw(container, areas, levels) {
    while (container.firstChild) container.removeChild(container.firstChild);
    var words = [];
    areas.forEach(function (area) {
      var scored = area.percent !== null;
      var row = make("div", "bar-row");
      row.appendChild(make("span", "bar-name", area.short));
      var svg = el("svg", { class: "bar", viewBox: "0 0 100 10", preserveAspectRatio: "none", "aria-hidden": "true", focusable: "false" });
      svg.appendChild(el("rect", { class: "bar-track", x: 0, y: 0, width: 100, height: 10 }));
      if (scored) svg.appendChild(el("rect", { class: "bar-fill", x: 0, y: 0, width: clamp(area.percent), height: 10 }));
      levels.forEach(function (level) {
        if (level.min > 0) svg.appendChild(el("line", { class: "bar-mark", x1: clamp(level.min), x2: clamp(level.min), y1: 0, y2: 10 }));
      });
      row.appendChild(svg);
      row.appendChild(make("span", "bar-value", scored ? clamp(area.percent) + "%" : "No score"));
      container.appendChild(row);
      words.push(area.name + ": " + (scored ? clamp(area.percent) + "%, " + area.level.name : "no score yet"));
    });
    container.setAttribute(
      "aria-label",
      "Bar chart of the six area scores. " + words.join(". ") + ". The table below has the same figures."
    );
  }

  var api = { draw: draw };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GtmScorecardChart = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
