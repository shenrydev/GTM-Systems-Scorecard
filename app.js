// Builds the questions from questions.js, scores the answers with score.js,
// and writes the result to the page. Nothing here stores or sends anything.
(function () {
  "use strict";

  var Data = window.GtmScorecardQuestions;
  var Score = window.GtmScorecardScore;
  var Share = window.GtmScorecardShare;
  var Csv = window.GtmScorecardCsv;
  var Report = window.GtmScorecardReport;
  var Chart = window.GtmScorecardChart;

  var AREAS = Data.AREAS;
  var QUESTIONS = Data.QUESTIONS;
  var TOOLS = Data.TOOLS;

  // The two answers that are not a level, with the words shown for each.
  var EXTRAS = [
    [Score.NOT_SURE, "Not sure"],
    [Score.NOT_APPLICABLE, "Does not apply"],
  ];

  var CSV_NAME = "gtm-systems-scorecard-results.csv";
  var PLAN_NAME = "gtm-systems-scorecard-90-day-plan.md";

  var lastResult = null;
  // The answers of an earlier run to compare against, or null. They come from
  // a pasted link through the strict reader, live only in the open page, and
  // are gone on reload.
  var earlier = null;
  var lastComparison = null;
  // Whether the last share link that was opened took an earlier run away.
  var linkDropped = false;

  function byId(id) {
    return document.getElementById(id);
  }

  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function empty(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function plural(count, one, many) {
    return count + " " + (count === 1 ? one : many);
  }

  // One radio button with its words. The value is one of six fixed strings.
  function option(question, value, text, className) {
    var id = "q-" + question.id + "-" + value;
    var label = make("label", className);
    label.setAttribute("for", id);
    var input = make("input");
    input.type = "radio";
    input.name = "q-" + question.id;
    input.id = id;
    input.value = String(value);
    label.appendChild(input);
    label.appendChild(make("span", "", text));
    return label;
  }

  // The whole form: a section for each area, a fieldset for each question.
  function buildQuestions() {
    var form = byId("questions");
    AREAS.forEach(function (area, areaIndex) {
      var section = make("section", "panel area");
      var title = make("h2", "", areaIndex + 1 + ". " + area.name);
      title.id = "area-" + area.id;
      section.setAttribute("aria-labelledby", title.id);
      section.appendChild(title);
      QUESTIONS.forEach(function (question, index) {
        if (question.area !== area.id) return;
        var fieldset = make("fieldset", "question");
        fieldset.id = "q-" + question.id;
        fieldset.appendChild(make("legend", "", index + 1 + ". " + question.text));
        var levels = make("div", "options");
        question.levels.forEach(function (level, value) {
          levels.appendChild(option(question, value, level, "option"));
        });
        fieldset.appendChild(levels);
        var extras = make("div", "options-extra");
        EXTRAS.forEach(function (extra) {
          extras.appendChild(option(question, extra[0], extra[1], "option option-extra"));
        });
        fieldset.appendChild(extras);
        section.appendChild(fieldset);
      });
      form.appendChild(section);
    });
  }

  // The answers as the page holds them: one valid answer or null for each question.
  function readAnswers() {
    return QUESTIONS.map(function (question) {
      var picked = null;
      [0, 1, 2, 3, Score.NOT_SURE, Score.NOT_APPLICABLE].forEach(function (value) {
        var input = byId("q-" + question.id + "-" + value);
        if (input && input.checked) picked = value;
      });
      return picked;
    });
  }

  // Ticks the radio buttons to match a list of answers. Each answer is
  // checked against the six fixed values first, so nothing else can be set.
  function applyAnswers(answers) {
    var clean = Score.normalizeAnswers(QUESTIONS, answers);
    QUESTIONS.forEach(function (question, index) {
      [0, 1, 2, 3, Score.NOT_SURE, Score.NOT_APPLICABLE].forEach(function (value) {
        byId("q-" + question.id + "-" + value).checked = clean[index] === value;
      });
    });
  }

  function context() {
    return {
      company: byId("company").value,
      tools: TOOLS,
      levels: Score.LEVELS,
      answerText: Score.answerText,
      comparison: lastComparison,
    };
  }

  // One gap: the question, the answer picked, what good looks like, the
  // first step, and a link to a free tool where the data file names one.
  function gapItem(gap, full) {
    var item = make("li", "gap");
    var title = make("p", "gap-title");
    title.appendChild(make("strong", "", gap.question.text));
    title.appendChild(make("span", "gap-area", " " + gap.area.name));
    item.appendChild(title);

    function line(className, label, text) {
      var row = make("p", className);
      row.appendChild(make("span", "gap-label", label + ": "));
      row.appendChild(document.createTextNode(text));
      item.appendChild(row);
      return row;
    }
    line("gap-now" + (full ? "" : " gap-detail"), "Now", Score.answerText(gap.question, gap.answer));
    line("gap-good" + (full ? "" : " gap-detail"), "What good looks like", gap.question.good);
    line("gap-step", "First step", gap.question.step);
    line("gap-why" + (full ? "" : " gap-detail"), Report.WHY_LABEL, Report.rankReason(gap));

    var tool = gap.question.tool && Object.prototype.hasOwnProperty.call(TOOLS, gap.question.tool) ? TOOLS[gap.question.tool] : null;
    if (tool) {
      var row = make("p", "gap-tool");
      row.appendChild(make("span", "gap-label", "Free tool: "));
      var link = make("a", "", tool.name);
      // The address is one of the fixed ones in questions.js.
      link.href = tool.url;
      link.rel = "noopener";
      row.appendChild(link);
      item.appendChild(row);
    }
    return item;
  }

  function renderAreas(result) {
    Chart.draw(byId("chart"), result.areas, Score.LEVELS);
    var body = byId("area-rows");
    empty(body);
    result.areas.forEach(function (area) {
      var row = make("tr");
      var head = make("th", "", area.name);
      head.setAttribute("scope", "row");
      row.appendChild(head);
      row.appendChild(make("td", "", area.percent === null ? "No score yet" : area.percent + "%"));
      row.appendChild(make("td", "", area.level ? area.level.name : ""));
      row.appendChild(make("td", "", area.answered + " of " + area.total));
      body.appendChild(row);
    });
  }

  function renderLevels() {
    var list = byId("levels");
    Score.LEVELS.forEach(function (level) {
      var item = make("li");
      item.appendChild(make("strong", "", level.name));
      item.appendChild(make("span", "level-range", " " + level.min + "% to " + level.max + "%. "));
      item.appendChild(document.createTextNode(level.meaning));
      list.appendChild(item);
    });
  }

  function renderGaps(result) {
    var top = byId("top-three");
    var rest = byId("rest");
    empty(top);
    empty(rest);
    var none = result.gaps.length === 0;
    byId("gaps-empty").hidden = !none;
    byId("gaps-body").hidden = none;
    byId("gaps-rule").textContent = none ? "" : plural(result.gaps.length, "gap", "gaps") + ". " + Report.RANK_RULE;
    result.topThree.forEach(function (gap) {
      top.appendChild(gapItem(gap, true));
    });
    var others = result.gaps.slice(3);
    byId("rest-title").hidden = others.length === 0;
    rest.hidden = others.length === 0;
    // The numbering carries on from the top three.
    rest.setAttribute("start", "4");
    others.forEach(function (gap) {
      rest.appendChild(gapItem(gap, false));
    });
  }

  function renderStrong(result) {
    var list = byId("strong");
    empty(list);
    byId("strong-empty").hidden = result.strong.length > 0;
    result.strong.forEach(function (entry) {
      var item = make("li");
      item.appendChild(make("strong", "", entry.question.text));
      item.appendChild(document.createTextNode(" " + entry.question.levels[Score.MAX_POINTS]));
      list.appendChild(item);
    });
  }

  // One question that changed between the two runs, with both answers.
  function movedItem(entry) {
    var item = make("li", "gap");
    var title = make("p", "gap-title");
    title.appendChild(make("strong", "", entry.question.text));
    title.appendChild(make("span", "gap-area", " " + entry.area.name));
    item.appendChild(title);
    [
      ["Last time", entry.before],
      ["Now", entry.now],
    ].forEach(function (side) {
      var row = make("p");
      row.appendChild(make("span", "gap-label", side[0] + ": "));
      row.appendChild(document.createTextNode(Score.answerText(entry.question, side[1])));
      item.appendChild(row);
    });
    return item;
  }

  // The earlier run beside the current one: overall, each area, and the
  // questions that moved. Every piece of text is a number worked out here or
  // one of the fixed texts in the data file.
  function renderSince(comparison) {
    byId("since").hidden = !comparison;
    byId("compare-clear").hidden = !comparison;
    var body = byId("since-rows");
    var lists = byId("since-lists");
    empty(body);
    empty(lists);
    if (!comparison) {
      byId("since-overall").textContent = "";
      byId("since-note").textContent = "";
      return;
    }

    byId("since-overall").textContent = "Overall score: " + Report.overallChangeText(comparison);
    comparison.areas.forEach(function (area) {
      var row = make("tr");
      var head = make("th", "", area.name);
      head.setAttribute("scope", "row");
      row.appendChild(head);
      row.appendChild(make("td", "", area.before.percent === null ? "No score yet" : area.before.percent + "%"));
      row.appendChild(make("td", "", area.now.percent === null ? "No score yet" : area.now.percent + "%"));
      row.appendChild(make("td", "", Report.changeText(area.change, area.before.percent, area.now.percent)));
      body.appendChild(row);
    });
    var note = Report.SINCE_UNITS + " The earlier run had " + comparison.overall.before.answered + " of " + QUESTIONS.length + " questions answered.";
    // A retake that is part way through says so, since its score is from fewer answers.
    if (comparison.overall.now.answered < QUESTIONS.length)
      note += " This run has " + comparison.overall.now.answered + " of " + QUESTIONS.length + " answered so far.";
    if (comparison.notCompared > 0)
      note += " " + plural(comparison.notCompared, "question was", "questions were") + " not compared. " + Report.NOT_COMPARED_NOTE;
    byId("since-note").textContent = note;

    Report.SINCE_LISTS.forEach(function (list) {
      var entries = comparison[list[0]];
      lists.appendChild(make("h4", "", list[1] + ": " + entries.length));
      if (entries.length === 0) return;
      var group = make("ul", "gaps moved");
      entries.forEach(function (entry) {
        group.appendChild(movedItem(entry));
      });
      lists.appendChild(group);
    });
  }

  // Scores what is ticked and redraws everything that depends on it.
  function render() {
    var result = Score.score(AREAS, QUESTIONS, readAnswers());
    lastResult = result;
    lastComparison = earlier === null ? null : Score.compare(Score.score(AREAS, QUESTIONS, earlier), result);
    var overall = result.overall;
    var total = overall.total;

    byId("progress").value = overall.answered;
    var progress = overall.answered + " of " + total + " answered.";
    if (overall.percent !== null) progress += " Score so far: " + overall.percent + "%, " + overall.level.name + ".";
    byId("progress-text").textContent = progress;

    var any = overall.answered > 0;
    byId("results-empty").hidden = any;
    byId("results-body").hidden = !any;
    byId("copy-box").hidden = true;
    if (!any) return;

    byId("overall-score").textContent = overall.percent === null ? "No score yet" : overall.percent + "%, " + overall.level.name;
    var note = "Based on " + overall.answered + " of " + total + " questions answered";
    if (overall.percent !== null) note += ": " + overall.points + " of " + overall.available + " points";
    note += ".";
    if (overall.answered < total) note += " " + plural(total - overall.answered, "question is", "questions are") + " still open, so this will move.";
    if (overall.notApplicable > 0) note += " " + plural(overall.notApplicable, "question", "questions") + " marked as not applying and left out.";
    byId("overall-note").textContent = note;

    renderSince(lastComparison);
    renderAreas(result);
    renderGaps(result);
    renderStrong(result);
    byId("unsure-note").textContent =
      overall.notSure === 0
        ? "You answered \"Not sure\" to no questions."
        : "You answered \"Not sure\" to " + plural(overall.notSure, "question", "questions") + ". " + Report.NOT_SURE_NOTE +
          " Each one scores 0 and is in the gaps above.";
  }

  function setStatus(id, text) {
    var status = byId(id);
    status.textContent = text;
    setTimeout(function () {
      if (status.textContent === text) status.textContent = "";
    }, 4000);
  }

  // Shows text in a read-only box to copy by hand, for when the clipboard is not available.
  function showCopyBox(text, label) {
    byId("copy-box-label").textContent = label;
    var area = byId("copy-text");
    area.value = text;
    byId("copy-box").hidden = false;
    area.focus();
    area.select();
  }

  function copyText(text, doneMessage, boxLabel) {
    function done() {
      setStatus("copy-status", doneMessage);
    }
    function fallback() {
      var area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.className = "offscreen";
      document.body.appendChild(area);
      area.select();
      var ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (error) {}
      document.body.removeChild(area);
      if (ok) done();
      else showCopyBox(text, boxLabel);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();
  }

  // Every download is built in the browser and saved straight to the device.
  // The file name is always one of the two fixed names above.
  function saveFile(text, type, fileName, doneMessage) {
    try {
      var blob = new Blob([text], { type: type });
      var url = URL.createObjectURL(blob);
      var link = make("a", "offscreen");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1000);
      setStatus("copy-status", doneMessage);
    } catch (error) {
      setStatus("copy-status", "The download did not work in this browser.");
    }
  }

  // The answers travel in the part of the address after the "#", which a
  // browser never sends to a server. The link is only built when someone asks
  // for it. The address bar is never updated while answering, so the answers
  // stay out of browser history. The company name is not part of the link.
  function answersLink() {
    return location.href.split("#")[0] + "#" + Share.encode(readAnswers());
  }

  // Ticks the answers from a shared link, then removes them from the address.
  // A fragment that is not a well formed set of answers is left alone and
  // ignored. The link's answers replace whatever was on the page, so an
  // earlier run being compared and the example's name go with them.
  function readHash() {
    var answers = Share.decode(location.hash, QUESTIONS.length);
    if (answers === null) return false;
    linkDropped = dropEarlier();
    dropExampleName();
    applyAnswers(answers);
    try {
      history.replaceState(null, "", location.href.split("#")[0]);
    } catch (error) {
      // Some browsers refuse this for local files. The tool still works.
    }
    return true;
  }

  // Reads the pasted link with the same strict reader a shared link goes
  // through. The text is never opened as an address and never written to the
  // page. Once it is read the field is emptied, and only the answers it held,
  // each one of seven fixed values, are kept until the page is closed.
  function compareWithPasted() {
    var field = byId("earlier");
    var status = byId("compare-status");
    if (field.value === "") {
      status.textContent = "Paste a link first.";
      return;
    }
    var answers = Share.decodePasted(field.value, QUESTIONS.length);
    if (answers === null) {
      status.textContent = "That is not a link from this scorecard, so it was ignored. Nothing changed.";
      return;
    }
    var clean = Score.normalizeAnswers(QUESTIONS, answers);
    var answered = clean.filter(function (answer) {
      return answer !== null;
    }).length;
    if (answered === 0) {
      status.textContent = "That link has no answers in it, so there is nothing to compare.";
      return;
    }
    earlier = clean;
    field.value = "";
    render();
    status.textContent = "Comparing with the earlier run. What changed is below.";
  }

  buildQuestions();
  renderLevels();
  byId("progress").max = QUESTIONS.length;
  var opened = readHash();
  render();
  if (opened) setStatus("start-status", "Answers loaded from the link.");

  window.addEventListener("hashchange", function () {
    if (readHash()) {
      render();
      setStatus("start-status", "Answers loaded from the link." + (linkDropped ? " The comparison was removed." : ""));
    }
  });

  byId("questions").addEventListener("change", render);

  byId("company").addEventListener("input", function () {
    byId("print-company").textContent = Report.cleanCompany(byId("company").value);
  });

  // Forgets the earlier run. Returns true when there was one. Starting again,
  // or swapping in the made-up company, must not leave an old run behind to
  // be compared with answers it has nothing to do with.
  function dropEarlier() {
    if (earlier === null) return false;
    earlier = null;
    // Taken down here as well, since render() leaves the results alone when nothing is answered.
    renderSince(null);
    byId("compare-status").textContent = "Comparison removed.";
    return true;
  }

  // Takes the made-up company's name away. A name someone typed is kept.
  function dropExampleName() {
    if (byId("company").value === Data.EXAMPLE.company) {
      byId("company").value = "";
      byId("print-company").textContent = "";
    }
  }

  byId("load-example").addEventListener("click", function () {
    var dropped = dropEarlier();
    applyAnswers(Data.EXAMPLE.answers);
    byId("company").value = Data.EXAMPLE.company;
    byId("print-company").textContent = Data.EXAMPLE.company;
    render();
    setStatus("start-status", "Example loaded. It is a made-up company." + (dropped ? " The comparison was removed." : ""));
    byId("results").scrollIntoView();
  });

  byId("clear").addEventListener("click", function () {
    var dropped = dropEarlier();
    applyAnswers([]);
    dropExampleName();
    render();
    setStatus("start-status", "Answers cleared." + (dropped ? " The comparison was removed too." : ""));
  });

  byId("go-results").addEventListener("click", function () {
    byId("results").scrollIntoView();
    byId("results").focus({ preventScroll: true });
  });

  byId("copy-summary").addEventListener("click", function () {
    copyText(Report.buildSummary(lastResult, context()), "Summary copied.", "Copy this summary by hand");
  });

  byId("copy-link").addEventListener("click", function () {
    copyText(answersLink(), "Link copied. Anyone with it can see these answers.", "Copy this link by hand");
  });

  byId("save-csv").addEventListener("click", function () {
    var rows = Report.buildCsvRows(lastResult, context());
    saveFile("\ufeff" + Csv.serialize(rows), "text/csv;charset=utf-8", CSV_NAME, "Saved " + CSV_NAME + ".");
  });

  byId("save-plan").addEventListener("click", function () {
    var text = Report.buildPlan(lastResult, Score.plan(lastResult.gaps), context());
    saveFile(text, "text/markdown;charset=utf-8", PLAN_NAME, "Saved " + PLAN_NAME + ".");
  });

  byId("compare").addEventListener("click", compareWithPasted);

  byId("earlier").addEventListener("keydown", function (event) {
    if (event.key === "Enter") compareWithPasted();
  });

  byId("compare-clear").addEventListener("click", function () {
    earlier = null;
    render();
    byId("compare-status").textContent = "Comparison removed.";
    byId("compare").focus();
  });

  byId("print").addEventListener("click", function () {
    window.print();
  });
})();
