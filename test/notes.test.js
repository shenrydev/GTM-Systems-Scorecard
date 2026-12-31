// Tests for the effort and owner set on a gap: the order of the 90 day plan
// in score.js, the link that carries them in share.js, and the plan and CSV
// that show them in report.js.
const test = require("node:test");
const assert = require("node:assert/strict");

const Share = require("../share.js");
const Report = require("../report.js");
const Csv = require("../csv.js");
const S = require("../score.js");
const { AREAS, TOOLS, QUESTIONS, EXAMPLE } = require("../questions.js");

const COUNT = QUESTIONS.length;
const EXAMPLE_LINK = "a=12101310022123112n1x301120n102";
const blank = () => QUESTIONS.map(() => "");
const scored = S.score(AREAS, QUESTIONS, EXAMPLE.answers);

// Sets an effort and an owner on the example's gaps by rank. All made up.
function notesBy(list) {
  const notes = { efforts: blank(), owners: blank() };
  list.forEach(([rank, effort, owner]) => {
    const gap = scored.gaps[rank - 1];
    notes.efforts[gap.index] = effort;
    notes.owners[gap.index] = owner || "";
  });
  return notes;
}
const MADE_UP = notesBy([
  [1, "l", "Ops lead"],
  [2, "m", "Ops lead"],
  [3, "s", "Ops lead"],
  [4, "m", "Sales lead"],
  [5, "l", "Sales lead"],
  [6, "s", "Marketing lead"],
  [8, "s", "Ops lead"],
  [10, "s", "Sales lead"],
]);
const MADE_UP_LINK =
  EXAMPLE_LINK + "&e=---l----s------s-s---m---lm-s-&o=---0----1------0-2---0---11-1-&n=Sales%20lead,Ops%20lead,Marketing%20lead";
const context = (notes, extra) =>
  Object.assign({ company: "", tools: TOOLS, levels: S.LEVELS, answerText: S.answerText, notes, efforts: S.EFFORTS }, extra || {});
const ranks = (planned) => planned.phases.map((phase) => phase.gaps.map((gap) => gap.rank));

// The order of the plan.

test("there are three efforts, and anything else counts as not set", () => {
  assert.deepEqual(S.EFFORTS, [
    { id: "s", name: "Small" },
    { id: "m", name: "Medium" },
    { id: "l", name: "Large" },
  ]);
  ["s", "m", "l"].forEach((id) => assert.equal(S.normalizeEffort(id), id));
  ["", "S", "small", "x", 1, null, undefined, {}, [], "<script>", "__proto__"].forEach((value) => assert.equal(S.normalizeEffort(value), ""));
});

test("with no order given the plan is by rank alone, as it was before efforts existed", () => {
  const planned = S.plan(scored.gaps);
  assert.equal(planned.order, "rank");
  assert.deepEqual(ranks(planned), [[1, 2, 3], [4, 5, 6], [7, 8, 9]]);
  assert.deepEqual(planned.later.map((gap) => gap.rank), [10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
  // Efforts change nothing unless the other order is asked for.
  assert.deepEqual(S.plan(scored.gaps, "rank", MADE_UP.efforts), planned);
  assert.deepEqual(S.plan(scored.gaps, undefined, MADE_UP.efforts), planned);
  ["", "EFFORT", "small", 1, null, {}, "__proto__"].forEach((order) => assert.deepEqual(S.plan(scored.gaps, order, MADE_UP.efforts), planned));
});

test("small efforts first puts the small gaps at the front of each block and keeps the rest in rank order", () => {
  const planned = S.plan(scored.gaps, "effort", MADE_UP.efforts);
  assert.equal(planned.order, "effort");
  assert.deepEqual(ranks(planned), [[3, 1, 2], [6, 4, 5], [8, 7, 9]]);
  assert.deepEqual(planned.later.map((gap) => gap.rank), [10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
});

test("the block a gap lands in is decided by rank alone, whatever its effort", () => {
  const by = S.plan(scored.gaps, "effort", MADE_UP.efforts);
  const plain = S.plan(scored.gaps);
  by.phases.forEach((phase, index) => {
    assert.deepEqual(phase.gaps.map((gap) => gap.rank).sort((a, b) => a - b), plain.phases[index].gaps.map((gap) => gap.rank));
  });
  // Every gap small: nothing moves.
  assert.deepEqual(ranks(S.plan(scored.gaps, "effort", QUESTIONS.map(() => "s"))), [[1, 2, 3], [4, 5, 6], [7, 8, 9]]);
  // Two small in one block keep their own rank order.
  assert.deepEqual(ranks(S.plan(scored.gaps, "effort", notesBy([[2, "s"], [3, "s"]]).efforts))[0], [2, 3, 1]);
  // Medium and large do not move ahead of a gap with no effort.
  assert.deepEqual(ranks(S.plan(scored.gaps, "effort", notesBy([[2, "m"], [3, "l"]]).efforts))[0], [1, 2, 3]);
});

test("efforts that are missing or not valid leave the plan in rank order", () => {
  [undefined, null, "sss", {}, [], QUESTIONS.map(() => "<script>"), QUESTIONS.map(() => "S")].forEach((efforts) => {
    assert.deepEqual(ranks(S.plan(scored.gaps, "effort", efforts)), [[1, 2, 3], [4, 5, 6], [7, 8, 9]]);
  });
  assert.deepEqual(S.plan(null, "effort", MADE_UP.efforts).phases.map((phase) => phase.gaps.length), [0, 0, 0]);
});

// The link.

test("with no effort and no owner the link is the same text as before", () => {
  const packed = Share.encodeWithNotes(EXAMPLE.answers, { efforts: blank(), owners: blank() });
  assert.deepEqual(packed, { text: EXAMPLE_LINK, efforts: false, owners: false, left: false });
  assert.equal(packed.text, Share.encode(EXAMPLE.answers));
  [undefined, null, {}, { efforts: "sml", owners: 7 }].forEach((notes) => assert.equal(Share.encodeWithNotes(EXAMPLE.answers, notes).text, EXAMPLE_LINK));
});

test("the made-up efforts and owners pack into a link of 141 characters and come back the same", () => {
  const packed = Share.encodeWithNotes(EXAMPLE.answers, MADE_UP);
  assert.deepEqual(packed, { text: MADE_UP_LINK, efforts: true, owners: true, left: false });
  assert.equal(packed.text.length, 141);
  assert.deepEqual(Share.decode("#" + packed.text, COUNT), EXAMPLE.answers);
  assert.deepEqual(Share.decodeNotes("#" + packed.text, COUNT), MADE_UP);
  assert.deepEqual(Share.decodeNotes(packed.text, COUNT), MADE_UP);
});

test("efforts alone and owners alone each travel without the other", () => {
  const efforts = Share.encodeWithNotes(EXAMPLE.answers, { efforts: MADE_UP.efforts, owners: blank() });
  assert.equal(efforts.text, EXAMPLE_LINK + "&e=---l----s------s-s---m---lm-s-");
  assert.deepEqual([efforts.efforts, efforts.owners, efforts.left], [true, false, false]);
  assert.deepEqual(Share.decodeNotes(efforts.text, COUNT), { efforts: MADE_UP.efforts, owners: blank() });
  const owners = Share.encodeWithNotes(EXAMPLE.answers, { efforts: blank(), owners: MADE_UP.owners });
  assert.equal(owners.text, EXAMPLE_LINK + "&o=---0----1------0-2---0---11-1-&n=Sales%20lead,Ops%20lead,Marketing%20lead");
  assert.deepEqual(Share.decodeNotes(owners.text, COUNT), { efforts: blank(), owners: MADE_UP.owners });
});

test("a link made before efforts existed reads to the same answers, with no effort and no owner", () => {
  assert.deepEqual(Share.decode("#" + EXAMPLE_LINK, COUNT), EXAMPLE.answers);
  assert.deepEqual(Share.decodeNotes("#" + EXAMPLE_LINK, COUNT), { efforts: blank(), owners: blank() });
  const before = S.score(AREAS, QUESTIONS, EXAMPLE.answers);
  const after = S.score(AREAS, QUESTIONS, Share.decode(MADE_UP_LINK, COUNT));
  assert.deepEqual(after.areas.map((area) => area.percent), before.areas.map((area) => area.percent));
  assert.equal(after.overall.percent, 39);
});

test("a link with efforts and owners is read by the pasted link reader and the several lines reader too", () => {
  const url = "https://shenrydev.github.io/GTM-Systems-Scorecard/#" + MADE_UP_LINK;
  assert.deepEqual(Share.decodePasted(url, COUNT), EXAMPLE.answers);
  assert.deepEqual(Share.decodePasted("  " + MADE_UP_LINK + "\n", COUNT), EXAMPLE.answers);
  const read = Share.decodeLines("Ana " + url + "\nBen " + MADE_UP_LINK, COUNT, 2, 12);
  assert.deepEqual(read.runs.map((run) => run.label), ["Ana", "Ben"]);
  read.runs.forEach((run) => assert.deepEqual(run.answers, EXAMPLE.answers));
});

test("owners that do not fit are left out, the efforts stay, and the result says so", () => {
  const owners = QUESTIONS.map((question, index) => "Person with a long name number " + index);
  const packed = Share.encodeWithNotes(EXAMPLE.answers, { efforts: MADE_UP.efforts, owners });
  assert.deepEqual(packed, { text: EXAMPLE_LINK + "&e=---l----s------s-s---m---lm-s-", efforts: true, owners: false, left: true });
  assert.deepEqual(Share.decodeNotes(packed.text, COUNT), { efforts: MADE_UP.efforts, owners: blank() });
  const alone = Share.encodeWithNotes(EXAMPLE.answers, { efforts: blank(), owners });
  assert.deepEqual(alone, { text: EXAMPLE_LINK, efforts: false, owners: false, left: true });
});

test("a link is never longer than the fixed length with its #, and what fits always reads back", () => {
  assert.equal(Share.MAX_LENGTH, 200);
  assert.equal(Share.MAX_OWNER, 40);
  // One name on every question, from short to as long as a name may be.
  for (let length = 1; length <= 40; length++) {
    const owners = QUESTIONS.map(() => "N".repeat(length));
    const packed = Share.encodeWithNotes(EXAMPLE.answers, { efforts: QUESTIONS.map(() => "m"), owners });
    assert.ok(packed.text.length + 1 <= 200, String(length));
    assert.deepEqual([packed.owners, packed.left], [true, false]);
    assert.deepEqual(Share.decodeNotes("#" + packed.text, COUNT).owners, owners);
  }
  // More and more different names, until they stop fitting.
  let fitted = 0;
  for (let people = 1; people <= 30; people++) {
    const owners = QUESTIONS.map((question, index) => (index < people ? "Owner " + index : ""));
    const packed = Share.encodeWithNotes(EXAMPLE.answers, { efforts: blank(), owners });
    assert.ok(packed.text.length + 1 <= 200);
    assert.notEqual(packed.owners, packed.left);
    if (packed.owners) {
      fitted = people;
      assert.deepEqual(Share.decodeNotes("#" + packed.text, COUNT).owners, owners);
    } else assert.equal(packed.text, EXAMPLE_LINK);
  }
  assert.equal(fitted, 12);
});

test("a name in another script, with marks or with an emoji packs to plain characters and comes back whole", () => {
  ["José Núñez", "O'Brien (ops)", "Zoë & Co.", "田中 太郎", "A. B-C_D!~*", "Team 🚀"].forEach((name) => {
    const owners = blank();
    owners[3] = name;
    const packed = Share.encodeWithNotes(EXAMPLE.answers, { efforts: blank(), owners });
    assert.equal(packed.owners, true, name);
    assert.match(packed.text, /^a=[0-3nx-]{30}&o=[-0]{30}&n=[A-Za-z0-9_%-]+$/);
    assert.equal(Share.decodeNotes(packed.text, COUNT).owners[3], name);
  });
});

test("an owner is cleaned before it is packed: line breaks and runs of spaces become one space, and it is cut at 40", () => {
  const owners = blank();
  owners[0] = "  Ops\r\n\tlead \u2028 two  ";
  owners[1] = "N".repeat(39) + "🚀 and more";
  const read = Share.decodeNotes(Share.encodeWithNotes(EXAMPLE.answers, { efforts: blank(), owners }).text, COUNT);
  assert.equal(read.owners[0], "Ops lead two");
  // The cut never leaves half of a character behind.
  assert.equal(read.owners[1], "N".repeat(39));
  assert.equal(Share.cleanName(42, 40), "");
  assert.equal(Share.cleanName("\u0000\u0007", 40), "");
});

test("half of a character in an owner's name cannot be packed, so the owners are left out", () => {
  const owners = blank();
  owners[0] = "\ud83d";
  assert.deepEqual(Share.encodeWithNotes(EXAMPLE.answers, { efforts: blank(), owners }), { text: EXAMPLE_LINK, efforts: false, owners: false, left: true });
});

test("an effort that is not one of the three ids is written as not set, never as its own text", () => {
  const efforts = blank();
  efforts[0] = "<script>";
  efforts[1] = "S";
  efforts[2] = "l";
  assert.equal(Share.encodeWithNotes(EXAMPLE.answers, { efforts, owners: blank() }).text, EXAMPLE_LINK + "&e=--l" + "-".repeat(27));
});

const E = "&e=" + "s".repeat(30);
const O = "&o=" + "0".repeat(30);
for (const [name, tail] of [
  ["a script tag after the answers", "<script>alert(1)</script>"],
  ["a script tag where the efforts go", "&e=<script>alert(document.domain)</scrip"],
  ["an effort that does not exist", "&e=" + "x".repeat(30)],
  ["a capital effort", "&e=" + "S".repeat(30)],
  ["29 efforts", "&e=" + "s".repeat(29)],
  ["31 efforts", "&e=" + "s".repeat(31)],
  ["efforts given twice", E + E],
  ["owners before efforts", O + "&n=Ana" + E],
  ["owner marks with no names", O],
  ["names with no owner marks", "&n=Ana"],
  ["an empty list of names", O + "&n="],
  ["an empty name between two", "&o=" + "01".repeat(15) + "&n=Ana,,Ben"],
  ["a mark for a name that is not there", "&o=" + "1".repeat(30) + "&n=Ana"],
  ["a name nobody owns anything under", O + "&n=Ana,Ben"],
  ["the same name twice", "&o=" + "01".repeat(15) + "&n=Ana,Ana"],
  ["a raw script tag as a name", O + "&n=<script>"],
  ["a packed line break in a name", O + "&n=Ana%0ABen"],
  ["a packed null in a name", O + "&n=Ana%00"],
  ["a packed line separator in a name", O + "&n=Ana%E2%80%A8Ben"],
  ["a name with a space in front", O + "&n=%20Ana"],
  ["a name with two spaces inside", O + "&n=Ana%20%20Ben"],
  ["a name of 41 characters", O + "&n=" + "N".repeat(41)],
  ["a broken percent mark", O + "&n=Ana%"],
  ["bytes that are not text", O + "&n=%FF%FE"],
  ["half of a character", O + "&n=%ED%A0%BD"],
  ["a name with a raw space", O + "&n=Ana Ben"],
  ["a javascript address as a name", O + "&n=javascript:alert(1)"],
  ["a prototype key", "&__proto__[x]=1"],
  ["a stray key", E + "&z=1"],
  ["a trailing ampersand", E + "&"],
  ["text after the names", O + "&n=Ana&x"],
]) {
  test(`a link whose efforts and owners are ${name} is ignored whole`, () => {
    const fragment = "#" + EXAMPLE_LINK + tail;
    assert.equal(Share.decode(fragment, COUNT), null);
    assert.equal(Share.decodeNotes(fragment, COUNT), null);
    assert.equal(Share.decodePasted(fragment, COUNT), null);
    assert.equal(({}).x, undefined);
  });
}

test("a link over 200 characters is not looked at, however well formed", () => {
  const names = Array.from({ length: 30 }, (unused, index) => "N" + index + "x".repeat(3)).join(",");
  const long = "#" + EXAMPLE_LINK + "&o=" + "0123456789abcdefghijklmnopqrst" + "&n=" + names;
  assert.ok(long.length > 200);
  assert.equal(Share.decode(long, COUNT), null);
  assert.equal(Share.decodeNotes(long, COUNT), null);
  // Thirty short names do fit, and read back.
  const short = "#" + EXAMPLE_LINK + "&o=" + "0123456789abcdefghijklmnopqrst" + "&n=" + "0123456789abcdefghijklmnopqrst".split("").join(",");
  assert.equal(short.length, 128);
  assert.equal(Share.decodeNotes(short, COUNT).owners[29], "t");
});

test("what a link hands on is fixed values and checked names, and nothing else", () => {
  const read = Share.decodeNotes(MADE_UP_LINK, COUNT);
  assert.deepEqual(Object.keys(read), ["efforts", "owners"]);
  read.efforts.forEach((effort) => assert.ok(["", "s", "m", "l"].includes(effort)));
  read.owners.forEach((owner) => assert.ok(owner === "" || ["Ops lead", "Sales lead", "Marketing lead"].includes(owner)));
  [undefined, null, 7, {}, [], ""].forEach((value) => assert.equal(Share.decodeNotes(value, COUNT), null));
  assert.equal(Share.decodeNotes(MADE_UP_LINK, 29), null);
});

// The plan.

const planText = (order, notes, extra) => Report.buildPlan(scored, S.plan(scored.gaps, order, notes ? notes.efforts : undefined), context(notes, extra));

test("with no effort and no owner the plan is the same text as before, in either order", () => {
  const old = Report.buildPlan(scored, S.plan(scored.gaps), { company: "", tools: TOOLS, levels: S.LEVELS, answerText: S.answerText });
  assert.equal(planText("rank", { efforts: blank(), owners: blank() }), old);
  assert.doesNotMatch(old, /Effort|Owner|Rank \d/);
  assert.match(old, /\n1\. \*\*Is there a written rule/);
});

test("the plan by rank carries the effort and the owner under each gap that has one", () => {
  const text = planText("rank", MADE_UP);
  const first = text.slice(text.indexOf("### Days 1 to 30"), text.indexOf("### Days 31 to 60"));
  assert.deepEqual(first.split("\n").filter((line) => /^\d\. /.test(line)).map((line) => line.slice(0, 2)), ["1.", "2.", "3."]);
  assert.deepEqual(first.split("\n").filter((line) => /- (Effort|Owner): /.test(line)), [
    "   - Effort: Large",
    "   - Owner: Ops lead",
    "   - Effort: Medium",
    "   - Owner: Ops lead",
    "   - Effort: Small",
    "   - Owner: Ops lead",
  ]);
  // A gap with neither has neither line: rank 7 and rank 9.
  const third = text.slice(text.indexOf("### Days 61 to 90"), text.indexOf("### After day 90"));
  assert.equal(third.match(/- Effort: /g).length, 1);
  assert.equal(third.match(/- Owner: /g).length, 1);
  assert.doesNotMatch(text, /Inside each block/);
  assert.ok(text.includes("\n10. Where do leadership's numbers come from? (Reporting and attribution) Effort: Small. Owner: Sales lead.\n"));
  assert.ok(text.includes("\n11. Do you know how long a new lead waits for a first response? (Lead routing and speed to lead)\n"));
});

test("the plan with small efforts first says so, lists each block in that order and writes the rank on each gap", () => {
  const text = planText("effort", MADE_UP);
  assert.ok(text.includes("then by the order of the questions. " + Report.PLAN_ORDER_NOTE + "\n"));
  assert.deepEqual(
    text.split("\n").filter((line) => /^- Rank \d+: /.test(line)).map((line) => Number(line.match(/^- Rank (\d+)/)[1])),
    [3, 1, 2, 6, 4, 5, 8, 7, 9]
  );
  assert.doesNotMatch(text.slice(0, text.indexOf("### After day 90")), /\n\d+\. /);
  assert.ok(text.includes("- Rank 3: **Does a person approve what an agent does before it reaches a customer or changes a deal?** (AI and agent readiness)\n   - Now: "));
  // The same gaps, with the same details, as the plan by rank.
  const lines = (value) => value.split("\n").filter((line) => line.startsWith("   - ")).sort();
  assert.deepEqual(lines(text), lines(planText("rank", MADE_UP)));
});

test("an owner is typed text, so it is escaped in the plan like the company name", () => {
  const notes = notesBy([
    [1, "s", '<img src=x onerror=alert(1)> [x](http://bad.example) | `code`'],
    [2, "", "bob@evil.example"],
    [10, "", "# Heading\n| a | b |"],
  ]);
  const text = planText("rank", notes);
  assert.ok(text.includes("   - Owner: &lt;img src=x onerror=alert(1)&gt; \\[x\\](http\\://\n"));
  assert.ok(text.includes("   - Owner: bob@<!-- -->evil.example\n"));
  assert.ok(text.includes(" Owner: \\# Heading \\| a \\| b \\|.\n"));
  assert.doesNotMatch(text, /<img|[A-Za-z0-9]@[A-Za-z0-9]|\n# Heading|\n\| a/);
});

test("an effort id that is not one of the three writes nothing, and an owner that is not text counts as none", () => {
  const notes = { efforts: QUESTIONS.map(() => "<b>"), owners: QUESTIONS.map(() => ({ toString: () => "x" })) };
  assert.doesNotMatch(planText("rank", notes), /Effort|Owner|<b>/);
  assert.deepEqual(Report.noteFor(scored.gaps[0], { notes: MADE_UP, efforts: S.EFFORTS }), { effort: "Large", owner: "Ops lead" });
  assert.deepEqual(Report.noteFor(scored.gaps[0], {}), { effort: "", owner: "" });
  assert.equal(Report.cleanOwner("  a\n b  "), "a b");
  assert.equal(Report.cleanOwner("N".repeat(60)).length, 40);
  assert.equal(Report.MAX_OWNER, Share.MAX_OWNER);
});

test("the summary is not changed by efforts and owners", () => {
  const base = { company: "", tools: TOOLS, levels: S.LEVELS, answerText: S.answerText };
  assert.equal(Report.buildSummary(scored, context(MADE_UP)), Report.buildSummary(scored, base));
});

// The CSV.

test("with no effort and no owner the CSV has the same columns as before", () => {
  const rows = Report.buildCsvRows(scored, context({ efforts: blank(), owners: blank() }));
  assert.deepEqual(rows[0], Report.CSV_HEADERS);
  assert.deepEqual(rows, Report.buildCsvRows(scored, { company: "", tools: TOOLS, levels: S.LEVELS, answerText: S.answerText }));
  rows.forEach((row) => assert.equal(row.length, 14));
});

test("with an effort or an owner set the CSV gains two columns at the end, and every other cell stays where it was", () => {
  const rows = Report.buildCsvRows(scored, context(MADE_UP));
  const plain = Report.buildCsvRows(scored, context(null));
  assert.deepEqual(Report.CSV_NOTE_HEADERS, ["Effort", "Owner"]);
  assert.deepEqual(rows[0], Report.CSV_HEADERS.concat(["Effort", "Owner"]));
  rows.forEach((row, index) => {
    assert.equal(row.length, 16);
    assert.deepEqual(row.slice(0, 14), plain[index]);
  });
  const first = scored.gaps[0];
  assert.deepEqual(rows[first.index + 1].slice(-2), ["Large", "Ops lead"]);
  assert.deepEqual(rows[scored.gaps[6].index + 1].slice(-2), ["", ""]);
  // A row that is not a gap has neither.
  assert.deepEqual(rows[scored.strong[0].index + 1].slice(-2), ["", ""]);
  assert.equal(rows.filter((row) => row[14] === "Small").length, 4);
});

test("with an earlier run as well, the two columns come after the five for the earlier run", () => {
  const earlier = S.score(AREAS, QUESTIONS, Share.decode("a=0110n110021123211n0x201130n00-", COUNT));
  const rows = Report.buildCsvRows(scored, context(MADE_UP, { comparison: S.compare(earlier, scored) }));
  assert.deepEqual(rows[0], Report.CSV_HEADERS.concat(Report.CSV_SINCE_HEADERS, ["Effort", "Owner"]));
  rows.forEach((row) => assert.equal(row.length, 21));
});

test("an owner that is a formula is neutralized when the CSV is written", () => {
  const notes = notesBy([[1, "s", '=HYPERLINK("http://bad.example")'], [2, "", "+1"], [3, "", "@x"], [4, "", "-2"]]);
  const text = Csv.serialize(Report.buildCsvRows(scored, context(notes)));
  assert.ok(text.includes(',Small,"\'=HYPERLINK(""http://bad.example"")"'));
  text.split("\r\n").forEach((line) => assert.doesNotMatch(line, /(^|,)"?[=+\-@]/, line.slice(-60)));
});

test("the modules behind efforts and owners have no DOM and no network in them", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  ["score.js", "share.js", "report.js"].forEach((name) => {
    const source = fs.readFileSync(path.join(__dirname, "..", name), "utf8");
    assert.doesNotMatch(source, /\bdocument\b|\bwindow\b|\bnavigator\b|\blocation\b|fetch\s*\(|XMLHttpRequest|localStorage|sessionStorage/, name);
  });
});
