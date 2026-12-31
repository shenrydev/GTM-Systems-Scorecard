// Tests for combining several people's answers: the reader for several
// pasted lines in share.js, combine() in score.js, and the combined summary
// and CSV rows in report.js.
const test = require("node:test");
const assert = require("node:assert/strict");

const Share = require("../share.js");
const S = require("../score.js");
const Report = require("../report.js");
const Csv = require("../csv.js");
const { AREAS, QUESTIONS, EXAMPLE } = require("../questions.js");

const N = QUESTIONS.length;
const EXAMPLE_LINK = "a=12101310022123112n1x301120n102";
const OLD_LINK = "a=0110n110021123211n0x201130n00-";
const lines = (text) => Share.decodeLines(text, N, S.MIN_PEOPLE, S.MAX_PEOPLE);
const exampleText = EXAMPLE.people.map((person) => person[0] + " " + person[1]).join("\n");
const combineText = (text) => S.combine(AREAS, QUESTIONS, lines(text).runs);
const team = combineText(exampleText);
const context = (company) => ({ company, answerText: S.answerText });

// A tiny set of areas and questions, so the counts can be checked by hand.
const smallAreas = [
  { id: "a", name: "Area A", short: "A" },
  { id: "b", name: "Area B", short: "B" },
];
const q = (id, area) => ({ id, area, text: id + "?", levels: ["L0.", "L1.", "L2.", "L3."], good: "Good.", step: "Step.", weight: 2 });
const smallQuestions = [q("a1", "a"), q("a2", "a"), q("b1", "b"), q("b2", "b")];
const small = (...sets) => S.combine(smallAreas, smallQuestions, sets.map((answers, index) => ({ label: "P" + (index + 1), answers })));

// The reader for several lines.

test("the limits are fixed: 2 to 12 people, 30000 characters of text and 40 characters for a name", () => {
  assert.equal(S.MIN_PEOPLE, 2);
  assert.equal(S.MAX_PEOPLE, 12);
  assert.equal(Share.MAX_LINES_TEXT, 30000);
  assert.equal(Share.MAX_LABEL, 40);
});

test("each line is read as an optional name and a link, and an unnamed line gets an empty name", () => {
  const read = lines("Ana https://shenrydev.github.io/GTM-Systems-Scorecard/#" + EXAMPLE_LINK + "\n" + OLD_LINK + "\nHead of sales: #" + EXAMPLE_LINK);
  assert.equal(read.error, undefined);
  assert.deepEqual(read.runs.map((run) => run.label), ["Ana", "", "Head of sales"]);
  assert.deepEqual(read.runs[0].answers, EXAMPLE.answers);
  assert.deepEqual(read.runs[0].answers, read.runs[2].answers);
  assert.equal(read.runs[1].answers[29], null);
});

test("a link saved before this feature existed is a valid line, whole or from a= on", () => {
  const read = lines("https://shenrydev.github.io/GTM-Systems-Scorecard/#" + OLD_LINK + "\n" + EXAMPLE_LINK);
  assert.equal(read.runs.length, 2);
  assert.deepEqual(read.runs[0].answers, Share.decode(OLD_LINK, N));
  assert.deepEqual(read.runs[1].answers, Share.decode(EXAMPLE_LINK, N));
});

test("blank lines are skipped, and Windows, old Mac and Unix line ends all work", () => {
  for (const end of ["\n", "\r\n", "\r"]) {
    const read = lines(end + "  " + end + "Ana " + EXAMPLE_LINK + end + end + "\tBen\t" + OLD_LINK + "  " + end);
    assert.deepEqual(read.runs.map((run) => run.label), ["Ana", "Ben"], JSON.stringify(end));
  }
});

test("a colon, comma or equals sign after the name is dropped, and spaces inside a name are kept as one", () => {
  const read = lines("Ana: " + EXAMPLE_LINK + "\nBen , " + EXAMPLE_LINK + "\nCy = " + EXAMPLE_LINK + "\nDee   van  Ess " + EXAMPLE_LINK);
  assert.deepEqual(read.runs.map((run) => run.label), ["Ana", "Ben", "Cy", "Dee van Ess"]);
});

test("too few lines, too many lines and too much text are each refused", () => {
  assert.deepEqual(lines(""), { error: "few", line: 0 });
  assert.deepEqual(lines("\n \n"), { error: "few", line: 0 });
  assert.deepEqual(lines(EXAMPLE_LINK), { error: "few", line: 0 });
  assert.equal(lines(Array(12).fill(EXAMPLE_LINK).join("\n")).runs.length, 12);
  assert.deepEqual(lines(Array(13).fill(EXAMPLE_LINK).join("\n")), { error: "many", line: 0 });
  assert.deepEqual(lines(EXAMPLE_LINK + "\n" + EXAMPLE_LINK + "\n" + " ".repeat(30000)), { error: "long", line: 0 });
  assert.deepEqual(lines("a=" + "1".repeat(1000000)), { error: "long", line: 0 });
});

test("text that is not text is refused", () => {
  [null, undefined, 12, {}, [EXAMPLE_LINK, EXAMPLE_LINK]].forEach((value) => assert.deepEqual(lines(value), { error: "long", line: 0 }));
});

test("odd limits are refused and never read as no limit", () => {
  const text = EXAMPLE_LINK + "\n" + EXAMPLE_LINK;
  [[0, 12], [2, 1], [NaN, 12], [2, NaN], [undefined, undefined], ["a", "b"]].forEach(([min, max]) => {
    assert.equal(Share.decodeLines(text, N, min, max).runs, undefined, `${min} ${max}`);
  });
});

for (const [name, bad] of [
  ["a script tag", "<script>alert(1)</script>"],
  ["a script tag where the answers go", "https://shenrydev.github.io/GTM-Systems-Scorecard/#a=<script>alert(document.domain)</script>"],
  ["a javascript address", "javascript:alert(document.cookie)"],
  ["a javascript address in front of real answers", "javascript:alert(1)//#" + EXAMPLE_LINK],
  ["a data address in front of real answers", "data:text/html,<b>x</b>#" + EXAMPLE_LINK],
  ["markup in front of real answers", '"><svg/onload=alert(1)>#' + EXAMPLE_LINK],
  ["a prototype key", "__proto__[polluted]=1"],
  ["31 answers", "a=" + "1".repeat(31)],
  ["29 answers", "a=" + "1".repeat(29)],
  ["a level that does not exist", "a=" + "4".repeat(30)],
  ["a link to some other page", "https://bad.example/steal?x=1"],
  ["a spreadsheet formula", '=HYPERLINK("http://bad.example","x")'],
  ["a name with no link after it", "Ana"],
  ["a link with text after it", EXAMPLE_LINK + " Ana"],
]) {
  test(`one line that is ${name} refuses the whole paste and says which line`, () => {
    assert.deepEqual(lines(EXAMPLE_LINK + "\n" + bad + "\n" + EXAMPLE_LINK), { error: "link", line: 2 });
    assert.deepEqual(lines(bad + "\n" + EXAMPLE_LINK + "\n" + EXAMPLE_LINK), { error: "link", line: 1 });
    assert.deepEqual(lines("Ana " + EXAMPLE_LINK + "\n\n\nBen " + EXAMPLE_LINK + "\n" + bad), { error: "link", line: 3 });
    assert.equal(({}).polluted, undefined);
  });
}

test("a line whose link has no answers refuses the whole paste", () => {
  assert.deepEqual(lines(EXAMPLE_LINK + "\nAna a=" + "-".repeat(30)), { error: "empty", line: 2 });
});

test("a name over 40 characters refuses the whole paste, and one of exactly 40 is kept", () => {
  assert.deepEqual(lines(EXAMPLE_LINK + "\n" + "N".repeat(41) + " " + EXAMPLE_LINK), { error: "label", line: 2 });
  assert.equal(lines(EXAMPLE_LINK + "\n" + "N".repeat(40) + " " + EXAMPLE_LINK).runs[1].label, "N".repeat(40));
  assert.deepEqual(lines(EXAMPLE_LINK + "\nA\u0000B " + EXAMPLE_LINK), { error: "label", line: 2 });
  assert.deepEqual(lines(EXAMPLE_LINK + "\nA\u2028B " + EXAMPLE_LINK), { error: "label", line: 2 });
});

test("the reader passes on only the fixed answer values, whatever the name holds", () => {
  const read = lines("<img src=x onerror=alert(1)> " + EXAMPLE_LINK + "\n__proto__ " + EXAMPLE_LINK);
  assert.deepEqual(read.runs.map((run) => run.label), ["<img src=x onerror=alert(1)>", "__proto__"]);
  read.runs.forEach((run) => run.answers.forEach((answer) => assert.ok([0, 1, 2, 3, "n", "x", null].includes(answer))));
  assert.deepEqual(Object.keys(read), ["runs"]);
  read.runs.forEach((run) => assert.deepEqual(Object.keys(run), ["label", "answers"]));
});

test("the reader has no DOM and no network in it, and sends each link through the strict reader", () => {
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "share.js"), "utf8");
  assert.doesNotMatch(source, /document|window|navigator|location|fetch|XMLHttpRequest/);
  assert.match(source, /var answers = decodePasted\(link, count\);\s+if \(answers === null\) return \{ error: "link", line: i \+ 1 \};/);
});

// combine()

test("fewer than two sets, more than twelve, or something that is not a list gives nothing", () => {
  const run = { label: "A", answers: EXAMPLE.answers };
  assert.equal(S.combine(AREAS, QUESTIONS, []), null);
  assert.equal(S.combine(AREAS, QUESTIONS, [run]), null);
  assert.equal(S.combine(AREAS, QUESTIONS, Array(13).fill(run)), null);
  assert.equal(S.combine(AREAS, QUESTIONS, Array(12).fill(run)).people.length, 12);
  [null, undefined, "runs", { length: 3 }, 3].forEach((value) => assert.equal(S.combine(AREAS, QUESTIONS, value), null));
});

test("each question counts how many people gave each answer, in the order 0, 1, 2, 3, Not sure, Does not apply", () => {
  const out = small([0, 1, 2, 3], [0, "n", "x", null], [0, 1, "x", null]);
  assert.deepEqual(S.ANSWER_ORDER, [0, 1, 2, 3, "n", "x"]);
  assert.deepEqual(out.questions.map((entry) => entry.counts), [
    [3, 0, 0, 0, 0, 0],
    [0, 2, 0, 0, 1, 0],
    [0, 0, 1, 0, 0, 2],
    [0, 0, 0, 1, 0, 0],
  ]);
  assert.deepEqual(out.questions.map((entry) => entry.blank), [0, 0, 0, 2]);
  assert.deepEqual(out.questions.map((entry) => entry.answered), [3, 3, 3, 1]);
  out.questions.forEach((entry) => assert.equal(entry.counts.reduce((sum, count) => sum + count, 0) + entry.blank, 3));
  assert.deepEqual(out.questions[1].groups, [
    { answer: 1, labels: ["P1", "P3"] },
    { answer: "n", labels: ["P2"] },
  ]);
  assert.deepEqual(out.questions[1].answers, [1, "n", 1]);
});

test("people disagree when two or more answered and not all gave the same answer", () => {
  const out = small([0, 1, 2, 3], [0, "n", "x", null], [0, 1, "x", null]);
  assert.deepEqual(out.questions.map((entry) => entry.disagree), [false, true, true, false]);
  // Everyone gave the same answer to a1. Only one person answered b2, which is neither.
  assert.equal(out.agreed, 1);
  assert.deepEqual(out.disagreements.map((entry) => entry.question.id), ["a2", "b1"]);
});

test("Not sure against the lowest level is a disagreement with no gap in points, and a blank is never one", () => {
  const out = small([0, 2, null, 3], ["n", 2, 1, null]);
  assert.deepEqual(out.questions.map((entry) => entry.disagree), [true, false, false, false]);
  assert.deepEqual([out.questions[0].low, out.questions[0].high, out.questions[0].spread], [0, 0, 0]);
  assert.equal(out.agreed, 1);
});

test("the gap in points leaves Does not apply out and counts Not sure as 0", () => {
  const out = small([3, "x", "x", "n"], [1, 2, "x", 3], ["n", "x", "x", 1]);
  assert.deepEqual(out.questions.map((entry) => [entry.low, entry.high, entry.spread]), [
    [0, 3, 3],
    [2, 2, 0],
    [null, null, 0],
    [0, 3, 3],
  ]);
  // All three said Does not apply to b1, which is agreement.
  assert.deepEqual(out.questions.map((entry) => entry.disagree), [true, true, false, true]);
});

test("disagreements are listed widest gap in points first, then in question order", () => {
  const out = small([0, 0, 0, 0], [1, 3, 2, 3], [0, 0, 0, 0]);
  assert.deepEqual(out.disagreements.map((entry) => [entry.question.id, entry.spread]), [["a2", 3], ["b2", 3], ["b1", 2], ["a1", 1]]);
  const again = small([0, 0, 0, 0], [1, 3, 2, 3], [0, 0, 0, 0]);
  assert.deepEqual(again.disagreements.map((entry) => entry.index), out.disagreements.map((entry) => entry.index));
});

test("each area and the overall score get the lowest and highest among the people who have a score", () => {
  // Area A: 3 of 6 is 50%, 6 of 6 is 100%, and nothing answered. Area B: 0%, 0% and 33%.
  const out = small([0, 3, 0, 0], [3, 3, "n", null], [null, null, 1, "x"]);
  assert.deepEqual(out.areas, [
    { low: 50, high: 100, spread: 50, scored: 2, id: "a", name: "Area A" },
    { low: 0, high: 33, spread: 33, scored: 3, id: "b", name: "Area B" },
  ]);
  assert.deepEqual(out.people.map((person) => person.overall.percent), [25, 67, 33]);
  assert.deepEqual(out.overall, { low: 25, high: 67, spread: 42, scored: 3 });
  assert.deepEqual(out.people.map((person) => person.overall.answered), [4, 3, 2]);
});

test("an area nobody has a score in has no range, not 0", () => {
  const out = small([1, 1, null, null], [2, 2, "x", "x"]);
  assert.deepEqual([out.areas[1].low, out.areas[1].high, out.areas[1].spread, out.areas[1].scored], [null, null, null, 0]);
  assert.equal(Report.rangeText(out.areas[1]), "No score yet");
  assert.equal(Report.rangeText(out.areas[0]), "33% to 67%");
  assert.equal(Report.rangeText({ low: 40, high: 40 }), "40%");
});

test("a set with no name is called Person and its place in the list", () => {
  const out = S.combine(smallAreas, smallQuestions, [{ answers: [1] }, { label: "", answers: [2] }, { label: "Ana", answers: [3] }, { label: 7, answers: [0] }]);
  assert.deepEqual(out.people.map((person) => person.label), ["Person 1", "Person 2", "Ana", "Person 4"]);
});

test("answers are checked against the fixed values, so anything else counts as blank", () => {
  const out = S.combine(smallAreas, smallQuestions, [{ label: "A", answers: [4, "<b>", {}, "3"] }, { label: "B", answers: "0123" }, null]);
  assert.deepEqual(out.people.map((person) => person.answers), [[null, null, null, 3], [null, null, null, null], [null, null, null, null]]);
  assert.deepEqual(out.questions.map((entry) => entry.blank), [3, 3, 3, 2]);
  assert.equal(out.disagreements.length, 0);
});

test("a name that is a built-in key is only ever a value in a list", () => {
  const out = S.combine(smallAreas, smallQuestions, [{ label: "__proto__", answers: [0, 0, 0, 0] }, { label: "constructor", answers: [1, 0, 0, 0] }]);
  assert.deepEqual(out.questions[0].groups, [{ answer: 0, labels: ["__proto__"] }, { answer: 1, labels: ["constructor"] }]);
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(Object.prototype, "labels"), false);
});

test("combining does not change the sets it was given", () => {
  const runs = lines(exampleText).runs;
  const before = JSON.stringify(runs);
  S.combine(AREAS, QUESTIONS, runs);
  assert.equal(JSON.stringify(runs), before);
});

test("two copies of the same answers agree on every question, with no range anywhere", () => {
  const out = combineText("A " + EXAMPLE_LINK + "\nB " + EXAMPLE_LINK);
  assert.equal(out.disagreements.length, 0);
  assert.equal(out.agreed, 30);
  out.areas.forEach((area) => assert.equal(area.spread, 0));
  assert.equal(Report.teamOverallText(out), "2 people. Overall scores run from 39%. People disagree on 0 of 30 questions and agree on 30.");
});

// The made-up example.

test("the three made-up people are valid links, the first one the example itself", () => {
  assert.equal(EXAMPLE.people.length, 3);
  EXAMPLE.people.forEach((person) => {
    assert.match(person[0], /^[A-Za-z ]{3,40}$/);
    assert.match(person[1], /^a=[0-3nx]{30}$/);
  });
  assert.equal(EXAMPLE.people[0][1], Share.encode(EXAMPLE.answers));
  assert.equal(new Set(EXAMPLE.people.map((person) => person[1])).size, 3);
});

test("the example set: three people two points apart overall who disagree on 11 questions", () => {
  assert.deepEqual(team.people.map((person) => [person.label, person.overall.percent, person.overall.level.name, person.overall.answered]), [
    ["Ops lead", 39, "Ad hoc", 30],
    ["Sales lead", 40, "Managed", 30],
    ["Marketing lead", 40, "Managed", 30],
  ]);
  assert.deepEqual(team.overall, { low: 39, high: 40, spread: 1, scored: 3 });
  assert.deepEqual(team.areas.map((area) => [area.name, area.low, area.high, area.spread]), [
    ["CRM data quality", 33, 33, 0],
    ["Lead routing and speed to lead", 40, 53, 13],
    ["Pipeline and forecasting", 60, 73, 13],
    ["Reporting and attribution", 33, 33, 0],
    ["Tools and automation", 40, 47, 7],
    ["AI and agent readiness", 7, 27, 20],
  ]);
  assert.equal(team.disagreements.length, 11);
  assert.equal(team.agreed, 19);
  assert.deepEqual(team.disagreements.map((entry) => [entry.question.id, entry.spread]), [
    ["routing-response-time", 2],
    ["ai-written-jobs", 2],
    ["crm-duplicates", 1],
    ["crm-stale-records", 1],
    ["pipeline-stage-criteria", 1],
    ["pipeline-handoff", 1],
    ["reporting-one-source", 1],
    ["reporting-attribution", 1],
    ["tools-change-control", 1],
    ["ai-data-readiness", 1],
    ["ai-written-rules", 0],
  ]);
  assert.equal(Report.teamOverallText(team), "3 people. Overall scores run from 39% to 40%. People disagree on 11 of 30 questions and agree on 19.");
});

// The combined summary.

const summary = Report.buildTeamSummary(team, context("Larkspur Freight (made-up example)"));
const section = (text, heading) => {
  const start = text.indexOf("### " + heading);
  assert.ok(start >= 0, `no section called ${heading}`);
  const end = text.indexOf("\n### ", start + 1);
  return text.slice(start, end === -1 ? undefined : end);
};

test("the combined summary starts with a title, the company and the self-assessment line", () => {
  const top = summary.split("\n");
  assert.equal(top[0], "## GTM Systems Scorecard, several people's answers: Larkspur Freight (made-up example)");
  assert.match(summary, /It is not a benchmark against other companies\./);
  assert.equal(Report.buildTeamSummary(team, context("")).split("\n")[0], "## GTM Systems Scorecard, several people's answers");
  assert.ok(summary.includes("- **People:** 3\n- **Overall score, lowest to highest:** 39% to 40%\n- **Questions where people disagree:** 11 of 30\n- **Questions where everyone who answered agrees:** 19\n"));
});

test("the combined summary has a table of each person's score and a table of the range in each area", () => {
  const rowsOf = (heading) => section(summary, heading).split("\n").filter((line) => line.startsWith("|"));
  assert.deepEqual(rowsOf("Each person's score"), [
    "| Person | Overall score | Answered |",
    "| --- | --- | --- |",
    "| Ops lead | 39%, Ad hoc | 30 of 30 |",
    "| Sales lead | 40%, Managed | 30 of 30 |",
    "| Marketing lead | 40%, Managed | 30 of 30 |",
  ]);
  assert.deepEqual(rowsOf("Score range by area"), [
    "| Area | Lowest | Highest | Range |",
    "| --- | --- | --- | --- |",
    "| CRM data quality | 33% | 33% | 0 |",
    "| Lead routing and speed to lead | 40% | 53% | 13 |",
    "| Pipeline and forecasting | 60% | 73% | 13 |",
    "| Reporting and attribution | 33% | 33% | 0 |",
    "| Tools and automation | 40% | 47% | 7 |",
    "| AI and agent readiness | 7% | 27% | 20 |",
    "| Overall | 39% | 40% | 1 |",
  ]);
  assert.match(section(summary, "Score range by area"), /A range is the highest score minus the lowest, in percentage points/);
});

test("the disagreement table has one row for each disagreement, in order, with the count of each answer", () => {
  const part = section(summary, "Where people disagree");
  assert.ok(part.includes(Report.TEAM_RULE));
  const table = part.split("\n").filter((line) => line.startsWith("|"));
  assert.equal(table[0], "| Question | Area | 0 points | 1 point | 2 points | 3 points | Not sure | Does not apply | Not answered | Points |");
  assert.equal(table[1], "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  assert.equal(table.length, 13);
  assert.equal(table[2], "| Do you know how long a new lead waits for a first response? | Lead routing and speed to lead | 0 | 2 | 0 | 1 | 0 | 0 | 0 | 1 to 3 |");
  assert.equal(table[12], "| Is there a written rule for what an AI agent or an automation may read and change? | AI and agent readiness | 2 | 0 | 0 | 0 | 1 | 0 | 0 | 0 |");
  table.forEach((line) => assert.equal(line.split(" | ").length, 10, line));
});

test("who said what lists each answer given with how many people and their names", () => {
  const part = section(summary, "Who said what").split("\n");
  assert.equal(part.filter((line) => /^\d+\. \*\*/.test(line)).length, 11);
  const at = part.indexOf("1. **Do you know how long a new lead waits for a first response?** (Lead routing and speed to lead)");
  assert.ok(at > 0);
  assert.equal(part[at + 1], "   - 2 people: It was measured once, or is estimated from memory. (Ops lead, Marketing lead)");
  assert.match(part[at + 2], /^ {3}- 1 person: It is worked out for each lead from timestamps.* \(Sales lead\)$/);
  // From the tenth item on the number is wider, and the lines under it are indented to match.
  const tenth = part.findIndex((line) => line.startsWith("10. **"));
  assert.match(part[tenth + 1], /^ {4}- \d (person|people): /);
});

test("a set with no disagreement says so and has no disagreement table", () => {
  const text = Report.buildTeamSummary(combineText("A " + EXAMPLE_LINK + "\nB " + EXAMPLE_LINK), context(""));
  assert.match(text, /### Where people disagree\n\nNobody disagrees on a question that two or more people answered\.\n$/);
  assert.doesNotMatch(text, /Who said what|\| Question \|/);
});

const HOSTILE = ['=HYPERLINK("http://bad.example","x")', "<img src=x onerror=alert(1)>", "[click](javascript:alert(1)) | **b** `c`", "bob@evil.example www.bad.example", "@SUM(1+1)"];
const hostileTeam = combineText(HOSTILE.map((name, index) => name + " a=" + String(index % 4).repeat(30)).join("\n"));

test("a hostile name is escaped everywhere it appears in the combined summary", () => {
  assert.deepEqual(hostileTeam.people.map((person) => person.label), HOSTILE);
  const text = Report.buildTeamSummary(hostileTeam, context(""));
  assert.doesNotMatch(text, /<img|<\/|[^\\]\]\(javascript|\*\*b\*\*|`c`|https?:\/\/|[a-z]@[a-z]|www\.bad/);
  assert.ok(text.includes('| =HYPERLINK("http\\://bad.example","x") | 0%, Ad hoc | 30 of 30 |'));
  assert.ok(text.includes("| &lt;img src=x onerror=alert(1)&gt; | 33%, Ad hoc | 30 of 30 |"));
  assert.ok(text.includes("| \\[click\\](javascript:alert(1)) \\| \\*\\*b\\*\\* \\`c\\` | 67%, Measured | 30 of 30 |"));
  assert.ok(text.includes("| bob@<!-- -->evil.example www\\.bad.example | 100%, Engineered | 30 of 30 |"));
  // A name cannot add a row or a column to a table.
  text.split("\n").filter((line) => line.startsWith("| ") && / of 30 \|$/.test(line)).forEach((line) => assert.equal(line.replace(/\\\|/g, "").split(" | ").length, 3, line));
  assert.equal(text.split("\n").length, Report.buildTeamSummary(combineText(HOSTILE.map((name, index) => "N" + index + " a=" + String(index % 4).repeat(30)).join("\n")), context("")).split("\n").length);
});

// The combined CSV.

const rows = Report.buildTeamCsvRows(team, context("Larkspur Freight (made-up example)"));

test("the combined CSV has a header, one row for each question and a column for each person", () => {
  assert.deepEqual(Report.TEAM_CSV_HEADERS, [
    "Company",
    "Area",
    "Area score lowest %",
    "Area score highest %",
    "Question",
    "People who answered",
    "0 points",
    "1 point",
    "2 points",
    "3 points",
    "Not sure",
    "Does not apply",
    "Not answered",
    "People disagree",
    "Lowest points",
    "Highest points",
  ]);
  assert.equal(rows.length, 31);
  assert.deepEqual(rows[0], Report.TEAM_CSV_HEADERS.concat(["Answer from Ops lead", "Answer from Sales lead", "Answer from Marketing lead"]));
  rows.forEach((row) => assert.equal(row.length, 19));
});

test("a combined CSV row holds the area range, the counts, the flag and each person's answer in words", () => {
  const at = (id) => rows[1 + QUESTIONS.findIndex((question) => question.id === id)];
  assert.deepEqual(at("routing-response-time"), [
    "Larkspur Freight (made-up example)",
    "Lead routing and speed to lead",
    40,
    53,
    "Do you know how long a new lead waits for a first response?",
    3,
    0, 2, 0, 1, 0, 0, 0,
    "Yes",
    1,
    3,
    "It was measured once, or is estimated from memory.",
    "It is worked out for each lead from timestamps, with the median and the slowest tenth, and reviewed every week.",
    "It was measured once, or is estimated from memory.",
  ]);
  assert.deepEqual(at("reporting-partner-payouts").slice(5, 19), [3, 0, 0, 0, 0, 0, 3, 0, "No", "", "", "Does not apply", "Does not apply", "Does not apply"]);
  assert.equal(rows.slice(1).filter((row) => row[13] === "Yes").length, 11);
  assert.equal(rows.slice(1).filter((row) => row[13] === "No").length, 19);
});

test("a question fewer than two people answered has no flag, and a blank is written as Not answered", () => {
  const out = Report.buildTeamCsvRows(combineText("a=1" + "-".repeat(29) + "\na=-2" + "-".repeat(28)), context(""));
  assert.deepEqual(out[1].slice(5), [1, 0, 1, 0, 0, 0, 0, 1, "", 1, 1, QUESTIONS[0].levels[1], "Not answered"]);
  assert.deepEqual(out[3].slice(5), [0, 0, 0, 0, 0, 0, 0, 2, "", "", "", "Not answered", "Not answered"]);
  assert.deepEqual(out[0].slice(16), ["Answer from Person 1", "Answer from Person 2"]);
});

test("no cell of the combined CSV starts a formula once written, hostile names included", () => {
  const out = Report.buildTeamCsvRows(hostileTeam, context('=HYPERLINK("http://bad.example","Acme")'));
  // Every name sits behind fixed words, so a name can never be the start of a cell.
  out[0].slice(16).forEach((cell, index) => assert.equal(cell, "Answer from " + HOSTILE[index]));
  const text = Csv.serialize(out);
  const parsed = [];
  let cell = "";
  let quoted = false;
  let row = [];
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") (row.push(cell), (cell = ""));
    else if (char === "\r" && text[i + 1] === "\n") (row.push(cell), parsed.push(row), (row = []), (cell = ""), i++);
    else cell += char;
  }
  row.push(cell);
  parsed.push(row);
  assert.equal(parsed.length, 31);
  parsed.forEach((cells) => {
    assert.equal(cells.length, 21);
    cells.forEach((value) => assert.doesNotMatch(value, /^[=+\-@\t\r]/, value));
  });
  parsed.slice(1).forEach((cells) => assert.equal(cells[0], "'=HYPERLINK(\"http://bad.example\",\"Acme\")"));
});

test("the combined text claims no cause, no size of effect and no comparison with other companies", () => {
  const text = summary + Report.TEAM_RULE + Report.TEAM_RANGE_NOTE + Report.teamOverallText(team);
  assert.doesNotMatch(text, /industry|typical|on average|most companies|best in class|top quartile|\$\d|revenue (lift|gain)/i);
  assert.equal(text.match(/benchmark/g).length, 1);
});

// One combined set of answers, the plan made from it, and the link that
// carries the whole combined set.

const TOOLS = require("../questions.js").TOOLS;
const one = (rule, ...sets) => S.combineAnswers(small(...sets), rule);
const combinedOf = (rule) => ({ people: team.people.length, rule, result: S.score(AREAS, QUESTIONS, S.combineAnswers(team, rule)) });
const fullContext = (rule) => ({ company: "", tools: TOOLS, levels: S.LEVELS, answerText: S.answerText, combined: combinedOf(rule) });
const TEAM_LINK = "t=l;12101310022123112n1x301120n102:Ops%20lead;12101330023123212n1x301n20n001:Sales%20lead;2210031002212310211x30112nn103:Marketing%20lead";

test("there are two rules, and anything else counts as the lowest answer given", () => {
  assert.deepEqual(S.COMBINE_RULES, ["lowest", "common"]);
  const lowest = S.combineAnswers(team, "lowest");
  [undefined, null, "", "LOWEST", "most", 1, {}, "__proto__"].forEach((rule) => assert.deepEqual(S.combineAnswers(team, rule), lowest));
  assert.notDeepEqual(S.combineAnswers(team, "common"), lowest);
  [undefined, null, {}, [], "team", { questions: "x" }].forEach((value) => assert.equal(S.combineAnswers(value, "lowest"), null));
});

test("lowest answer given takes the lowest level anyone picked", () => {
  assert.deepEqual(one("lowest", [3, 2, 1, 0], [2, 2, 3, 3], [3, 1, 2, 1]), [2, 1, 1, 0]);
  assert.deepEqual(one("lowest", [3, 3, 3, 3], [3, 3, 3, 3]), [3, 3, 3, 3]);
});

test("under lowest, Not sure counts as 0 and gives way to a level statement that also scores 0", () => {
  // Not sure beside higher levels wins, since it scores 0.
  assert.deepEqual(one("lowest", ["n", 2, 3, 1], [3, "n", "n", "n"]), ["n", "n", "n", "n"]);
  // Not sure beside the lowest level: the statement is used.
  assert.deepEqual(one("lowest", ["n", 0, "n", "n"], [0, "n", "n", 0], ["n", "n", "n", 3]), [0, 0, "n", 0]);
});

test("under lowest, Does not apply is used only when everyone who answered gave it", () => {
  assert.deepEqual(one("lowest", ["x", "x", "x", "x"], ["x", 3, "n", null], ["x", "x", 2, null]), ["x", 3, "n", "x"]);
});

test("a question nobody answered stays blank under both rules, and a blank is not an answer", () => {
  ["lowest", "common"].forEach((rule) => {
    assert.deepEqual(one(rule, [null, null, 2, null], [null, 3, null, null]), [null, 3, 2, null]);
    assert.deepEqual(one(rule, [null, null, null, null], [null, null, null, null]), [null, null, null, null]);
  });
});

test("most common answer takes the answer most people gave", () => {
  assert.deepEqual(one("common", [3, 0, "n", "x"], [3, 0, "n", "x"], [0, 3, 2, 1]), [3, 0, "n", "x"]);
  assert.deepEqual(one("common", [2, 2, 2, 2], [2, 2, 2, 2], [2, 2, 2, 2]), [2, 2, 2, 2]);
});

test("under most common, a tie goes to the lower answer and Does not apply loses any tie", () => {
  assert.deepEqual(one("common", [3, 1, "n", "x"], [2, 3, 0, 3]), [2, 1, 0, 3]);
  assert.deepEqual(one("common", [3, "n", "x", "x"], [1, 1, "n", 0], [2, 2, 3, 2]), [1, "n", "n", 0]);
  // Two against two.
  assert.deepEqual(one("common", [3, "x", 2, 0], [3, "x", 2, 0], [1, 2, "n", "n"], [1, 2, "n", "n"]), [1, 2, "n", 0]);
});

test("each combined answer is one of the answers somebody gave to that question", () => {
  const sets = [];
  // A fixed run of made-up answers, so the test is the same every time.
  let seed = 7;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648);
  for (let round = 0; round < 40; round++) {
    const people = 2 + (next() % 11);
    const runs = [];
    for (let p = 0; p < people; p++) runs.push({ label: "", answers: QUESTIONS.map(() => [0, 1, 2, 3, "n", "x", null][next() % 7]) });
    sets.push(runs);
  }
  sets.forEach((runs) => {
    const combined = S.combine(AREAS, QUESTIONS, runs);
    ["lowest", "common"].forEach((rule) => {
      const answers = S.combineAnswers(combined, rule);
      assert.equal(answers.length, N);
      answers.forEach((answer, index) => {
        const given = runs.map((run) => run.answers[index]).filter((value) => value !== null);
        if (given.length === 0) return assert.equal(answer, null);
        assert.ok(given.includes(answer));
        const points = (value) => (value === "n" ? 0 : value);
        const counted = given.filter((value) => value !== "x");
        if (rule === "lowest" && counted.length > 0) assert.equal(points(answer), Math.min(...counted.map(points)));
        if (rule === "common") {
          const count = (value) => given.filter((item) => item === value).length;
          given.forEach((value) => assert.ok(count(answer) >= count(value)));
        }
      });
    });
  });
});

test("two people who gave the same answers combine to those answers under both rules", () => {
  const same = S.combine(AREAS, QUESTIONS, [{ label: "", answers: EXAMPLE.answers }, { label: "", answers: EXAMPLE.answers }]);
  assert.deepEqual(S.combineAnswers(same, "lowest"), EXAMPLE.answers);
  assert.deepEqual(S.combineAnswers(same, "common"), EXAMPLE.answers);
});

test("the three made-up people combine to 33% by the lowest answer and 38% by the most common", () => {
  const lowest = combinedOf("lowest").result;
  assert.equal(Share.encode(lowest.answers), "a=12100310022123102n1x301n20n001");
  assert.deepEqual([lowest.overall.percent, lowest.overall.level.name, lowest.overall.points, lowest.overall.available, lowest.gaps.length], [33, "Ad hoc", 29, 87, 20]);
  assert.deepEqual(lowest.areas.map((area) => area.percent), [27, 40, 60, 25, 40, 7]);
  const common = combinedOf("common").result;
  assert.equal(Share.encode(common.answers), "a=12101310022123112n1x301120n101");
  assert.deepEqual([common.overall.percent, common.overall.level.name, common.overall.points, common.overall.available, common.gaps.length], [38, "Ad hoc", 33, 87, 20]);
  assert.deepEqual(common.areas.map((area) => area.percent), [33, 40, 60, 33, 47, 13]);
  // Every area by the lowest answer is at or under the lowest person's score in it. The most common is not bound that way.
  lowest.areas.forEach((area, index) => assert.ok(area.percent <= team.areas[index].low, area.name));
  [lowest, common].forEach((result) => assert.deepEqual(result.topThree.map((gap) => gap.question.id), ["ai-written-rules", "ai-undo", "ai-approval"]));
});

test("each rule is stated in words, and the line about a combined result names the rule and the number of people", () => {
  assert.deepEqual(Object.keys(Report.COMBINE_RULES), ["lowest", "common"]);
  assert.equal(Report.COMBINE_RULES.lowest.name, "Lowest answer given");
  assert.equal(Report.COMBINE_RULES.common.name, "Most common answer");
  assert.match(Report.COMBINE_RULES.lowest.text, /^Each question takes the lowest answer anyone gave\. Not sure counts as 0 points/);
  assert.match(Report.COMBINE_RULES.common.text, /^Each question takes the answer most people gave\. A tie goes to the lower answer/);
  assert.equal(Report.combineRule("common"), Report.COMBINE_RULES.common);
  ["lowest", "", undefined, "__proto__", "constructor"].forEach((rule) => assert.equal(Report.combineRule(rule), Report.COMBINE_RULES.lowest));
  assert.equal(
    Report.combinedText(combinedOf("common")),
    "These are the combined answers of 3 people. Rule: most common answer. " + Report.COMBINE_RULES.common.text
  );
  assert.equal(Report.combinedOverallText(combinedOf("lowest")), "Combined overall score: 33%, Ad hoc, from 30 of 30 questions. 20 gaps.");
  assert.equal(Report.combinedOverallText(combinedOf("common")), "Combined overall score: 38%, Ad hoc, from 30 of 30 questions. 20 gaps.");
});

test("the 90 day plan from the combined answers says whose answers they are and by which rule, then reads like any plan", () => {
  const built = fullContext("lowest");
  const text = Report.buildPlan(built.combined.result, S.plan(built.combined.result.gaps), built);
  const head = text.split("\n");
  assert.equal(head[0], "## 90 day plan from the GTM Systems Scorecard");
  assert.equal(head[2], "These are the combined answers of 3 people. Rule: lowest answer given. " + Report.COMBINE_RULES.lowest.text);
  assert.equal(head[4], "Built from 30 of 30 questions answered. Overall score: 33%, Ad hoc.");
  assert.deepEqual(head.filter((line) => line.startsWith("### ")), ["### Days 1 to 30", "### Days 31 to 60", "### Days 61 to 90", "### After day 90"]);
  assert.equal(head.filter((line) => /^\d+\. /.test(line)).length, 20);
  // It is the plan those answers would give on their own, with one line added.
  const plain = Report.buildPlan(built.combined.result, S.plan(built.combined.result.gaps), Object.assign({}, built, { combined: undefined }));
  assert.equal(text, plain.replace("\n\nBuilt from", "\n\n" + head[2] + "\n\nBuilt from"));
  assert.doesNotMatch(text, /Ops lead|Sales lead|Marketing lead|Effort|Owner/);
  const other = fullContext("common");
  assert.match(Report.buildPlan(other.combined.result, S.plan(other.combined.result.gaps), other), /Rule: most common answer\. .*\n\nBuilt from 30 of 30 questions answered\. Overall score: 38%, Ad hoc\./);
});

test("the combined summary gains a section on the one combined set, and is unchanged without it", () => {
  const before = Report.buildTeamSummary(team, context(""));
  const after = Report.buildTeamSummary(team, fullContext("lowest"));
  assert.doesNotMatch(before, /One combined set of answers/);
  const added = after.slice(after.indexOf("\n### One combined set of answers"), after.indexOf("\n### Where people disagree"));
  assert.equal(after.replace(added, ""), before);
  assert.ok(added.includes("\nCombined overall score: 33%, Ad hoc, from 30 of 30 questions. 20 gaps.\n"));
  assert.ok(added.includes("| CRM data quality | 27% | Ad hoc |\n"));
  assert.ok(added.includes("| AI and agent readiness | 7% | Ad hoc |\n"));
  assert.ok(added.includes("**Top three to fix first, from the combined answers**\n\n1. **Is there a written rule for what an AI agent or an automation may read and change?** (AI and agent readiness)\n"));
  assert.doesNotMatch(after, /undefined|null|NaN|\[object|\n\n\n/);
});

test("the combined CSV gains two columns last of all, and every other cell stays where it was", () => {
  const before = Report.buildTeamCsvRows(team, context(""));
  const after = Report.buildTeamCsvRows(team, fullContext("common"));
  assert.deepEqual(Report.COMBINED_CSV_HEADERS, ["Combined answer", "Combined by"]);
  assert.deepEqual(after[0], before[0].concat(["Combined answer", "Combined by"]));
  after.forEach((row, index) => {
    assert.equal(row.length, before[index].length + 2);
    assert.deepEqual(row.slice(0, -2), before[index]);
  });
  assert.deepEqual(after[1].slice(-2), ["Duplicates are cleaned up by hand when someone complains.", "Most common answer"]);
  assert.equal(Report.buildTeamCsvRows(team, fullContext("lowest"))[30].slice(-1)[0], "Lowest answer given");
  Csv.serialize(after).split("\r\n").forEach((line) => assert.doesNotMatch(line, /(^|,)"?[=+\-@]/));
});

test("the three made-up people pack into a link of 137 characters and come back the same", () => {
  const packed = Share.encodeTeam("lowest", team.people);
  assert.deepEqual(packed, { text: TEAM_LINK, names: true, left: false });
  assert.equal(packed.text.length, 137);
  const read = Share.decodeTeam("#" + packed.text, N, S.MIN_PEOPLE, S.MAX_PEOPLE);
  assert.deepEqual(Object.keys(read), ["rule", "runs"]);
  assert.equal(read.rule, "lowest");
  assert.deepEqual(read.runs, lines(exampleText).runs);
  assert.deepEqual(S.combine(AREAS, QUESTIONS, read.runs), team);
  assert.equal(Share.decodeTeam(Share.encodeTeam("common", team.people).text, N, 2, 12).rule, "common");
  assert.equal(Share.encodeTeam("anything", team.people).text.slice(0, 4), "t=l;");
});

test("a combined set read from a link goes back through the reader for pasted lines and gives the same set", () => {
  const read = Share.decodeTeam(TEAM_LINK, N, 2, 12);
  const text = read.runs.map((run) => (run.label === "" ? "" : run.label + " ") + Share.encode(run.answers)).join("\n");
  assert.equal(text, exampleText);
  assert.deepEqual(combineText(text), team);
});

test("people with no name are left without one in the link, and twelve people fit", () => {
  const runs = Array.from({ length: 12 }, (unused, index) => ({ label: "", answers: QUESTIONS.map(() => index % 4) }));
  const packed = Share.encodeTeam("common", runs);
  assert.deepEqual([packed.names, packed.left], [false, false]);
  assert.match(packed.text, /^t=c(;[0-3]{30}){12}$/);
  assert.equal(packed.text.length, 375);
  assert.deepEqual(Share.decodeTeam(packed.text, N, 2, 12).runs, runs);
});

test("names that do not fit are left out of the link, and the result says so", () => {
  assert.equal(Share.MAX_TEAM_LENGTH, 2000);
  const long = Array.from({ length: 12 }, (unused, index) => ({ label: "田".repeat(39) + String.fromCharCode(65 + index), answers: EXAMPLE.answers }));
  const packed = Share.encodeTeam("lowest", long);
  assert.deepEqual([packed.names, packed.left], [false, true]);
  assert.match(packed.text, /^t=l(;[0-3nx-]{30}){12}$/);
  assert.deepEqual(Share.decodeTeam(packed.text, N, 2, 12).runs.map((run) => run.label), Array(12).fill(""));
  // Twelve names of forty plain letters do fit, and come back.
  const plain = long.map((run, index) => ({ label: "N".repeat(39) + String.fromCharCode(65 + index), answers: run.answers }));
  const fits = Share.encodeTeam("lowest", plain);
  assert.deepEqual([fits.names, fits.left], [true, false]);
  assert.ok(fits.text.length + 1 <= 2000);
  assert.deepEqual(Share.decodeTeam(fits.text, N, 2, 12).runs, plain);
  // Half of a character cannot be packed, so the names go.
  assert.deepEqual(Share.encodeTeam("lowest", [{ label: "\ud83d", answers: EXAMPLE.answers }, { label: "Ben", answers: EXAMPLE.answers }]).left, true);
});

test("names in another script or with marks survive the link", () => {
  const runs = ["José Núñez", "O'Brien (ops)", "田中 太郎", "Team 🚀", "a=b;c:d,e"].map((label) => ({ label, answers: EXAMPLE.answers }));
  const packed = Share.encodeTeam("lowest", runs);
  assert.match(packed.text, /^t=l(;[0-3nx-]{30}:[A-Za-z0-9_%-]+){5}$/);
  assert.deepEqual(Share.decodeTeam(packed.text, N, 2, 12).runs.map((run) => run.label), runs.map((run) => run.label));
});

const P = ";" + EXAMPLE_LINK.slice(2);
for (const [name, fragment] of [
  ["a script tag", "t=l;<script>alert(1)</script>"],
  ["a script tag as a name", "t=l" + P + ":<script>alert(1)</script>" + P],
  ["a rule that does not exist", "t=z" + P + P],
  ["no rule", "t=" + P + P],
  ["one person", "t=l" + P],
  ["thirteen people", "t=l" + P.repeat(13)],
  ["29 answers for one person", "t=l" + P + P.slice(0, -1)],
  ["31 answers for one person", "t=l" + P + P + "1"],
  ["a level that does not exist", "t=l" + P + ";" + "4".repeat(30)],
  ["a person with no answers", "t=l" + P + ";" + "-".repeat(30)],
  ["an empty name", "t=l" + P + ":" + P],
  ["a packed line break in a name", "t=l" + P + ":Ana%0ABen" + P],
  ["a packed null in a name", "t=l" + P + ":Ana%00" + P],
  ["a name with a raw space", "t=l" + P + ":Ana Ben" + P],
  ["a name with a space in front", "t=l" + P + ":%20Ana" + P],
  ["a name of 41 characters", "t=l" + P + ":" + "N".repeat(41) + P],
  ["a broken percent mark", "t=l" + P + ":Ana%" + P],
  ["bytes that are not text", "t=l" + P + ":%FF%FE" + P],
  ["a javascript address as a name", "t=l" + P + ":javascript:alert(1)" + P],
  ["a trailing semicolon", "t=l" + P + P + ";"],
  ["a link to answers, which this reader is not for", EXAMPLE_LINK],
  ["a prototype key", "t=l;__proto__[polluted]=1;constructor"],
  ["a megabyte of people", "t=l" + P.repeat(40000)],
]) {
  test(`a combined link with ${name} is ignored whole`, () => {
    assert.equal(Share.decodeTeam(fragment, N, S.MIN_PEOPLE, S.MAX_PEOPLE), null);
    assert.equal(Share.decodeTeam("#" + fragment, N, S.MIN_PEOPLE, S.MAX_PEOPLE), null);
    // The reader for a set of answers does not take it either.
    if (name !== "a link to answers, which this reader is not for") assert.equal(Share.decode("#" + fragment, N), null);
    assert.equal(({}).polluted, undefined);
  });
}

test("a combined link is only read as text of a fixed length, and for sensible limits", () => {
  [undefined, null, 7, {}, [], ""].forEach((value) => assert.equal(Share.decodeTeam(value, N, 2, 12), null));
  assert.equal(Share.decodeTeam(TEAM_LINK, 29, 2, 12), null);
  assert.equal(Share.decodeTeam(TEAM_LINK, N, 4, 12), null);
  assert.equal(Share.decodeTeam(TEAM_LINK, N, 2, 2), null);
  assert.equal(Share.decodeTeam(TEAM_LINK, N, 0, 12), null);
  assert.equal(Share.decodeTeam(TEAM_LINK, N, 5, 2), null);
  // A link to answers cannot be mistaken for a combined set, nor the other way round.
  assert.equal(Share.decode(TEAM_LINK, N), null);
  assert.equal(Share.decodePasted(TEAM_LINK, N), null);
  const read = Share.decodeTeam(TEAM_LINK, N, 2, 12);
  read.runs.forEach((run) => run.answers.forEach((answer) => assert.ok([0, 1, 2, 3, "n", "x", null].includes(answer))));
});
