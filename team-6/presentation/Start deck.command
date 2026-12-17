#!/bin/zsh
# Double-click to present offline: serves the deck on :4411 and opens it.
# serve.py supports byte ranges, so the video clips can jump to the right moment.
DECK="$(cd "$(dirname "$0")" && pwd)"
if ! curl -s -o /dev/null http://127.0.0.1:4411/index.html; then
  (nohup python3 "$DECK/serve.py" "$DECK" 4411 > /tmp/grid-deck.log 2>&1 &)
fi
for i in {1..20}; do curl -s -o /dev/null http://127.0.0.1:4411/index.html && break; sleep 0.3; done
open "http://127.0.0.1:4411/index.html"
