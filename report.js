// Builds the text the page hands out: the Markdown summary, the 90 day plan
// and the rows of the CSV download. Pure data in, pure text out: no DOM and
// no network. Every value is escaped before it goes into Markdown, so a
// company name cannot add Markdown or HTML, break a table, or become a link.
(function (root) {
  "use strict";

  var TITLE = "GTM Systems Scorecard";
  // The longest a company name may be.
  var MAX_COMPANY = 80;
  var DISCLAIMER =
    "This is a self-assessment built from the answers given. It is not a benchmark against other companies.";
  var RANK_RULE =
    "Ranked by lowest score first (Not sure counts as 0), then by the impact weight of the question, then by the lower area score, then by the order of the questions.";
  var WHY_LABEL = "Why it ranks here";
  var NOT_SURE_NOTE = "Not knowing is itself a finding. Finding out is the first step for each of these.";

  // Cuts text to a limit without splitting a character in two.
  function cut(text, limit) {
    if (text.length <= limit) return text;
    var kept = text.slice(0, limit);
    var last = kept.charCodeAt(kept.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) kept = kept.slice(0, -1);
    return kept + "...";
  }

  // The company name as typed, with line breaks and control characters
  // turned into spaces, trimmed and cut to a fixed length without splitting
  // a character in two.
  function cleanCompany(value) {
    var text = typeof value === "string" ? value : "";
    text = text.replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
    if (text.length <= MAX_COMPANY) return text;
    var kept = text.slice(0, MAX_COMPANY);
    // The cut may fall inside a character made of two halves. Half of one is dropped.
    var last = kept.charCodeAt(kept.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) kept = kept.slice(0, -1);
    return kept.trim();
  }

  // Makes one value safe to place in Markdown. Backslash goes first so the
  // escapes added after it are not escaped again. "@" is escaped so a bare
  // email address is not turned into a mail link.
  function escapeMarkdown(value, limit) {
    var text = String(value === undefined || value === null ? "" : value);
    text = text.replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, " ").trim();
    text = cut(text, limit > 0 ? limit : 600);
    return text
      .replace(/\\/g, "\\\\")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/[|`*_\[\]~#@]/g, "\\$&")
      .replace(/\b(https?|ftp|mailto):/gi, "$1\\:")
      .replace(/\bwww\./gi, function (match) {
        return match.slice(0, 3) + "\\.";
      });
  }

  var esc = escapeMarkdown;

  function scoreText(tally) {
    return tally.percent === null ? "No score yet" : tally.percent + "%, " + tally.level.name;
  }

  function heading(prefix, company) {
    var name = cleanCompany(company);
    return "## " + prefix + (name ? ": " + esc(name, MAX_COMPANY) : "");
  }

  function toolFor(question, tools) {
    return question.tool && tools && Object.prototype.hasOwnProperty.call(tools, question.tool) ? tools[question.tool] : null;
  }

  // Why a gap sits where it does: the three things the ranking rule looks at,
  // in the order it looks at them. Every part is a number the scoring worked
  // out or a fixed word. Nothing here is a measure of effect or effort.
  function rankReason(gap) {
    var answer = gap.notSure
      ? "Answered Not sure, which counts as 0 of 3 points."
      : gap.points === 0
        ? "Answered at the lowest level, 0 of 3 points."
        : "Answered at the second lowest level, 1 of 3 points.";
    var text = answer + " Impact weight " + gap.question.weight + " of 3.";
    var percent = gap.area ? gap.area.percent : null;
    if (typeof percent === "number" && isFinite(percent)) text += " Its area scores " + percent + "%.";
    return text;
  }

  // One gap written out in full, as a numbered item with its details under it.
  function gapLines(gap, tools, answerText) {
    var lines = [
      gap.rank + ". **" + esc(gap.question.text) + "** (" + esc(gap.area.name) + ")",
      "   - Now: " + esc(answerText(gap.question, gap.answer)),
      "   - What good looks like: " + esc(gap.question.good),
      "   - First step: " + esc(gap.question.step),
      "   - " + WHY_LABEL + ": " + esc(rankReason(gap)),
    ];
    var tool = toolFor(gap.question, tools);
    // The tool's name and address come from the data file, never from input.
    if (tool) lines.push("   - Free tool: [" + esc(tool.name) + "](" + tool.url + ")");
    return lines;
  }

  function levelLines(levels) {
    return levels.map(function (level) {
      return "- **" + esc(level.name) + ":** " + level.min + "% to " + level.max + "%. " + esc(level.meaning);
    });
  }

  var SINCE_TITLE = "Since last time";
  var SINCE_INTRO = "Compared with an earlier set of answers, pasted in as a link.";
  var SINCE_UNITS = "Changes are in percentage points.";
  var NOT_COMPARED_NOTE = "A question that was blank or marked Does not apply either time is left out.";
  // The four lists of questions in a comparison, with the heading for each.
  var SINCE_LISTS = [
    ["up", "Moved up"],
    ["down", "Moved down"],
    ["closed", "Gaps closed"],
    ["opened", "New gaps"],
  ];

  // A change in a score, in words. A change that is not a number means a
  // side had no score, and `before` and `now`, the two percents, say which.
  function changeText(change, before, now) {
    if (typeof change !== "number" || !isFinite(change)) {
      var hadBefore = typeof before === "number" && isFinite(before);
      var hasNow = typeof now === "number" && isFinite(now);
      if (hasNow && !hadBefore) return "No score last time";
      if (hadBefore && !hasNow) return "No score now";
      return "No score both times";
    }
    if (change === 0) return "No change";
    return (change > 0 ? "Up " : "Down ") + Math.abs(change);
  }

  function percentText(percent) {
    return percent === null ? "No score yet" : percent + "%";
  }

  // The overall score then and now, as one line.
  function overallChangeText(comparison) {
    var overall = comparison.overall;
    var text = scoreText(overall.before) + " last time. " + scoreText(overall.now) + " now.";
    if (overall.change === null) return text;
    return text + " " + changeText(overall.change) + (overall.change === 0 ? "." : " percentage points.");
  }

  // The "Since last time" section of the summary. `comparison` is what
  // compare() in score.js returned. Every answer is one of the fixed texts in
  // the data file, and still goes through the same escape as everything else.
  function sinceLines(comparison, answerText) {
    var lines = ["", "### " + SINCE_TITLE, "", SINCE_INTRO, ""];
    lines.push("- **Overall score:** " + overallChangeText(comparison));
    lines.push("- **Questions that moved up:** " + comparison.up.length);
    lines.push("- **Questions that moved down:** " + comparison.down.length);
    lines.push("- **Gaps closed:** " + comparison.closed.length);
    lines.push("- **New gaps:** " + comparison.opened.length);
    if (comparison.notCompared > 0) lines.push("- **Not compared:** " + comparison.notCompared + ". " + NOT_COMPARED_NOTE);
    lines.push("", "| Area | Last time | Now | Change |", "| --- | --- | --- | --- |");
    comparison.areas.forEach(function (area) {
      lines.push(
        "| " + esc(area.name) + " | " + percentText(area.before.percent) + " | " + percentText(area.now.percent) + " | " +
          changeText(area.change, area.before.percent, area.now.percent) + " |"
      );
    });
    lines.push("", SINCE_UNITS);
    SINCE_LISTS.forEach(function (list) {
      var entries = comparison[list[0]];
      if (entries.length === 0) return;
      lines.push("", "**" + list[1] + "**", "");
      entries.forEach(function (entry) {
        lines.push(
          "- **" + esc(entry.question.text) + "** (" + esc(entry.area.name) + ")",
          "   - Last time: " + esc(answerText(entry.question, entry.before)),
          "   - Now: " + esc(answerText(entry.question, entry.now))
        );
      });
    });
    return lines;
  }

  // The Markdown summary. `result` is what score() returned, `context` holds
  // { company, tools, levels, answerText } and, when an earlier run is being
  // compared, { comparison }.
  function buildSummary(result, context) {
    var overall = result.overall;
    var lines = [heading(TITLE, context.company), "", DISCLAIMER, ""];
    lines.push("- **Overall score:** " + scoreText(overall));
    lines.push("- **Questions answered:** " + overall.answered + " of " + overall.total);
    if (overall.notSure > 0) lines.push("- **Answered Not sure:** " + overall.notSure + ". " + NOT_SURE_NOTE);
    if (overall.notApplicable > 0)
      lines.push("- **Answered Does not apply:** " + overall.notApplicable + ". Left out of the score.");

    lines.push("", "### Scores by area", "", "| Area | Score | Level | Answered |", "| --- | --- | --- | --- |");
    result.areas.forEach(function (area) {
      lines.push(
        "| " + esc(area.name) + " | " + (area.percent === null ? "No score yet" : area.percent + "%") + " | " +
          (area.level ? esc(area.level.name) : "") + " | " + area.answered + " of " + area.total + " |"
      );
    });

    if (context.comparison) lines = lines.concat(sinceLines(context.comparison, context.answerText));

    lines.push("", "### Top three to fix first", "");
    if (result.gaps.length === 0) lines.push("No gaps yet. A gap is a question answered at one of the two lowest levels, or Not sure.");
    result.topThree.forEach(function (gap) {
      lines = lines.concat(gapLines(gap, context.tools, context.answerText));
    });

    var rest = result.gaps.slice(3);
    if (rest.length > 0) {
      lines.push("", "### The rest of your gaps, in order", "");
      rest.forEach(function (gap) {
        lines.push(
          gap.rank + ". **" + esc(gap.question.text) + "** (" + esc(gap.area.name) + "). First step: " + esc(gap.question.step)
        );
      });
    }
    if (result.gaps.length > 0) lines.push("", RANK_RULE);

    lines.push("", "### What is already strong", "");
    if (result.strong.length === 0) lines.push("No question is at the top level yet.");
    result.strong.forEach(function (item) {
      lines.push("- **" + esc(item.question.text) + "** " + esc(item.question.levels[3]));
    });

    lines.push("", "### The levels", "");
    lines = lines.concat(levelLines(context.levels));
    return lines.join("\n") + "\n";
  }

  // The 90 day plan. `planned` is what plan() returned.
  function buildPlan(result, planned, context) {
    var lines = [heading("90 day plan from the " + TITLE, context.company), ""];
    lines.push(
      "Built from " + result.overall.answered + " of " + result.overall.total + " questions answered. Overall score: " +
        scoreText(result.overall) + ".",
      "",
      DISCLAIMER,
      ""
    );
    if (result.gaps.length === 0) {
      lines.push("No gaps yet. A gap is a question answered at one of the two lowest levels, or Not sure.");
      return lines.join("\n") + "\n";
    }
    lines.push("Each block takes the next three gaps. " + RANK_RULE);
    planned.phases.forEach(function (phase) {
      if (phase.gaps.length === 0) return;
      lines.push("", "### " + phase.name, "");
      phase.gaps.forEach(function (gap) {
        lines = lines.concat(gapLines(gap, context.tools, context.answerText));
      });
    });
    if (planned.later.length > 0) {
      lines.push("", "### After day 90", "");
      planned.later.forEach(function (gap) {
        lines.push(gap.rank + ". " + esc(gap.question.text) + " (" + esc(gap.area.name) + ")");
      });
    }
    return lines.join("\n") + "\n";
  }

  var CSV_HEADERS = [
    "Company",
    "Area",
    "Area score %",
    "Area level",
    "Question",
    "Answer",
    "Points",
    "Out of",
    "Impact weight",
    "Gap rank",
    "What good looks like",
    "First step",
    "Free tool",
    "Why it ranks here",
  ];

  // The columns added to the right when an earlier run is being compared.
  var CSV_SINCE_HEADERS = [
    "Area score % last time",
    "Answer last time",
    "Points last time",
    "Change since last time",
    "Gap since last time",
  ];
  var DIRECTION_WORDS = { up: "Up", down: "Down", same: "Same", none: "Not compared" };
  var GAP_WORDS = { closed: "Closed", opened: "New" };

  function ownWord(words, key) {
    return Object.prototype.hasOwnProperty.call(words, key) ? words[key] : "";
  }

  // One row for each question, under one header row. Numbers stay numbers.
  // csv.js makes every text cell safe before it is written. A gap's row ends
  // with the reason for its rank. With an earlier
  // run to compare, five more columns go on the right of every row.
  function buildCsvRows(result, context) {
    var comparison = context.comparison || null;
    var company = cleanCompany(context.company);
    var rankOf = {};
    var reasonOf = {};
    result.gaps.forEach(function (gap) {
      rankOf[gap.index] = gap.rank;
      reasonOf[gap.index] = rankReason(gap);
    });
    var rows = [comparison ? CSV_HEADERS.concat(CSV_SINCE_HEADERS) : CSV_HEADERS];
    result.items.forEach(function (item, position) {
      var counted = item.answer !== null && item.answer !== "x";
      var tool = toolFor(item.question, context.tools);
      var row = [
        company,
        item.area.name,
        item.area.percent === null ? "" : item.area.percent,
        item.area.level ? item.area.level.name : "",
        item.question.text,
        context.answerText(item.question, item.answer),
        counted ? item.points : "",
        counted ? 3 : "",
        item.question.weight,
        rankOf[item.index] === undefined ? "" : rankOf[item.index],
        item.question.good,
        item.question.step,
        tool ? tool.url : "",
        reasonOf[item.index] === undefined ? "" : reasonOf[item.index],
      ];
      if (comparison) {
        var entry = comparison.items[position];
        var before = comparison.areas.filter(function (area) {
          return area.id === item.area.id;
        })[0].before;
        row.push(
          before.percent === null ? "" : before.percent,
          context.answerText(item.question, entry.before),
          entry.beforePoints === null ? "" : entry.beforePoints,
          ownWord(DIRECTION_WORDS, entry.direction),
          ownWord(GAP_WORDS, entry.gap)
        );
      }
      rows.push(row);
    });
    return rows;
  }

  var api = {
    TITLE: TITLE,
    MAX_COMPANY: MAX_COMPANY,
    DISCLAIMER: DISCLAIMER,
    RANK_RULE: RANK_RULE,
    NOT_SURE_NOTE: NOT_SURE_NOTE,
    WHY_LABEL: WHY_LABEL,
    rankReason: rankReason,
    CSV_HEADERS: CSV_HEADERS,
    CSV_SINCE_HEADERS: CSV_SINCE_HEADERS,
    SINCE_TITLE: SINCE_TITLE,
    SINCE_UNITS: SINCE_UNITS,
    SINCE_LISTS: SINCE_LISTS,
    NOT_COMPARED_NOTE: NOT_COMPARED_NOTE,
    changeText: changeText,
    overallChangeText: overallChangeText,
    cleanCompany: cleanCompany,
    escapeMarkdown: escapeMarkdown,
    buildSummary: buildSummary,
    buildPlan: buildPlan,
    buildCsvRows: buildCsvRows,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GtmScorecardReport = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
