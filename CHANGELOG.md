# Changelog

## 1.2.1

What the first month on three real sign-in pages showed.

- **A source check that cannot run says so.** With a `source` set up but its deploy marker unreadable
  or its token expired, changed content is Medium at most, and nothing outside such a finding said the
  check was off. The status issue and the job summary now name the reason on every run, and the status
  issue gets a comment after three runs in a row and when the check is back.
- **Build hashes that are all digits.** About one hex hash in a hundred has no letter
  (`39371.7082718093.js`), so an approved `*.{token}.js` did not cover it and a routine release raised
  a High. A `deploy` entry now covers it when it is your own file and no other entry covers it, and the
  file is accepted when the build's chunk map names it or a deploy is evident, as other new build files
  are.
- **Percent-escaped file names.** A file dropped in the build folder under a name such as
  `evil.%33f2a1c9b.js` matched `*.{token}.js` but was not recognised as a build file, so it was kept
  with no finding. The token is now looked for in the address as the server reads it, so the file is judged as
  `evil.3f2a1c9b.js` is.
- **Example domains.** `example.com`, `example.net` and `example.org` in a script's code are no longer
  reported as new host names: they are reserved, so nobody can register them.

Upgrading: nothing to change in your files. A file with an escaped name that an earlier version already
kept is known and is not reported now: look for a `%` in the script addresses of your last run's
`snapshot.json`. An all-digit file still open as `new-own-script` that a `deploy` entry now covers is
either accepted or reported once more, as `build-file`.

## 1.2.0

A deploy marker is a file on the server, so whoever can change an own file there can change the marker
with it.

- **Own files checked against your repository.** A site's new `source` names the repository it
  deploys from; its `deployMarker` file then holds the deployed commit. Each run checks the commit is
  on the branch and accepts an own file under the source's `paths` only when its bytes are that file's
  at that commit, whatever the marker or earlier runs say. A file that differs, is not in the
  repository, or comes with a commit off the branch is reported, High on a sensitive page. Inline
  scripts cannot be checked this way: they keep the marker, which with a `source` counts only when it
  names a commit on the branch. `token` names a step secret holding a read-only token for that one
  repository.
- **A new query version needs a deploy.** With a deploy marker set up, an own file the page loads
  under a new query version (`app.js?v=2` where it loaded `app.js?v=1`) was taken as a new file and
  kept, whatever its content. It is now judged as a replacement: accepted when a deploy is evident,
  otherwise reported (Medium on a sensitive page) until a deploy or an approval.

Upgrading: nothing changes until you add a `source`. Its token reaches the collect job through the
reusable workflow's `step-secrets`.

## 1.1.0

What the first run on a real site, three sign-in pages, showed.

- **Reveal steps.** A page's `reveal` steps run after it loads and before it is judged, so the probe
  reaches a sign-in form that appears only after a click ("Use email instead"). A selector starting
  with `/` or `(` is XPath, to find such a button by its text.
- **Approval pull requests that can no longer merge.** On a first run with several sites, every
  site's pull request creates the approved file, so merging one left the others unmergeable. A
  pull request only the bot has pushed to is now replaced by a fresh one from your default branch,
  within minutes of the merge. One a person pushed to is still never touched.
- **Job summary.** It stays under GitHub's 1 MiB limit (a first run wrote 8.3 MB, so GitHub dropped it
  and showed an error); code sections that do not fit are left out whole. The report job uploads
  `report.json` and every diff as the `scriptsnitch-report` artifact, where the texts now point.
- **Build tokens.** Names like `lib-react` and `jstz_min` are no longer read as hashes, and the hash is
  read from the end of a file name (`lib-react.eac87ac700.js` is `lib-react.{token}.js`).
- **Site issues** label each finding pending or routine the way its pull request proposes it: a
  first run proposes most High findings as routine.
- **Probe values sent across origins.** A sign-in that posts JSON to another origin (a hosted
  identity service) is preceded by a CORS preflight to the same URL, and the value was filed under
  that `OPTIONS` request, so a `POST` approval with `receives` never covered it. It is now filed
  under the request that carries it.
- **Several sites sharing a service.** A finding with the same key on two sites (the same font
  service, identity service or field name) was merged into the first site's: the second site's issue
  and approval pull request never showed it, and it surfaced there only after the first approved it.
  Each site now gets its own.

Upgrading: a script whose name was misread gets a new slot, so its open finding gets a new key once.
An approved entry written from a misread name stops matching that file: `…/{token}.<hash>.js` for a
file that another `*.{token}.js` entry covers is simply proposed for removal after 30 days, and
`…/{token}.js` for a plain name such as `jstz_min.js` should have `{token}` replaced by the name
before you upgrade, or the file is reported as new.

## 1.0.0

First release.

- Visits the configured pages in Chrome (desktop and mobile, twice each) and records scripts,
  destinations, frames, sensitive fields, listeners, security headers and runtime code.
- A form probe with fake values on pages with password or card fields; no request reaches a server.
- Judging per the design's findings table: script identity and content, behaviour, fields, frames,
  headers, domain risk, combination, two-sighting confirmation for Medium findings, and deploy evidence
  for your own builds.
- One issue per site, a status issue holding the cross-run state, approval pull requests that respect
  people's edits, approval by comment, code diffs, fire drills and an evidence pack.
- A reusable workflow, the action modes `collect`, `report`, `validate`, `command`, `evidence` and
  `check`, and a command line with `scan`, `init`, `check`, `approve` and `evidence`.
