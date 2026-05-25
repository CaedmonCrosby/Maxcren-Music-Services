import re

with open('g:/Michelle/Desktop/Caedmon/Maxcren-Music-Services/index.html', 'r', encoding='utf-8') as f:
    content = f.read()

# Count occurrences
text_center = len(re.findall(r'style="text-align:center;?"', content))
mb_06 = len(re.findall(r'style="margin-bottom:0\.6rem;?"', content))
print(f'text-align:center: {text_center}')
print(f'margin-bottom:0.6rem: {mb_06}')

# 1. Add .text-center utility right before closing </style> of the main style block
# Find the last media query closing and add utility class
# We'll inject after the 480px block ends, before netlify widget block
css_to_add = '''
    /* Utility classes */
    .text-center { text-align: center; }
'''

# Inject before the netlify identity widget block
content = content.replace(
    '\n    #netlify-identity-widget {',
    css_to_add + '\n    #netlify-identity-widget {',
    1
)

# 2. Replace style="text-align:center;" with class="text-center" 
# But we must handle elements that already have a class attribute
# Pattern: elements with ONLY style="text-align:center;"
# Replace standalone style="text-align:center;" 
content = content.replace(' style="text-align:center;"', ' class="text-center"')
content = content.replace(" style='text-align:center;'", ' class="text-center"')

# 3. Replace margin-bottom:0.6rem on li elements
content = content.replace('<li style="margin-bottom:0.6rem;">', '<li>')
content = content.replace('<li style="margin-bottom:0.6rem">', '<li>')

# Add CSS rule for .form-column-box li
form_column_li_css = '    .form-column-box ul li { margin-bottom: 0.6rem; }\n'
content = content.replace(
    '    /* Utility classes */\n    .text-center { text-align: center; }',
    '    /* Utility classes */\n    .text-center { text-align: center; }\n' + form_column_li_css.rstrip()
)

with open('g:/Michelle/Desktop/Caedmon/Maxcren-Music-Services/index.html', 'w', encoding='utf-8') as f:
    f.write(content)

print('Done. Phase 4 cleanup applied.')

# Verify
with open('g:/Michelle/Desktop/Caedmon/Maxcren-Music-Services/index.html', 'r', encoding='utf-8') as f:
    c2 = f.read()
print('text-align:center remaining:', len(re.findall(r'style="text-align:center;?"', c2)))
print('margin-bottom:0.6rem remaining:', len(re.findall(r'style="margin-bottom:0\.6rem;?"', c2)))
