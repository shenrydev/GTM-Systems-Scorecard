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

  var api = { PREFIX: PREFIX, MAX_LENGTH: MAX_LENGTH, MAX_PASTED: MAX_PASTED, encode: encode, decode: decode, decodePasted: decodePasted };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GtmScorecardShare = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
