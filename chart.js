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

  // Where a run sits across the chart, and how high a score sits in it.
  function across(index, count) {
    return count < 2 ? 50 : Math.round((3 + (index * 94) / (count - 1)) * 100) / 100;
  }

  function upTo(percent) {
    return Math.round((27 - clamp(percent) * 0.24) * 100) / 100;
  }

  // Draws one small line for each series across the runs, oldest on the
  // left. `series` is a list of { name, short, percents }, where a percent
  // is a whole number or null for a run with no score. A run with no score
  // breaks the line. Every position is a number worked out here from a
  // clamped score, and the last score is written beside the line as text.
  function drawLines(container, series) {
    while (container.firstChild) container.removeChild(container.firstChild);
    var words = [];
    var runs = 0;
    series.forEach(function (entry) {
      var count = entry.percents.length;
      runs = count;
      var row = make("div", "bar-row");
      row.appendChild(make("span", "bar-name", entry.short));
      var svg = el("svg", { class: "bar line", viewBox: "0 0 100 30", preserveAspectRatio: "none", "aria-hidden": "true", focusable: "false" });
      svg.appendChild(el("rect", { class: "bar-track", x: 0, y: 0, width: 100, height: 30 }));
      var stretch = [];
      function finish() {
        if (stretch.length > 1) svg.appendChild(el("polyline", { class: "line-path", points: stretch.join(" ") }));
        stretch = [];
      }
      entry.percents.forEach(function (percent, index) {
        if (percent === null) return finish();
        var left = across(index, count);
        var top = upTo(percent);
        stretch.push(left + "," + top);
        // A line of no length with round ends, which draws as a dot.
        svg.appendChild(el("line", { class: "line-dot", x1: left, x2: left, y1: top, y2: top }));
      });
      finish();
      row.appendChild(svg);
      var last = count > 0 ? entry.percents[count - 1] : null;
      row.appendChild(make("span", "bar-value", last === null ? "No score" : clamp(last) + "%"));
      container.appendChild(row);
      words.push(
        entry.name + ": " +
          entry.percents
            .map(function (percent) {
              return percent === null ? "no score" : clamp(percent) + "%";
            })
            .join(", ")
      );
    });
    container.setAttribute(
      "aria-label",
      "Line chart of the overall score and the six area scores across " + runs + " runs, oldest first. " + words.join(". ") + ". The table below has the same figures."
    );
  }

  var api = { draw: draw, drawLines: drawLines };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GtmScorecardChart = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
