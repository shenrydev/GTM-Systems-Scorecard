# Contributing to GTM Systems Scorecard

Thanks for wanting to help. Small, focused changes are the easiest to review.

## Before you start

- For a bug, open an issue with the steps to see it. For a new feature or a new question, open an issue first so we can agree on the shape before you write code.
- For a security problem, do not open a public issue. Follow [SECURITY.md](SECURITY.md).

## Changing the questions

All of the content lives in `questions.js`: the six areas, the 30 questions, the four answer levels of each, the "what good looks like" line, the first step, the impact weight and the optional free tool. You can change wording there without touching any logic. The README section "How to edit the questions" has the rules, and `test/questions.test.js` checks them.

- An answer level is something a person could observe, not "poor" or "good".
- No statistics, no industry benchmarks and no company names.
- Adding, removing or reordering questions changes what an old shared link means. Say so in the pull request.

## Rules for a change

- No dependencies. The project has none, and a test fails if one is added.
- No network code. Nothing here sends data anywhere, and that is a promise to the people who use it.
- The page must keep working from a plain file with no build step, and the content security policy in `index.html` stays as strict as it is.
- Every change in behavior comes with a test.
- Sample answers are made up. Never commit a real company's answers or name.
- Plain words in text people read. No em dashes.

## Run the tests

```bash
npm test
```

There is no install step.

## Send the change

1. Fork the repository and make a branch.
2. Make the change with its test.
3. Run the tests.
4. Open a pull request that says what changed and why.

By contributing, you agree that your work is released under the [MIT license](LICENSE).
