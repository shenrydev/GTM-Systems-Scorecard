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
    "Ranked by lowest score first (Not sure counts as 0), then by the impact weight of the question, then by the order of the questions.";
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
  // turned into spaces, trimmed and cut to a fixed length.
  function cleanCompany(value) {
    var text = typeof value === "string" ? value : "";
    text = text.replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
    return text.length > MAX_COMPANY ? text.slice(0, MAX_COMPANY).trim() : text;
  }

  // Makes one value safe to place in Markdown. Backslash goes first so the
  // escapes added after it are not escaped again.
  function escapeMarkdown(value, limit) {
    var text = String(value === undefined || value === null ? "" : value);
    text = text.replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, " ").trim();
    text = cut(text, limit > 0 ? limit : 600);
    return text
      .replace(/\\/g, "\\\\")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/[|`*_\[\]~#]/g, "\\$&")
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

  // One gap written out in full, as a numbered item with its details under it.
  function gapLines(gap, tools, answerText) {
    var lines = [
      gap.rank + ". **" + esc(gap.question.text) + "** (" + esc(gap.area.name) + ")",
      "   - Now: " + esc(answerText(gap.question, gap.answer)),
      "   - What good looks like: " + esc(gap.question.good),
      "   - First step: " + esc(gap.question.step),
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

  // The Markdown summary. `result` is what score() returned, `context` holds
  // { company, tools, levels, answerText }.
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
  ];

  // One row for each question, under one header row. Numbers stay numbers.
  // csv.js makes every text cell safe before it is written.
  function buildCsvRows(result, context) {
    var company = cleanCompany(context.company);
    var rankOf = {};
    result.gaps.forEach(function (gap) {
      rankOf[gap.index] = gap.rank;
    });
    var rows = [CSV_HEADERS];
    result.items.forEach(function (item) {
      var counted = item.answer !== null && item.answer !== "x";
      var tool = toolFor(item.question, context.tools);
      rows.push([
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
      ]);
    });
    return rows;
  }

  var api = {
    TITLE: TITLE,
    MAX_COMPANY: MAX_COMPANY,
    DISCLAIMER: DISCLAIMER,
    RANK_RULE: RANK_RULE,
    NOT_SURE_NOTE: NOT_SURE_NOTE,
    CSV_HEADERS: CSV_HEADERS,
    cleanCompany: cleanCompany,
    escapeMarkdown: escapeMarkdown,
    buildSummary: buildSummary,
    buildPlan: buildPlan,
    buildCsvRows: buildCsvRows,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GtmScorecardReport = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
