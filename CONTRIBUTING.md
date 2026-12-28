# Contributing to Sillage

Thanks for helping improve Sillage.

## Before you start

- Search existing issues first, and open an issue for larger changes before writing code.
- Keep changes focused: one fix or feature per pull request.
- Never commit secrets, API keys or personal collection data. Copy `.env.example` for local configuration.

## Local setup

```bash
node --test explorer/tests/*.test.mjs
python -m http.server 8000 --directory explorer
```

## Checks

For the original React app, run the test suite before opening a pull request:

```bash
npm test
```

## Pull requests

- Describe what changed and why, and link the related issue.
- Note any catalogue or data changes, with the source and date checked.
- Include a screenshot for visible UI changes.
