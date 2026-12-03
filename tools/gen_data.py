# -*- coding: utf-8 -*-
"""
สร้างข้อมูลคำศัพท์สำหรับเว็บเกม จากไฟล์ PDF "Oxford 3000 - Thai Study Edition"

วิธีใช้:
    python tools/gen_data.py "C:\\path\\to\\oxford-3000.pdf"

ถ้าไม่ใส่ path จะใช้ค่าเริ่มต้น DEFAULT_PDF ด้านล่าง
ผลลัพธ์: assets/words.js  (ตัวแปร window.VOCAB)

ต้องติดตั้ง PyMuPDF:  pip install pymupdf
"""
import json
import os
import re
import sys

try:
    import pymupdf
except ImportError:  # pragma: no cover
    sys.exit('ต้องติดตั้ง PyMuPDF ก่อน:  pip install pymupdf')

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'assets', 'words.js')
DEFAULT_PDF = r'C:\Users\Admin\Downloads\oxford-3000 (1).pdf'

THAI = re.compile(r'[\u0E00-\u0E7F]')
POS_RE = re.compile(
    r'^(?:def art|indef art|aux v|modal v|phr\.? v|exclam|art|n|v|adj|adv|prep|conj'
    r'|pron|det|num|excl|interj|abbr|number|ordinal|prefix|suffix|symbol)\.', re.I)

# บรรทัดหัว/ท้ายกระดาษที่ไม่ใช่เนื้อหา
NOISE = {
    'English TestLab Oxford 3000™', 'กลับสารบัญ', 'คำศัพท์และคำอ่าน', 'ความหมายและตัวอย่าง',
    'ฝึกต่อในแอป', 'English TestLab', 'Foundation', 'Elementary', 'Intermediate',
    'Upper-intermediate',
}

# ---------- 1. อ่าน PDF และตัดบรรทัดที่ไม่มีเนื้อหาออก ----------
def read_lines(pdf_path):
    doc = pymupdf.open(pdf_path)
    lines, level = [], None
    for page_no in range(doc.page_count):
        if page_no < 2:          # หน้าปก + สารบัญ
            continue
        skip_title = False
        for raw in doc[page_no].get_text().split('\n'):
            s = raw.strip()
            if not s:
                continue
            if skip_title:       # บรรทัดแรกหลัง "กลับสารบัญ" คือชื่อหัวข้อหน้า
                skip_title = False
                continue
            if s == 'กลับสารบัญ':
                skip_title = True
                continue
            if s in NOISE:
                continue
            m = re.match(r'^CEFR\s+(A1|A2|B1|B2)$', s)
            if m:
                level = m.group(1)
                continue
            if re.match(r'^\d+\s*/\s*\d+$', s):      # เลขหน้า
                continue
            lines.append((s, level))
    return lines


# ---------- 2. แยกเป็นรายการคำ ----------
def split_records(lines):
    records, cur = [], None
    for text, lv in lines:
        if re.fullmatch(r'\d{4}', text):
            cur = {'num': int(text), 'sect': lv, 'lines': []}
            records.append(cur)
            continue
        if cur is not None:
            cur['lines'].append(text)
    return records


def has_thai(s):
    return bool(THAI.search(s))


def ipas(s):
    return [x.strip() for x in re.findall(r'/[^/]+/', s)]


def parse_record(r):
    L = r['lines']
    pos_line = L[0]
    hdr_pos = (POS_RE.match(pos_line).group(0) if POS_RE.match(pos_line) else '').rstrip('.').lower()

    # คำ (อาจมีวงเล็บบอกความหมายกำกับ เช่น bank (money))
    i, word_parts = 1, []
    while i < len(L) and not ipas(L[i]):
        word_parts.append(L[i])
        i += 1
    hint, words = None, []
    for part in word_parts:
        m = re.fullmatch(r'\((.+)\)', part.strip())
        if m:
            hint = m.group(1).strip()
        else:
            words.append(part.strip())
    word = ' '.join(words).strip()

    # สัทอักษร (อาจแยกตามชนิดคำ)
    ipa, ipa_pos = [], {}
    while i < len(L) and ipas(L[i]) and not has_thai(L[i]):
        s = L[i]
        got = ', '.join(ipas(s))
        m = re.match(r'^([A-Za-z\./ ]+?)\.', s)
        if m:
            ipa_pos[m.group(1).strip().lower()] = got
        else:
            ipa.extend(ipas(s))
        i += 1

    # คำอ่านไทย
    read = None
    if i < len(L) and has_thai(L[i]) and not POS_RE.match(L[i]):
        read = L[i]
        i += 1
    rest = L[i:]

    # เก็บบรรทัดเสียงอ่านที่หลุดเข้ามาในเนื้อหา (คำที่มีหลายชนิดคำ)
    clean, j = [], 0
    while j < len(rest):
        s = rest[j]
        m = re.match(r'^([A-Za-z\./ ]+?)\.\s+(/.*/)$', s)
        if m and not has_thai(s):
            ipa_pos.setdefault(m.group(1).strip().lower(), ', '.join(ipas(s)))
            nxt = rest[j + 1] if j + 1 < len(rest) else None
            if nxt and has_thai(nxt) and (j + 2 >= len(rest) or re.fullmatch(r'\d+', rest[j + 2])
                                          or re.match(r'^[A-Za-z\.]+\.\s', rest[j + 2] or '')):
                j += 2
                continue
            j += 1
            continue
        clean.append(s)
        j += 1
    rest = clean

    # วลี + เคล็ดลับการจำ
    phrase = note = None
    if 'วลี' in rest:
        k = rest.index('วลี')
        senses_part, tail = rest[:k], rest[k + 1:]
        if tail:
            phrase = tail[0]
            if 'จำให้แม่น' in tail:
                note = ' '.join(tail[tail.index('จำให้แม่น') + 1:]) or None
    elif 'จำให้แม่น' in rest:
        k = rest.index('จำให้แม่น')
        senses_part = rest[:k]
        note = ' '.join(rest[k + 1:]) or None
    else:
        senses_part = rest

    # ความหมายย่อย
    segs, cur = [], None
    for ln in senses_part:
        if re.fullmatch(r'\d+', ln):
            if cur is not None:
                segs.append(cur)
            cur = []
            continue
        if POS_RE.match(ln):
            if cur is not None:
                segs.append(cur)
            cur = [ln]
            continue
        if cur is None:
            cur = []
        cur.append(ln)
    if cur is not None:
        segs.append(cur)

    senses = []
    for seg in segs:
        seg = [x for x in seg if x]
        if not seg:
            continue
        first = seg[0]
        m = re.match(r'^([A-Za-z\./ ]+?)\.\s+(.+)$', first)
        if m:
            pos = re.sub(r'\s*(A1|A2|B1|B2)\s*', '', m.group(1)).strip().lower()
            meaning, body = m.group(2).strip(), seg[1:]
        else:
            pos, meaning, body = '', first.strip(), seg[1:]
        ens = [x for x in body if not has_thai(x)]
        ths = [x for x in body if has_thai(x)]
        ex = [{'en': ens[k], 'th': ths[k] if k < len(ths) else ''} for k in range(len(ens))]
        senses.append({'pos': pos or hdr_pos, 'meaning': meaning, 'ex': ex})

    if not senses or not senses[0]['meaning']:
        senses = [{'pos': hdr_pos, 'meaning': '', 'ex': []}]

    return {
        'id': r['num'], 'w': word, 'lv': r['sect'] or 'A1',
        'ipa': ', '.join(ipa) or (list(ipa_pos.values())[0] if ipa_pos else ''),
        'read': read or '', 'hint': hint, 'senses': senses,
        'phrase': phrase or '', 'note': note or '',
    }


# ---------- 3. เตรียมประโยคเติมคำ ----------
SUFFIX = r'(?:s|es|ed|d|ing|er|est|ly|ies|ier|iest)?'


def make_fill(w):
    """เลือกประโยคตัวอย่างที่มีคำนี้ แล้วแทนที่ด้วยช่องว่าง"""
    if not re.fullmatch(r"[A-Za-z][A-Za-z'\-]*", w['w']):
        return None
    pat = re.compile(r'\b(' + re.escape(w['w'].lower()) + SUFFIX + r')\b', re.I)
    for s in w['senses']:
        for ex in s.get('ex', []):
            en, th = ex.get('en') or '', ex.get('th') or ''
            if not en or len(en) < 12:
                continue
            m = pat.search(en)
            if not m:
                continue
            if len(en) - len(m.group(1)) < 8:
                continue
            return [en[:m.start()] + '_____' + en[m.end():], m.group(1), th]
    return None


def main():
    pdf_path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_PDF
    if not os.path.exists(pdf_path):
        sys.exit('ไม่พบไฟล์ PDF: %s' % pdf_path)

    words = [parse_record(r) for r in split_records(read_lines(pdf_path))]

    # คำที่ตัวคำซ้ำกับป้าย "วลี" ในเล่ม
    for w in words:
        if w['id'] == 586:
            w['senses'] = [{'pos': 'n', 'meaning': 'วลี, กลุ่มคำ',
                            'ex': [{'en': 'Learn this useful phrase.', 'th': 'เรียนรู้วลีที่มีประโยชน์นี้'}]}]
            w['phrase'] = 'a common phrase'

    out = []
    for w in words:
        out.append({
            'id': w['id'], 'w': w['w'], 'lv': w['lv'], 'ipa': w['ipa'], 'read': w['read'],
            'pos': w['senses'][0]['pos'] if w['senses'] else '',
            'hint': w['hint'] or '', 'ph': w['phrase'] or '', 'note': w['note'] or '',
            's': [{'p': s['pos'], 'm': s['meaning'],
                   'e': [[e['en'], e['th']] for e in s['ex'] if e['en']]} for s in w['senses']],
            'fz': make_fill(w),
        })

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write('/* Oxford 3000 - Thai Study Edition | extracted from the source PDF */\n')
        f.write('window.VOCAB = ')
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
        f.write(';\n')

    print('words: %d' % len(out))
    print('fill-blank usable: %d' % sum(1 for x in out if x['fz']))
    print('output: %s (%.2f MB)' % (OUT, os.path.getsize(OUT) / 1048576.0))


if __name__ == '__main__':
    main()
