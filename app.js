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
  var TEAM_NAME = "gtm-systems-scorecard-combined-answers.csv";
  var TEAM_PLAN_NAME = "gtm-systems-scorecard-combined-90-day-plan.md";

  var lastResult = null;
  // The answers of an earlier run to compare against, or null. They come from
  // a pasted link through the strict reader, live only in the open page, and
  // are gone on reload.
  var earlier = null;
  var lastComparison = null;
  // Whether the last share link that was opened took an earlier run away.
  var linkDropped = false;
  // Several people's answers set side by side, or null. They come from pasted
  // links through the strict reader, with the names typed beside them, live
  // only in the open page, and are gone on reload.
  var team = null;
  // The effort and the owner set on each gap, one of each for every question
  // by its position. An effort is one of three fixed ids or "". An owner is
  // typed text, cleaned and cut to a fixed length, and only ever placed as
  // plain text or as the value of its own field. They live only in the open
  // page, and travel in a link only when "Copy link to these answers" is pressed.
  // Three or more runs set in a row, oldest first, or null. They come from
  // pasted links through the strict reader, with the names typed beside
  // them, live only in the open page, and are gone on reload.
  var trend = null;
  var notes = { efforts: [], owners: [] };
  // What the last link that was built holds, as Share.encodeWithNotes returned it.
  var lastLink = null;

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

  // Sets the efforts and owners from a list of each, or takes them all away.
  // Every effort is checked against the three fixed ids, and every owner is
  // cleaned and cut, whatever was passed in.
  function setNotes(read) {
    notes = {
      efforts: QUESTIONS.map(function (question, index) {
        return Score.normalizeEffort(read && read.efforts ? read.efforts[index] : "");
      }),
      owners: QUESTIONS.map(function (question, index) {
        return Report.cleanOwner(read && read.owners ? read.owners[index] : "");
      }),
    };
  }

  // The efforts and owners of the questions that are gaps right now. One set
  // on a question that is no longer a gap is kept on the page but left out
  // of the plan, the CSV and the link.
  function gapNotes() {
    var out = { efforts: QUESTIONS.map(function () { return ""; }), owners: QUESTIONS.map(function () { return ""; }) };
    (lastResult ? lastResult.gaps : []).forEach(function (gap) {
      out.efforts[gap.index] = notes.efforts[gap.index];
      out.owners[gap.index] = notes.owners[gap.index];
    });
    return out;
  }

  function context() {
    return {
      company: byId("company").value,
      tools: TOOLS,
      levels: Score.LEVELS,
      answerText: Score.answerText,
      comparison: lastComparison,
      notes: gapNotes(),
      efforts: Score.EFFORTS,
    };
  }

  // The effort and owner set on one question, as one line for the printed report.
  function assignedText(index) {
    var parts = [];
    Score.EFFORTS.forEach(function (size) {
      if (size.id === notes.efforts[index]) parts.push(Report.EFFORT_LABEL + ": " + size.name + ".");
    });
    if (notes.owners[index] !== "") parts.push(Report.OWNER_LABEL + ": " + notes.owners[index] + ".");
    return parts.join(" ");
  }

  // The two fields under a gap: an effort to pick and an owner to type. What
  // is picked or typed is kept by the question's position, so it follows the
  // question when the ranks change. The ids come from the data file.
  function gapFields(gap, item) {
    var index = gap.index;
    var box = make("div", "gap-plan no-print");
    var assigned = make("p", "gap-assigned print-only");
    function refresh() {
      var text = assignedText(index);
      assigned.textContent = text;
      assigned.hidden = text === "";
    }

    var effortField = make("div", "gap-field");
    var effortLabel = make("label", "", Report.EFFORT_LABEL);
    var select = make("select");
    select.id = "effort-" + gap.question.id;
    effortLabel.setAttribute("for", select.id);
    [["", "Not set"]]
      .concat(
        Score.EFFORTS.map(function (size) {
          return [size.id, size.name];
        })
      )
      .forEach(function (pair) {
        var choice = make("option", "", pair[1]);
        choice.value = pair[0];
        select.appendChild(choice);
      });
    select.value = notes.efforts[index];
    select.addEventListener("change", function () {
      notes.efforts[index] = Score.normalizeEffort(select.value);
      refresh();
    });
    effortField.appendChild(effortLabel);
    effortField.appendChild(select);
    box.appendChild(effortField);

    var ownerField = make("div", "gap-field gap-owner");
    var ownerLabel = make("label", "", Report.OWNER_LABEL);
    var input = make("input");
    input.type = "text";
    input.id = "owner-" + gap.question.id;
    ownerLabel.setAttribute("for", input.id);
    input.maxLength = Report.MAX_OWNER;
    input.autocomplete = "off";
    input.spellcheck = false;
    input.value = notes.owners[index];
    input.addEventListener("input", function () {
      notes.owners[index] = Report.cleanOwner(input.value);
      refresh();
    });
    ownerField.appendChild(ownerLabel);
    ownerField.appendChild(input);
    box.appendChild(ownerField);

    refresh();
    item.appendChild(box);
    item.appendChild(assigned);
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
    gapFields(gap, item);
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

  // One question that changed between two runs, with both answers. `ends`
  // is the two fixed labels to put in front of them.
  function movedItem(entry, ends) {
    var item = make("li", "gap");
    var title = make("p", "gap-title");
    title.appendChild(make("strong", "", entry.question.text));
    title.appendChild(make("span", "gap-area", " " + entry.area.name));
    item.appendChild(title);
    [
      [ends ? ends[0] : "Last time", entry.before],
      [ends ? ends[1] : "Now", entry.now],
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

  // Shows text in a read-only box to copy by hand, for when the clipboard is
  // not available. `prefix` is "" for the results and "team-" for the
  // combined answers, which have a box and a status line of their own.
  function showCopyBox(text, label, prefix) {
    byId(prefix + "copy-box-label").textContent = label;
    var area = byId(prefix + "copy-text");
    area.value = text;
    byId(prefix + "copy-box").hidden = false;
    area.focus();
    area.select();
  }

  function copyText(text, doneMessage, boxLabel, prefix) {
    prefix = prefix === "team-" || prefix === "history-" ? prefix : "";
    function done() {
      setStatus(prefix + "copy-status", doneMessage);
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
      else showCopyBox(text, boxLabel, prefix);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();
  }

  // Every download is built in the browser and saved straight to the device.
  // The file name is always one of the four fixed names above.
  function saveFile(text, type, fileName, doneMessage, statusId) {
    statusId = statusId === "team-copy-status" ? statusId : "copy-status";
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
      setStatus(statusId, doneMessage);
    } catch (error) {
      setStatus(statusId, "The download did not work in this browser.");
    }
  }

  function cell(row, tag, text, scope) {
    var node = make(tag, "", text);
    if (scope) node.setAttribute("scope", scope);
    row.appendChild(node);
    return node;
  }

  // The one set of answers made from the combined set, by the rule picked:
  // { people, rule, result }, where `result` is that set scored like any
  // other. The rule is one of two fixed words, whatever the field holds.
  function teamCombined() {
    var rule = byId("team-rule-pick").value === "common" ? "common" : "lowest";
    return { people: team.people.length, rule: rule, result: Score.score(AREAS, QUESTIONS, Score.combineAnswers(team, rule)) };
  }

  // What the combined summary, CSV and plan are built from. The efforts,
  // owners and earlier run belong to the answers on the page, so they stay out.
  function teamContext() {
    var built = context();
    built.combined = teamCombined();
    built.notes = null;
    built.comparison = null;
    return built;
  }

  // The combined set as one set of answers: the rule in words, its score,
  // its area scores and its top three gaps. Redrawn when the rule is changed.
  function renderTeamCombined() {
    ["team-combined-rows", "team-combined-top"].forEach(function (id) {
      empty(byId(id));
    });
    byId("team-combined-rule").textContent = "";
    byId("team-combined-overall").textContent = "";
    byId("team-link-status").textContent = "";
    if (team === null) return;
    var combined = teamCombined();
    byId("team-combined-rule").textContent = Report.combineRule(combined.rule).text;
    byId("team-combined-overall").textContent = Report.combinedOverallText(combined);
    combined.result.areas.forEach(function (area) {
      var row = make("tr");
      cell(row, "th", area.name, "row");
      cell(row, "td", area.percent === null ? "No score yet" : area.percent + "%");
      cell(row, "td", area.level ? area.level.name : "");
      byId("team-combined-rows").appendChild(row);
    });
    byId("team-combined-top-title").hidden = combined.result.topThree.length === 0;
    combined.result.topThree.forEach(function (gap) {
      var item = make("li", "gap");
      var title = make("p", "gap-title");
      title.appendChild(make("strong", "", gap.question.text));
      title.appendChild(make("span", "gap-area", " " + gap.area.name));
      item.appendChild(title);
      var row = make("p");
      row.appendChild(make("span", "gap-label", "Combined answer: "));
      row.appendChild(document.createTextNode(Score.answerText(gap.question, gap.answer)));
      item.appendChild(row);
      byId("team-combined-top").appendChild(item);
    });
  }

  // The combined answers: each person's score, the range in each area, the
  // questions where people disagree with who said what, and the count of each
  // answer to every question. A name is typed text and is only ever placed
  // as plain text. Everything else is a number worked out here or one of the
  // fixed texts in the data file.
  function renderTeam() {
    var shown = team !== null;
    byId("team").className = shown ? "results team" : "results team no-print";
    byId("team-results").hidden = !shown;
    byId("team-clear").hidden = !shown;
    byId("team-copy-box").hidden = true;
    ["team-people-rows", "team-area-rows", "team-disagreements", "team-question-head", "team-question-rows"].forEach(function (id) {
      empty(byId(id));
    });
    byId("team-overall").textContent = shown ? Report.teamOverallText(team) : "";
    byId("team-range-note").textContent = shown ? Report.TEAM_RANGE_NOTE : "";
    byId("team-rule").textContent = shown && team.disagreements.length > 0 ? Report.TEAM_RULE : "";
    renderTeamCombined();
    if (!shown) return;

    team.people.forEach(function (person) {
      var row = make("tr");
      cell(row, "th", person.label, "row");
      cell(row, "td", person.overall.percent === null ? "No score yet" : person.overall.percent + "%, " + person.overall.level.name);
      cell(row, "td", person.overall.answered + " of " + QUESTIONS.length);
      byId("team-people-rows").appendChild(row);
    });

    team.areas.concat([{ name: "Overall", low: team.overall.low, high: team.overall.high, spread: team.overall.spread }]).forEach(function (area) {
      var row = make("tr");
      cell(row, "th", area.name, "row");
      cell(row, "td", area.low === null ? "No score yet" : area.low + "%");
      cell(row, "td", area.high === null ? "No score yet" : area.high + "%");
      cell(row, "td", area.spread === null ? "" : String(area.spread));
      byId("team-area-rows").appendChild(row);
    });

    byId("team-agree").hidden = team.disagreements.length > 0;
    byId("team-disagreements").hidden = team.disagreements.length === 0;
    team.disagreements.forEach(function (entry) {
      var item = make("li", "gap");
      var title = make("p", "gap-title");
      title.appendChild(make("strong", "", entry.question.text));
      title.appendChild(make("span", "gap-area", " " + entry.area.name));
      item.appendChild(title);
      Report.teamGroupTexts(entry, Score.answerText).forEach(function (group) {
        var row = make("p");
        row.appendChild(make("span", "gap-label", group.count + ": "));
        row.appendChild(document.createTextNode(group.answer));
        row.appendChild(make("span", "team-who", " (" + group.labels.join(", ") + ")"));
        item.appendChild(row);
      });
      byId("team-disagreements").appendChild(item);
    });

    var head = byId("team-question-head");
    ["Question"].concat(Report.TEAM_COUNT_HEADERS, ["People disagree"]).forEach(function (text) {
      cell(head, "th", text, "col");
    });
    team.questions.forEach(function (entry) {
      var row = make("tr", entry.disagree ? "disagree" : "");
      cell(row, "th", entry.index + 1 + ". " + entry.question.text, "row");
      entry.counts.concat([entry.blank]).forEach(function (count) {
        cell(row, "td", String(count));
      });
      cell(row, "td", entry.answered < Score.MIN_PEOPLE ? "" : entry.disagree ? "Yes" : "No");
      byId("team-question-rows").appendChild(row);
    });
  }

  // The runs in a row: the first line, a small line for each score, a table
  // of every run, and the gaps that closed and opened between the first run
  // and the last. A run's name is typed text and is only ever placed as
  // plain text. Everything else is a number worked out here or one of the
  // fixed texts in the data file.
  function renderTrend() {
    var shown = trend !== null;
    byId("history").className = shown ? "results history" : "results history no-print";
    byId("history-results").hidden = !shown;
    byId("history-clear").hidden = !shown;
    byId("history-copy-box").hidden = true;
    ["history-chart", "history-head", "history-rows", "history-lists"].forEach(function (id) {
      empty(byId(id));
    });
    byId("history-overall").textContent = shown ? Report.trendOverallText(trend) : "";
    byId("history-note").textContent = "";
    if (!shown) return;

    Chart.drawLines(byId("history-chart"), [trend.overall].concat(trend.areas));
    var rows = Report.trendRows(trend);
    rows[0].forEach(function (text) {
      cell(byId("history-head"), "th", text, "col");
    });
    rows.slice(1).forEach(function (cells) {
      var row = make("tr");
      cells.forEach(function (text, column) {
        cell(row, column === 0 ? "th" : "td", text, column === 0 ? "row" : "");
      });
      byId("history-rows").appendChild(row);
    });
    var note = Report.TREND_NOTE;
    if (trend.ends.notCompared > 0)
      note += " " + plural(trend.ends.notCompared, "question was", "questions were") + " not compared between the first run and the last. " + Report.NOT_COMPARED_NOTE;
    byId("history-note").textContent = note;

    var lists = byId("history-lists");
    Report.TREND_LISTS.forEach(function (list) {
      var entries = trend.ends[list[0]];
      lists.appendChild(make("h4", "", list[1] + ": " + entries.length));
      if (entries.length === 0) return;
      var group = make("ul", "gaps moved");
      entries.forEach(function (entry) {
        group.appendChild(movedItem(entry, Report.TREND_ENDS));
      });
      lists.appendChild(group);
    });
  }

  // What to say when the pasted runs are refused. The line number is the
  // only thing taken from the text, and it is a number counted here.
  function trendError(read) {
    var where = "Line " + read.line;
    if (read.error === "long") return "That is too much text, so it was not read. Nothing changed.";
    if (read.error === "few") return "Paste at least " + Score.MIN_RUNS + " links, oldest first, one on each line.";
    if (read.error === "many") return "That is more than " + Score.MAX_RUNS + " lines, so none were read. Nothing changed.";
    if (read.error === "empty") return where + " is a link with no answers in it, so none were read. Nothing changed.";
    if (read.error === "label") return where + " has a name that is over " + Share.MAX_LABEL + " characters or is not plain text, so none were read. Nothing changed.";
    return where + " does not end in a link from this scorecard, so none were read. Nothing changed.";
  }

  // Reads the pasted runs with the same strict reader the combined answers
  // go through. One bad line refuses them all. The links are never opened as
  // addresses and never written to the page. What is kept is each line's
  // answers, each one of seven fixed values, and the name typed beside it,
  // until the history is removed or the page is closed.
  function showPastedRuns() {
    var pasted = byId("history-links");
    var status = byId("history-status");
    if (pasted.value === "") {
      status.textContent = "Paste at least " + Score.MIN_RUNS + " links first, oldest first, one on each line.";
      return;
    }
    var read = Share.decodeLines(pasted.value, QUESTIONS.length, Score.MIN_RUNS, Score.MAX_RUNS);
    if (!read.runs) {
      status.textContent = trendError(read);
      return;
    }
    var set = Score.trend(
      AREAS,
      QUESTIONS,
      read.runs.map(function (run) {
        return { label: Report.cleanCompany(run.label), answers: Score.normalizeAnswers(QUESTIONS, run.answers) };
      })
    );
    if (set === null) {
      status.textContent = trendError({ error: "few", line: 0 });
      return;
    }
    trend = set;
    renderTrend();
    status.textContent = "Showing " + trend.runs.length + " runs, oldest first. The results are below.";
  }

  // What to say when the pasted lines are refused. The line number is the
  // only thing taken from the text, and it is a number counted here.
  function teamError(read) {
    var where = "Line " + read.line;
    if (read.error === "long") return "That is too much text, so it was not read. Nothing changed.";
    if (read.error === "few") return "Paste at least " + Score.MIN_PEOPLE + " links, one on each line.";
    if (read.error === "many") return "That is more than " + Score.MAX_PEOPLE + " lines, so none were read. Nothing changed.";
    if (read.error === "empty") return where + " is a link with no answers in it, so none were read. Nothing changed.";
    if (read.error === "label") return where + " has a name that is over " + Share.MAX_LABEL + " characters or is not plain text, so none were read. Nothing changed.";
    return where + " does not end in a link from this scorecard, so none were read. Nothing changed.";
  }

  // Reads the pasted lines with the strict reader. One bad line refuses them
  // all, so a set is never built from part of a paste. The links are never
  // opened as addresses and never written to the page. What is kept is each
  // line's answers, each one of seven fixed values, and the name typed
  // beside it, until the set is removed or the page is closed.
  function combinePasted() {
    var box = byId("team-links");
    var status = byId("team-status");
    if (box.value === "") {
      status.textContent = "Paste at least " + Score.MIN_PEOPLE + " links first, one on each line.";
      return;
    }
    var read = Share.decodeLines(box.value, QUESTIONS.length, Score.MIN_PEOPLE, Score.MAX_PEOPLE);
    if (!read.runs) {
      status.textContent = teamError(read);
      return;
    }
    var combined = Score.combine(
      AREAS,
      QUESTIONS,
      read.runs.map(function (run) {
        return { label: Report.cleanCompany(run.label), answers: Score.normalizeAnswers(QUESTIONS, run.answers) };
      })
    );
    if (combined === null) {
      status.textContent = teamError({ error: "few", line: 0 });
      return;
    }
    team = combined;
    renderTeam();
    status.textContent = "Combined " + team.people.length + " sets of answers. The results are below.";
  }

  // The answers travel in the part of the address after the "#", which a
  // browser never sends to a server. The link is only built when someone asks
  // for it. The address bar is never updated while answering, so the answers
  // stay out of browser history. The company name is not part of the link.
  // The efforts and owners set on the gaps go in too, when there are any.
  // The owners are left out when they do not fit the link's fixed length.
  function answersLink() {
    lastLink = Share.encodeWithNotes(readAnswers(), gapNotes());
    return location.href.split("#")[0] + "#" + lastLink.text;
  }

  // Ticks the answers from a shared link, then removes them from the address.
  // A fragment that is not a well formed set of answers is left alone and
  // ignored. The link's answers replace whatever was on the page, so an
  // earlier run being compared and the example's name go with them.
  // Takes whatever a link held out of the address once it has been read.
  function cleanAddress() {
    try {
      history.replaceState(null, "", location.href.split("#")[0]);
    } catch (error) {
      // Some browsers refuse this for local files. The tool still works.
    }
  }

  // Loads a combined set from a link made by "Copy link to this combined
  // set". The fragment goes through a strict reader of its own. What it
  // hands back is written into the box as the same lines a person would
  // paste, and then read again by the reader every paste goes through, so a
  // set from a link is checked twice and built the same way. The answers on
  // the page are left alone. Returns "team", or false when it is not one.
  function readTeamLink(fragment) {
    var read = Share.decodeTeam(fragment, QUESTIONS.length, Score.MIN_PEOPLE, Score.MAX_PEOPLE);
    if (read === null) return false;
    // The reader of pasted lines drops one ":", "," or "=" after a name. A name
    // that itself ends in one gets a ":" after it to be dropped, and so comes
    // back whole.
    byId("team-links").value = read.runs
      .map(function (run) {
        return (run.label === "" ? "" : run.label + (/[:,=]$/.test(run.label) ? ": " : " ")) + Share.encode(run.answers);
      })
      .join("\n");
    byId("team-rule-pick").value = read.rule === "common" ? "common" : "lowest";
    combinePasted();
    cleanAddress();
    byId("team").scrollIntoView();
    return "team";
  }

  // Returns "answers" for a link with a set of answers, "team" for a link
  // with a combined set, and false for anything else, which is left alone.
  function readHash() {
    var fragment = location.hash;
    var answers = Share.decode(fragment, QUESTIONS.length);
    if (answers === null) return readTeamLink(fragment);
    linkDropped = dropEarlier();
    dropExampleName();
    applyAnswers(answers);
    // The efforts and owners come through the same strict reader. A link
    // with none takes away any that were set on the page.
    setNotes(Share.decodeNotes(fragment, QUESTIONS.length));
    cleanAddress();
    return "answers";
  }

  // What to say at the top of the page once a link has been read.
  function linkMessage(kind) {
    if (kind === "team") return "Combined answers loaded from the link. They are in \"Combine several people's answers\" below.";
    return "Answers loaded from the link." + (linkDropped ? " The comparison was removed." : "");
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

  setNotes(null);
  buildQuestions();
  renderLevels();
  byId("progress").max = QUESTIONS.length;
  var opened = readHash();
  render();
  renderTeam();
  renderTrend();
  linkDropped = false;
  if (opened) setStatus("start-status", linkMessage(opened));

  window.addEventListener("hashchange", function () {
    linkDropped = false;
    var kind = readHash();
    if (kind) {
      render();
      setStatus("start-status", linkMessage(kind));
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
    setNotes(null);
    applyAnswers(Data.EXAMPLE.answers);
    byId("company").value = Data.EXAMPLE.company;
    byId("print-company").textContent = Data.EXAMPLE.company;
    render();
    setStatus("start-status", "Example loaded. It is a made-up company." + (dropped ? " The comparison was removed." : ""));
    byId("results").scrollIntoView();
  });

  byId("clear").addEventListener("click", function () {
    var dropped = dropEarlier();
    setNotes(null);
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
    var link = answersLink();
    var message = "Link copied. Anyone with it can see these answers.";
    if (lastLink.left)
      message =
        "Link copied without the owners. They did not fit in the link, so they were left out." + (lastLink.efforts ? " The efforts are in it." : "") +
        " Anyone with it can see these answers.";
    else if (lastLink.efforts || lastLink.owners) message = "Link copied with the efforts and owners you set. Anyone with it can see them and these answers.";
    copyText(link, message, "Copy this link by hand");
    // Said in a line that stays, since a link that leaves something out should not do so quietly.
    byId("link-note").textContent = lastLink.left ? "The last link you copied does not hold the owners. They did not fit in it." : "";
  });

  byId("save-csv").addEventListener("click", function () {
    var rows = Report.buildCsvRows(lastResult, context());
    saveFile("\ufeff" + Csv.serialize(rows), "text/csv;charset=utf-8", CSV_NAME, "Saved " + CSV_NAME + ".");
  });

  byId("save-plan").addEventListener("click", function () {
    var text = Report.buildPlan(lastResult, Score.plan(lastResult.gaps, byId("plan-order").value, gapNotes().efforts), context());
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

  byId("team-combine").addEventListener("click", combinePasted);

  // Puts the answers ticked on this page on a new line, as the same text a
  // share link carries. What is already in the box is kept as it is and not read.
  byId("team-add").addEventListener("click", function () {
    var answers = readAnswers();
    var any = answers.some(function (answer) {
      return answer !== null;
    });
    if (!any) {
      byId("team-status").textContent = "Answer a question on this page first.";
      return;
    }
    var box = byId("team-links");
    box.value = box.value + (box.value === "" || /\n$/.test(box.value) ? "" : "\n") + Share.encode(answers) + "\n";
    byId("team-status").textContent = "Added on a new line. Type a name in front of it if you like, then press Combine.";
  });

  byId("team-example").addEventListener("click", function () {
    byId("team-links").value = Data.EXAMPLE.people
      .map(function (person) {
        return person[0] + " " + person[1];
      })
      .join("\n");
    combinePasted();
    byId("team-status").textContent = "Three made-up people loaded and combined. The results are below.";
  });

  byId("team-clear").addEventListener("click", function () {
    team = null;
    renderTeam();
    byId("team-links").value = "";
    byId("team-status").textContent = "Combined answers removed.";
    byId("team-combine").focus();
  });

  byId("team-copy").addEventListener("click", function () {
    if (team === null) return;
    copyText(Report.buildTeamSummary(team, teamContext()), "Combined summary copied.", "Copy this summary by hand", "team-");
  });

  byId("team-csv").addEventListener("click", function () {
    if (team === null) return;
    var teamRows = Report.buildTeamCsvRows(team, teamContext());
    saveFile("\ufeff" + Csv.serialize(teamRows), "text/csv;charset=utf-8", TEAM_NAME, "Saved " + TEAM_NAME + ".", "team-copy-status");
  });

  byId("team-rule-pick").addEventListener("change", renderTeamCombined);

  // The 90 day plan of the one combined set of answers, by rank alone.
  byId("team-plan").addEventListener("click", function () {
    if (team === null) return;
    var built = teamContext();
    var planText = Report.buildPlan(built.combined.result, Score.plan(built.combined.result.gaps), built);
    saveFile(planText, "text/markdown;charset=utf-8", TEAM_PLAN_NAME, "Saved " + TEAM_PLAN_NAME + ".", "team-copy-status");
  });

  // A link that opens the page with this combined set and the rule picked.
  // It is only built when this button is pressed. The names are left out
  // when they do not fit the link's fixed length.
  byId("team-link").addEventListener("click", function () {
    if (team === null) return;
    var packed = Share.encodeTeam(
      teamCombined().rule,
      team.people.map(function (person) {
        return { label: person.label, answers: person.answers };
      })
    );
    copyText(location.href.split("#")[0] + "#" + packed.text, "Link to the combined set copied.", "Copy this link by hand", "team-");
    // Said in a line that stays, since a link that leaves something out should not do so quietly.
    byId("team-link-status").textContent = packed.left
      ? "The link was copied without the names. They did not fit in it, so the people will be numbered instead. Anyone with the link can see every person's answers."
      : "Anyone with the link can see every person's answers" + (packed.names ? " and the names beside them." : ".");
  });

  byId("history-show").addEventListener("click", showPastedRuns);

  // Puts the answers ticked on this page on a new line at the end, as the
  // same text a share link carries. What is already there is kept and not read.
  byId("history-add").addEventListener("click", function () {
    var answers = readAnswers();
    var any = answers.some(function (answer) {
      return answer !== null;
    });
    if (!any) {
      byId("history-status").textContent = "Answer a question on this page first.";
      return;
    }
    var pasted = byId("history-links");
    pasted.value = pasted.value + (pasted.value === "" || /\n$/.test(pasted.value) ? "" : "\n") + Share.encode(answers) + "\n";
    byId("history-status").textContent = "Added as the last line. Type a name in front of it if you like, then press Show history.";
  });

  byId("history-example").addEventListener("click", function () {
    byId("history-links").value = Data.EXAMPLE.runs
      .map(function (run) {
        return run[0] + " " + run[1];
      })
      .join("\n");
    showPastedRuns();
    byId("history-status").textContent = "Four made-up runs loaded. The results are below.";
  });

  byId("history-clear").addEventListener("click", function () {
    trend = null;
    renderTrend();
    byId("history-links").value = "";
    byId("history-status").textContent = "History removed.";
    byId("history-show").focus();
  });

  byId("history-copy").addEventListener("click", function () {
    if (trend === null) return;
    copyText(Report.buildTrendSummary(trend, context()), "History copied.", "Copy this summary by hand", "history-");
  });

  byId("print").addEventListener("click", function () {
    window.print();
  });
})();
