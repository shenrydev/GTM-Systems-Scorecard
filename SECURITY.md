# Security

## What this tool does with your data

Nothing leaves your browser.

- There is no server, no database, no login, no cookies, and no analytics.
- The page has no third-party scripts, fonts, or images.
- A content security policy in `index.html` sets `default-src 'none'`. The browser itself refuses any network request the page tries to make, including to this project's author.
- Your answers and the company name live only in the open page. Nothing is saved, on a server or in your browser. Reload the page and they are gone.
- The address bar does not change while you answer, so your answers do not end up in browser history.
- The example is built into the page. Loading it makes no request.
- A download is built by the page and handed to your browser to save on your device. It happens only when you press a download button, and it makes no request.
- "Copy summary as Markdown" puts text on your clipboard when you press it, or shows it in a read-only box when the clipboard is not available. The page never reads your clipboard.
- "Copy link to these answers" builds a link with your answers after the `#`, one character for each question. Browsers do not send that part of an address to any server. When someone opens the link, the page reads the answers and then removes them from the address. The company name is never in the link. Anyone you send the link to can see the answers in it, and the link you opened stays in your own history.
- An effort you pick and an owner you type under a gap live only in the open page. They are added to that same link, after the answers, only when you press "Copy link to these answers": one character for each effort, and the owners' names when the whole link stays within 200 characters. When the names do not fit they are left out and the page says so. Anyone with the link can read the names in it.
- "Copy link to this combined set" builds a link that holds the rule you picked, every person's answers and the names typed beside them, after the `#`. It is only built when you press the button. When someone opens it, the page reads the set and then removes it from the address. Anyone with the link can read every person's answers and names.
- "History of runs" reads the lines you paste into its box, each one a link with an optional name in front, in the same way as the combined answers below. The page keeps only the answers each link held and the name typed beside it, until you remove the history or close or reload the page.
- "Compare with last time" reads a link you paste into its field. The text is checked on the page and is never opened as an address, never stored and never sent. Once it is read the field is emptied, and the page keeps only the answers the link held, each one of seven fixed values, until you remove the comparison, clear the answers, load the example, open another share link in the same page, or close or reload the page. The page never reads your clipboard to get the link: you paste it yourself.
- "Combine several people's answers" reads the lines you paste into its box, each one a link with an optional name in front. The text is checked on the page and is never opened as an address, never stored and never sent. The page keeps only the answers each link held, each one of seven fixed values, and the name typed beside it, until you remove the combined answers or close or reload the page. The text stays in its own box so you can add a line. "Add the answers on this page" writes the page's own answers into the box, in the same form a link carries. The page never reads your clipboard.
- A gap can link to another free tool by the same author. Those are ordinary links that go nowhere unless you click one. The page sends no referrer when you do.

## How to check this yourself

1. Open the page, then open your browser's developer tools and select the Network tab.
2. Answer questions, load the example, copy a summary and download a file. No requests appear.
3. Read the source. It is nine small files: `index.html`, `guard.js`, `questions.js`, `score.js`, `share.js`, `csv.js`, `report.js`, `chart.js`, `app.js`.

You can also download the repo, turn off your internet connection, and open `index.html`. It works the same.

## What it defends against

| Attack | Defense |
|---|---|
| Your answers being sent somewhere | The content security policy blocks every outbound request. There is no code that makes one. |
| A hostile shared link: script, markup or odd values after the `#` | The part after the `#` is read by one function. It must be `a=` followed by exactly 30 characters, each one of `0 1 2 3 n x -`, then nothing or the optional parts in the next row, and no longer than 200 characters in all. Anything else is ignored whole, and the page opens with no answers. Each character is turned into one of seven fixed values, so no text from the answers is ever written to the page. The values are checked against the six allowed answers a second time before a button is ticked. |
| A hostile effort or owner in a shared link | After the answers a link may hold `&e=` and exactly 30 characters, each one of `s m l -`, and then `&o=` with exactly 30 marks and `&n=` with a list of names, in that order and with nothing else. A name must be made only of letters, digits, `_`, `%` and `-`, must unpack to 1 to 40 characters with no control character, no line break and no stray spaces, may not be there twice and must be used by a mark. One part that fails refuses the whole link, the answers included. An effort becomes one of three fixed values. An owner is the only text a link can put on the page, and it is only ever the value of its own field and the plain text of one line in the printed report, never an attribute, a link or a file name. It is cleaned and cut to 40 characters again when it is set. |
| An owner typed under a gap that holds script, markup, Markdown or a formula | The owner is cleaned and cut to 40 characters, and never in the middle of a character made of two halves. On the page it is the value of its own field and the plain text of one line. In the 90 day plan it goes through the same escape function as the company name. In the CSV it is written by the same function that makes formula cells safe. In a link it is packed so that it holds only letters, digits, `_`, `%` and `-`. Efforts and owners are kept in plain lists by the question's position, never under a name taken from input. |
| A hostile link to a combined set | A link that starts `t=` is read by one function of its own. It must be no longer than 2000 characters, name one of two rules with `l` or `c`, and hold 2 to 12 people, each one exactly 30 characters of `0 1 2 3 n x -` with at least one answer, and optionally a name packed and checked like an owner's, up to 40 characters. Anything else is ignored whole and nothing on the page changes. What passes is written into the "Combine several people's answers" box as the same lines a person would paste, and then read again by the reader in the row below, so a set from a link is checked twice and its names land only where a pasted name does. The answers on the page are not touched. |
| A hostile value pasted into the "History of runs" box | The pasted text goes through the same reader as the "Combine several people's answers" box, described below, with a limit of 3 to 12 lines. One line that fails refuses the whole paste with a message that holds the number of the line and no text from it. A run's name is only ever placed as the plain text of one table cell, and in the copied summary it goes through the same escape function as the company name. The lines of the chart are drawn from numbers the page worked out, each clamped to between 0 and 100. No name reaches the chart or its label. |
| A hostile value pasted into the "Link from an earlier run" field: script, markup, a `javascript:` or `data:` address, a link to another site, or a very long text | The pasted text goes to one function and nowhere else. Text longer than 2048 characters is refused unread. What comes before the first `#` must be empty or a plain `http://`, `https://` or `file://` address made of ordinary address characters, and is then thrown away. What comes after goes through the same reader as a shared link: `a=` and exactly 30 characters, each one of `0 1 2 3 n x -`. Anything else is ignored whole with a plain message, and nothing on the page changes. No part of the pasted text is written to the page, put in a link, used as an address, or added to a download. The page never follows the link. |
| Script injection into the page | The page never builds HTML from text. Trusted Types is enforced, so browsers that support it refuse to let any script do so. Every question, answer and result is placed as plain text. |
| Running text as code | The policy blocks `eval` and similar. Inline scripts and inline styles are blocked too. |
| Another site embedding the tool to trick you (clickjacking) | The page stays hidden unless it is the top-level page. |
| A hostile value pasted into the "Combine several people's answers" box: script, markup, a `javascript:` or `data:` address, a link to another site, too many lines, or a very long text | The pasted text goes to one function and nowhere else. Text longer than 30000 characters is refused unread. There must be 2 to 12 lines that are not blank. The last word of each line goes through the same reader as a link pasted in to compare, so it must be `a=` and exactly 30 characters, each one of `0 1 2 3 n x -`, alone or after a plain `http://`, `https://` or `file://` address. One line that fails refuses the whole paste, the good lines included, with a message that holds the number of the line and no text from it. Nothing on the page changes. No link is written to the page, put in a link, used as an address, or added to a download. |
| A name typed in front of a link that holds script, markup, Markdown or a formula | A name is never cut to fit: one over 40 characters, or one with a control character in it, refuses the whole paste. A name that passes is only ever placed as plain text in a table cell or a line of a list, never in an attribute, a link or a file name. In the combined summary it goes through the same escape function as the company name. In the combined CSV it sits behind the fixed words "Answer from" in a header cell, which is written by the same function that makes formula cells safe. Names are kept in a plain list by position, never used as a key. |
| A company name that holds script or markup | The name is only ever the value of its own field and the plain text of one line in the printed report. It is never placed in an attribute, a link or a file name. It is cut at 80 characters, and never in the middle of a character made of two halves, such as an emoji. |
| A company name that a spreadsheet would run as a formula when you open the CSV | The download is written by one function. A text cell that starts with `=`, `+`, `-`, `@`, a tab, or a carriage return gets a leading apostrophe, so it is shown as text. Line breaks and tabs in the name become spaces first. Points and scores are written as plain numbers. |
| A company name that holds Markdown, markup or a link, copied in the summary or the plan | The name goes through one escape function. `\` is escaped first, then `&`, `<`, and `>` become entities, then `` \| ` * _ [ ] ~ # `` get a backslash. Line breaks become spaces, so the name cannot start a heading or a table row. A backslash is put into `http:`, `https:`, `ftp:`, `mailto:`, and `www.` so a bare address is not turned into a link, and an empty comment is put after `@` so a bare email address is not turned into a mail link or a mention. |
| A link on the page that leads somewhere unexpected | A gap can only link to one of nine fixed addresses in `questions.js`, all under `https://seankhenry.com/tools/`. A test checks the list. Each link is marked `noopener`, and the page sends no referrer. |
| A download with a misleading name | The four downloads always have the same four fixed file names. No typed text is used in a file name. |
| A value chosen to break the page's own code, such as `__proto__` | Answers are kept in a plain list by position, never under a name taken from input. A tool is looked up only by a name that the data file itself holds. |
| A compromised dependency | There are none. |
| Tracking or data left behind | No cookies, no local storage, no analytics, and nothing written to the address while you answer. |

Tests in `test/security.test.js` check these on every change, so a later edit cannot quietly remove one. They also run the page's scripts against hostile links, hostile pasted text, hostile names, hostile owners and a hostile company name, and check where every piece of that text ends up.

## Limits you should know

- This is a static page hosted on GitHub Pages. Whoever controls this repository controls what the demo serves. If that matters to you, download the files, read them, and run your own copy.
- The frame protection relies on script, because GitHub Pages cannot send the response header that does this job natively. It fails closed: if scripts are disabled, the page stays hidden.
- Browser extensions you have installed can read any page you visit. No web page can prevent that.
- A downloaded file is an ordinary file on your device. It holds your answers and the company name if you typed one. Whoever you send it to can read them.
- A shared link contains the answers in it, and the efforts and owners if you set any. Anyone who has the link can read them, and it is stored in the history of any browser that opens it.
- A link to a combined set contains every person's answers and the names typed beside them. Send it only to people who may see all of them.
- A name in a link is not proof of anything. Anyone can write a link with any owner or any person's name in it.
- A combined set trusts the links and the names you paste. The page cannot tell who answered, and the names appear in the combined summary and CSV you hand out.
- A share link opened in a page that is already open replaces the answers. An earlier run being compared, the efforts and owners that were set and the example's company name are dropped with them, so none of them is shown for answers it does not belong to. A company name you typed yourself stays.
- A link to a combined set opened in a page that is already open replaces the combined set and the text in its box. The answers, the comparison and the history are left alone.
- A comparison trusts the link you paste. Anyone can write a link with any answers in it, so an earlier run is only as true as where you kept the link.
- Text on your clipboard can be read by whatever you paste it into.

## Supply chain

- Zero runtime dependencies and zero build step. What is in the repo is what runs.
- The test workflow pins its one GitHub Action to a commit and has read-only permissions.

## Reporting a problem

Open a private report from the repository's Security tab, under "Report a vulnerability". Please do not open a public issue for security problems.
