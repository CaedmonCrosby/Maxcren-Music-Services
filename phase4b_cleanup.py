import re

with open('g:/Michelle/Desktop/Caedmon/Maxcren-Music-Services/index.html', 'r', encoding='utf-8') as f:
    content = f.read()

# 1. Add .form-column-box h4 and .form-column-box ul li CSS rules to utility block
content = content.replace(
    '    /* Utility classes */\n    .text-center { text-align: center; }\n    .form-column-box ul li { margin-bottom: 0.6rem; }',
    '    /* Utility classes */\n    .text-center { text-align: center; }\n    .form-column-box ul li { margin-bottom: 0.6rem; }\n    .form-column-box h4 { color: #fff; margin: 0 0 0.7rem; }'
)

# 2. Remove style="margin-bottom:0.6rem;" from li elements (with any attributes before style)
content = re.sub(r'(<li\b[^>]*?) style="margin-bottom:0\.6rem;"', r'\1', content)

# 3. Remove style="color:#fff; margin:0 0 0.7rem;" from h4 elements (inside form-column-box h4)
content = re.sub(r'(<h4\b[^>]*?) style="color:#fff; margin:0 0 0\.7rem;"', r'\1', content)

with open('g:/Michelle/Desktop/Caedmon/Maxcren-Music-Services/index.html', 'w', encoding='utf-8') as f:
    f.write(content)

# Verify
with open('g:/Michelle/Desktop/Caedmon/Maxcren-Music-Services/index.html', 'r', encoding='utf-8') as f:
    c2 = f.read()

mb_remaining = len(re.findall(r'style="margin-bottom:0\.6rem;?"', c2))
h4_inline = len(re.findall(r'style="color:#fff; margin:0 0 0\.7rem;?"', c2))
print(f'margin-bottom:0.6rem remaining: {mb_remaining}')
print(f'h4 color+margin inline remaining: {h4_inline}')
print('Done.')
