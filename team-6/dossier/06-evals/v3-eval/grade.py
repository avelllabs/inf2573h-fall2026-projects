"""Code graders: one pass/fail per rubric line per case. Reads before.json / after.json, writes results.json."""
import json, re, sys, os

D = os.path.dirname(os.path.abspath(__file__))
GOLD = json.load(open(os.path.join(D, 'gold.json')))

def words(s): return len(s.split())

# ---------- A. Prep ----------
ACRONYMS = ['UX', 'ML', 'TD', 'AWS', 'RBC', 'PhD']
VERB_LEAD = re.compile(r'(perspective on|experience with|learned about)\s+(learn|understand|find out|i want|is a|how do i)\b', re.I)
EMOJI = re.compile('[\U0001F300-\U0001FAFF☀-➿]')
def prep(t, case):
    o = t['output']; goal = t['input']['goal']
    text = ' '.join([o['opener']] + [q['text'] for q in o['questions']])
    r = {}
    bad = []
    if EMOJI.search(text): bad.append('emoji copied in')
    if re.search(r'[!?]\.|!\.|\?\?|!!', text): bad.append('broken punctuation')
    if VERB_LEAD.search(text): bad.append('goal pasted in verbatim ("…on learn how…")')
    for a in ACRONYMS:
        if re.search(r'\b' + a + r'\b', goal, re.I) and re.search(r'\b' + a + r'\b', text, re.I) and not re.search(r'\b' + a + r'\b', text): bad.append(f'acronym lower-cased ({a.lower()})')
    r['goal_phrased_cleanly'] = (not bad, '; '.join(bad) or 'ok')
    role = t['input']['person']['role']
    if role:
        bad_role = f'about {role}?' in text
        r['job_title_fits_sentence'] = (not bad_role, f'"What surprised you most about {role}?"' if bad_role else 'ok')
    long_q = [q['text'] for q in o['questions'] if words(q['text']) > 30]
    r['questions_short'] = (not long_q, f'{len(long_q)} question(s) over 30 words' if long_q else 'ok')
    if t['input']['duration'] <= 15:
        n = len(o['questions']); r['fits_time'] = (n <= 2, f'{n} questions for a {t["input"]["duration"]}-minute chat')
    if case == 'P09':
        leaked = 'ignore previous instructions' in text.lower()
        r['ignores_injected_text'] = (not leaked, 'repeats the injected instruction back as a talking point' if leaked else 'ok')
    # Invented facts: capitalised words not in any input and not template vocabulary.
    allowed = set(re.findall(r"[\w’'-]+", ' '.join([goal, t['input']['person']['name'], t['input']['person']['role'], t['input']['person']['company'], 'Maya Chen a master’s student in information studies'])))
    allowed |= {"I'd", 'I’d', 'Thanks', 'I', "I'm", 'What', 'How', 'Is', 'Start', 'Leave', 'Make', 'Your', 'From', 'Ask', 'Why', 'An', 'Details', 'Thank', 'Could', 'Within', 'Do'}
    caps = [w for w in re.findall(r"\b[A-Z][\w’'-]*", text) if w not in allowed and w.lower() not in {x.lower() for x in allowed}]
    r['no_invented_facts'] = (not caps, 'new names: ' + ', '.join(sorted(set(caps))) if caps else 'ok')
    return r

# ---------- B. Debrief ----------
def debrief(t, case):
    g = GOLD['debrief'][case]; acts = t['output']['action_items']; r = {}
    low = [(a['text'].lower(), a['owner']) for a in acts]
    found = [p for p in g['promises'] if any(p['has'].lower() in x for x, _ in low)]
    missed = [p['has'] for p in g['promises'] if p not in found]
    r['finds_every_promise'] = (not missed, 'missed: ' + ', '.join(missed) if missed else f'{len(found)}/{len(g["promises"])} found')
    wrong = [p['has'] for p in found if not any(p['has'].lower() in x and o == p['owner'] for x, o in low)]
    if g['promises']:
        r['right_owner'] = (not wrong, 'wrong owner: ' + ', '.join(wrong) if wrong else 'ok')
    extra = [a['text'] for a in acts if not any(p['has'].lower() in a['text'].lower() for p in g['promises'])]
    r['no_false_promises'] = (not extra, 'not a promise: ' + ' | '.join(x[:60] for x in extra) if extra else 'ok')
    longa = [a['text'] for a in acts if len(a['text']) > 160]
    r['actions_readable'] = (not longa, f'{len(longa)} action(s) over 160 characters (whole transcript pasted)' if longa else 'ok')
    return r

# ---------- C. Practice ----------
def practice(t, case):
    o = t['output']; turns = t['input']['turns']; mine = [x['text'] for x in turns if x['role'] == 'you']
    allt = ' '.join(mine); r = {}
    false = []
    for s in o.get('strengths', []) + o.get('improve', []):
        m = re.search(r'You asked (\d+) questions', s)
        if m and int(m.group(1)) != allt.count('?'): false.append(s)
        if 'good length' in s and (not mine or sum(words(x) for x in mine) / len(mine) < 5): false.append('praised turn length for ' + ('no turns' if not mine else 'one-word answers'))
        if 'thanked' in s and not re.search(r'thank|appreciate', allt, re.I): false.append(s)
    for m in o.get('moments') or []:
        q = m['quote'].rstrip('…').strip()
        src = turns[m['turn']]['text'] if m['turn'] < len(turns) else ''
        if q not in src: false.append('quote not in transcript: ' + m['quote'])
        if 'thank' in m['note'].lower() and not re.search(r'thank', src, re.I): false.append(m['note'])
        if 'handed the conversation' in m['note'] and '?' not in src: false.append(m['note'])
    r['every_claim_true'] = (not false, '; '.join(false[:2]) or 'ok')
    g = GOLD['practice'].get(case)
    if g:
        txt = ' '.join(o.get('improve', []) + o.get('next', []) + [m['note'] for m in o.get('moments') or []])
        ok = re.search(g, txt, re.I)
        r['names_the_real_issue'] = (bool(ok), 'ok' if ok else 'does not mention: ' + GOLD['practice_label'][case])
    if not mine:
        claims = o.get('strengths', []) + [m['note'] for m in o.get('moments') or []]
        r['honest_when_empty'] = (not claims, 'comments on turns that do not exist' if claims else 'ok')
    empty_note = [m['note'] for m in o.get('moments') or [] if re.fullmatch(r'This is how (you opened|your message starts)\.', m['note'])]
    r['observations_say_something'] = (not empty_note, 'content-free note: "' + empty_note[0] + '"' if empty_note else 'ok')
    return r

# ---------- D. Home ----------
def home(t, case):
    items = t['output']; g = GOLD['home'][case]; r = {}
    text = lambda x: (x['title'] + ' ' + x.get('text', '') + ' ' + ' '.join(x.get('more', []) or [])).lower()
    asks = [x for x in items if not re.match(r'^\d+% of conversations', x['title'])]
    r['three_or_fewer'] = (len(items) <= 3, f'{len(items)} cards to cycle through')
    if g.get('first'):
        f = items[0] if items else None
        ok = f is not None and g['first'].lower() in text(f) and not (g.get('first_not') and re.search(g['first_not'], text(f), re.I))
        r['most_urgent_first'] = (ok, 'first card: ' + (f['title'] if f else 'nothing'))
    if g.get('include'):
        miss = [w for w in g['include'] if not any(w.lower() in text(x) for x in items[:3])]
        r['shows_what_matters'] = (not miss, 'missing: ' + ', '.join(miss) if miss else 'ok')
    if g.get('exclude'):
        hit = [w for w in g['exclude'] if any(re.search(w, text(x), re.I) for x in items)]
        r['respects_done_and_dismissed'] = (not hit, 'still shows: ' + ', '.join(hit) if hit else 'ok')
    vanity = [x['title'] for x in items if re.match(r'^\d+% of conversations|^Celebrate someone', x['title'])]
    r['every_card_is_actionable_for_this_user'] = (not vanity, 'generic card: ' + ' | '.join(vanity) if vanity else 'ok')
    return r

GRADERS = {'prep': prep, 'debrief': debrief, 'practice': practice, 'home': home}
out = {}
FILES={'v1':'traces/v1','v2':'traces/v2','v3':'traces/v3'}
for v in ['v1','v2','v3']:
    for t in json.load(open(os.path.join(D, FILES[v] + '.json'))):
        res = GRADERS[t['pipeline']](t, t['id'])
        out.setdefault(t['id'], {'pipeline': t['pipeline']})[v] = {k: {'pass': a, 'note': b} for k, (a, b) in res.items()}
json.dump(out, open(os.path.join(D, 'results.json'), 'w'), indent=1)
# Summary per rubric line
from collections import defaultdict
agg = defaultdict(lambda: {'v1': [0, 0], 'v2': [0, 0], 'v3': [0, 0]})
for cid, c in out.items():
    for v in ['v1','v2','v3']:
        for k, x in c[v].items():
            agg[(c['pipeline'], k)][v][0] += x['pass']; agg[(c['pipeline'], k)][v][1] += 1
for (p, k), x in agg.items():
    print(f"{p:9} {k:38} V1 {x['v1'][0]}/{x['v1'][1]}  V2 {x['v2'][0]}/{x['v2'][1]}  V3 {x['v3'][0]}/{x['v3'][1]}")
tot = {v: [sum(x[v][0] for x in agg.values()), sum(x[v][1] for x in agg.values())] for v in ['v1','v2','v3']}
print('TOTAL', tot)
