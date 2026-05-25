d = open('js/copyright-form.js', 'rb').read()
# Search for the mojibake sequence: "Agreement + c3 a2 (â) + e2 82 ac (€) + something + 29 ()
# Or search for just the bytes around the quote-Agreement area
search = b'\xe2\x80\x9c' + b'Agreement'  # left curly quote + Agreement
i = d.find(search)
if i >= 0:
    print(f"Found at byte {i}: {d[i:i+30].hex()}")
else:
    # Try straight double quote
    search2 = b'"Agreement'
    i2 = d.find(search2)
    while i2 >= 0:
        chunk = d[i2:i2+30]
        print(f"Found at byte {i2}: {chunk.hex()}")
        print(f"  Decoded: {chunk!r}")
        i2 = d.find(search2, i2 + 1)
