/* The course workload survey: builds the rating rows, then sends the answers
 * to the relay (scripts/survey/relay.gs), which commits each submission as a
 * file in the private faculty repo.
 *
 * The page knows no secret. The form's data-endpoint is the relay's public
 * web-app URL; empty means the survey is not open, and the form says so.
 *
 * Nothing identifying leaves the browser: no name, no email, no browser or
 * device data, only the answers given. The one thing kept locally is a flag
 * that this browser has submitted, so the form does not invite a second
 * submission.
 */
(function () {
    'use strict';

    var form = document.getElementById('workload-survey');
    if (!form) { return; }

    var SURVEY = form.getAttribute('data-survey');
    var ENDPOINT = (form.getAttribute('data-endpoint') || '').trim();
    var DONE_KEY = 'ece444-survey-' + SURVEY + '-submitted';

    var HOURS = [['under3', 'Under 3'], ['3-5', '3–5'], ['5-8', '5–8'],
                 ['8-12', '8–12'], ['over12', 'Over 12']];
    var LEARN = [['lot', 'Learned a lot'], ['some', 'Learned some'],
                 ['busywork', 'Mostly busywork'], ['skipped', 'Skipped']];
    var AGREE = [['sd', 'Strongly disagree'], ['d', 'Disagree'], ['n', 'Neutral'],
                 ['a', 'Agree'], ['sa', 'Strongly agree']];

    var MATRICES = {
        q1: { options: HOURS, rows: [
            ['m1', 'Module 1: Foundations (L1–L6)'],
            ['m2', 'Module 2: Antenna types and measurement (L7–L14, midterm project)'],
            ['m3', 'Module 3: Arrays and the Phaser labs (L15–L24)'],
            ['m4', 'Module 4: Radar and the final report (L25–L31)']] },
        q4: { options: LEARN, rows: [
            ['ps-m1', 'Module 1 practice sets (L1–L6)'],
            ['lab-l04', 'L4 Lab: Matching'],
            ['ps-m2', 'Module 2 practice sets (L7–L14)'],
            ['lab-l08', 'L8 Dipole simulation lab'],
            ['lab-l10-l11', 'L10–L11 Measurement labs (VNA, patterns)'],
            ['midterm', 'Midterm project: antenna pattern measurement'],
            ['ps-m3', 'Module 3 practice sets (L15–L16)'],
            ['lab-l17', 'L17 Lab: Phased array bring-up'],
            ['lab-l18', 'L18 Lab: Beam steering'],
            ['lab-l19', 'L19 Lab: Fox hunt'],
            ['lab-l20', 'L20 Lab: Array factor'],
            ['lab-l21', 'L21 Lab: Antenna pattern'],
            ['lab-l22-l23', 'L22–L23 Lab: Tapering, squint, quantization'],
            ['lab-l24', 'L24 Lab: Null steering'],
            ['ps-m4', 'Module 4 practice sets (L25–L27)'],
            ['lab-l28', 'L28 Lab: FMCW range'],
            ['lab-l29', 'L29 Lab: Range-Doppler and MTI'],
            ['lab-l30', 'L30 Lab: CFAR'],
            ['lab-l31', 'L31 Lab: Classification and tracking'],
            ['final', 'Final project report']] },
        q7: { options: AGREE, rows: [
            ['turn-in', 'I often finished a lab packet to turn it in rather than to understand it.'],
            ['no-time', 'A new lab came before I had absorbed the last one.'],
            ['predict', 'Writing predictions before a lab helped me understand the measurement.'],
            ['practice', 'Practice sets prepared me for the module assessments.'],
            ['credit', 'The credit for lab packets matched the effort they took.']] }
    };

    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) { e.className = cls; }
        if (text) { e.textContent = text; }
        return e;
    }

    // One row per item: its label, then a radio pill per option. The pills
    // wrap, so a row fits a phone without a table that scrolls sideways.
    Object.keys(MATRICES).forEach(function (q) {
        var box = form.querySelector('[data-q="' + q + '"]');
        var m = MATRICES[q];
        var key = box.querySelector('.survey-key');
        m.rows.forEach(function (row) {
            var name = q + '_' + row[0];
            var r = el('div', 'survey-row');
            r.setAttribute('role', 'radiogroup');
            r.setAttribute('aria-label', row[1]);
            r.appendChild(el('span', 'survey-item', row[1]));
            var opts = el('span', 'survey-opts');
            opts.style.setProperty('--n', m.options.length);
            m.options.forEach(function (o) {
                var lab = el('label');
                var inp = document.createElement('input');
                inp.type = 'radio'; inp.name = name; inp.value = o[0];
                lab.appendChild(inp);
                lab.appendChild(document.createTextNode(' ' + o[1]));
                opts.appendChild(lab);
            });
            r.appendChild(opts);
            box.appendChild(r);
        });
        if (key) { key.remove(); }
    });

    // Questions 5 and 6 pick from the question 4 items.
    form.querySelectorAll('select.survey-pick').forEach(function (sel) {
        MATRICES.q4.rows.forEach(function (row) {
            var o = document.createElement('option');
            o.value = row[0]; o.textContent = row[1];
            sel.appendChild(o);
        });
    });

    var state = form.querySelector('.survey-state');
    var button = form.querySelector('button[type="submit"]');

    function say(msg, kind) {
        state.textContent = msg;
        state.setAttribute('data-kind', kind || '');
    }

    function close(msg, kind) {
        say(msg, kind);
        form.classList.add('survey-closed');
        button.disabled = true;
    }

    function stored(k) {
        try { return window.localStorage.getItem(k); } catch (e) { return null; }
    }

    if (!ENDPOINT) {
        // Not open: show the questions so they can be read, but no submit.
        say('The survey is not open yet. You can read the questions now.', 'info');
        button.disabled = true;
        return;
    }
    if (stored(DONE_KEY)) {
        close('This browser has already submitted the survey. Thank you.', 'done');
        return;
    }

    // Ask the relay whether the survey is open. If the check itself fails,
    // leave the form usable: the submit reports any real problem.
    fetch(ENDPOINT + (ENDPOINT.indexOf('?') < 0 ? '?' : '&') + 'survey=' + encodeURIComponent(SURVEY))
        .then(function (r) { return r.json(); })
        .then(function (s) { if (s && s.open === false) { close('The survey is closed.', 'info'); } })
        .catch(function () {});

    function answers() {
        var out = {};
        Array.prototype.forEach.call(form.elements, function (e) {
            if (!e.name || e.name === 'website') { return; }
            if (e.type === 'radio') {
                if (e.checked) { out[e.name] = e.value; }
            } else if (e.tagName === 'SELECT' || e.tagName === 'TEXTAREA') {
                var v = e.value.trim();
                if (v) { out[e.name] = v.slice(0, 2000); }
            }
        });
        return out;
    }

    form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var a = answers();
        if (!Object.keys(a).length) {
            say('Answer at least one question before you submit.', 'error');
            return;
        }
        button.disabled = true;
        say('Sending…', 'info');
        // text/plain keeps this a simple request: the relay cannot answer a
        // CORS preflight, and it parses the body itself.
        fetch(ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ survey: SURVEY, website: form.elements.website.value, answers: a })
        })
            .then(function (r) { return r.json(); })
            .then(function (res) {
                if (!res || !res.ok) { throw new Error((res && res.error) || 'not saved'); }
                try { window.localStorage.setItem(DONE_KEY, '1'); } catch (e) {}
                form.reset();
                close('Submitted. Thank you: your answers will shape next fall.', 'done');
                state.scrollIntoView({ block: 'center' });
            })
            .catch(function (err) {
                button.disabled = false;
                say('Your answers were not saved (' + err.message + '). Check your connection and submit again.', 'error');
            });
    });
}());
