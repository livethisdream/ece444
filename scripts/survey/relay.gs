/**
 * ECE 444 survey relay: a Google Apps Script web app that takes one survey
 * submission from the course site (book/survey.md) and commits it as a JSON
 * file in the private faculty repo.
 *
 * Why a relay: the site is static and public, so it cannot hold a GitHub
 * token. This script holds it in Script Properties, which no visitor can read.
 *
 * Anonymity: Apps Script does not expose the sender's IP address to the
 * script, cadets do not sign in, and the file records only the date and the
 * answers. No time of day, so a file cannot be matched to who submitted when.
 *
 * Script Properties (Project Settings > Script Properties):
 *   GITHUB_TOKEN   fine-grained token, ECE444-faculty only, Contents: read and write
 *   REPO           owner/name of the private repo (default livethisdream/ECE444-faculty)
 *   SURVEY         the survey id the page sends (default fall2026-workload)
 *   OPEN           "true" to accept submissions; anything else closes the survey
 *   MAX_RESPONSES  stop after this many saved files (default 200)
 *
 * Deploy: Deploy > New deployment > Web app; Execute as: Me; Who has access:
 * Anyone. Paste the /exec URL into data-endpoint in book/survey.md.
 * See scripts/survey/README.md for the steps.
 */

var MAX_KEYS = 60;
var MAX_TEXT = 2000;
var BURST_LIMIT = 60;          // submissions per 10 minutes, all senders together
var KEY_RE = /^q\d{1,2}(_[a-z0-9-]{1,20})?$/;

function prop_(name, fallback) {
  var v = PropertiesService.getScriptProperties().getProperty(name);
  return (v === null || v === '') ? fallback : v;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function isOpen_(survey) {
  return prop_('OPEN', 'false') === 'true' &&
         survey === prop_('SURVEY', 'fall2026-workload');
}

/** GET ?survey=<id> -> {open: true|false}. The page asks this on load. */
function doGet(e) {
  var survey = (e && e.parameter && e.parameter.survey) || '';
  return json_({ open: isOpen_(survey) });
}

/** Check and clean one submission's answers; null if it is malformed. */
function cleanAnswers_(answers) {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) { return null; }
  var keys = Object.keys(answers);
  if (keys.length === 0 || keys.length > MAX_KEYS) { return null; }
  var out = {};
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i], v = answers[k];
    if (!KEY_RE.test(k) || typeof v !== 'string') { return null; }
    v = v.trim();
    if (!v) { continue; }
    out[k] = v.slice(0, MAX_TEXT);
  }
  return Object.keys(out).length ? out : null;
}

/** POST body (text/plain): {"survey": id, "website": "", "answers": {...}}. */
function doPost(e) {
  var body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'unreadable submission' });
  }
  if (!isOpen_(body.survey)) {
    return json_({ ok: false, error: 'the survey is closed' });
  }
  // The honeypot field is hidden from people. A bot that fills it gets a
  // success reply and nothing is saved, so it has no reason to retry.
  if (body.website) {
    return json_({ ok: true });
  }
  var answers = cleanAnswers_(body.answers);
  if (!answers) {
    return json_({ ok: false, error: 'no valid answers' });
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return json_({ ok: false, error: 'busy, try again' });
  }
  try {
    var cache = CacheService.getScriptCache();
    var burst = Number(cache.get('burst') || 0);
    if (burst >= BURST_LIMIT) {
      return json_({ ok: false, error: 'too many submissions right now, try again in a few minutes' });
    }
    var props = PropertiesService.getScriptProperties();
    var saved = Number(props.getProperty('SAVED') || 0);
    if (saved >= Number(prop_('MAX_RESPONSES', '200'))) {
      return json_({ ok: false, error: 'the survey is full' });
    }

    var date = Utilities.formatDate(new Date(), 'UTC', 'yyyy-MM-dd');
    var id = Utilities.getUuid().slice(0, 8);
    var survey = body.survey;
    var record = { survey: survey, date: date, answers: answers };
    var path = 'surveys/' + survey + '/' + date + '-' + id + '.json';

    var res = UrlFetchApp.fetch(
      'https://api.github.com/repos/' + prop_('REPO', 'livethisdream/ECE444-faculty') + '/contents/' + path,
      {
        method: 'put',
        contentType: 'application/json',
        headers: {
          Authorization: 'Bearer ' + prop_('GITHUB_TOKEN', ''),
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28'
        },
        payload: JSON.stringify({
          message: 'Survey response (' + survey + ')',
          content: Utilities.base64Encode(JSON.stringify(record, null, 2) + '\n', Utilities.Charset.UTF_8)
        }),
        muteHttpExceptions: true
      });
    var code = res.getResponseCode();
    if (code !== 201) {
      console.error('GitHub refused the commit: ' + code + ' ' + res.getContentText().slice(0, 300));
      return json_({ ok: false, error: 'could not save, try again later' });
    }
    props.setProperty('SAVED', String(saved + 1));
    cache.put('burst', String(burst + 1), 600);
    return json_({ ok: true });
  } finally {
    lock.releaseLock();
  }
}
