"""Check the two synthetic V32 responses with openpyxl, separately from the Wisaa importer.
Usage: python3 project/scripts/check-wisaa-forms-export-v32.py /path/to/teacher-trial.xlsx
Only use a trusted export. Neither workbook contents nor personal identifiers are printed.
"""
import argparse
import hashlib
import json
from pathlib import Path

import openpyxl


def verify(condition, label):
    if not condition:
        raise ValueError(label)


def option(item, index):
    value = item["options"][index]
    if isinstance(value, str):
        return value
    return f"الصورة {index + 1} — {value['media']['alt']}"


def audit(book, fixture):
    # The source workbook may advertise an incorrect A1-only used range.
    rows = list(book.active.values)
    verify(len(rows) == 3, "expected two trial rows")
    header = rows[0]
    verify(len(header) == 44 and len(set(header)) == len(header), "unexpected columns")
    records = [dict(zip(header, row)) for row in rows[1:]]
    verify(sorted(r['ID'] for r in records) == [1, 2], "response IDs")
    verify(len(fixture) == 10, "science questions")
    results = []
    for response in sorted(records, key=lambda row: row['ID']):
        trial = response['ID']
        expected_misses = [] if trial == 1 else [2, 5]
        verify(response['اسم الطالب الكامل'] == ('تجربة وِساع الأولى' if trial == 1 else 'تجربة وِساع الثانية')
               and response['الصف والشعبة'] == 'خامس تجريبي', 'trial identity')
        for field in ['الصف والشعبة', 'اسم الطالب الكامل']:
            verify(response['Points - ' + field] in (None, 0), 'ungraded fields')
        points = []
        for n, item in enumerate(fixture, 1):
            stem = item['stem'] + (' (عشب ثم أرنب ثم ثعلب)' if n == 5 else '')
            selected = response[stem]
            key = option(item, item['c'])
            verify(selected == (option(item, 0) if n in expected_misses else key), f'trial {trial}, choice {n}')
            # Microsoft interleaves Points and Feedback columns in either order.
            score = response['Points - ' + stem]
            verify(item['points'] == 1 and score == int(selected == key), f'trial {trial}, points {n}')
            points.append(score)
        wrong = [n for n, point in enumerate(points, 1) if point == 0]
        verify(wrong == expected_misses and response['Total points'] == sum(points), 'unexpected score')
        results.append(dict(trial=trial, score=sum(points), wrongScienceItems=wrong, points=points))
    return dict(source="Microsoft Forms V32 teacher export, synthetic trials", columns=len(header),
                itemsMatched=sum(len(r['points']) for r in results), attempts=results,
                mean=sum(r['score'] for r in results) / len(results))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('path', type=Path)
    args = parser.parse_args()
    raw = (Path(__file__).resolve().parents[2] / 'review/science-access-v31a/Wisaa-Science-Fixture-V31a.json').read_bytes()
    workbook = openpyxl.load_workbook(args.path, data_only=True, keep_links=False)
    try:
        outcome = audit(workbook, json.loads(raw))
    finally:
        workbook.close()
    outcome['fixtureSha256'] = hashlib.sha256(raw).hexdigest()
    outcome['exportSha256'] = hashlib.sha256(args.path.read_bytes()).hexdigest()
    print(json.dumps(outcome, indent=2))
