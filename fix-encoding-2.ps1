Set-Location "g:\Michelle\Desktop\Caedmon\Maxcren-Music-Services"

# ── copyright.html ──────────────────────────────────────────────────────────
$f = "copyright.html"
$bytes = [System.IO.File]::ReadAllBytes($f)
$c = [System.Text.Encoding]::UTF8.GetString($bytes)

# â€" (UTF-8 of â + € + " which is the double-encoded em dash —)
$emDash    = [char]0x2014  # —
$mojibakeEmDash = [char]0x00E2 + [char]0x20AC + [char]0x201D   # â€"

# Also handle onlyâ€" (no space variant)
$c = $c.Replace($mojibakeEmDash, $emDash)

# Cache-bust copyright-form.js
$c = $c.Replace('<script src="js/copyright-form.js"></script>', '<script src="js/copyright-form.js?v=2"></script>')

[System.IO.File]::WriteAllText($f, $c, (New-Object System.Text.UTF8Encoding $false))
Write-Host "copyright.html fixed"

# ── copyright-form.js ───────────────────────────────────────────────────────
$f2 = "js\copyright-form.js"
$bytes2 = [System.IO.File]::ReadAllBytes($f2)
$c2 = [System.Text.Encoding]::UTF8.GetString($bytes2)

# Fix â€ + invisible char + ) — closing curly double quote " before )
# "Agreement" and "Work" closings
# The mojibake for " (U+201D, E2 80 9D) as CP1252 is: â (E2) + € (80) + 0x9D (undefined/empty)
# In practice what we see in the file is â€  followed by nothing visible
# Replace the whole pattern: mojibake-open-quote + word + mojibake-close-quote + )
$mojibakeRQ  = [char]0x00E2 + [char]0x20AC  # â€ (first 2 bytes of right curly quote mojibake; 3rd byte 0x9D often lost)

# Replace (the "Agreementâ€)  →  (the "Agreement")
$c2 = $c2.Replace(
    '(the ' + [char]0x0022 + 'Agreement' + $mojibakeRQ,
    '(the "Agreement"'
)
# Replace (the "Workâ€):  →  (the "Work"):
$c2 = $c2.Replace(
    '(the ' + [char]0x0022 + 'Work' + $mojibakeRQ,
    '(the "Work"'
)

[System.IO.File]::WriteAllText($f2, $c2, (New-Object System.Text.UTF8Encoding $false))
Write-Host "copyright-form.js fixed"

# ── verify ───────────────────────────────────────────────────────────────────
Write-Host "`n=== Remaining issues ==="
foreach ($file in @("copyright.html", "js\copyright-form.js")) {
    $hits = Select-String -Path $file -Pattern ([char]0x00E2 + [char]0x20AC) 
    if ($hits) {
        Write-Host "STILL HAS ISSUES: $file"
        $hits | Select-Object -First 5 | ForEach-Object { "  $($_.LineNumber): $($_.Line.Trim().Substring(0,[Math]::Min(100,$_.Line.Trim().Length)))" }
    } else {
        Write-Host "CLEAN: $file"
    }
}
