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

  // Splits the ranked gaps into a 90 day plan: ranks 1 to 3 in the first 30
  // days, 4 to 6 in days 31 to 60, 7 to 9 in days 61 to 90, the rest later.
  function plan(gaps) {
    var list = Array.isArray(gaps) ? gaps : [];
    return {
      phases: [
        { name: "Days 1 to 30", gaps: list.slice(0, PLAN_SIZE) },
        { name: "Days 31 to 60", gaps: list.slice(PLAN_SIZE, PLAN_SIZE * 2) },
        { name: "Days 61 to 90", gaps: list.slice(PLAN_SIZE * 2, PLAN_SIZE * 3) },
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

  var api = {
    MAX_POINTS: MAX_POINTS,
    NOT_SURE: NOT_SURE,
    NOT_APPLICABLE: NOT_APPLICABLE,
    LEVELS: LEVELS,
    PLAN_SIZE: PLAN_SIZE,
    normalizeAnswer: normalizeAnswer,
    normalizeAnswers: normalizeAnswers,
    levelFor: levelFor,
    percentOf: percentOf,
    answerText: answerText,
    isGap: isGap,
    score: score,
    plan: plan,
    compare: compare,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GtmScorecardScore = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
