// Tests for the scoring rules in score.js.
const test = require("node:test");
const assert = require("node:assert/strict");

const S = require("../score.js");
const { AREAS, QUESTIONS, EXAMPLE } = require("../questions.js");

const run = (answers) => S.score(AREAS, QUESTIONS, answers);
const all = (value) => QUESTIONS.map(() => value);
const blank = () => all(null);
// Answers that are blank except where given, by question id.
const only = (map) => QUESTIONS.map((question) => (question.id in map ? map[question.id] : null));
const indexOf = (id) => QUESTIONS.findIndex((question) => question.id === id);

// A tiny set of areas and questions, so the math can be checked by hand.
const smallAreas = [
  { id: "a", name: "Area A", short: "A" },
  { id: "b", name: "Area B", short: "B" },
];
const q = (id, area, weight) => ({ id, area, text: id + "?", levels: ["L0.", "L1.", "L2.", "L3."], good: "Good.", step: "Step.", weight });
const smallQuestions = [q("a1", "a", 1), q("a2", "a", 3), q("a3", "a", 2), q("b1", "b", 2), q("b2", "b", 3)];
const small = (answers) => S.score(smallAreas, smallQuestions, answers);

test("the four levels and their cut-offs are fixed", () => {
  assert.deepEqual(
    S.LEVELS.map((level) => [level.name, level.min, level.max]),
    [
      ["Ad hoc", 0, 39],
      ["Managed", 40, 64],
      ["Measured", 65, 84],
      ["Engineered", 85, 100],
    ]
  );
});

test("the levels cover 0 to 100 with no hole and no overlap", () => {
  assert.equal(S.LEVELS[0].min, 0);
  assert.equal(S.LEVELS[S.LEVELS.length - 1].max, 100);
  for (let i = 1; i < S.LEVELS.length; i++) assert.equal(S.LEVELS[i].min, S.LEVELS[i - 1].max + 1);
});

test("every level has a one line meaning", () => {
  S.LEVELS.forEach((level) => assert.match(level.meaning, /^[A-Z].{20,120}\.$/));
});

for (const [percent, name] of [
  [0, "Ad hoc"],
  [39, "Ad hoc"],
  [40, "Managed"],
  [64, "Managed"],
  [65, "Measured"],
  [84, "Measured"],
  [85, "Engineered"],
  [100, "Engineered"],
]) {
  test(`${percent}% is ${name}`, () => {
    assert.equal(S.levelFor(percent).name, name);
  });
}

test("every whole percent from 0 to 100 falls inside the level it is given", () => {
  for (let percent = 0; percent <= 100; percent++) {
    const level = S.levelFor(percent);
    assert.ok(percent >= level.min && percent <= level.max, `${percent}%`);
  }
});

test("a score that is not a number has no level", () => {
  [null, undefined, NaN, Infinity, "50", {}].forEach((value) => assert.equal(S.levelFor(value), null));
});

test("a percent is points over points available, rounded to a whole number", () => {
  assert.equal(S.percentOf(1, 3), 33);
  assert.equal(S.percentOf(2, 3), 67);
  assert.equal(S.percentOf(34, 87), 39);
  assert.equal(S.percentOf(0, 3), 0);
  assert.equal(S.percentOf(3, 3), 100);
});

test("with nothing available there is no percent, not a zero", () => {
  assert.equal(S.percentOf(0, 0), null);
});

test("only the six known answers are accepted", () => {
  assert.deepEqual([0, 1, 2, 3, "n", "x"].map(S.normalizeAnswer), [0, 1, 2, 3, "n", "x"]);
  assert.deepEqual(["0", "1", "2", "3"].map(S.normalizeAnswer), [0, 1, 2, 3]);
});

test("anything else is treated as not answered", () => {
  [4, -1, 1.5, "4", "N", "X", "", " 1", "1 ", "01", true, false, null, undefined, NaN, {}, [], [1], "__proto__", "constructor"].forEach((value) => {
    assert.equal(S.normalizeAnswer(value), null, String(value));
  });
});

test("answers that are not a list count as no answers", () => {
  [null, undefined, "0123", 7, {}].forEach((value) => {
    const result = run(value);
    assert.equal(result.overall.answered, 0);
    assert.equal(result.answers.length, 30);
  });
});

test("a list that is too short or too long is read as far as the questions go", () => {
  assert.equal(run([3, 3]).overall.answered, 2);
  assert.equal(run(all(3).concat([3, 3, 3])).overall.answered, 30);
});

test("with no answers there is no score and no level, overall or in any area", () => {
  const result = run(blank());
  assert.equal(result.overall.percent, null);
  assert.equal(result.overall.level, null);
  assert.equal(result.overall.answered, 0);
  assert.equal(result.overall.total, 30);
  result.areas.forEach((area) => {
    assert.equal(area.percent, null);
    assert.equal(area.level, null);
    assert.equal(area.answered, 0);
    assert.equal(area.total, 5);
  });
  assert.deepEqual(result.gaps, []);
  assert.deepEqual(result.topThree, []);
  assert.deepEqual(result.strong, []);
  assert.deepEqual(result.notSure, []);
});

test("all top answers score 100%, Engineered, with no gaps and 30 strong points", () => {
  const result = run(all(3));
  assert.equal(result.overall.percent, 100);
  assert.equal(result.overall.level.name, "Engineered");
  assert.equal(result.overall.points, 90);
  assert.equal(result.overall.available, 90);
  assert.equal(result.gaps.length, 0);
  assert.equal(result.strong.length, 30);
  result.areas.forEach((area) => assert.equal(area.percent, 100));
});

test("all bottom answers score 0%, Ad hoc, and every question is a gap", () => {
  const result = run(all(0));
  assert.equal(result.overall.percent, 0);
  assert.equal(result.overall.level.name, "Ad hoc");
  assert.equal(result.gaps.length, 30);
  assert.equal(result.strong.length, 0);
});

test("all level 1 answers score 33% and all level 2 answers score 67%", () => {
  assert.equal(run(all(1)).overall.percent, 33);
  assert.equal(run(all(2)).overall.percent, 67);
  assert.equal(run(all(2)).overall.level.name, "Measured");
});

test("level 2 and level 3 answers are not gaps", () => {
  assert.equal(run(all(2)).gaps.length, 0);
  assert.equal(S.isGap(2), false);
  assert.equal(S.isGap(3), false);
  assert.equal(S.isGap("x"), false);
  assert.equal(S.isGap(null), false);
});

test("level 0, level 1 and Not sure are gaps", () => {
  assert.equal(S.isGap(0), true);
  assert.equal(S.isGap(1), true);
  assert.equal(S.isGap("n"), true);
});

test("Not sure scores 0 out of 3 and is counted on its own", () => {
  const result = small([3, "n", null, null, null]);
  assert.equal(result.overall.points, 3);
  assert.equal(result.overall.available, 6);
  assert.equal(result.overall.percent, 50);
  assert.equal(result.overall.notSure, 1);
  assert.equal(result.overall.answered, 2);
  assert.equal(result.notSure.length, 1);
  assert.equal(result.notSure[0].question.id, "a2");
});

test("all Not sure scores 0% and counts 30", () => {
  const result = run(all("n"));
  assert.equal(result.overall.percent, 0);
  assert.equal(result.overall.notSure, 30);
  assert.equal(result.gaps.length, 30);
  result.gaps.forEach((gap) => assert.equal(gap.notSure, true));
});

test("Does not apply takes the question out of the math", () => {
  const result = small([3, "x", null, null, null]);
  assert.equal(result.overall.points, 3);
  assert.equal(result.overall.available, 3);
  assert.equal(result.overall.percent, 100);
  assert.equal(result.overall.notApplicable, 1);
  assert.equal(result.overall.answered, 2);
  assert.equal(result.gaps.length, 0);
});

test("Does not apply and no answer give the same score, but only one counts as answered", () => {
  const skipped = small([2, "x", 1, 3, 0]);
  const missing = small([2, null, 1, 3, 0]);
  assert.equal(skipped.overall.percent, missing.overall.percent);
  assert.equal(skipped.overall.answered, 5);
  assert.equal(missing.overall.answered, 4);
});

test("all Does not apply gives no score at all", () => {
  const result = run(all("x"));
  assert.equal(result.overall.percent, null);
  assert.equal(result.overall.level, null);
  assert.equal(result.overall.answered, 30);
  assert.equal(result.overall.notApplicable, 30);
  assert.equal(result.gaps.length, 0);
});

test("an area score uses only that area's questions", () => {
  const result = small([3, 3, 0, 1, "n"]);
  const [a, b] = result.areas;
  assert.equal(a.points, 6);
  assert.equal(a.available, 9);
  assert.equal(a.percent, 67);
  assert.equal(a.level.name, "Measured");
  assert.equal(b.points, 1);
  assert.equal(b.available, 6);
  assert.equal(b.percent, 17);
  assert.equal(b.level.name, "Ad hoc");
  assert.equal(b.notSure, 1);
});

test("the overall score is points over points available across all questions, not the average of the areas", () => {
  // Area A: 9 of 9 is 100%. Area B: 0 of 3 is 0%, with one question that does not apply.
  const result = small([3, 3, 3, 0, "x"]);
  assert.equal(result.areas[0].percent, 100);
  assert.equal(result.areas[1].percent, 0);
  assert.equal(result.overall.percent, 75);
});

test("partial answers score what has been answered so far", () => {
  const result = run(only({ "crm-duplicates": 3, "ai-undo": 0 }));
  assert.equal(result.overall.answered, 2);
  assert.equal(result.overall.percent, 50);
  assert.equal(result.areas[0].percent, 100);
  assert.equal(result.areas[0].answered, 1);
  assert.equal(result.areas[1].percent, null);
  assert.equal(result.areas[5].percent, 0);
});

test("the impact weight never changes a score", () => {
  const heavy = smallQuestions.map((question) => Object.assign({}, question, { weight: 3 }));
  const light = smallQuestions.map((question) => Object.assign({}, question, { weight: 1 }));
  const answers = [3, 1, "n", 2, 0];
  assert.equal(S.score(smallAreas, heavy, answers).overall.percent, S.score(smallAreas, light, answers).overall.percent);
});

test("gaps are ranked lowest score first", () => {
  const result = small([1, 1, 0, 1, 0]);
  assert.deepEqual(result.gaps.map((gap) => gap.points), [0, 0, 1, 1, 1]);
});

test("within one score, the higher impact weight comes first", () => {
  // Weights are a1:1, a2:3, a3:2, b1:2, b2:3.
  const result = small([0, 0, 0, 0, 0]);
  assert.deepEqual(result.gaps.map((gap) => gap.question.id), ["a2", "b2", "a3", "b1", "a1"]);
});

test("within one score, one weight and one area score, the order of the questions decides", () => {
  const result = small([null, 1, null, null, 1]);
  assert.deepEqual(result.gaps.map((gap) => gap.question.id), ["a2", "b2"]);
});

test("within one score and one weight, the gap in the area with the lower score comes first", () => {
  // a2 and b2 both have weight 3 and both score 1. Area A is 1 of 3, 33%. Area B is 4 of 6, 67%.
  const lowA = small([null, 1, null, 3, 1]);
  assert.deepEqual(lowA.areas.map((area) => area.percent), [33, 67]);
  assert.deepEqual(lowA.gaps.map((gap) => gap.question.id), ["a2", "b2"]);
  // Turned round, area B is the lower one, so b2 goes ahead of a2 against the question order.
  const lowB = small([3, 1, null, null, 1]);
  assert.deepEqual(lowB.areas.map((area) => area.percent), [67, 33]);
  assert.deepEqual(lowB.gaps.map((gap) => gap.question.id), ["b2", "a2"]);
});

test("the area score only breaks a tie: it never beats the answer's score or the weight", () => {
  // b1 scores 0 in the stronger area and still leads a2, which scores 1 in the weaker one.
  const byScore = small([null, 1, null, 0, 3]);
  assert.deepEqual(byScore.areas.map((area) => area.percent), [33, 50]);
  assert.deepEqual(byScore.gaps.map((gap) => gap.question.id), ["b1", "a2"]);
  // b2 has weight 3 in the stronger area and still leads a3, which has weight 2 in the weaker one.
  const byWeight = small([null, null, 1, 3, 1]);
  assert.deepEqual(byWeight.areas.map((area) => area.percent), [33, 67]);
  assert.deepEqual(byWeight.gaps.map((gap) => gap.question.id), ["b2", "a3"]);
});

test("Not sure ranks with level 0, ahead of level 1", () => {
  const result = small([1, 1, "n", 1, 1]);
  assert.equal(result.gaps[0].question.id, "a3");
  assert.equal(result.gaps[0].notSure, true);
  assert.equal(result.gaps[0].points, 0);
});

test("a level 0 answer with a low weight still ranks ahead of a level 1 answer with a high weight", () => {
  const result = small([0, 1, null, null, null]);
  assert.deepEqual(result.gaps.map((gap) => gap.question.id), ["a1", "a2"]);
});

test("ranks run from 1 with no holes", () => {
  const result = run(all(1));
  assert.deepEqual(result.gaps.map((gap) => gap.rank), QUESTIONS.map((question, index) => index + 1));
});

test("ranking the same answers twice gives the same order", () => {
  const first = run(EXAMPLE.answers).gaps.map((gap) => gap.question.id);
  const second = run(EXAMPLE.answers.slice()).gaps.map((gap) => gap.question.id);
  assert.deepEqual(first, second);
});

test("the top three are the first three gaps, or fewer when there are fewer", () => {
  assert.deepEqual(small([0, 0, 0, 0, 0]).topThree.map((gap) => gap.rank), [1, 2, 3]);
  assert.equal(small([0, 3, 3, 3, 0]).topThree.length, 2);
  assert.equal(small([3, 3, 3, 3, 3]).topThree.length, 0);
});

test("what is strong is every question at the top level, in question order", () => {
  const result = small([3, 2, 3, "x", 3]);
  assert.deepEqual(result.strong.map((item) => item.question.id), ["a1", "a3", "b2"]);
});

test("each gap carries its question, its area, its answer and where it sits in the file", () => {
  const result = run(only({ "routing-target": 0 }));
  const gap = result.gaps[0];
  assert.equal(gap.question.id, "routing-target");
  assert.equal(gap.area.name, "Lead routing and speed to lead");
  assert.equal(gap.answer, 0);
  assert.equal(gap.index, indexOf("routing-target"));
});

test("the words for an answer are the level's own statement", () => {
  const question = QUESTIONS[0];
  assert.equal(S.answerText(question, 0), question.levels[0]);
  assert.equal(S.answerText(question, 3), question.levels[3]);
  assert.equal(S.answerText(question, "n"), "Not sure");
  assert.equal(S.answerText(question, "x"), "Does not apply");
  assert.equal(S.answerText(question, null), "Not answered");
});

test("scoring does not change the answers it was given", () => {
  const answers = EXAMPLE.answers.slice();
  run(answers);
  assert.deepEqual(answers, EXAMPLE.answers);
});

test("the example scores 34 of 87 points: 39%, Ad hoc", () => {
  const result = run(EXAMPLE.answers);
  assert.equal(result.overall.points, 34);
  assert.equal(result.overall.available, 87);
  assert.equal(result.overall.percent, 39);
  assert.equal(result.overall.level.name, "Ad hoc");
  assert.equal(result.overall.answered, 30);
  assert.equal(result.overall.notSure, 2);
  assert.equal(result.overall.notApplicable, 1);
});

test("the example's six area scores", () => {
  assert.deepEqual(
    run(EXAMPLE.answers).areas.map((area) => [area.short, area.percent, area.level.name]),
    [
      ["CRM data", 33, "Ad hoc"],
      ["Routing", 40, "Managed"],
      ["Pipeline", 60, "Managed"],
      ["Reporting", 33, "Ad hoc"],
      ["Tools", 47, "Managed"],
      ["AI readiness", 20, "Ad hoc"],
    ]
  );
});

test("the example has 19 gaps, and its top three are the written rule, the undo and the approval, all in its lowest area", () => {
  const result = run(EXAMPLE.answers);
  assert.equal(result.gaps.length, 19);
  assert.deepEqual(result.topThree.map((gap) => gap.question.id), ["ai-written-rules", "ai-undo", "ai-approval"]);
  // The sync failures gap has the same score and weight, in an area that scores higher, so it is fourth.
  assert.equal(result.gaps[3].question.id, "tools-sync-failures");
  assert.deepEqual(result.gaps.slice(0, 4).map((gap) => [gap.points, gap.question.weight, gap.area.percent]), [[0, 3, 20], [0, 3, 20], [0, 3, 20], [0, 3, 47]]);
});

test("the example's gaps are in the order the rule gives: score, then weight, then area score, then question order", () => {
  const gaps = run(EXAMPLE.answers).gaps;
  for (let i = 1; i < gaps.length; i++) {
    const a = gaps[i - 1];
    const b = gaps[i];
    const order = a.points - b.points || b.question.weight - a.question.weight || a.area.percent - b.area.percent || a.index - b.index;
    assert.ok(order < 0, `${a.question.id} before ${b.question.id}`);
  }
});

test("the example has three strong points", () => {
  assert.deepEqual(
    run(EXAMPLE.answers).strong.map((item) => item.question.id),
    ["routing-assignment", "pipeline-loss-reasons", "tools-inventory"]
  );
});

test("the 90 day plan takes the gaps three at a time", () => {
  const planned = S.plan(run(EXAMPLE.answers).gaps);
  assert.deepEqual(planned.phases.map((phase) => phase.name), ["Days 1 to 30", "Days 31 to 60", "Days 61 to 90"]);
  assert.deepEqual(planned.phases.map((phase) => phase.gaps.map((gap) => gap.rank)), [[1, 2, 3], [4, 5, 6], [7, 8, 9]]);
  assert.equal(planned.later.length, 10);
  assert.equal(planned.later[0].rank, 10);
});

test("a plan with few gaps fills the early blocks first and leaves the rest empty", () => {
  const planned = S.plan(small([0, 0, 1, 1, 3]).gaps);
  assert.deepEqual(planned.phases.map((phase) => phase.gaps.length), [3, 1, 0]);
  assert.deepEqual(planned.later, []);
});

test("a plan with no gaps, or with something that is not a list, is empty", () => {
  [[], null, undefined, "gaps"].forEach((value) => {
    const planned = S.plan(value);
    assert.deepEqual(planned.phases.map((phase) => phase.gaps.length), [0, 0, 0]);
    assert.deepEqual(planned.later, []);
  });
});

test("the module has no DOM and no network in it", () => {
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "score.js"), "utf8");
  assert.doesNotMatch(source, /document|window|navigator|location|fetch|XMLHttpRequest/);
});
