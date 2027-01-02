// Packs the answers into the part of a link after the "#", and reads them
// back. Browsers never send that part of an address to a server.
// Pure text in, pure data out: no DOM and no network.
//
// The format is "a=" followed by one character for each question, in order:
//   0 1 2 3   the level picked
//   n         "Not sure"
//   x         "Does not apply"
//   -         not answered
// Two optional parts may follow, for the effort and the owner set on a gap:
//   &e=       one character for each question: s, m or l, or - for not set
//   &o=       one character for each question: which name owns it, or - for nobody
//   &n=       the names, each one packed so it holds only letters, digits, _ % and -
// A combined set of several people's answers has a format of its own, "t=".
// Anything that is not exactly one of these is ignored whole.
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
  // The longest an owner's name may be.
  var MAX_OWNER = 40;
  // A fragment holding a combined set longer than this is not even looked at.
  var MAX_TEAM_LENGTH = 2000;
  // The characters a packed name is made of.
  var NAME = "[A-Za-z0-9_%-]+";
  // Characters a name may not hold when it is read from a link or a pasted
  // line: control characters and line breaks, and the characters that take
  // no room or change the direction text is shown in, such as a soft hyphen,
  // a zero width space, a Hangul filler, a variation selector, a tag
  // character or a right-to-left override. A name with one of those can
  // read as another name, or as no name at all.
  var CONTROL = /[\u0000-\u001f\u007f\u0085\u2028\u2029\u00ad\u034f\u061c\u115f\u1160\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0\u{e0000}-\u{e007f}]/u;
  // The second kind alone. A typed name loses them without a space left behind.
  var HIDDEN = /[\u00ad\u034f\u061c\u115f\u1160\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0\u{e0000}-\u{e007f}]+/gu;
  var DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";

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

  // A typed name made plain: characters that take no room or change the
  // direction of text are removed, control characters and line breaks become
  // spaces, runs of spaces become one, and it is cut to `limit` characters
  // without splitting a character in two.
  function cleanName(value, limit) {
    var text = typeof value === "string" ? value : "";
    text = text.replace(HIDDEN, "").replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
    if (text.length <= limit) return text;
    var kept = text.slice(0, limit);
    var last = kept.charCodeAt(kept.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) kept = kept.slice(0, -1);
    return kept.trim();
  }

  // Packs a name so it holds only letters, digits, "_", "%" and "-". Returns
  // null for text that cannot be packed, such as half of a character.
  function packName(text) {
    try {
      return encodeURIComponent(text).replace(/[.!~*'()]/g, function (char) {
        return "%" + char.charCodeAt(0).toString(16).toUpperCase();
      });
    } catch (error) {
      return null;
    }
  }

  // Unpacks a name, or returns null when it is not a packed name of 1 to
  // `limit` characters with no control character, no character that takes no
  // room or changes the direction of text, and no stray spaces. The
  // name is passed on as plain text for the caller to place as text.
  function unpackName(packed, limit) {
    if (!new RegExp("^" + NAME + "$").test(packed)) return null;
    var name;
    try {
      name = decodeURIComponent(packed);
    } catch (error) {
      return null;
    }
    if (name === "" || name.length > limit || CONTROL.test(name)) return null;
    return name === cleanName(name, limit) ? name : null;
  }

  // The characters of a body turned into answers, each one of seven fixed values.
  function answersOf(body) {
    var answers = [];
    for (var i = 0; i < body.length; i++) {
      var char = body.charAt(i);
      if (char === "n" || char === "x") answers.push(char);
      else if (char === BLANK) answers.push(null);
      else answers.push(Number(char));
    }
    return answers;
  }

  // Reads the efforts and owners that follow the answers. Returns null when
  // the text is not exactly the optional parts described at the top.
  function notesOf(rest, count) {
    var efforts = [];
    var owners = [];
    for (var i = 0; i < count; i++) {
      efforts.push("");
      owners.push("");
    }
    if (rest === "") return { efforts: efforts, owners: owners };
    var parts = new RegExp("^(?:&e=([-sml]{" + count + "}))?(?:&o=([-0-9a-z]{" + count + "})&n=(" + NAME + "(?:," + NAME + ")*))?$").exec(rest);
    if (!parts) return null;
    if (parts[1]) {
      for (var e = 0; e < count; e++) if (parts[1].charAt(e) !== BLANK) efforts[e] = parts[1].charAt(e);
    }
    if (parts[2]) {
      var names = parts[3].split(",");
      if (names.length > DIGITS.length) return null;
      var used = [];
      for (var n = 0; n < names.length; n++) {
        names[n] = unpackName(names[n], MAX_OWNER);
        // A name that is not valid, or is there twice, refuses the whole link.
        if (names[n] === null || names.indexOf(names[n]) !== n) return null;
        used.push(false);
      }
      for (var o = 0; o < count; o++) {
        var char = parts[2].charAt(o);
        if (char === BLANK) continue;
        var at = DIGITS.indexOf(char);
        if (at >= names.length) return null;
        owners[o] = names[at];
        used[at] = true;
      }
      // A name nobody owns anything under refuses the whole link too.
      if (used.indexOf(false) !== -1) return null;
    }
    return { efforts: efforts, owners: owners };
  }

  // Reads a whole fragment: the answers, and the efforts and owners when
  // they are there. Returns null when the text is not well formed for exactly
  // `count` questions. A leading "#" is allowed.
  function parse(fragment, count) {
    if (typeof fragment !== "string" || !(count > 0) || count > MAX_LENGTH) return null;
    if (fragment.length > MAX_LENGTH) return null;
    var text = fragment.charAt(0) === "#" ? fragment.slice(1) : fragment;
    if (text.length < PREFIX.length + count || text.slice(0, PREFIX.length) !== PREFIX) return null;
    var body = text.slice(PREFIX.length, PREFIX.length + count);
    if (!/^[0-3nx-]+$/.test(body)) return null;
    var notes = notesOf(text.slice(PREFIX.length + count), count);
    if (notes === null) return null;
    return { answers: answersOf(body), efforts: notes.efforts, owners: notes.owners };
  }

  // Returns an array of `count` answers, or null when the text is not a
  // well formed set of answers for exactly that many questions. A leading
  // "#" is allowed. Each character is turned into one of seven fixed values,
  // so no text from the link is ever passed on. Efforts and owners after the
  // answers must be well formed too, and are left out of what is returned.
  function decode(fragment, count) {
    var read = parse(fragment, count);
    return read === null ? null : read.answers;
  }

  // Returns { efforts, owners }, one of each for every question, or null
  // when decode above would return null. An effort is "s", "m", "l" or "".
  // An owner is a name of up to MAX_OWNER characters or "". A link with
  // neither gives them all as "".
  function decodeNotes(fragment, count) {
    var read = parse(fragment, count);
    return read === null ? null : { efforts: read.efforts, owners: read.owners };
  }

  // Packs the answers with the efforts and owners set on them. `notes` is
  // { efforts, owners }, one of each for every question. With none set the
  // text is the same as encode() gives. The efforts always fit. The owners
  // are left out when the whole text would be over MAX_LENGTH with its "#",
  // when there are more names than there are marks for, or when a name
  // cannot be packed. Returns { text, efforts, owners, left }: whether the
  // text holds efforts, whether it holds owners, and whether owners were left out.
  function encodeWithNotes(answers, notes) {
    var count = answers.length;
    var out = { text: encode(answers), efforts: false, owners: false, left: false };
    var efforts = notes && Array.isArray(notes.efforts) ? notes.efforts : [];
    var owners = notes && Array.isArray(notes.owners) ? notes.owners : [];
    var sizes = "";
    var marks = "";
    var names = [];
    var packed = [];
    var fits = true;
    for (var i = 0; i < count; i++) {
      var effort = efforts[i];
      sizes += effort === "s" || effort === "m" || effort === "l" ? effort : BLANK;
      var owner = cleanName(owners[i], MAX_OWNER);
      if (owner === "") {
        marks += BLANK;
        continue;
      }
      var at = names.indexOf(owner);
      if (at === -1) {
        at = names.push(owner) - 1;
        packed.push(packName(owner));
        if (packed[at] === null || packed[at] === "") fits = false;
      }
      marks += at < DIGITS.length ? DIGITS.charAt(at) : BLANK;
    }
    if (sizes.replace(/-/g, "") !== "") {
      out.text += "&e=" + sizes;
      out.efforts = true;
    }
    if (names.length === 0) return out;
    var withOwners = out.text + "&o=" + marks + "&n=" + packed.join(",");
    if (fits && names.length <= DIGITS.length && withOwners.length + 1 <= MAX_LENGTH) {
      out.text = withOwners;
      out.owners = true;
    } else out.left = true;
    return out;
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
  //   "label"  a line whose name is over MAX_LABEL characters or holds a control character,
  //            or one that takes no room or changes the direction of text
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
      if (label.length > MAX_LABEL || CONTROL.test(label)) return { error: "label", line: i + 1 };
      runs.push({ label: label, answers: answers });
    }
    return { runs: runs };
  }

  // Packs a combined set of several people's answers into the part of a
  // link after the "#". The format is "t=", then "l" for the lowest answer
  // given or "c" for the most common, then for each person ";", one
  // character for each question as above, and optionally ":" and a packed name.
  // `runs` is a list of { label, answers }. The names are left out when the
  // text would be over MAX_TEAM_LENGTH with its "#" or a name cannot be
  // packed. Returns { text, names, left }: whether the text holds names and
  // whether names were left out.
  function encodeTeam(rule, runs) {
    var head = "t=" + (rule === "common" ? "c" : "l");
    var bare = head;
    var named = head;
    var any = false;
    var fits = true;
    runs.forEach(function (run) {
      var body = ";" + encode(run.answers).slice(PREFIX.length);
      var label = cleanName(run.label, MAX_LABEL);
      var packed = label === "" ? "" : packName(label);
      if (packed === null) fits = false;
      if (packed) any = true;
      bare += body;
      named += body + (packed ? ":" + packed : "");
    });
    if (!any) return { text: bare, names: false, left: false };
    if (fits && named.length + 1 <= MAX_TEAM_LENGTH) return { text: named, names: true, left: false };
    return { text: bare, names: false, left: true };
  }

  // Reads a combined set back. Returns { rule, runs: [{ label, answers }] },
  // or null when the text is not exactly the format above for `count`
  // questions and between `min` and `max` people, each with at least one
  // answer. A leading "#" is allowed. `rule` is "lowest" or "common". Each
  // answer is one of seven fixed values. A name is passed on as plain text
  // for the caller to place as text, and is "" when the person has none.
  function decodeTeam(fragment, count, min, max) {
    if (typeof fragment !== "string" || !(count > 0) || count > MAX_LENGTH) return null;
    if (fragment.length > MAX_TEAM_LENGTH || !(min >= 1) || !(max >= min)) return null;
    var text = fragment.charAt(0) === "#" ? fragment.slice(1) : fragment;
    if (!/^t=[lc];/.test(text)) return null;
    var pieces = text.slice(4).split(";");
    if (pieces.length < min || pieces.length > max) return null;
    var runs = [];
    for (var i = 0; i < pieces.length; i++) {
      var body = pieces[i].slice(0, count);
      var rest = pieces[i].slice(count);
      if (body.length !== count || !/^[0-3nx-]+$/.test(body) || /^-+$/.test(body)) return null;
      var label = "";
      if (rest !== "") {
        if (rest.charAt(0) !== ":") return null;
        label = unpackName(rest.slice(1), MAX_LABEL);
        if (label === null) return null;
      }
      runs.push({ label: label, answers: answersOf(body) });
    }
    return { rule: text.charAt(2) === "c" ? "common" : "lowest", runs: runs };
  }

  var api = { PREFIX: PREFIX, MAX_LENGTH: MAX_LENGTH, MAX_PASTED: MAX_PASTED, encode: encode, decode: decode, decodePasted: decodePasted, MAX_LINES_TEXT: MAX_LINES_TEXT, MAX_LABEL: MAX_LABEL, decodeLines: decodeLines, MAX_OWNER: MAX_OWNER, MAX_TEAM_LENGTH: MAX_TEAM_LENGTH, cleanName: cleanName, decodeNotes: decodeNotes, encodeWithNotes: encodeWithNotes, encodeTeam: encodeTeam, decodeTeam: decodeTeam };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GtmScorecardShare = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
