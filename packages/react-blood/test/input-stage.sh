#!/usr/bin/env bash
# Real compositor input against input-app.tsx on the private desktop. Prints what React heard.
#   NOCHROME_HOST=.cache/host-input packages/react-blood/test/input-stage.sh
cd "$(dirname "$0")/../../.." || exit 1
source scripts/env.sh
exec 8>.cache/stage.lock; flock 8
scripts/stage up >/dev/null || exit 1
S="scripts/stage run"; LOG=.cache/tmp/input-app.log; : >"$LOG"
$S bun packages/react-blood/test/input-app.tsx >"$LOG" 2>&1 8>&- & APP=$!
trap 'kill $APP 2>/dev/null' EXIT
for _ in $(seq 100); do grep -q ready "$LOG" && break; sleep .1; done
sleep .5
read -r X Y < <($S hyprctl clients -j | bun -e 'const c=JSON.parse(await Bun.stdin.text()).find(c=>c.title==="input"); console.log(c.at.join(" "))')
echo "window at $X $Y"
P() { local a=("$@"); $S .cache/tools/pointer "${a[@]}" >/dev/null 2>&1; }
at() { echo "$1 $((X + $2)) $((Y + $3))"; }
part() { sleep .4; echo "== $1"; tail -n +"$((SEEN + 1))" "$LOG"; SEEN=$(wc -l <"$LOG"); }
SEEN=$(wc -l <"$LOG")

P $(at click 100 40); part "click the field"
LINE="the quick brown fox jumps over the lazy dog 0123456789 abcdef"
$S wtype "$LINE"; sleep .6
echo "== typed ${#LINE} characters fast"; tail -1 "$LOG"; [ "$(grep '^text' "$LOG" | tail -1)" = "text \"$LINE\"" ] && echo "React has all of it" || echo "REACT DIFFERS"
$S grim .cache/tmp/input-1.png; SEEN=$(wc -l <"$LOG")
$S wtype -M ctrl a c -m ctrl; sleep .2; $S wtype -k End -M ctrl v -m ctrl; sleep .3
[ "$(grep '^text' "$LOG" | tail -1)" = "text \"$LINE$LINE\"" ] && echo "copy and paste: ok" || part "COPY AND PASTE DIFFER"
SEEN=$(wc -l <"$LOG")
$S wtype -M ctrl a -m ctrl -k BackSpace; part "select all, backspace"
$S wtype "bc" -k Home "a" -k Return; part "Home, a, Enter"
P $(at click 100 96); $S wtype "Hello wide World"; part "a field React rewrites"
$S wtype -k Home -k Right -k Right "zz"; part "typing inside it"
$S grim .cache/tmp/input-2.png
$S wtype -k Left -k space -k Escape; part "Escape leaves the field"
$S wtype -k space -k Left / 7 -M ctrl f -m ctrl -k F5; part "window keys"
P $(at click 100 152); part "click the button"
$S wtype -k space -k Return; part "Space and Enter on it"
P $(at click 100 208) sleep 60 $(at click 100 208); part "double click"
# A new virtual pointer needs a moment and a second move before the window knows where it is.
P $(at move 100 250) sleep 300 $(at move 120 254) sleep 100 $(at drag 120 254) $((X + 620)) $((Y + 400)) sleep 100; part "drag from the slider to outside"
$S grim .cache/tmp/input-3.png
P $(at move 100 320) sleep 300 $(at move 100 330) $(at wheel 100 330) 5 sleep 400 $(at click 100 330); part "wheel, then click a line"
$S wtype -k Tab -k Tab x; part "Tab, Tab, x"
P $(at move 100 140) sleep 300 $(at move 100 152) sleep 1500 & sleep 1; $S grim -c .cache/tmp/input-4.png; wait $!
echo "alive: $(kill -0 $APP 2>/dev/null && echo yes || echo no)"
