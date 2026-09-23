"""Conservative label scoring, separate from strict response-format compliance."""
import re


def boolean_label(answer):
    text = answer.strip().lower().replace('**', '').replace('__', '')
    if re.match(r'^(yes|no)\s*(?:/|and|or)\s*(?:yes|no)\b', text):
        return None
    match = re.match(r'^(yes|no)(?=$|[\s.,!:;])', text)
    return match.group(1) if match else None


def boolean_summary(rows):
    if not rows or any(boolean_label(row['expected']) is None for row in rows):
        raise ValueError('Nonempty labeled BoolQ examples required')
    correct = sum(boolean_label(row['prediction']) == boolean_label(row['expected']) for row in rows)
    return {'examples': len(rows), 'correct': correct, 'accuracy': correct / len(rows),
            'unclassified': sum(boolean_label(row['prediction']) is None for row in rows),
            'groups': {label: {'examples': sum(boolean_label(row['expected']) == label for row in rows),
                              'correct': sum(boolean_label(row['expected']) == label and boolean_label(row['prediction']) == label for row in rows)}
                       for label in ('yes', 'no')}}
