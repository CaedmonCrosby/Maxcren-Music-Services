/**
 * file-validator.js
 * Client-side audio file quality validation for the mixing/mastering intake form.
 *
 * Checks per file (WAV):
 *   - Bit depth: reports 24-bit PCM / 32-bit float as preferred, but accepts other WAV depths
 *   - Sample rate: reports 44.1 kHz+ as preferred, but accepts lower rates
 *   - True peak: if any sample >= 0 dBFS, flagged as "Potential Clipping"
 *     (skipped for 32-bit float — those files cannot clip in the digital domain)
 *   - Max file size for peak scan: 150 MB (header checks always run)
 *
 * Results are rendered into the file list items created by renderFileList()
 * in mixing-form.js. Each <li> in #file-upload-list gets a .fv-badge container
 * appended to it after analysis completes.
 */

(function () {
  'use strict';

  var PEAK_SCAN_SIZE_LIMIT = 150 * 1024 * 1024; // 150 MB

  // ---------------------------------------------------------------------------
  // WAV header parser
  // Returns { audioFormat, sampleRate, bitsPerSample } or null
  // audioFormat: 1 = PCM, 3 = IEEE float 32-bit
  // ---------------------------------------------------------------------------
  function parseWavHeader(buffer) {
    if (buffer.byteLength < 36) return null;
    var view = new DataView(buffer);

    function str(offset) {
      return String.fromCharCode(
        view.getUint8(offset), view.getUint8(offset + 1),
        view.getUint8(offset + 2), view.getUint8(offset + 3)
      );
    }

    if (str(0) !== 'RIFF' || str(8) !== 'WAVE') return null;

    var offset = 12;
    while (offset + 8 <= buffer.byteLength) {
      var id = str(offset);
      var size = view.getUint32(offset + 4, true);
      if (id === 'fmt ') {
        if (offset + 8 + 26 > buffer.byteLength) break;
        var audioFormat = view.getUint16(offset + 8, true);
        var sampleRate = view.getUint32(offset + 12, true);
        var bitsPerSample = view.getUint16(offset + 22, true);
        return { audioFormat: audioFormat, sampleRate: sampleRate, bitsPerSample: bitsPerSample };
      }
      offset += 8 + size + (size % 2 !== 0 ? 1 : 0);
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // AIFF / AIFC header parser
  // Returns { audioFormat, sampleRate, bitsPerSample } or null
  // ---------------------------------------------------------------------------
  function parseAiffHeader(buffer) {
    if (buffer.byteLength < 54) return null;
    var view = new DataView(buffer);

    function str(offset) {
      return String.fromCharCode(
        view.getUint8(offset), view.getUint8(offset + 1),
        view.getUint8(offset + 2), view.getUint8(offset + 3)
      );
    }

    if (str(0) !== 'FORM') return null;
    var formType = str(8);
    if (formType !== 'AIFF' && formType !== 'AIFC') return null;

    var offset = 12;
    while (offset + 8 <= buffer.byteLength) {
      var id = str(offset);
      var size = view.getUint32(offset + 4); // big-endian
      if (id === 'COMM') {
        if (offset + 8 + 18 > buffer.byteLength) break;
        var bitsPerSample = view.getInt16(offset + 14); // big-endian
        var sampleRate = parseFloat80(view, offset + 16);
        // AIFC with 'fl32' or 'fl64' compression type = float; treat as format 3
        var audioFormat = (bitsPerSample === 32 && formType === 'AIFC') ? 3 : 1;
        return { audioFormat: audioFormat, sampleRate: Math.round(sampleRate), bitsPerSample: bitsPerSample };
      }
      offset += 8 + size + (size % 2 !== 0 ? 1 : 0);
    }
    return null;
  }

  // 80-bit IEEE 754 extended -> JavaScript number
  function parseFloat80(view, offset) {
    var exponent = ((view.getUint8(offset) & 0x7F) << 8) | view.getUint8(offset + 1);
    var mantissa = 0;
    for (var i = 2; i < 10; i++) {
      mantissa = mantissa * 256 + view.getUint8(offset + i);
    }
    if (exponent === 0 && mantissa === 0) return 0;
    return mantissa * Math.pow(2, exponent - 16383 - 63);
  }

  // ---------------------------------------------------------------------------
  // Determine WAV or AIFF from first 4 bytes (fallback: file extension)
  // ---------------------------------------------------------------------------
  function detectFormat(buffer, filename) {
    if (buffer.byteLength >= 4) {
      var view = new DataView(buffer);
      var sig = String.fromCharCode(
        view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3)
      );
      if (sig === 'RIFF') return 'wav';
      if (sig === 'FORM') return 'aiff';
    }
    var ext = (filename || '').split('.').pop().toLowerCase();
    if (ext === 'wav') return 'wav';
    if (ext === 'aiff' || ext === 'aif' || ext === 'aifc') return 'aiff';
    return 'unknown';
  }

  // ---------------------------------------------------------------------------
  // True-peak scan via Web Audio API (async)
  // Resolves to { peak: <0..N>, clipping: <bool> } or null on error
  // ---------------------------------------------------------------------------
  function scanTruePeak(file) {
    return new Promise(function (resolve) {
      var reader = new FileReader();
      reader.onload = function (e) {
        var ctx;
        try {
          ctx = new (window.AudioContext || window.webkitAudioContext)();
        } catch (err) {
          resolve(null);
          return;
        }
        ctx.decodeAudioData(e.target.result.slice(0), function (audioBuffer) {
          var maxPeak = 0;
          for (var ch = 0; ch < audioBuffer.numberOfChannels; ch++) {
            var data = audioBuffer.getChannelData(ch);
            for (var i = 0; i < data.length; i++) {
              var abs = data[i] < 0 ? -data[i] : data[i];
              if (abs > maxPeak) maxPeak = abs;
            }
          }
          ctx.close();
          resolve({ peak: maxPeak, clipping: maxPeak >= 1.0 });
        }, function () {
          ctx.close();
          resolve(null);
        });
      };
      reader.onerror = function () { resolve(null); };
      reader.readAsArrayBuffer(file);
    });
  }

  // ---------------------------------------------------------------------------
  // Badge rendering helpers
  // ---------------------------------------------------------------------------
  function makeBadge(text, type) {
    // type: 'error' | 'warn' | 'ok' | 'info'
    var colors = {
      error: { bg: 'rgba(255,45,85,0.12)', border: 'rgba(255,45,85,0.35)', color: '#ff6b8a' },
      warn:  { bg: 'rgba(255,180,0,0.10)', border: 'rgba(255,180,0,0.35)', color: '#ffcc44' },
      ok:    { bg: 'rgba(0,255,157,0.08)', border: 'rgba(0,255,157,0.25)', color: '#00ff9d' },
      info:  { bg: 'rgba(160,160,160,0.08)', border: 'rgba(160,160,160,0.2)', color: '#888' }
    };
    var c = colors[type] || colors.info;
    var span = document.createElement('span');
    span.textContent = text;
    span.style.cssText = [
      'display:inline-block',
      'font-size:0.72rem',
      'font-weight:600',
      'white-space:nowrap',
      'border-radius:999px',
      'padding:0.18rem 0.55rem',
      'background:' + c.bg,
      'border:1px solid ' + c.border,
      'color:' + c.color
    ].join(';');
    return span;
  }

  function getBadgeContainer(li) {
    var existing = li.querySelector('.fv-badges');
    if (existing) return existing;
    var wrap = document.createElement('div');
    wrap.className = 'fv-badges';
    wrap.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;margin-top:5px;';
    li.appendChild(wrap);
    return wrap;
  }

  // ---------------------------------------------------------------------------
  // Main: analyzeFiles(files, listEl)
  // files  — Array of File objects (same order as the <li> items in listEl)
  // listEl — the <ul id="file-upload-list"> element
  // ---------------------------------------------------------------------------
  function analyzeFiles(files, listEl) {
    if (!listEl || !files || !files.length) return;

    files.forEach(function (file, index) {
      var li = listEl.children[index];
      if (!li) return;

      // Read first 512 bytes for header parsing only
      var headerReader = new FileReader();
      headerReader.onload = function (e) {
        var headerBuf = e.target.result;
        var fmt = detectFormat(headerBuf, file.name);
        var info = fmt === 'wav' ? parseWavHeader(headerBuf)
                 : fmt === 'aiff' ? parseAiffHeader(headerBuf)
                 : null;

        var badges = getBadgeContainer(li);
        badges.innerHTML = ''; // clear any previous badges from re-analysis

        if (fmt !== 'wav') {
          badges.appendChild(makeBadge('WAV required', 'error'));
          return;
        }

        if (!info) {
          badges.appendChild(makeBadge('Header unreadable', 'warn'));
          return;
        }

        var is32Float = (info.audioFormat === 3 || info.bitsPerSample === 32);
        // --- Bit depth ---
        if (info.bitsPerSample === 24 || is32Float) {
          badges.appendChild(makeBadge(
            is32Float ? '32-bit float' : '24-bit',
            'ok'
          ));
        } else {
          badges.appendChild(makeBadge(
            info.bitsPerSample + '-bit — 24-bit or 32-bit float preferred',
            'warn'
          ));
        }

        // --- Sample rate ---
        var sr = info.sampleRate;
        var srLabel = sr >= 1000 ? (sr / 1000).toFixed(1).replace(/\.0$/, '') + ' kHz' : sr + ' Hz';
        if (sr >= 44100) {
          badges.appendChild(makeBadge(srLabel, 'ok'));
        } else {
          badges.appendChild(makeBadge(srLabel + ' — 44.1 kHz or higher preferred', 'warn'));
        }

        // --- True peak (skip for 32-bit float) ---
        if (is32Float) {
          badges.appendChild(makeBadge('Peak scan skipped (32-bit float)', 'info'));
          return;
        }

        if (file.size > PEAK_SCAN_SIZE_LIMIT) {
          badges.appendChild(makeBadge('File too large for browser peak scan — manual review', 'info'));
          return;
        }

        // Show scanning state
        var scanningBadge = makeBadge('Scanning peak…', 'info');
        badges.appendChild(scanningBadge);

        scanTruePeak(file).then(function (result) {
          if (!badges.contains(scanningBadge)) return; // li was replaced
          badges.removeChild(scanningBadge);

          if (result === null) {
            badges.appendChild(makeBadge('Peak scan failed — manual review', 'info'));
            return;
          }

          var dbfs = result.peak > 0 ? 20 * Math.log10(result.peak) : -Infinity;
          var dbfsLabel = isFinite(dbfs) ? dbfs.toFixed(1) + ' dBFS' : '−∞ dBFS';

          if (result.clipping) {
            badges.appendChild(makeBadge('Potential clipping (' + dbfsLabel + ') — please review', 'error'));
          } else if (dbfs > -1.0) {
            badges.appendChild(makeBadge('Peak ' + dbfsLabel + ' — low headroom', 'warn'));
          } else {
            badges.appendChild(makeBadge('Peak ' + dbfsLabel, 'ok'));
          }
        });
      };

      // Read only the first 512 bytes for header
      headerReader.readAsArrayBuffer(file.slice(0, 512));
    });
  }

  // Expose globally so mixing-form.js can call it
  window.MaxcrenFileValidator = { analyzeFiles: analyzeFiles };
})();
