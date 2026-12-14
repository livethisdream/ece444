# Survey relay

`relay.gs` is a Google Apps Script web app. The course site's survey page
(`book/survey.md`, served at `/survey.html`) posts each submission to it, and
it commits the answers as one JSON file in the private `ECE444-faculty` repo,
under `surveys/<survey-id>/<date>-<random>.json`. The site is public and
static, so it cannot hold a GitHub token; the relay holds it instead.

Each file holds the date and the answers, nothing else: no name, no email, no
IP address, no time of day.

## Set it up (about 10 minutes)

1. **Make the token.** GitHub > Settings > Developer settings > Fine-grained
   tokens > Generate new token. Repository access: only `ECE444-faculty`.
   Permissions: Contents, read and write. Expiry: a month or two is enough.
2. **Make the script.** At <https://script.google.com>, New project. Replace
   `Code.gs` with the contents of `relay.gs`.
3. **Set the properties.** Project Settings > Script Properties:
   - `GITHUB_TOKEN`: the token from step 1
   - `OPEN`: `true`
   - optional: `REPO` (default `livethisdream/ECE444-faculty`), `SURVEY`
     (default `fall2026-workload`), `MAX_RESPONSES` (default `200`)
4. **Deploy.** Deploy > New deployment > type Web app. Execute as: **Me**.
   Who has access: **Anyone**. Authorize when asked. Copy the URL that ends
   in `/exec`.
5. **Check it.** Open `<exec URL>?survey=fall2026-workload` in a browser. It
   should show `{"open":true}`.
6. **Open the survey.** Paste the URL into `data-endpoint="..."` on the
   `<form>` in `book/survey.md` and push. Until then the page shows the
   questions with the submit button off.

## Run it

- **Close it:** set `OPEN` to anything but `true`. The page then says the
  survey is closed. No redeploy is needed for property changes.
- **Read the answers:** pull `ECE444-faculty` and look in
  `surveys/fall2026-workload/`. Each submission is one commit, "Survey
  response (fall2026-workload)".
- **Retire it:** set `OPEN` to `false`, revoke the token, and archive the
  Apps Script deployment.
- **A new survey:** copy `book/survey.md` with a new `data-survey` id, set
  `SURVEY` to match, and reset the `SAVED` counter property to `0`.

## Limits

- At most 60 submissions in any 10 minutes, all senders together, and
  `MAX_RESPONSES` in total.
- Answers are cleaned against the page's field names (`q1_m3`, `q10`, ...),
  each at most 2000 characters. A bot that fills the hidden honeypot field
  gets a success reply and nothing is saved.
- One submission per browser is enforced only by the page, with a
  localStorage flag. That stops accidental repeats, not a determined
  repeat submitter. That is the trade for not identifying anyone.
