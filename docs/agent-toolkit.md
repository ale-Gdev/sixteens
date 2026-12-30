# How the Agent Toolkit was used

Sixteens was built with Claude Code. The Agent Toolkit for AWS is switched on for this repository in
[`.claude/settings.json`](../.claude/settings.json) (plugin `aws-core`, version 1.5.0), which brings the
AWS Amplify skill.

What came from the skill:

- **A static site and nothing more.** The skill's config notes set out what a site without a backend
  needs: install, build and output directory. That is all of [`amplify.jsonc`](../amplify.jsonc).
- **Preview first.** `aws amplifygen3 deploy` with no environment goes to a preview. Production is a
  separate step, taken after looking at the preview.
- **What stays out of Git.** `.amplify/`, `.secrets/` and `.env*` are in [`.gitignore`](../.gitignore).
- **No headers setting for static sites.** So the security policy is written into the page itself when
  it is built, in [`vite.config.ts`](../vite.config.ts).
