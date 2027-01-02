// Builds the text the page hands out: the Markdown summary, the 90 day plan,
// the rows of the CSV download, and the same for a combined set of several
// people's answers. Pure data in, pure text out: no DOM and
// no network. Every value is escaped before it goes into Markdown, so a
// company name cannot add Markdown or HTML, break a table, or become a link.
(function (root) {
  "use strict";

  var TITLE = "GTM Systems Scorecard";
  // The longest a company name may be.
  var MAX_COMPANY = 80;
  // The longest an owner's name may be.
  var MAX_OWNER = 40;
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

  // Characters that take no room or change the direction text is shown in:
  // a soft hyphen, zero width spaces and joiners, fillers that show as a
  // blank, variation selectors, tag characters, direction marks, embeddings,
  // overrides and isolates. They are removed from every typed value, so a
  // name cannot read as another name or as no name. The same list as in
  // share.js.
  var HIDDEN = /[\u00ad\u034f\u061c\u115f\u1160\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0\u{e0000}-\u{e007f}]+/gu;

  // The company name as typed, with hidden characters removed, line breaks
  // and control characters turned into spaces, trimmed and cut to a fixed
  // length without splitting a character in two.
  function cleanCompany(value) {
    return cleanText(value, MAX_COMPANY);
  }

  // The same cleaning for any typed value, cut to `limit` characters.
  function cleanText(value, limit) {
    var text = typeof value === "string" ? value : "";
    text = text.replace(HIDDEN, "").replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
    if (text.length <= limit) return text;
    var kept = text.slice(0, limit);
    // The cut may fall inside a character made of two halves. Half of one is dropped.
    var last = kept.charCodeAt(kept.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) kept = kept.slice(0, -1);
    return kept.trim();
  }

  // Makes one value safe to place in Markdown. Backslash goes first so the
  // escapes added after it are not escaped again. An empty comment after "@" breaks a
  // bare email address so it is not turned into a mail link or a mention. A
  // backslash does not: the renderer joins the text back first.
  function escapeMarkdown(value, limit) {
    var text = String(value === undefined || value === null ? "" : value);
    text = text.replace(HIDDEN, "").replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, " ").trim();
    text = cut(text, limit > 0 ? limit : 600);
    return text
      .replace(/\\/g, "\\\\")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/[|`*_\[\]~#]/g, "\\$&")
      .replace(/@(?=[\p{L}\p{N}])/gu, "@<!-- -->")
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

  var EFFORT_LABEL = "Effort";
  var OWNER_LABEL = "Owner";
  var PLAN_ORDER_NOTE =
    "Inside each block, gaps marked as a small effort come first, and the rest keep their rank order. The rank is written on each gap.";

  // The effort and the owner set on one gap, as text. `context.notes` holds
  // { efforts, owners }, one of each for every question, and
  // `context.efforts` is the list of sizes from score.js. An effort that is
  // not one of those ids counts as not set. The owner is typed text, so it
  // is escaped wherever it is written into Markdown.
  function noteFor(gap, context) {
    var notes = context && context.notes ? context.notes : null;
    var out = { effort: "", owner: "" };
    if (!notes) return out;
    var id = Array.isArray(notes.efforts) ? notes.efforts[gap.index] : "";
    (context.efforts || []).forEach(function (size) {
      if (size.id === id) out.effort = size.name;
    });
    var owner = Array.isArray(notes.owners) ? notes.owners[gap.index] : "";
    out.owner = cleanText(owner, MAX_OWNER);
    return out;
  }

  // One gap written out in full, as a numbered item with its details under
  // it. With `note`, the effort and owner set on it are added. With
  // `bullet`, it is a plain list item that states its rank in words, for a
  // list that is not in rank order.
  function gapLines(gap, tools, answerText, note, bullet) {
    var lines = [
      (bullet ? "- Rank " + gap.rank + ": **" : gap.rank + ". **") + esc(gap.question.text) + "** (" + esc(gap.area.name) + ")",
      "   - Now: " + esc(answerText(gap.question, gap.answer)),
      "   - What good looks like: " + esc(gap.question.good),
      "   - First step: " + esc(gap.question.step),
      "   - " + WHY_LABEL + ": " + esc(rankReason(gap)),
    ];
    var tool = toolFor(gap.question, tools);
    // The tool's name and address come from the data file, never from input.
    if (tool) lines.push("   - Free tool: [" + esc(tool.name) + "](" + tool.url + ")");
    if (note && note.effort) lines.push("   - " + EFFORT_LABEL + ": " + esc(note.effort));
    if (note && note.owner) lines.push("   - " + OWNER_LABEL + ": " + esc(note.owner, MAX_OWNER));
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

  // The two rules for turning several people's answers into one, in words.
  var COMBINE_RULES = {
    lowest: {
      name: "Lowest answer given",
      text:
        "Each question takes the lowest answer anyone gave. Not sure counts as 0 points, and a level statement is used ahead of Not sure when both score 0. " +
        "Does not apply is used only when everyone who answered gave it. A question nobody answered stays blank.",
    },
    common: {
      name: "Most common answer",
      text:
        "Each question takes the answer most people gave. A tie goes to the lower answer, with a level statement ahead of Not sure when both score 0, " +
        "and Does not apply loses any tie. A question nobody answered stays blank.",
    },
  };

  function combineRule(rule) {
    return rule === "common" ? COMBINE_RULES.common : COMBINE_RULES.lowest;
  }

  // The line that says a result is one set of answers made from several people's.
  function combinedText(combined) {
    var rule = combineRule(combined.rule);
    return "These are the combined answers of " + people(combined.people) + ". Rule: " + rule.name.toLowerCase() + ". " + rule.text;
  }

  // The 90 day plan. `planned` is what plan() returned. `context` may also
  // hold { notes, efforts } for the effort and owner set on each gap, and
  // { combined: { people, rule } } when the answers are a combined set.
  function buildPlan(result, planned, context) {
    var lines = [heading("90 day plan from the " + TITLE, context.company), ""];
    if (context.combined) lines.push(combinedText(context.combined), "");
    var smallFirst = planned.order === "effort";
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
    lines.push("Each block takes the next three gaps. " + RANK_RULE + (smallFirst ? " " + PLAN_ORDER_NOTE : ""));
    planned.phases.forEach(function (phase) {
      if (phase.gaps.length === 0) return;
      lines.push("", "### " + phase.name, "");
      phase.gaps.forEach(function (gap) {
        lines = lines.concat(gapLines(gap, context.tools, context.answerText, noteFor(gap, context), smallFirst));
      });
    });
    if (planned.later.length > 0) {
      lines.push("", "### After day 90", "");
      planned.later.forEach(function (gap) {
        var note = noteFor(gap, context);
        lines.push(
          gap.rank + ". " + esc(gap.question.text) + " (" + esc(gap.area.name) + ")" +
            (note.effort ? " " + EFFORT_LABEL + ": " + esc(note.effort) + "." : "") +
            (note.owner ? " " + OWNER_LABEL + ": " + esc(note.owner, MAX_OWNER) + "." : "")
        );
      });
    }
    return lines.join("\n") + "\n";
  }

  var TREND_TITLE = "History of runs";
  var TREND_INTRO =
    "Several runs of the same questions, set in a row, oldest first. Each run is a set of answers loaded from a link saved at the time.";
  var TREND_NOTE =
    "The runs are taken in the order they were pasted. The page does not know their dates. Changes are from the first run to the last, in percentage points.";
  var TREND_CHANGE_LABEL = "Change, first to last";
  // The two lists of gaps between the first run and the last, with the heading for each.
  var TREND_LISTS = [
    ["closed", "Gaps closed between the first run and the last"],
    ["opened", "Gaps opened between the first run and the last"],
  ];
  // What goes in front of each of the two answers in those lists.
  var TREND_ENDS = ["First run", "Last run"];

  // The first line about a set of runs, the same on the page and in the summary.
  // `trend` is what trend() in score.js returned.
  function trendOverallText(trend) {
    var first = trend.runs[0].overall;
    var last = trend.runs[trend.runs.length - 1].overall;
    var text = trend.runs.length + " runs. Overall score: " + scoreText(first) + " in the first run. " + scoreText(last) + " in the last.";
    var change = trend.overall.change;
    if (change === null) return text;
    return text + " " + changeText(change) + (change === 0 ? "." : " percentage points.");
  }

  // The cells of the table of runs: a header row, one row for each run and a
  // last row with the change from the first run to the last. The run names
  // are typed text, so the caller places them as text or escapes them.
  function trendRows(trend) {
    var series = [trend.overall].concat(trend.areas);
    var rows = [
      ["Run"].concat(
        series.map(function (entry) {
          return entry.short;
        })
      ),
    ];
    trend.runs.forEach(function (run, position) {
      rows.push(
        [run.label].concat(
          series.map(function (entry) {
            return percentText(entry.percents[position]);
          })
        )
      );
    });
    rows.push(
      [TREND_CHANGE_LABEL].concat(
        series.map(function (entry) {
          return changeText(entry.change, entry.percents[0], entry.percents[entry.percents.length - 1]);
        })
      )
    );
    return rows;
  }

  // The Markdown summary of a set of runs. The run names go through the same
  // escape as the company name.
  function buildTrendSummary(trend, context) {
    var lines = [heading(TITLE + ", " + TREND_TITLE.toLowerCase(), context.company), "", TREND_INTRO, "", DISCLAIMER, ""];
    lines.push("- **Runs:** " + trend.runs.length);
    lines.push("- **Overall score:** " + trendOverallText(trend).replace(/^\d+ runs\. Overall score: /, ""));
    lines.push("- **Gaps closed between the first run and the last:** " + trend.ends.closed.length);
    lines.push("- **Gaps opened between the first run and the last:** " + trend.ends.opened.length);
    lines.push("", "### Score across runs", "");
    trendRows(trend).forEach(function (row, position) {
      var cells = row.map(function (cell, column) {
        return column === 0 && position > 0 && position <= trend.runs.length ? esc(cell, MAX_COMPANY) : esc(cell);
      });
      lines.push("| " + cells.join(" | ") + " |");
      if (position === 0) lines.push("|" + row.map(function () { return " --- |"; }).join(""));
    });
    lines.push("", TREND_NOTE);
    TREND_LISTS.forEach(function (list) {
      var entries = trend.ends[list[0]];
      lines.push("", "### " + list[1], "");
      if (entries.length === 0) lines.push("None.");
      entries.forEach(function (entry) {
        lines.push(
          "- **" + esc(entry.question.text) + "** (" + esc(entry.area.name) + ")",
          "   - " + TREND_ENDS[0] + ": " + esc(context.answerText(entry.question, entry.before)),
          "   - " + TREND_ENDS[1] + ": " + esc(context.answerText(entry.question, entry.now))
        );
      });
    });
    if (trend.ends.notCompared > 0)
      lines.push("", trend.ends.notCompared + (trend.ends.notCompared === 1 ? " question was" : " questions were") + " not compared. " + NOT_COMPARED_NOTE);
    return lines.join("\n") + "\n";
  }

  var TEAM_TITLE = "Several people's answers";
  var TEAM_INTRO =
    "Several sets of answers to the same questions, set side by side. Each set is one person's own view, loaded from a link they saved.";
  var TEAM_RULE =
    "People disagree on a question when two or more of them answered it and they did not all give the same answer. Not sure and Does not apply each count as an answer. A blank does not. " +
    "Listed by the widest gap in points first (Not sure counts as 0, Does not apply is left out), then by the order of the questions.";
  var TEAM_RANGE_NOTE = "A range is the highest score minus the lowest, in percentage points, among the people who have a score.";
  // The words over the six columns that count answers, and over the blanks.
  var TEAM_COUNT_HEADERS = ["0 points", "1 point", "2 points", "3 points", "Not sure", "Does not apply", "Not answered"];

  // A lowest and highest score as text. `range` is one of the ranges combine() returned.
  function rangeText(range) {
    if (!range || range.low === null) return "No score yet";
    return range.low === range.high ? range.low + "%" : range.low + "% to " + range.high + "%";
  }

  // The gap in points on one question, as text.
  function pointsText(entry) {
    if (entry.low === null) return "";
    return entry.low === entry.high ? String(entry.low) : entry.low + " to " + entry.high;
  }

  function people(count) {
    return count + " " + (count === 1 ? "person" : "people");
  }

  // The first lines about a combined set, the same on the page and in the summary.
  function teamOverallText(team) {
    var text = people(team.people.length) + ". Overall scores run from " + rangeText(team.overall) + ".";
    if (team.overall.low === null) text = people(team.people.length) + ". Nobody has a score yet.";
    return (
      text + " People disagree on " + team.disagreements.length + " of " + team.questions.length + " questions and agree on " + team.agreed + "."
    );
  }

  // Who gave each answer to one question, one line for each answer given.
  function teamGroupTexts(entry, answerText) {
    return entry.groups.map(function (group) {
      return { count: people(group.labels.length), answer: answerText(entry.question, group.answer), labels: group.labels };
    });
  }

  var COMBINED_TITLE = "One combined set of answers";
  var COMBINED_CSV_HEADERS = ["Combined answer", "Combined by"];

  // The score of the one set of answers made from several people's, as one line.
  function combinedOverallText(combined) {
    var result = combined.result;
    return (
      "Combined overall score: " + scoreText(result.overall) + ", from " + result.overall.answered + " of " + result.overall.total +
      " questions. " + result.gaps.length + (result.gaps.length === 1 ? " gap." : " gaps.")
    );
  }

  // The part of the combined summary about the one set of answers made from
  // them all. `combined` is { people, rule, result }, where `result` is what
  // score() returned for the combined answers.
  function combinedLines(combined) {
    var result = combined.result;
    var lines = ["", "### " + COMBINED_TITLE, "", combinedText(combined), "", combinedOverallText(combined), ""];
    lines.push("| Area | Score | Level |", "| --- | --- | --- |");
    result.areas.forEach(function (area) {
      lines.push("| " + esc(area.name) + " | " + percentText(area.percent) + " | " + (area.level ? esc(area.level.name) : "") + " |");
    });
    if (result.topThree.length > 0) {
      lines.push("", "**Top three to fix first, from the combined answers**", "");
      result.topThree.forEach(function (gap) {
        lines.push(gap.rank + ". **" + esc(gap.question.text) + "** (" + esc(gap.area.name) + ")");
      });
    }
    return lines;
  }

  // The Markdown summary of a combined set. `team` is what combine() in
  // score.js returned. The names are typed text, so each goes through the
  // same escape as the company name.
  function buildTeamSummary(team, context) {
    var lines = [heading(TITLE + ", " + TEAM_TITLE.toLowerCase(), context.company), "", TEAM_INTRO, "", DISCLAIMER, ""];
    lines.push("- **People:** " + team.people.length);
    lines.push("- **Overall score, lowest to highest:** " + rangeText(team.overall));
    lines.push("- **Questions where people disagree:** " + team.disagreements.length + " of " + team.questions.length);
    lines.push("- **Questions where everyone who answered agrees:** " + team.agreed);

    lines.push("", "### Each person's score", "", "| Person | Overall score | Answered |", "| --- | --- | --- |");
    team.people.forEach(function (person) {
      lines.push("| " + esc(person.label, MAX_COMPANY) + " | " + scoreText(person.overall) + " | " + person.overall.answered + " of " + team.questions.length + " |");
    });

    lines.push("", "### Score range by area", "", "| Area | Lowest | Highest | Range |", "| --- | --- | --- | --- |");
    team.areas.concat([{ name: "Overall", low: team.overall.low, high: team.overall.high, spread: team.overall.spread }]).forEach(function (area) {
      lines.push(
        "| " + esc(area.name) + " | " + percentText(area.low) + " | " + percentText(area.high) + " | " + (area.spread === null ? "" : area.spread) + " |"
      );
    });
    lines.push("", TEAM_RANGE_NOTE);
    if (context.combined) lines = lines.concat(combinedLines(context.combined));

    lines.push("", "### Where people disagree", "");
    if (team.disagreements.length === 0) {
      lines.push("Nobody disagrees on a question that two or more people answered.");
      return lines.join("\n") + "\n";
    }
    lines.push(TEAM_RULE, "");
    lines.push("| Question | Area | " + TEAM_COUNT_HEADERS.join(" | ") + " | Points |");
    lines.push("| --- | --- |" + TEAM_COUNT_HEADERS.map(function () { return " --- |"; }).join("") + " --- |");
    team.disagreements.forEach(function (entry) {
      lines.push("| " + esc(entry.question.text) + " | " + esc(entry.area.name) + " | " + entry.counts.concat([entry.blank]).join(" | ") + " | " + pointsText(entry) + " |");
    });
    lines.push("", "### Who said what", "");
    team.disagreements.forEach(function (entry, position) {
      var marker = position + 1 + ". ";
      // The lines under a numbered item are indented by the width of its number.
      var indent = marker.replace(/./g, " ");
      lines.push(marker + "**" + esc(entry.question.text) + "** (" + esc(entry.area.name) + ")");
      teamGroupTexts(entry, context.answerText).forEach(function (group) {
        var names = group.labels.map(function (label) {
          return esc(label, MAX_COMPANY);
        });
        lines.push(indent + "- " + group.count + ": " + esc(group.answer) + " (" + names.join(", ") + ")");
      });
    });
    return lines.join("\n") + "\n";
  }

  var TEAM_CSV_HEADERS = ["Company", "Area", "Area score lowest %", "Area score highest %", "Question", "People who answered"].concat(
    TEAM_COUNT_HEADERS,
    ["People disagree", "Lowest points", "Highest points"]
  );
  // What goes in front of a person's name over the column of their answers.
  var TEAM_ANSWER_PREFIX = "Answer from ";

  // One row for each question of a combined set, with a column for each
  // person's answer on the right. csv.js makes every text cell safe before
  // it is written, the names included.
  function buildTeamCsvRows(team, context) {
    var company = cleanCompany(context.company);
    var header = TEAM_CSV_HEADERS.concat(
      team.people.map(function (person) {
        return TEAM_ANSWER_PREFIX + cleanCompany(person.label);
      })
    );
    // With one combined set of answers, two more columns go last of all.
    var combined = context.combined || null;
    if (combined) header = header.concat(COMBINED_CSV_HEADERS);
    var rows = [header];
    team.questions.forEach(function (entry, position) {
      var row = [company, entry.area.name, entry.area.low === null ? "" : entry.area.low, entry.area.high === null ? "" : entry.area.high];
      row.push(entry.question.text, entry.answered);
      row = row.concat(entry.counts, [entry.blank]);
      row.push(entry.answered < 2 ? "" : entry.disagree ? "Yes" : "No", entry.low === null ? "" : entry.low, entry.high === null ? "" : entry.high);
      entry.answers.forEach(function (answer) {
        row.push(context.answerText(entry.question, answer));
      });
      if (combined) row.push(context.answerText(entry.question, combined.result.answers[position]), combineRule(combined.rule).name);
      rows.push(row);
    });
    return rows;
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
  // The columns added last of all when an effort or an owner is set on a gap.
  var CSV_NOTE_HEADERS = ["Effort", "Owner"];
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
    // The effort and owner columns are there only when one is set on a gap,
    // and always go last, so every other column stays where it was.
    var noteOf = {};
    var anyNote = false;
    result.gaps.forEach(function (gap) {
      noteOf[gap.index] = noteFor(gap, context);
      if (noteOf[gap.index].effort || noteOf[gap.index].owner) anyNote = true;
    });
    var head = comparison ? CSV_HEADERS.concat(CSV_SINCE_HEADERS) : CSV_HEADERS;
    var rows = [anyNote ? head.concat(CSV_NOTE_HEADERS) : head];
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
      if (anyNote) {
        var note = noteOf[item.index];
        row.push(note ? note.effort : "", note ? note.owner : "");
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
    CSV_NOTE_HEADERS: CSV_NOTE_HEADERS,
    MAX_OWNER: MAX_OWNER,
    EFFORT_LABEL: EFFORT_LABEL,
    OWNER_LABEL: OWNER_LABEL,
    PLAN_ORDER_NOTE: PLAN_ORDER_NOTE,
    noteFor: noteFor,
    cleanOwner: function (value) {
      return cleanText(value, MAX_OWNER);
    },
    COMBINE_RULES: COMBINE_RULES,
    combineRule: combineRule,
    combinedText: combinedText,
    COMBINED_TITLE: COMBINED_TITLE,
    COMBINED_CSV_HEADERS: COMBINED_CSV_HEADERS,
    combinedOverallText: combinedOverallText,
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
    TREND_TITLE: TREND_TITLE,
    TREND_NOTE: TREND_NOTE,
    TREND_CHANGE_LABEL: TREND_CHANGE_LABEL,
    TREND_LISTS: TREND_LISTS,
    TREND_ENDS: TREND_ENDS,
    trendOverallText: trendOverallText,
    trendRows: trendRows,
    buildTrendSummary: buildTrendSummary,
    TEAM_TITLE: TEAM_TITLE,
    TEAM_RULE: TEAM_RULE,
    TEAM_RANGE_NOTE: TEAM_RANGE_NOTE,
    TEAM_COUNT_HEADERS: TEAM_COUNT_HEADERS,
    TEAM_CSV_HEADERS: TEAM_CSV_HEADERS,
    TEAM_ANSWER_PREFIX: TEAM_ANSWER_PREFIX,
    rangeText: rangeText,
    pointsText: pointsText,
    teamOverallText: teamOverallText,
    teamGroupTexts: teamGroupTexts,
    buildTeamSummary: buildTeamSummary,
    buildTeamCsvRows: buildTeamCsvRows,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GtmScorecardReport = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
