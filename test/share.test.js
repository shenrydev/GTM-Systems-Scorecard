// Tests for the link that carries the answers, in share.js.
const test = require("node:test");
const assert = require("node:assert/strict");

const Share = require("../share.js");
const S = require("../score.js");
const { AREAS, QUESTIONS, EXAMPLE } = require("../questions.js");

const COUNT = QUESTIONS.length;
const body = (char) => "a=" + char.repeat(COUNT);

test("the example's answers become 30 characters after a=", () => {
  assert.equal(Share.encode(EXAMPLE.answers), "a=12101310022123112n1x301120n102");
});

test("the example survives the round trip", () => {
  assert.deepEqual(Share.decode(Share.encode(EXAMPLE.answers), COUNT), EXAMPLE.answers);
});

test("a round trip gives the same scores", () => {
  const before = S.score(AREAS, QUESTIONS, EXAMPLE.answers);
  const after = S.score(AREAS, QUESTIONS, Share.decode("#" + Share.encode(EXAMPLE.answers), COUNT));
  assert.equal(after.overall.percent, before.overall.percent);
  assert.deepEqual(after.gaps.map((gap) => gap.question.id), before.gaps.map((gap) => gap.question.id));
});

test("unanswered questions survive the round trip as unanswered", () => {
  const answers = QUESTIONS.map((question, index) => (index % 3 === 0 ? null : index % 4));
  assert.deepEqual(Share.decode(Share.encode(answers), COUNT), answers);
});

test("every kind of answer survives in every position", () => {
  [0, 1, 2, 3, "n", "x", null].forEach((kind) => {
    for (let i = 0; i < COUNT; i++) {
      const answers = QUESTIONS.map(() => null);
      answers[i] = kind;
      assert.deepEqual(Share.decode(Share.encode(answers), COUNT), answers);
    }
  });
});

test("no answers at all still makes a link that opens to no answers", () => {
  const empty = QUESTIONS.map(() => null);
  assert.equal(Share.encode(empty), body("-"));
  assert.deepEqual(Share.decode(body("-"), COUNT), empty);
});

test("a leading # is allowed, since that is how the browser hands it over", () => {
  assert.deepEqual(Share.decode("#" + body("2"), COUNT), QUESTIONS.map(() => 2));
});

test("the link holds only the characters 0 to 3, n, x and the blank mark", () => {
  assert.match(Share.encode(EXAMPLE.answers), /^a=[0-3nx-]{30}$/);
});

test("an answer that is not valid is written as unanswered, never as its own text", () => {
  const encoded = Share.encode(["<script>", 9, "nx", {}, undefined].concat(QUESTIONS.slice(5).map(() => 1)));
  assert.equal(encoded.slice(0, 7), "a=-----");
  assert.match(encoded, /^a=[0-3nx-]{30}$/);
});

test("the link does not grow with anything but the number of questions", () => {
  assert.equal(Share.encode(EXAMPLE.answers).length, 2 + COUNT);
});

for (const [name, fragment] of [
  ["an empty fragment", ""],
  ["a bare #", "#"],
  ["a missing prefix", "1".repeat(30)],
  ["a different key", "b=" + "1".repeat(30)],
  ["an upper case key", "A=" + "1".repeat(30)],
  ["one answer too few", "a=" + "1".repeat(29)],
  ["one answer too many", "a=" + "1".repeat(31)],
  ["a level of 4", "a=4" + "1".repeat(29)],
  ["a level of 9", "a=" + "1".repeat(29) + "9"],
  ["an upper case N", "a=N" + "1".repeat(29)],
  ["a space", "a= " + "1".repeat(29)],
  ["a line break at the end", "a=" + "1".repeat(29) + "\n"],
  ["a line break after 30 good answers", "a=" + "1".repeat(30) + "\n"],
  ["a percent escape", "a=%31" + "1".repeat(27)],
  ["a second pair", "a=" + "1".repeat(26) + "&b=1"],
  ["two # marks", "##a=" + "1".repeat(28)],
  ["a script tag", "a=<script>alert(1)</script>123"],
  ["a script tag padded to the right length", "a=<img src=x onerror=alert(1)>12"],
  ["a javascript address", "javascript:alert(1)//" + "1".repeat(11)],
  ["a prototype key", "__proto__=" + "1".repeat(22)],
  ["a prototype key as the answers", "a=__proto__" + "1".repeat(21)],
  ["full width digits", "a=" + "\uff11".repeat(30)],
  ["other digits that look like numbers", "a=" + "\u0661".repeat(30)],
  ["a null character", "a=" + "1".repeat(29) + "\u0000"],
  ["the old style of key and value pairs", "crm-duplicates=1&ai-undo=2"],
  ["a very long fragment", "a=" + "1".repeat(100000)],
]) {
  test(`a link with ${name} is ignored`, () => {
    assert.equal(Share.decode(fragment, COUNT), null);
    assert.equal(Share.decode("#" + fragment, COUNT), null);
  });
}

test("something that is not text is ignored", () => {
  [null, undefined, 12, {}, [], ["a=" + "1".repeat(30)], true].forEach((value) => assert.equal(Share.decode(value, COUNT), null));
});

test("a link made for a different number of questions is ignored", () => {
  assert.equal(Share.decode("a=" + "1".repeat(29), 30), null);
  assert.deepEqual(Share.decode("a=" + "1".repeat(29), 29), new Array(29).fill(1));
});

test("a count that makes no sense is refused", () => {
  [0, -1, NaN, undefined, null, 100000, "thirty"].forEach((count) => assert.equal(Share.decode(body("1"), count), null));
});

test("what comes back holds only the seven fixed values, whatever went in", () => {
  const decoded = Share.decode("a=0123nx-0123nx-0123nx-0123nx-01", COUNT);
  assert.equal(decoded.length, 30);
  decoded.forEach((answer) => assert.ok([0, 1, 2, 3, "n", "x", null].includes(answer)));
});

test("a fragment over the length limit is refused before it is read", () => {
  assert.equal(Share.MAX_LENGTH, 200);
  assert.equal(Share.decode("a=" + "1".repeat(199), 199), null);
});

test("the module has no DOM and no network in it", () => {
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "share.js"), "utf8");
  assert.doesNotMatch(source, /document|window|navigator|location|history|fetch|XMLHttpRequest/);
});
