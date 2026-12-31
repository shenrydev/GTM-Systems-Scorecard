// The scoring rules. Pure data in, pure data out: no DOM and no network.
//
// An answer is one of:
//   0, 1, 2, 3   the level picked, worth that many points out of 3
//   "n"          "Not sure": worth 0 points out of 3, and counted separately
//   "x"          "Does not apply": the question is left out of the math
//   null         not answered yet: also left out of the math
(function (root) {
  "use strict";

  var MAX_POINTS = 3;
  var NOT_SURE = "n";
  var NOT_APPLICABLE = "x";

  // The four levels. A score is a whole percent, and a level starts at `min`.
  var LEVELS = [
    { name: "Ad hoc", min: 0, max: 39, meaning: "Work depends on who is doing it and what they remember." },
    { name: "Managed", min: 40, max: 64, meaning: "Rules exist and are mostly followed, but checks are by hand." },
    { name: "Measured", min: 65, max: 84, meaning: "The rules are written, checked on a schedule and reported." },
    { name: "Engineered", min: 85, max: 100, meaning: "The system enforces the rules, and exceptions are the only manual work." },
  ];

  // Gaps go into the 90 day plan three at a time.
  var PLAN_SIZE = 3;

  // How few and how many people's answers can be combined.
  var MIN_PEOPLE = 2;
  var MAX_PEOPLE = 12;

  // Turns anything into a valid answer or null. Only the exact values above pass.
  function normalizeAnswer(value) {
    if (value === 0 || value === 1 || value === 2 || value === 3) return value;
    if (value === NOT_SURE || value === NOT_APPLICABLE) return value;
    if (value === "0" || value === "1" || value === "2" || value === "3") return Number(value);
    return null;
  }

  // One valid answer or null for each question, whatever was passed in.
  function normalizeAnswers(questions, answers) {
    var list = Array.isArray(answers) ? answers : [];
    return questions.map(function (question, index) {
      return normalizeAnswer(list[index]);
    });
  }

  function levelFor(percent) {
    if (typeof percent !== "number" || !isFinite(percent)) return null;
    var found = LEVELS[0];
    LEVELS.forEach(function (level) {
      if (percent >= level.min) found = level;
    });
    return found;
  }

  // Points earned out of points available, as a whole percent. Null when
  // nothing counts yet, so an empty area is never shown as 0%.
  function percentOf(points, available) {
    return available > 0 ? Math.round((points / available) * 100) : null;
  }

  function emptyTally() {
    return { answered: 0, notSure: 0, notApplicable: 0, points: 0, available: 0 };
  }

  function add(tally, answer) {
    if (answer === null) return;
    tally.answered++;
    if (answer === NOT_APPLICABLE) {
      tally.notApplicable++;
      return;
    }
    tally.available += MAX_POINTS;
    if (answer === NOT_SURE) tally.notSure++;
    else tally.points += answer;
  }

  function finish(tally) {
    tally.percent = percentOf(tally.points, tally.available);
    tally.level = tally.percent === null ? null : levelFor(tally.percent);
    return tally;
  }

  // The words for an answer, as the page shows them.
  function answerText(question, answer) {
    if (answer === NOT_SURE) return "Not sure";
    if (answer === NOT_APPLICABLE) return "Does not apply";
    if (answer === null) return "Not answered";
    return question.levels[answer];
  }

  // A gap is a question answered at level 0 or 1, or "Not sure".
  function isGap(answer) {
    return answer === 0 || answer === 1 || answer === NOT_SURE;
  }

  // The ranking rule, in order:
  //   1. Lowest score first. "Not sure" counts as 0.
  //   2. Then the higher impact weight first.
  //   3. Then the gap in the area with the lower score first.
  //   4. Then the order of the questions in the data file.
  // A gap's answer always counts, so its area always has a score.
  function rankGaps(items) {
    return items
      .filter(function (item) {
        return isGap(item.answer);
      })
      .sort(function (a, b) {
        return a.points - b.points || b.question.weight - a.question.weight || a.area.percent - b.area.percent || a.index - b.index;
      })
      .map(function (item, position) {
        return {
          rank: position + 1,
          index: item.index,
          question: item.question,
          area: item.area,
          answer: item.answer,
          points: item.points,
          notSure: item.answer === NOT_SURE,
        };
      });
  }

  // Scores a set of answers. `answers` is an array in question order.
  function score(areas, questions, answers) {
    var clean = normalizeAnswers(questions, answers);
    var overall = emptyTally();
    var byArea = {};
    var areaList = areas.map(function (area) {
      var tally = emptyTally();
      tally.id = area.id;
      tally.name = area.name;
      tally.short = area.short;
      tally.total = 0;
      byArea[area.id] = tally;
      return tally;
    });

    var items = questions.map(function (question, index) {
      var answer = clean[index];
      var area = byArea[question.area];
      area.total++;
      add(area, answer);
      add(overall, answer);
      return {
        index: index,
        question: question,
        area: area,
        answer: answer,
        points: typeof answer === "number" ? answer : 0,
      };
    });

    areaList.forEach(finish);
    finish(overall);
    overall.total = questions.length;

    var gaps = rankGaps(items);
    return {
      answers: clean,
      overall: overall,
      areas: areaList,
      items: items,
      gaps: gaps,
      topThree: gaps.slice(0, 3),
      strong: items.filter(function (item) {
        return item.answer === MAX_POINTS;
      }),
      notSure: items.filter(function (item) {
        return item.answer === NOT_SURE;
      }),
    };
  }

  // The three sizes of effort a gap can be given, and the two ways to order the plan.
  var EFFORTS = [
    { id: "s", name: "Small" },
    { id: "m", name: "Medium" },
    { id: "l", name: "Large" },
  ];
  var PLAN_ORDERS = ["rank", "effort"];

  // Turns anything into one of the three effort ids, or "" for not set.
  function normalizeEffort(value) {
    return value === "s" || value === "m" || value === "l" ? value : "";
  }

  // Splits the ranked gaps into a 90 day plan: ranks 1 to 3 in the first 30
  // days, 4 to 6 in days 31 to 60, 7 to 9 in days 61 to 90, the rest later.
  // Which block a gap lands in is always decided by rank alone.
  //   order "rank"    each block lists its gaps in rank order. This is the default.
  //   order "effort"  inside each block the gaps marked as a small effort come
  //                   first, and the rest keep their rank order.
  // `efforts` holds one effort id for each question, by the question's position.
  function plan(gaps, order, efforts) {
    var list = Array.isArray(gaps) ? gaps : [];
    var sizes = Array.isArray(efforts) ? efforts : [];
    var smallFirst = order === "effort";
    function block(from, to) {
      var part = list.slice(from, to);
      if (!smallFirst) return part;
      var small = part.filter(function (gap) {
        return normalizeEffort(sizes[gap.index]) === "s";
      });
      return small.concat(
        part.filter(function (gap) {
          return normalizeEffort(sizes[gap.index]) !== "s";
        })
      );
    }
    return {
      order: smallFirst ? "effort" : "rank",
      phases: [
        { name: "Days 1 to 30", gaps: block(0, PLAN_SIZE) },
        { name: "Days 31 to 60", gaps: block(PLAN_SIZE, PLAN_SIZE * 2) },
        { name: "Days 61 to 90", gaps: block(PLAN_SIZE * 2, PLAN_SIZE * 3) },
      ],
      later: list.slice(PLAN_SIZE * 3),
    };
  }

  // The points an answer counts for, or null when it is left out of the math.
  function countedPoints(answer) {
    if (answer === null || answer === NOT_APPLICABLE) return null;
    return answer === NOT_SURE ? 0 : answer;
  }

  function changeOf(before, now) {
    return before === null || now === null ? null : now - before;
  }

  function side(tally) {
    return { percent: tally.percent, level: tally.level, answered: tally.answered };
  }

  // Sets an earlier run beside the current one. Both are what score()
  // returned for the same questions. Returns null when they do not line up.
  //   A question moved up or down when both answers count and the points differ.
  //   "Not sure" counts as 0, so going from "Not sure" to the lowest level is no move.
  //   A gap closed when it was a gap then and is at one of the two highest levels now.
  //   A gap opened when it was at one of the two highest levels then and is a gap now.
  //   A question with a blank or "Does not apply" answer on either side is not compared.
  function compare(earlier, current) {
    if (!earlier || !current || !Array.isArray(earlier.items) || !Array.isArray(current.items)) return null;
    if (earlier.items.length !== current.items.length || earlier.areas.length !== current.areas.length) return null;
    var out = { up: [], down: [], closed: [], opened: [], same: 0, notCompared: 0 };
    out.overall = {
      before: side(earlier.overall),
      now: side(current.overall),
      change: changeOf(earlier.overall.percent, current.overall.percent),
    };
    out.areas = current.areas.map(function (area, index) {
      var then = earlier.areas[index];
      return { id: area.id, name: area.name, before: side(then), now: side(area), change: changeOf(then.percent, area.percent) };
    });
    out.items = current.items.map(function (item, index) {
      var before = earlier.items[index].answer;
      var was = countedPoints(before);
      var is = countedPoints(item.answer);
      var entry = {
        index: index,
        question: item.question,
        area: item.area,
        before: before,
        now: item.answer,
        beforePoints: was,
        nowPoints: is,
        direction: "none",
        gap: "",
      };
      if (was === null || is === null) {
        out.notCompared++;
        return entry;
      }
      entry.direction = is > was ? "up" : is < was ? "down" : "same";
      if (entry.direction === "up") out.up.push(entry);
      else if (entry.direction === "down") out.down.push(entry);
      else out.same++;
      if (isGap(before) && !isGap(item.answer)) {
        entry.gap = "closed";
        out.closed.push(entry);
      } else if (!isGap(before) && isGap(item.answer)) {
        entry.gap = "opened";
        out.opened.push(entry);
      }
      return entry;
    });
    return out;
  }

  // The lowest and highest of a list of whole percents, with nulls left out.
  function rangeOf(percents) {
    var scored = percents.filter(function (percent) {
      return percent !== null;
    });
    if (scored.length === 0) return { low: null, high: null, spread: null, scored: 0 };
    var low = Math.min.apply(null, scored);
    var high = Math.max.apply(null, scored);
    return { low: low, high: high, spread: high - low, scored: scored.length };
  }

  // The six answers a person can give, in the order they are counted and shown.
  var ANSWER_ORDER = [0, 1, 2, 3, NOT_SURE, NOT_APPLICABLE];

  // Sets several people's answers to the same questions side by side.
  // `runs` is a list of { label, answers }, between MIN_PEOPLE and MAX_PEOPLE
  // long. Returns null for anything else.
  //   For each question: how many people gave each answer, and who.
  //   People disagree on a question when two or more of them answered it and
  //   they did not all give the same answer. "Not sure" and "Does not apply"
  //   each count as an answer. A blank is not an answer.
  //   The gap in points on a question is the highest minus the lowest among
  //   the answers that count. "Not sure" counts as 0. "Does not apply" is left out.
  //   Disagreements are listed widest gap in points first, then in question order.
  //   For each area and overall: the lowest and highest score among the people who have one.
  function combine(areas, questions, runs) {
    if (!Array.isArray(runs) || runs.length < MIN_PEOPLE || runs.length > MAX_PEOPLE) return null;
    var people = runs.map(function (run, position) {
      var result = score(areas, questions, run && run.answers);
      var label = run && typeof run.label === "string" && run.label !== "" ? run.label : "Person " + (position + 1);
      return { label: label, answers: result.answers, overall: side(result.overall), areas: result.areas.map(side) };
    });

    var out = { people: people };
    out.overall = rangeOf(
      people.map(function (person) {
        return person.overall.percent;
      })
    );
    out.areas = areas.map(function (area, index) {
      var range = rangeOf(
        people.map(function (person) {
          return person.areas[index].percent;
        })
      );
      range.id = area.id;
      range.name = area.name;
      return range;
    });
    var areaById = {};
    out.areas.forEach(function (area) {
      areaById[area.id] = area;
    });

    out.questions = questions.map(function (question, index) {
      var groups = ANSWER_ORDER.map(function (answer) {
        return { answer: answer, labels: [] };
      });
      var blank = 0;
      var points = [];
      people.forEach(function (person) {
        var answer = person.answers[index];
        if (answer === null) {
          blank++;
          return;
        }
        groups[ANSWER_ORDER.indexOf(answer)].labels.push(person.label);
        var counted = countedPoints(answer);
        if (counted !== null) points.push(counted);
      });
      var given = groups.filter(function (group) {
        return group.labels.length > 0;
      });
      var low = points.length ? Math.min.apply(null, points) : null;
      var high = points.length ? Math.max.apply(null, points) : null;
      return {
        index: index,
        question: question,
        area: areaById[question.area],
        answers: people.map(function (person) {
          return person.answers[index];
        }),
        counts: groups.map(function (group) {
          return group.labels.length;
        }),
        groups: given,
        blank: blank,
        answered: people.length - blank,
        disagree: given.length > 1,
        low: low,
        high: high,
        spread: low === null ? 0 : high - low,
      };
    });
    out.disagreements = out.questions
      .filter(function (entry) {
        return entry.disagree;
      })
      .sort(function (a, b) {
        return b.spread - a.spread || a.index - b.index;
      });
    out.agreed = out.questions.filter(function (entry) {
      return entry.answered >= MIN_PEOPLE && !entry.disagree;
    }).length;
    return out;
  }

  // How few and how many runs can be set in a row.
  var MIN_RUNS = 3;
  var MAX_RUNS = 12;

  // Sets three or more runs of the same questions in a row, oldest first.
  // `runs` is a list of { label, answers }, between MIN_RUNS and MAX_RUNS
  // long. Returns null for anything else.
  //   For each run: its name, its overall score and its score in each area.
  //   For overall and each area: the score in every run, and the change from
  //   the first run to the last, in percentage points, or null when either has no score.
  //   `ends` is compare() of the first run and the last, which holds the gaps
  //   that closed and the gaps that opened between the two.
  function trend(areas, questions, runs) {
    if (!Array.isArray(runs) || runs.length < MIN_RUNS || runs.length > MAX_RUNS) return null;
    var results = runs.map(function (run) {
      return score(areas, questions, run && run.answers);
    });
    var out = {};
    out.runs = runs.map(function (run, position) {
      var result = results[position];
      var label = run && typeof run.label === "string" && run.label !== "" ? run.label : "Run " + (position + 1);
      return { label: label, overall: side(result.overall), areas: result.areas.map(side), gaps: result.gaps.length };
    });
    var last = out.runs.length - 1;
    function series(name, short, pick) {
      var percents = out.runs.map(pick);
      return { name: name, short: short, percents: percents, change: changeOf(percents[0], percents[last]) };
    }
    out.overall = series("Overall", "Overall", function (run) {
      return run.overall.percent;
    });
    out.areas = areas.map(function (area, index) {
      var line = series(area.name, area.short, function (run) {
        return run.areas[index].percent;
      });
      line.id = area.id;
      return line;
    });
    out.ends = compare(results[0], results[last]);
    return out;
  }

  // The two rules for turning several people's answers into one.
  var COMBINE_RULES = ["lowest", "common"];
  // The order answers are tried in when one has to be picked: the lower one
  // first. "Not sure" counts as 0 points, and a level statement goes ahead of
  // it when both score 0. "Does not apply" is last, so it loses any tie.
  var LOWEST_FIRST = [0, NOT_SURE, 1, 2, 3, NOT_APPLICABLE];

  // One answer for each question out of a combined set. `team` is what
  // combine() returned. Returns null when it is not one.
  //   rule "lowest"  the lowest answer anyone gave. "Does not apply" is used
  //                  only when everyone who answered gave it.
  //   rule "common"  the answer most people gave. A tie goes to the lower answer.
  //   A question nobody answered stays blank under both rules.
  function combineAnswers(team, rule) {
    if (!team || !Array.isArray(team.questions)) return null;
    var common = rule === "common";
    return team.questions.map(function (entry) {
      var most = 0;
      entry.counts.forEach(function (count) {
        if (count > most) most = count;
      });
      if (most === 0) return null;
      var picked = null;
      LOWEST_FIRST.forEach(function (answer) {
        var count = entry.counts[ANSWER_ORDER.indexOf(answer)];
        if (picked === null && (common ? count === most : count > 0)) picked = answer;
      });
      return picked;
    });
  }

  var api = {
    MAX_POINTS: MAX_POINTS,
    NOT_SURE: NOT_SURE,
    NOT_APPLICABLE: NOT_APPLICABLE,
    LEVELS: LEVELS,
    PLAN_SIZE: PLAN_SIZE,
    MIN_PEOPLE: MIN_PEOPLE,
    MAX_PEOPLE: MAX_PEOPLE,
    ANSWER_ORDER: ANSWER_ORDER,
    normalizeAnswer: normalizeAnswer,
    normalizeAnswers: normalizeAnswers,
    levelFor: levelFor,
    percentOf: percentOf,
    answerText: answerText,
    isGap: isGap,
    score: score,
    EFFORTS: EFFORTS,
    PLAN_ORDERS: PLAN_ORDERS,
    normalizeEffort: normalizeEffort,
    plan: plan,
    compare: compare,
    combine: combine,
    MIN_RUNS: MIN_RUNS,
    MAX_RUNS: MAX_RUNS,
    trend: trend,
    COMBINE_RULES: COMBINE_RULES,
    combineAnswers: combineAnswers,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GtmScorecardScore = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
