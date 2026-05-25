#!/usr/bin/env python3
import re

# Characters: em dash mojibake = â€" (U+00E2, U+20AC, U+201D)
MOJIBAKE_EM_DASH = '\u00e2\u20ac\u201d'  # â€"
EM_DASH = '\u2014'  # —

# Right curly quote mojibake = â€  (U+00E2, U+20AC) followed by nothing visible
# The 3rd byte of right curly quote (0x9D) is an undefined Windows-1252 char that gets dropped
MOJIBAKE_RCQ = '\u00e2\u20ac'  # â€  (partial - the 3rd char gets lost)

def fix_file(path, replacements):
    with open(path, 'r', encoding='utf-8') as f:
        content = f.read()
    for old, new in replacements:
        count = content.count(old)
        content = content.replace(old, new)
        print(f"  {path}: replaced {count}x '{old!r}' -> '{new!r}'")
    with open(path, 'w', encoding='utf-8', newline='') as f:
        f.write(content)
    print(f"  Saved {path}")

# Fix copyright.html
fix_file('copyright.html', [
    (MOJIBAKE_EM_DASH, EM_DASH),
    # cache-bust
    ('<script src="js/copyright-form.js"></script>',
     '<script src="js/copyright-form.js?v=2"></script>'),
])

# Fix copyright-form.js
# The closing curly quote " in Agreement" and Work" got double-encoded
# In the file it appears as: "Agreementâ€)  and  "Workâ€):
# The â€ is U+00E2 U+20AC (first two bytes of the mojibake triple)
# The third char (U+201D → CP1252 0x9D) gets encoded as something invisible or dropped
# Let's check both forms:
import os
js_path = os.path.join('js', 'copyright-form.js')
with open(js_path, 'r', encoding='utf-8') as f:
    js = f.read()

print("\nLines containing mojibake in copyright-form.js:")
for i, line in enumerate(js.splitlines(), 1):
    if '\u00e2\u20ac' in line:
        print(f"  Line {i}: {line.strip()[:120]}")

# Now let's detect what exactly follows the â€ in "Agreementâ€)
# Find the pattern and print the ordinals of surrounding chars

# Exact pattern from binary analysis:
# Opening: U+201C (left curly quote) + Agreement + U+00E2 + U+20AC + U+009D + )
# Fix: restore closing right curly quote U+201D
js = re.sub('\u201cAgreement\u00e2\u20ac\u009d\)', '\u201cAgreement\u201d)', js)
js = re.sub('\u201cWork\u00e2\u20ac\u009d\)', '\u201cWork\u201d)', js)

with open(js_path, 'w', encoding='utf-8', newline='') as f:
    f.write(js)
print(f"copyright-form.js fixed")

# Verify
print("\nVerification - remaining mojibake:")
for path in ['copyright.html', js_path]:
    with open(path, 'r', encoding='utf-8') as f:
        lines = f.readlines()
    for i, line in enumerate(lines, 1):
        if '\u00e2\u20ac' in line:
            print(f"  {path} line {i}: {line.strip()[:100]}")
print("Done.")
