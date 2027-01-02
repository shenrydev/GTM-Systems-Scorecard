# GTM Systems Scorecard

[![Tests](https://github.com/shenrydev/GTM-Systems-Scorecard/actions/workflows/test.yml/badge.svg)](https://github.com/shenrydev/GTM-Systems-Scorecard/actions/workflows/test.yml)

Grade your go-to-market systems in about five minutes. Answer 30 questions across six areas, and get a score for each area and a ranked list of your own gaps, each with what good looks like and a first step.

It runs entirely in your browser. No signup, no API keys, no tracking.

**[Try the live demo](https://shenrydev.github.io/GTM-Systems-Scorecard/)**

## Screenshot

[![The results for the made-up example company: an overall score of 39%, Ad hoc, the five output buttons, the field for a link from an earlier run, and the Since last time section with the overall score up 10 percentage points from 29%, a table of the six area scores then and now, and the first of nine questions that moved up](screenshot.png)](https://shenrydev.github.io/GTM-Systems-Scorecard/)

The built-in example, a made-up company, compared with the earlier run from [Retake and compare](#retake-and-compare), at 1280 pixels wide.

## What it does

- **Six areas, five questions each:** CRM data quality, lead routing and speed to lead, pipeline and forecasting, reporting and attribution, tools and automation, and AI and agent readiness.
- **Answers you can observe:** every question has four statements to pick from, weakest to strongest. For duplicates they run from "Nobody checks for duplicates." to "Duplicates are blocked at entry and at import, and checked for on a schedule." There is no "poor, fair, good".
- **Not sure and Does not apply:** "Not sure" scores 0 and is counted on its own, because not knowing is itself a finding. "Does not apply" takes the question out of the math.
- **A score for each area and overall:** points earned out of points available, as a whole percent, with one of four level names.
- **A chart and a table:** the six area scores as bars, with marks where each level starts, and the same numbers in a table under it.
- **Your gaps, in order:** every question answered at one of the two lowest levels, or "Not sure", ranked by a stated rule. The top three to fix first come first. Each gap shows the answer you picked, what good looks like, a first step, and why it ranks where it does.
- **A free tool where one fits:** 11 of the 30 questions point to another free tool in this series that helps with that gap.
- **What is already strong:** the questions answered at the top level.
- **Works with partial answers:** results update as you answer, and say how many questions they are based on.
- **Retake and compare:** paste the link from an earlier run and see the earlier overall and area scores beside today's, the change in each, which questions moved up, which moved down, which gaps were closed and which are new.
- **Combine several people's answers:** paste two to twelve saved links, one on each line, and see how many people gave each answer to every question, which questions they disagree on and who said what, and the lowest and highest score in each area.
- **One combined set of answers:** the combined people become one set of answers by a rule you pick, the lowest answer given or the most common, with the rule written out. That set has its own score, its own top three, its own 90 day plan and a link that brings the whole combined set back.
- **An effort and an owner on each gap:** pick small, medium or large and type a name under any gap. Both go into the 90 day plan and the CSV, and into the share link when they fit.
- **History of runs:** paste three to twelve saved links, oldest first, and see the overall score and each area score across the runs as a table and a small line for each, with the gaps that closed and the gaps that opened between the first run and the last.
- **Copy summary as Markdown:** the scores, the top three, the rest of the gaps and the strong points, for a doc, a ticket or a chat.
- **Download results as CSV:** one row for each question, with the area score, the answer, the points, the gap rank, what good looks like, the first step and why a gap ranks where it does. With an earlier run pasted in, each row also has the earlier answer and whether it moved. With an effort or an owner set, each row ends with both.
- **Download a 90 day plan as Markdown:** gaps 1 to 3 in days 1 to 30, gaps 4 to 6 in days 31 to 60, gaps 7 to 9 in days 61 to 90, and the rest listed after day 90. Each block is in rank order, or with its small efforts first if you pick that.
- **Print:** a report of the results without the questions. On A4 and on US Letter paper the example prints on two pages. With the earlier run beside it that is four, with a combined set of three people five, and with a history of four runs three. The additions do not simply add up: the earlier run and the three people together print on six pages, the three people and the history on six, and all three on seven. The earlier run and the history together print on four pages on A4 and five on US Letter.
- **Copy link to these answers:** a link that opens the page with the same answers ticked, and the efforts and owners you set when they fit. Save it, and it is also what you paste in next time to compare.
- **Load an example and Clear answers:** try it with a made-up company's answers, then start again.
- **Company name:** an optional field. The name appears in the summary, the plan, the CSV and the printed report, and nowhere else.
- **Keyboard and screen reader friendly:** each question is a group of radio buttons with its own legend. Tab moves between questions and the arrow keys move between answers.

## Use it

Open the [live demo](https://shenrydev.github.io/GTM-Systems-Scorecard/), or download this repository and open `index.html`. There is nothing to install and nothing to build.

1. For each question, pick the statement that is true today, not the one you are working toward.
2. Pick "Not sure" if you do not know, and "Does not apply" if the question does not fit your business.
3. Read the results at the bottom of the page. The bar at the top shows the score so far and has a button that takes you there.
4. Press "Copy link to these answers" and save the link. Nothing is kept on the page, so the link is how you compare next time.

## Retake and compare

Answer the questions again a quarter later, then paste the link you saved into "Link from an earlier run" under the results and press Compare. The whole link works, and so does just the part from `a=` on.

- The pasted text is read on the page by the same strict reader a shared link goes through. It is never opened as an address, never stored and never sent. Once read, the field is emptied.
- Text that is not a link from this scorecard is ignored, with a message that says so. Nothing on the page changes.
- A "Since last time" section shows the overall score then and now, a table of the six areas with the change in each, and four lists: moved up, moved down, gaps closed and new gaps.
- A question moved when both answers count and the points differ. "Not sure" counts as 0. A gap closed when it was a gap then and is at one of the two highest levels now. A question that was blank or marked "Does not apply" either time is not compared.
- A change is the difference between two whole percents, in percentage points.
- The same section is added to the Markdown summary and the printed report, and the CSV gains five columns on the right: the earlier area score, the earlier answer, its points, the change and the gap.
- "Remove comparison" takes it all away again. So do "Clear answers", "Load an example" and opening a share link in a page that is already open, so a fresh set of answers is never compared with an old run. Paste the link again to compare.
- While a retake is part way through, the section says how many questions are answered so far, and an area with no answers yet reads "No score now".
- The 90 day plan is not changed by a comparison.

To try it, load the example, then paste this earlier run for the same made-up company:

```
a=0110n110021123211n0x201130n00-
```

| Area | Last time | Now | Change |
|---|---|---|---|
| CRM data quality | 13% | 33% | Up 20 |
| Lead routing and speed to lead | 27% | 40% | Up 13 |
| Pipeline and forecasting | 60% | 60% | No change |
| Reporting and attribution | 17% | 33% | Up 16 |
| Tools and automation | 47% | 47% | No change |
| AI and agent readiness | 0% | 20% | Up 20 |
| **Overall** | **29%** | **39%** | **Up 10** |

9 questions moved up, 2 moved down, 4 gaps were closed and 1 is new. 2 questions were not compared: one was blank last time, and one is marked "Does not apply".

## Effort, owner and the order of the plan

Under every gap in the results there are two fields: an effort to pick (small, medium or large) and an owner to type, up to 40 characters. Neither changes a score or a rank.

- "Order of the 90 day plan", above the gaps, has two choices. "By rank alone" is the default and is what the plan has always been. "By rank, with small efforts first in each 30 days" keeps every gap in the same 30 days and moves the gaps marked small to the front of their block. The rest of the block stays in rank order. Medium, large and not set are treated alike.
- Which 30 days a gap lands in is always decided by rank alone. A small effort at rank 10 stays after day 90.
- In the plan, a gap with an effort or an owner gets an "Effort" line and an "Owner" line. With small efforts first, each gap is written as "Rank 3:" and so on, since the list is no longer in rank order, and the plan says which order it is in.
- In the CSV, two columns, "Effort" and "Owner", are added at the far right when at least one is set. With nothing set the file has the same columns as before.
- In the printed report, a gap with either gets one line with both.
- "Copy link to these answers" carries the efforts, and the owners when they fit. A link is never longer than 200 characters after the address. The efforts always fit. The owners are packed as a list of the different names, so a few names used many times fit and many long names do not. When they do not fit, the link is made without the owners and the page says so, in the status line and in a line under the buttons that stays until the next link.
- An effort or an owner set on a question that is no longer a gap is kept on the page, and left out of the plan, the CSV and the link. "Clear answers", "Load an example" and opening a link with none take them all away.
- A link saved before this existed opens exactly as it did. A link with efforts and owners can be pasted in to compare, to combine or as a run in a history. Only its answers are used there.

To try it, open the page with this link after the address. It is the example with made-up efforts and owners on eight of its gaps:

```
#a=12101310022123112n1x301120n102&e=---l----s------s-s---m---lm-s-&o=---0----1------0-2---0---11-1-&n=Sales%20lead,Ops%20lead,Marketing%20lead
```

That is 141 characters after the `#`. Gaps 3, 6, 8 and 10 are marked small, so with small efforts first the three blocks read 3, 1, 2, then 6, 4, 5, then 8, 7, 9, and gap 10 stays after day 90. With a different name on each question, twelve names of the form "Owner 0" fit in the link and thirteen do not.

## History of runs

Retake and compare sets two runs side by side. With three or more saved links you can see the whole run of them. Paste the links into "History of runs" near the bottom of the page, oldest first, one on each line, and press Show history.

- Three to twelve lines. The whole link works, and so does just the part from `a=` on. A link saved before this feature existed works as it is.
- To name a run, type the name first, such as a date, then a space, then the link: `2026-03 a=...`. A name is optional and can be up to 40 characters. A run with no name is called Run 1, Run 2 and so on.
- The page takes the runs in the order you paste them. A link holds no date, so the order is yours to get right.
- "Add the answers on this page as the latest run" puts the answers ticked above on a new last line.
- Every line is read by the same strict reader the combined answers go through. If one line is not a link from this scorecard, the whole paste is refused with the number of that line, and nothing on the page changes. Nothing is opened, stored or sent.
- The page then shows the first and last overall score and the change, a small line for the overall score and each area across the runs, a table with a row for each run, and the gaps that closed and the gaps that opened between the first run and the last.
- Each line is drawn on a scale from 0% to 100%, so the lines can be compared with each other. A run with no score in an area leaves a break in that line.
- A gap closed when it was a gap in the first run and is at one of the two highest levels in the last. A gap opened the other way round. What happened in the runs between does not count, and a question that was blank or marked "Does not apply" in either of the two is not compared.
- "Copy history as Markdown" hands the same table and lists out.
- The history is separate from the answers on the page and from the comparison. "Clear answers" and "Load an example" leave it alone. "Remove history" takes it away and empties the box.

To try it, press "Load four made-up runs". They are four runs by the same made-up company, and the last is the example:

```
Q1 a=0100n100011112201n0x201n20n00-
Q2 a=0110n110021123211n0x201130n00-
Q3 a=11101210022123211n1x201130n001
Q4 a=12101310022123112n1x301120n102
```

| Run | Overall | CRM data | Routing | Pipeline | Reporting | Tools | AI readiness |
|---|---|---|---|---|---|---|---|
| Q1 | 19% | 7% | 13% | 47% | 8% | 33% | 0% |
| Q2 | 29% | 13% | 27% | 60% | 17% | 47% | 0% |
| Q3 | 34% | 27% | 33% | 67% | 25% | 47% | 7% |
| Q4 | 39% | 33% | 40% | 60% | 33% | 47% | 20% |
| Change, first to last | Up 20 | Up 26 | Up 27 | Up 13 | Up 25 | Up 14 | Up 20 |

Between Q1 and Q4, 6 gaps closed and 1 opened. The number of gaps in each run goes 24, 22, 21, 19.

## Combine several people's answers

Two people at the same company often answer differently, and the difference is worth a conversation. Ask each person to answer on their own and send you the link from "Copy link to these answers". Then paste the links into "Combine several people's answers" at the bottom of the page, one on each line, and press Combine.

- Two to twelve lines. The whole link works, and so does just the part from `a=` on. A link saved before this feature existed works as it is.
- To name a line, type the name first, then a space, then the link: `Ops lead a=...`. A name is optional and can be up to 40 characters. A line with no name is called Person 1, Person 2 and so on. One `:`, `,` or `=` typed right after a name is not part of the name: `Ops lead: a=...` names the line `Ops lead`.
- "Add the answers on this page" puts the answers ticked above on a new line, so you can be one of the people.
- Every line is read by the same strict reader a shared link goes through. If one line is not a link from this scorecard, the whole paste is refused with the number of that line, and nothing on the page changes. Nothing is opened, stored or sent.
- The page then shows each person's overall score, the lowest and highest score in each area with the range between them, the questions where people disagree with who gave which answer, and a table of all 30 questions with the count of each answer.
- People disagree on a question when two or more of them answered it and they did not all give the same answer. "Not sure" and "Does not apply" each count as an answer. A blank does not.
- Disagreements are listed by the widest gap in points first, then in question order. "Not sure" counts as 0 and "Does not apply" is left out of the gap.
- "Copy combined summary as Markdown" and "Download combined answers as CSV" hand the same figures out. The summary has a disagreement table. The CSV has one row for each question, with a "People disagree" column and a column for each person's answer, and ends with the combined answer and the rule that made it.
- The combined set is separate from the answers on the page. "Clear answers" and "Load an example" leave it alone. "Remove combined answers" takes it away and empties the box.

To try it, press "Load three made-up people". They are three people at the same made-up company, and the first is the example:

```
Ops lead a=12101310022123112n1x301120n102
Sales lead a=12101330023123212n1x301n20n001
Marketing lead a=2210031002212310211x30112nn103
```

| Area | Lowest | Highest | Range |
|---|---|---|---|
| CRM data quality | 33% | 33% | 0 |
| Lead routing and speed to lead | 40% | 53% | 13 |
| Pipeline and forecasting | 60% | 73% | 13 |
| Reporting and attribution | 33% | 33% | 0 |
| Tools and automation | 40% | 47% | 7 |
| AI and agent readiness | 7% | 27% | 20 |
| **Overall** | **39%** | **40%** | **1** |

The three overall scores are 39%, 40% and 40%, and the three people still disagree on 11 of the 30 questions and agree on 19. The widest gap is on how long a new lead waits for a first response, where the answers run from 1 point to 3.

### One combined set of answers

Under the score ranges, the page turns the combined people into one set of answers, one answer for each question, by a rule you pick in "How to combine the answers to a question":

- **Lowest answer given**, the default. Each question takes the lowest answer anyone gave. "Not sure" counts as 0 points, and a level statement is used ahead of "Not sure" when both score 0. "Does not apply" is used only when everyone who answered gave it.
- **Most common answer.** Each question takes the answer most people gave. A tie goes to the lower answer, with a level statement ahead of "Not sure" when both score 0, and "Does not apply" loses any tie.
- Under both rules a question nobody answered stays blank.

The rule in use is written out on the page, in the combined summary and at the top of the plan. The combined set is scored like any other set of answers, and the page shows its overall score, its six area scores and its top three gaps.

- "Download 90 day plan from the combined answers" saves a plan built from that one set, by rank alone. Efforts, owners and an earlier run belong to the answers on the page above, so they are not in it.
- "Copy link to this combined set" makes a link that holds the rule, every person's answers and the names typed beside them. Opening it shows the same combined set again, with every name exactly as the link holds it, a name that ends in `:`, `,` or `=` included, and leaves the questions above alone. The link can be up to 2000 characters after the address. If the names do not fit, the link is made without them, the people are numbered instead, and the page says so.
- The lowest answer given is the cautious reading: a gap that one person sees is a gap. The most common answer is the majority reading. Neither says who is right.

For the three made-up people the lowest answer given comes to 33%, Ad hoc, with 20 gaps, and the most common answer comes to 38%, Ad hoc, with 20 gaps. By the lowest answer the six areas score 27%, 40%, 60%, 25%, 40% and 7%. The link to the set, with its three names, is 137 characters.

## How it scores

- Each answer is worth 0, 1, 2 or 3 points, in the order the four statements are shown. "Not sure" is worth 0 out of 3. "Does not apply" and a question with no answer are left out.
- An area score is the points earned in that area divided by the points available in it, as a whole percent.
- The overall score is all points earned divided by all points available. It is not the average of the six area scores, so an area with a question left out counts a little less.
- An area with nothing answered shows "No score yet", not 0%.

For the example: 30 questions answered, 1 marked "Does not apply", so 29 questions count and 87 points are available. It earns 34, which is 39%.

## The levels and cut-offs

| Level | Score | What it means |
|---|---|---|
| Ad hoc | 0% to 39% | Work depends on who is doing it and what they remember. |
| Managed | 40% to 64% | Rules exist and are mostly followed, but checks are by hand. |
| Measured | 65% to 84% | The rules are written, checked on a schedule and reported. |
| Engineered | 85% to 100% | The system enforces the rules, and exceptions are the only manual work. |

The level is read from the whole percent, so a score shown as 40% is always Managed. The same table is on the page, and the cut-offs live in `score.js`.

## How gaps are ranked

A gap is a question answered at level 0 or level 1, or "Not sure". Gaps are ranked by this rule, in order:

1. Lowest score first. "Not sure" counts as 0.
2. Then the higher impact weight first.
3. Then the gap in the area with the lower score first.
4. Then the order of the questions in `questions.js`.

The top three are headed "Top three to fix first". Every gap carries a "Why it ranks here" line built from those same three things and nothing else, such as "Answered at the lowest level, 0 of 3 points. Impact weight 3 of 3. Its area scores 20%." It says where a gap sits in the order. It does not say how much fixing it is worth or how long it takes. The line is on the page, in the Markdown summary and the 90 day plan, in the CSV, and in the printed report for the top three.

Every question carries an impact weight of 1, 2 or 3 in `questions.js`:

| Weight | Meaning | Questions |
|---|---|---|
| 3 | Other systems depend on it. A gap here makes other fixes unreliable. | 11 |
| 2 | It costs time or money every week. | 16 |
| 1 | Worth fixing, but little else waits on it. | 3 |

The weights are one person's judgment, not a measurement. They never change a score. They only break ties between gaps with the same score. The area score is used the same way, only between gaps with the same score and the same weight. Change them in `questions.js` if your business ranks things differently.

## The example

"Load an example" fills in answers for Larkspur Freight, a made-up company.

| Area | Score | Level |
|---|---|---|
| CRM data quality | 33% | Ad hoc |
| Lead routing and speed to lead | 40% | Managed |
| Pipeline and forecasting | 60% | Managed |
| Reporting and attribution | 33% | Ad hoc |
| Tools and automation | 47% | Managed |
| AI and agent readiness | 20% | Ad hoc |
| **Overall** | **39%** | **Ad hoc** |

It has 19 gaps, 2 "Not sure" answers and 3 strong points. Its top three gaps are a written rule for what an agent may change, being able to undo a change an agent made, and a person approving what an agent does. All three are answered at 0 points with the top weight, in its lowest area, AI and agent readiness at 20%. Finding out that a sync has broken has the same score and weight in an area that scores 47%, so it is fourth.

## How to edit the questions

All of the content is in `questions.js`. You can change the wording without touching any logic. Each question looks like this:

```js
{
  id: "crm-duplicates",
  area: "crm",
  text: "How are duplicate accounts, contacts and leads handled?",
  levels: [
    "Nobody checks for duplicates.",
    "Duplicates are cleaned up by hand when someone complains.",
    "Duplicates are checked for on a schedule.",
    "Duplicates are blocked at entry and at import, and checked for on a schedule.",
  ],
  good: "A new record is matched against what is already there before it is saved, ...",
  step: "Export your accounts and contacts, run a duplicate check on the file, and count the pairs. ...",
  weight: 3,
  tool: "crm-dedupe-auditor",
},
```

- `levels` has exactly four statements, weakest first. Each one is something a person could observe.
- `good` says what good looks like. `step` is one first step that fits in a week or two.
- `weight` is 1, 2 or 3, as in the table above.
- `tool` is optional. It is the id of one of the nine tools listed in `TOOLS` at the top of the file.
- `EXAMPLE` at the bottom of the file holds the made-up company's answers, the three made-up people for the combined example and the four made-up runs for the history.
- The test suite expects six areas of five questions. If you fork the tool and want a different shape, change `test/questions.test.js` with it.
- A shared link holds one character for each question, in order. Adding, removing or reordering questions makes links copied before the change stop opening.

Run `node --test` after an edit. The tests check the shape of every question and that no text breaks a house rule, such as a long dash or a statistic.

## Privacy

Nothing you pick or type is sent anywhere, and the browser enforces that.

- There is no server, no login, no cookies, no storage and no analytics.
- The address bar does not change while you answer. A link with your answers is only built when you press "Copy link to these answers".
- The answers in a link sit after the `#`, the part of an address a browser never sends to a server. When someone opens the link, the page reads the answers and removes them from the address.
- The company name is never stored and is never part of a link.
- An owner you type under a gap is kept only in the open page. It goes into a link only when you press "Copy link to these answers", and anyone with that link can read it.
- A link to a combined set holds every person's answers and the names beside them. It is only built when you press "Copy link to this combined set".
- Links pasted in for a history are read on the page and never opened. The answers and the names you typed beside them are kept only in the open page, and are gone when you remove them or close or reload the page.
- A link pasted in to compare is read on the page and then cleared from its field. It is never opened, and the answers it held are gone when you close or reload the page.
- Links pasted in to combine are read on the page and never opened. The answers and the names you typed beside them are kept only in the open page, and are gone when you remove them or close or reload the page.

Details and how to check it yourself are in [SECURITY.md](SECURITY.md).

## Limits

- It is self-reported. The score is only as accurate as the answers, and two people at the same company may answer differently. That difference is worth a conversation, and "Combine several people's answers" shows where it is.
- It is not a benchmark. There is no data about other companies in it, and a score says nothing about how you compare with anyone.
- 30 questions cannot cover everything. Quoting, territory design, compensation, enablement, customer success and product data are not in it.
- The questions assume a company with a CRM and inbound leads. Use "Does not apply" where a question does not fit.
- The cut-offs and the impact weights are judgment calls. They are stated on the page and in this file so you can disagree with them.
- The first steps are starting points. They do not replace knowing your own systems.
- The 90 day plan puts three gaps in each 30 days by rank alone. An effort is your own estimate in three sizes, and it only changes the order inside a block, never which block a gap is in. An owner is a name you typed. The page does not know who is free.
- A shared link carries the answers, the efforts and, when they fit in 200 characters, the owners. It never carries the company name. Anyone who has the link can read what is in it.
- Characters you cannot see are not kept in names. A soft hyphen, a zero width space or joiner, a filler that shows as a blank, a variation selector, a tag character and the marks that change the direction text is shown in are removed from a company name and an owner before they are shown or written. A link or a pasted line whose name holds one is refused whole. So an emoji joined from several is shown as its parts, and one that needs a variation selector is shown in its plain form. [SECURITY.md](SECURITY.md) lists the characters.
- The printed report shows the top three gaps in full. From the fourth gap on it prints the question and the first step only.
- A comparison is between two sets of self-reported answers. If a different person answered last time, some of the change is the person, not the systems.
- An earlier link only compares if it has the same 30 questions in the same order. A fork that added, removed or reordered questions cannot read links from before the change.
- A combined set shows where people's answers differ. It does not say who is right, and a range between two people is not a measure of anything but their answers.
- Names in a combined set are whatever you type. The page does not check who answered, and anyone can write a link with any answers in it.
- Up to twelve people can be combined. The combined set has a link and a 90 day plan of its own. It is not part of "Copy link to these answers", the page's own plan or the comparison with an earlier run.
- One combined set of answers is a rule applied to what people picked. It is not a measurement, and the two rules can give different scores for the same people.
- The plan from the combined answers is by rank alone, with no efforts and no owners.
- The ranking uses the answer, the impact weight and the area score, in that order. It knows nothing about cost or what a fix would be worth to you, and the effort you set does not change a rank.
- A history takes three to twelve runs in the order you paste them. A link holds no date, so the page cannot check the order, and it compares only the first run with the last for gaps.
- The lines of a history show seven scores across the runs and nothing else. A rise between two runs is a change in self-reported answers.
- Nothing is saved. Close or reload the page and the answers are gone, unless you copied a link or downloaded a file.

## Security

Nothing you pick or type is sent anywhere, and the browser enforces that. Shared links carry the answers in the link itself. Details and how to verify it are in [SECURITY.md](SECURITY.md).

## Run the tests

Needs Node 20 or newer. No install step.

```bash
node --test
```

There are 665 tests. They run on Linux and Windows on every push.

## Files

| File | What it is |
|---|---|
| `index.html` | The page |
| `questions.js` | The six areas, the 30 questions, the tools and the example. Content only |
| `score.js` | The scoring rules, the levels, the gap ranking, the 90 day split and its two orders, the comparison of two runs, the history of several runs, the combining of several people's answers and the two rules for making one set of them. No DOM |
| `share.js` | Packs the answers into a link, with the efforts and owners, and reads them back, from the address, from pasted text or from several pasted lines. Packs a combined set into a link and reads it back. Refuses anything malformed |
| `report.js` | Builds the Markdown summary, the reason for each gap's rank, the Since last time section, the 90 day plan, the CSV rows, the history summary, and the combined summary and CSV rows, and escapes every typed value |
| `csv.js` | Writes CSV text and makes formula cells safe |
| `chart.js` | Draws the area scores as plain SVG bars and the history as plain SVG lines |
| `app.js` | Builds the questions on the page and connects them to the scoring |
| `guard.js` | Keeps the page hidden if another site tries to embed it |
| `style.css` | Styles, light and dark, and the print layout |
| `test/questions.test.js` | Tests for the shape of the content |
| `test/score.test.js` | Tests for the scoring, the levels and the ranking |
| `test/share.test.js` | Tests for the link, with hostile input |
| `test/compare.test.js` | Tests for the pasted link reader with hostile input, the comparison, and the Since last time text and CSV columns |
| `test/team.test.js` | Tests for the reader of several pasted lines with hostile input, the combining, the combined summary and CSV rows, the two rules for one combined set, its plan, and the combined link with hostile input |
| `test/notes.test.js` | Tests for the effort and owner on a gap: the order of the plan, the link that carries them with hostile input, and the plan and CSV that show them |
| `test/history.test.js` | Tests for the history of runs: the scores across runs, the gaps between the first run and the last, the table and the summary |
| `test/report.test.js` | Tests for the Markdown summary and the plan |
| `test/csv.test.js` | Tests for the CSV writer and the download's rows |
| `test/security.test.js` | Tests that the security promises still hold, including a run of the page's scripts against hostile links, hostile pasted text, hostile names, hostile owners and a hostile company name |

## More free GTM tools

This is one of a series of open source tools. Each one is free, has no signup, and keeps your data on your machine. Three of them can optionally send text you pick to a model provider, with your own key, and only when you turn that on.

| Tool | What it does | Code |
|---|---|---|
| [Speed-to-Lead Calculator](https://seankhenry.com/tools/speed-to-lead-calculator) | How fast your team answers new leads, and what the delay costs. Runs in the browser. | [Source](https://github.com/shenrydev/speed-to-lead-calculator) |
| [CRM Dedupe Auditor](https://seankhenry.com/tools/crm-dedupe-auditor) | Finds likely duplicate records in a CRM export and says why each pair matched. Runs in the browser. | [Source](https://github.com/shenrydev/crm-dedupe-auditor) |
| [Rev Share and Payout Calculator](https://seankhenry.com/tools/rev-share-payout-calculator) | Partner payouts, tiers, holds and statements from one file. Runs in the browser. | [Source](https://github.com/shenrydev/rev-share-payout-calculator) |
| [Dedupe CLI](https://seankhenry.com/tools/dedupe-cli) | Finds duplicate records in a CRM export from the command line, and writes a cleaned copy. | [Source](https://github.com/shenrydev/Dedupe-CLI) |
| [GTM Agent Skills](https://seankhenry.com/tools/gtm-agent-skills) | Skills that teach a coding agent common RevOps jobs. | [Source](https://github.com/shenrydev/gtm-agent-skills) |
| [GTM MCP Server](https://seankhenry.com/tools/gtm-mcp-server) | A read-only local MCP server with tools for CRM exports. | [Source](https://github.com/shenrydev/GTMMCPserver) |
| [RevOps Plugin for Claude Code](https://seankhenry.com/tools/revops-plugin) | The skills, an analyst agent and the server in one install. | [Source](https://github.com/shenrydev/RevOpspluginforClaudeCode) |
| [Awesome GTM Engineering](https://seankhenry.com/tools/awesome-gtm-engineering) | A curated list of open source GTM tools, with the license on every entry. | [Source](https://github.com/shenrydev/awesome-gtm-engineering) |
| [Agent Guardrail Starter](https://seankhenry.com/tools/agent-guardrail-starter) | A plan, limits, approval, a receipt and an undo between an automated agent and changes to your CRM records. | [Source](https://github.com/shenrydev/agent-guardrail-starter) |
| [ICP Account Scorer](https://seankhenry.com/tools/icp-account-scorer) | Scores every account in a CSV from 0 to 100 against your ideal customer profile, with a tier and the reasons. Runs in the browser. | [Source](https://github.com/shenrydev/ICP-account-scorer) |
| [Reverse Funnel Calculator](https://seankhenry.com/tools/reverse-funnel-calculator) | Works backwards from a revenue target to the deals, meetings and leads it takes, and the dates each must exist by. Runs in the browser. | [Source](https://github.com/shenrydev/reverse-funnel-calculator) |
| [Pipeline Coverage Calculator](https://seankhenry.com/tools/pipeline-coverage-calculator) | Whether you have enough pipeline to hit the number, and how much more you need if not. Runs in the browser. | [Source](https://github.com/shenrydev/pipeline-coverage-calculator) |
| [Account Research Brief](https://seankhenry.com/tools/account-research-brief) | Paste what you already have about one account and get a one-page brief with fixed sections, every signal quoted from your own text. Runs in the browser. | [Source](https://github.com/shenrydev/account-research-brief) |
| [Call Transcript to CRM Notes](https://seankhenry.com/tools/call-transcript-to-crm-notes) | Paste one sales call transcript and get CRM-ready notes with fixed sections, every next step quoted from the transcript. Runs in the browser. | [Source](https://github.com/shenrydev/call-transcript-to-crm-notes) |
| [Sales Capacity Planner](https://seankhenry.com/tools/sales-capacity-planner) | How many reps you need, hired by when, to hit the number, from your own quota, ramp, attrition and hiring plan. Runs in the browser. | [Source](https://github.com/shenrydev/sales-capacity-planner) |
| [CAC Payback and LTV Calculator](https://seankhenry.com/tools/cac-payback-ltv-calculator) | What a customer costs to win, how long it takes to earn that back, and what a customer is worth, with the definition used shown. Runs in the browser. | [Source](https://github.com/shenrydev/cac-payback-ltv-calculator) |
| [Sales Commission Calculator](https://seankhenry.com/tools/sales-commission-calculator) | What each rep is paid on a set of closed deals under a tiered plan, with quota, tiers, a cap and a draw, and the working shown line by line. Runs in the browser. | [Source](https://github.com/shenrydev/sales-commission-calculator) |
| [Discount Impact Calculator](https://seankhenry.com/tools/discount-impact-calculator) | What a discount does to margin per deal and how many more deals it takes to make the same total margin, with the working shown line by line. Runs in the browser. | [Source](https://github.com/shenrydev/discount-impact-calculator) |
| [Outbound Math Calculator](https://seankhenry.com/tools/outbound-math-calculator) | How many accounts, contacts, replies and touches it takes to hold the meetings you need, from your own rates, with a check against the team's time. Runs in the browser. | [Source](https://github.com/shenrydev/outbound-math-calculator) |

## Contributing

Want to help? See [CONTRIBUTING.md](CONTRIBUTING.md). New questions and better wording are welcome.

## License

[MIT](LICENSE). Built by [Sean Henry](https://seankhenry.com).
