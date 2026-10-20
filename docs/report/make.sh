#!/usr/bin/env bash
# Rebuilds the project report: snippets -> docx (pass 1) -> render -> page numbers -> docx (pass 2) -> final PDF.
# Needs: node + docx (NODE_PATH), python with matplotlib/Pillow not required here, Docker image px-lo (LibreOffice + poppler).
set -e
cd "$(dirname "$0")"
WIN="$(pwd -W)"
export NODE_PATH="${NODE_PATH:-/c/Users/pavit/AppData/Local/Temp/claude/C--Users-pavit-OneDrive-Desktop-FSD/a1feb92c-407e-4ed7-a70f-3cd3a3ee4bdc/scratchpad/node/node_modules}"
mkdir -p out
python snippets.py > /dev/null
render() {
  cp PredictiveX_Project_Report.docx out/report.docx
  cp toc_entries.json out/
  MSYS_NO_PATHCONV=1 docker run --rm -v "$WIN/out:/t" -v "$WIN/out/fonts:/usr/share/fonts/truetype/msfonts:ro" -v "$WIN/compute_pages.py:/c.py" px-lo sh -c "fc-cache -f >/dev/null 2>&1; cd /t && soffice --headless --convert-to pdf report.docx >/dev/null 2>&1; pdfinfo report.pdf | grep Pages; pdftotext -layout report.pdf report.txt; python3 /c.py /t"
  cp out/pages.json .
}
rm -f pages.json
node build_report.js | tail -1
echo "--- pass 1"; render
node build_report.js | tail -1
echo "--- pass 2"; render
node build_report.js | tail -1
echo "--- pass 3 (verify)"; render
cp out/report.pdf PredictiveX_Project_Report.pdf
