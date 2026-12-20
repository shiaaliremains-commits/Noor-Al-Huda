#!/data/data/com.termux/files/usr/bin/bash
set -e

echo "==========================================="
echo "  تحميل/تحديث المشروع من GitHub تلقائياً"
echo "==========================================="
read -sp "الصق التوكن (GitHub Token) ثم اضغط Enter [مخفي]: " GH_TOKEN
echo ""

ASKPASS=$(mktemp)
trap 'rm -f "$ASKPASS"; unset GH_TOKEN GH_USER' EXIT

GH_USER=$(curl -sf -H "Authorization: token ${GH_TOKEN}" https://api.github.com/user | node -e "const d = require('fs').readFileSync(0,'utf8'); console.log(JSON.parse(d).login || '');" 2>/dev/null || true)
if [ -z "$GH_USER" ]; then
  echo "❌ التوكن غير صالح."
  exit 1
fi
echo "✅ الحساب: ${GH_USER}"

read -p "اسم المستودع (اضغط Enter للافتراضي: Noor-Al-Huda): " GH_REPO
GH_REPO=${GH_REPO:-Noor-Al-Huda}
GH_REPO=$(echo "$GH_REPO" | tr ' ' '-' | sed 's/[^A-Za-z0-9._-]//g')

cat <<'HELPER' > "$ASKPASS"
#!/bin/sh
case "$1" in
  *Username*) printf '%s\n' "$GH_USER" ;;
  *Password*) printf '%s\n' "$GH_TOKEN" ;;
esac
HELPER
chmod 700 "$ASKPASS"

export GH_USER GH_TOKEN
if [ -d ".git" ]; then
  git remote remove origin 2>/dev/null || true
  git remote add origin "https://github.com/${GH_USER}/${GH_REPO}.git"
  GIT_ASKPASS="$ASKPASS" GIT_TERMINAL_PROMPT=0 git pull origin main
else
  GIT_ASKPASS="$ASKPASS" GIT_TERMINAL_PROMPT=0 git clone "https://github.com/${GH_USER}/${GH_REPO}.git" .
fi
echo "✅ تم التحميل/التحديث بنجاح!"
