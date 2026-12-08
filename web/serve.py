"""Run the website in the background (no console window); output goes to reports/web.log."""
import os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
log = open(os.path.join(ROOT, "reports", "web.log"), "a", buffering=1, encoding="utf-8")
sys.stdout = sys.stderr = log
sys.path.insert(0, os.path.join(ROOT, "web"))
import app
app.app.run(host="127.0.0.1", port=int(os.environ.get("PORT", 5000)), debug=False)
