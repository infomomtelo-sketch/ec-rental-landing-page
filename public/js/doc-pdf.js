// Download a document as a real PDF file (works on iPhone, where window.print() is unreliable).
// ECPdf.fromHtml(html, title) draws the document at letter-page width, one page per sheet, and saves "<title>.pdf".
// The PDF tool is about 1 MB, so it is only fetched the first time someone taps Download PDF.
(function() {
  var loading = null;
  function load() {
    if (window.html2pdf) return Promise.resolve();
    if (loading) return loading;
    loading = new Promise(function(resolve, reject) {
      var s = document.createElement('script');
      s.src = '/vendor/html2pdf/html2pdf.bundle.min.js';
      s.onload = function() { resolve(); };
      s.onerror = function() { loading = null; reject(new Error('Could not load the PDF tool. Check your connection and try again.')); };
      document.head.appendChild(s);
    });
    return loading;
  }
  function fileName(title) {
    var t = String(title || 'document').replace(/[^A-Za-z0-9 _-]+/g, ' ').trim().replace(/\s+/g, '-').slice(0, 60);
    return (t || 'document') + '.pdf';
  }
  function fromHtml(html, title) {
    var holder = document.createElement('div');
    holder.setAttribute('aria-hidden', 'true');
    holder.style.cssText = 'position:fixed;left:-10000px;top:0;width:7.1in;pointer-events:none';
    holder.innerHTML = '<div class="pdf-root" style="width:7.1in;background:#fff">' + html + '</div>';
    document.body.appendChild(holder);
    var cleanup = function() { if (holder.parentNode) holder.parentNode.removeChild(holder); };
    return load().then(function() {
      return window.html2pdf().set({
        margin: [0.6, 0.7, 0.6, 0.7],
        filename: fileName(title),
        image: { type: 'jpeg', quality: 0.96 },
        html2canvas: { scale: 2, backgroundColor: '#ffffff', useCORS: true, windowWidth: 682 },
        jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' },
        pagebreak: { mode: ['css', 'legacy'], avoid: ['.sigs', '.sig-row', 'tr', 'h2', 'h3'] }
      }).from(holder.firstChild).save();
    }).then(cleanup, function(err) { cleanup(); throw err; });
  }
  window.ECPdf = { fromHtml: fromHtml, fileName: fileName };
})();
