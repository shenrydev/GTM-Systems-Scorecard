// Packs the answers into the part of a link after the "#", and reads them
// back. Browsers never send that part of an address to a server.
// Pure text in, pure data out: no DOM and no network.
//
// The format is "a=" followed by one character for each question, in order:
//   0 1 2 3   the level picked
//   n         "Not sure"
//   x         "Does not apply"
//   -         not answered
// Anything that is not exactly that is ignored whole.
(function (root) {
  "use strict";

  var PREFIX = "a=";
  var BLANK = "-";
  // A fragment longer than this is not even looked at.
  var MAX_LENGTH = 200;
  // Pasted text longer than this is not even looked at.
  var MAX_PASTED = 2048;
  // Text holding several runs, one on each line, longer than this is not even looked at.
  var MAX_LINES_TEXT = 30000;
  // The longest a name in front of a run may be.
  var MAX_LABEL = 40;

  function encode(answers) {
    return (
      PREFIX +
      answers
        .map(function (answer) {
          if (answer === 0 || answer === 1 || answer === 2 || answer === 3) return String(answer);
          if (answer === "n" || answer === "x") return answer;
          return BLANK;
        })
        .join("")
    );
  }

  // Returns an array of `count` answers, or null when the text is not a
  // well formed set of answers for exactly that many questions. A leading
  // "#" is allowed. Each character is turned into one of seven fixed values,
  // so no text from the link is ever passed on.
  function decode(fragment, count) {
    if (typeof fragment !== "string" || !(count > 0) || count > MAX_LENGTH) return null;
    if (fragment.length > MAX_LENGTH) return null;
    var text = fragment.charAt(0) === "#" ? fragment.slice(1) : fragment;
    if (text.length !== PREFIX.length + count || text.slice(0, PREFIX.length) !== PREFIX) return null;
    var body = text.slice(PREFIX.length);
    if (!/^[0-3nx-]+$/.test(body)) return null;
    var answers = [];
    for (var i = 0; i < body.length; i++) {
      var char = body.charAt(i);
      if (char === "n" || char === "x") answers.push(char);
      else if (char === BLANK) answers.push(null);
      else answers.push(Number(char));
    }
    return answers;
  }

  // Reads the answers out of text someone pasted: a whole share link, or just
  // the part from "a=" on. The text is never opened as an address. Spaces and
  // line breaks around it are dropped. What comes before the first "#" must be
  // nothing at all or look like a plain web or file address, and is then
  // thrown away. The rest goes through decode above, so the same rules apply
  // and no pasted text is ever passed on.
  function decodePasted(text, count) {
    if (typeof text !== "string" || text.length > MAX_PASTED) return null;
    var trimmed = text.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "");
    var at = trimmed.indexOf("#");
    if (at === -1) return decode(trimmed, count);
    if (at > 0 && !/^(https?|file):\/\/[A-Za-z0-9._~%\/:@?&=+,;!$*()\[\]-]*$/i.test(trimmed.slice(0, at))) return null;
    return decode(trimmed.slice(at), count);
  }

  // Removes the spaces, tabs and other blank characters around a piece of text.
  function trimBlank(text) {
    return text.replace(/^[\s\u0000-\u001f\u007f\u0085]+|[\s\u0000-\u001f\u007f\u0085]+$/g, "");
  }

  // Reads several runs out of pasted text, one on each line, for combining
  // several people's answers. A line is an optional name, then a share link or
  // the part from "a=" on, with a space between them. A ":" , "," or "=" after
  // the name is dropped. Blank lines are skipped.
  //
  // Returns { runs: [{ label, answers }] } or { error, line }. One bad line
  // refuses the whole text, so a set is never built from part of a paste:
  //   "long"   the text is over MAX_LINES_TEXT characters, and was not read
  //   "few"    fewer than `min` lines
  //   "many"   more than `max` lines
  //   "link"   a line whose last word is not a well formed set of answers
  //   "empty"  a line whose link has no answers in it
  //   "label"  a line whose name is over MAX_LABEL characters or holds a control character
  // The link goes through decodePasted above, so the same rules apply. The
  // name is passed on as plain text for the caller to place as text. An
  // unnamed line gets an empty label.
  function decodeLines(text, count, min, max) {
    if (typeof text !== "string" || text.length > MAX_LINES_TEXT) return { error: "long", line: 0 };
    if (!(min >= 1) || !(max >= min)) return { error: "few", line: 0 };
    var lines = text.split(/\r\n|\r|\n/).filter(function (line) {
      return trimBlank(line) !== "";
    });
    if (lines.length < min) return { error: "few", line: 0 };
    if (lines.length > max) return { error: "many", line: 0 };
    var runs = [];
    for (var i = 0; i < lines.length; i++) {
      var line = trimBlank(lines[i]);
      var cutAt = Math.max(line.lastIndexOf(" "), line.lastIndexOf("\t"));
      var link = line.slice(cutAt + 1);
      var label = trimBlank(line.slice(0, cutAt + 1)).replace(/[ \t]*[:,=]$/, "").replace(/[ \t]+/g, " ");
      var answers = decodePasted(link, count);
      if (answers === null) return { error: "link", line: i + 1 };
      var any = answers.some(function (answer) {
        return answer !== null;
      });
      if (!any) return { error: "empty", line: i + 1 };
      if (label.length > MAX_LABEL || /[\u0000-\u001f\u007f\u0085\u2028\u2029]/.test(label)) return { error: "label", line: i + 1 };
      runs.push({ label: label, answers: answers });
    }
    return { runs: runs };
  }

  var api = { PREFIX: PREFIX, MAX_LENGTH: MAX_LENGTH, MAX_PASTED: MAX_PASTED, encode: encode, decode: decode, decodePasted: decodePasted, MAX_LINES_TEXT: MAX_LINES_TEXT, MAX_LABEL: MAX_LABEL, decodeLines: decodeLines };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GtmScorecardShare = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
