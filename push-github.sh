#!/data/data/com.termux/files/usr/bin/bash
set -e

# Colors
R='\033[0;31m'
G='\033[0;32m'
Y='\033[1;33m'
C='\033[0;36m'
M='\033[0;35m'
W='\033[1;37m'
D='\033[2m'
N='\033[0m'

ASKPASS=$(mktemp)
cleanup() {
  rm -f "$ASKPASS"
  unset GH_TOKEN GH_USER
}
trap cleanup EXIT

clear
printf "\n  ${Y}Noor Al-Huda${N} ${D}·${N} ${C}GitHub Deploy & APK Builder${N}\n"
printf "  ${D}──────────────────────────────────────────${N}\n\n"

# 1. Token input (hidden)
printf "  ${W}Paste your GitHub Token${N} ${D}(hidden for security)${N}\n"
printf "  ${C}› ${N}"
read -r -s GH_TOKEN
echo ""
GH_TOKEN=$(printf "%s" "$GH_TOKEN" | tr -d '[:space:]')

if [ -z "$GH_TOKEN" ]; then
  printf "\n  ${R}✗ No token received. Please copy your token and try again.${N}\n\n"
  exit 1
fi
printf "  ${G}✓${N} ${D}Token received (${#GH_TOKEN} chars)${N}\n\n"

# 2. Fetch GitHub account automatically
printf "  ${D}Fetching GitHub account...${N}\r"
API_TMP=$(mktemp)
HTTP_USER=$(curl -sS -w "%{http_code}" -o "$API_TMP" -H "Authorization: Bearer ${GH_TOKEN}" -H "Accept: application/vnd.github+json" https://api.github.com/user 2>/dev/null || echo "000")
GH_USER=$(node -e "try{const d=JSON.parse(require('fs').readFileSync('$API_TMP','utf8'));console.log(d.login||'')}catch{}" 2>/dev/null || true)
API_MSG=$(node -e "try{const d=JSON.parse(require('fs').readFileSync('$API_TMP','utf8'));console.log(d.message||'')}catch{}" 2>/dev/null || true)
rm -f "$API_TMP"

if [ -z "$GH_USER" ]; then
  if [ "$HTTP_USER" = "000" ]; then
    printf "  ${R}✗ Network error: cannot reach api.github.com (check internet).${N}\n\n"
  elif [ "$HTTP_USER" = "401" ]; then
    printf "  ${R}✗ HTTP 401: Token is revoked, expired, or copied wrong.${N}\n\n"
  else
    printf "  ${R}✗ HTTP %s: %s${N}\n\n" "$HTTP_USER" "${API_MSG:-Check token permissions}"
  fi
  exit 1
fi
printf "  ${G}✓${N} Account detected: ${Y}${GH_USER}${N}          \n"

# 3. Defaults
GH_REPO="Noor-Al-Huda"
GH_BRANCH="main"
GH_MSG="Update Noor Al-Huda Islamic App"
GH_PRIVATE="false"

# Check if origin already points to a repo
EXISTING_ORIGIN=$(git remote get-url origin 2>/dev/null || true)
if [ -n "$EXISTING_ORIGIN" ]; then
  DETECTED_REPO=$(echo "$EXISTING_ORIGIN" | sed -E 's#.*/([^/]+)\.git$#\1#')
  [ -n "$DETECTED_REPO" ] && GH_REPO="$DETECTED_REPO"
fi

# Fetch real visibility if repo already exists
REPO_META=$(curl -sf -H "Authorization: token ${GH_TOKEN}" "https://api.github.com/repos/${GH_USER}/${GH_REPO}" 2>/dev/null || true)
if [ -n "$REPO_META" ]; then
  REPO_EXISTS="true"
  GH_PRIVATE=$(printf "%s" "$REPO_META" | node -e "try{const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.private?'true':'false')}catch{console.log('false')}")
else
  REPO_EXISTS="false"
fi

# 4. Interactive confirmation & settings menu
while true; do
  VIS_LABEL="${G}Public (Direct APK Link)${N}"
  [ "$GH_PRIVATE" = "true" ] && VIS_LABEL="${Y}Private (Login required)${N}"
  STATUS_LABEL="${C}Will update existing repo${N}"
  [ "$REPO_EXISTS" = "false" ] && STATUS_LABEL="${M}Will create new repo${N}"

  printf "\n  ${D}──────────────────────────────────────────${N}\n"
  printf "  ${W}Deployment Settings${N}\n\n"
  printf "  ${D}Account    :${N} ${Y}${GH_USER}${N}\n"
  printf "  ${D}Repository :${N} ${W}${GH_REPO}${N} ${D}(${N}${STATUS_LABEL}${D})${N}\n"
  printf "  ${D}Visibility :${N} ${VIS_LABEL}\n"
  printf "  ${D}Branch     :${N} ${C}${GH_BRANCH}${N}\n"
  printf "  ${D}Message    :${N} ${W}${GH_MSG}${N}\n"
  printf "  ${D}──────────────────────────────────────────${N}\n"
  printf "  ${G}[Enter]${N} Confirm & Upload\n"
  printf "  ${C}[1]${N}     Change repository name\n"
  printf "  ${C}[2]${N}     Change commit message\n"
  printf "  ${C}[3]${N}     Toggle visibility (Public / Private)\n"
  printf "  ${R}[4]${N}     Cancel\n\n"
  printf "  ${C}Select › ${N}"
  read -r CHOICE

  case "$CHOICE" in
    "")
      break
      ;;
    "1")
      printf "  ${C}New repo name › ${N}"
      read -r NEW_REPO
      NEW_REPO=$(echo "$NEW_REPO" | tr ' ' '-' | sed 's/[^A-Za-z0-9._-]//g')
      if [ -n "$NEW_REPO" ]; then
        GH_REPO="$NEW_REPO"
        REPO_META=$(curl -sf -H "Authorization: token ${GH_TOKEN}" "https://api.github.com/repos/${GH_USER}/${GH_REPO}" 2>/dev/null || true)
        if [ -n "$REPO_META" ]; then
          REPO_EXISTS="true"
          GH_PRIVATE=$(printf "%s" "$REPO_META" | node -e "try{const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.private?'true':'false')}catch{console.log('false')}")
        else
          REPO_EXISTS="false"
        fi
      fi
      ;;
    "2")
      printf "  ${C}New commit message › ${N}"
      read -r NEW_MSG
      [ -n "$NEW_MSG" ] && GH_MSG="$NEW_MSG"
      ;;
    "3")
      if [ "$GH_PRIVATE" = "true" ]; then
        GH_PRIVATE="false"
      else
        GH_PRIVATE="true"
      fi
      ;;
    "4")
      printf "\n  ${Y}Cancelled.${N}\n\n"
      exit 0
      ;;
    *)
      printf "  ${R}Invalid choice. Press Enter or 1-4.${N}\n"
      ;;
  esac
done

# 5. Create or update repo visibility
if [ "$REPO_EXISTS" = "false" ]; then
  printf "\n  ${C}Creating repository ${GH_REPO}...${N}\n"
  curl -sf -X POST -H "Authorization: token ${GH_TOKEN}" \
    -H "Accept: application/vnd.github+json" \
    https://api.github.com/user/repos \
    -d "{\"name\":\"${GH_REPO}\",\"private\":${GH_PRIVATE}}" >/dev/null || {
      printf "  ${R}✗ Failed to create repository.${N}\n\n"
      exit 1
    }
  printf "  ${G}✓${N} Repository created.\n"
else
  # Sync visibility only if changed
  CUR_PRIV=$(printf "%s" "$REPO_META" | node -e "try{const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.private?'true':'false')}catch{console.log('false')}")
  if [ "$CUR_PRIV" != "$GH_PRIVATE" ]; then
    curl -sf -X PATCH -H "Authorization: token ${GH_TOKEN}" \
      -H "Accept: application/vnd.github+json" \
      "https://api.github.com/repos/${GH_USER}/${GH_REPO}" \
      -d "{\"private\":${GH_PRIVATE}}" >/dev/null || true
    printf "  ${G}✓${N} Visibility updated.\n"
  fi
fi

# 6. Git commit & push (token stays in memory only)
if [ ! -d ".git" ]; then
  git init -b "$GH_BRANCH" >/dev/null
fi

git config user.name "$GH_USER"
git config user.email "${GH_USER}@users.noreply.github.com"
git add .
git commit -m "$GH_MSG" >/dev/null 2>&1 || printf "  ${D}No new changes to commit (pushing current commit).${N}\n"

LOCAL_SHA=$(git rev-parse HEAD)

cat <<'HELPER' > "$ASKPASS"
#!/bin/sh
case "$1" in
  *Username*) printf '%s\n' "$GH_USER" ;;
  *Password*) printf '%s\n' "$GH_TOKEN" ;;
esac
HELPER
chmod 700 "$ASKPASS"

git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/${GH_USER}/${GH_REPO}.git"

export GH_USER GH_TOKEN
printf "\n  ${C}Uploading to GitHub...${N}\n"
GIT_ASKPASS="$ASKPASS" GIT_TERMINAL_PROMPT=0 git push -u origin "$GH_BRANCH" --force -q
printf "  ${G}✓${N} Upload complete ${D}(token not saved on device)${N}\n\n"

# 7. Watch GitHub Actions build live
printf "  ${C}Waiting for Android APK build to start...${N}\n"
RUN_ID=""
RUN_URL=""
START_TIME=$(date +%s)
FRAMES=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
IDX=0

for _ in $(seq 1 30); do
  RUN_JSON=$(curl -sf -H "Authorization: token ${GH_TOKEN}" \
    "https://api.github.com/repos/${GH_USER}/${GH_REPO}/actions/runs?branch=${GH_BRANCH}&per_page=5" 2>/dev/null || true)
  PARSED=$(printf "%s" "$RUN_JSON" | node -e "
    try {
      const d = JSON.parse(require('fs').readFileSync(0,'utf8'));
      const r = (d.workflow_runs || []).find(x => x.head_sha === '${LOCAL_SHA}');
      if (r) console.log(r.id + '|' + r.status + '|' + (r.conclusion || '') + '|' + r.html_url);
    } catch {}
  " 2>/dev/null || true)
  if [ -n "$PARSED" ]; then
    RUN_ID=$(echo "$PARSED" | cut -d'|' -f1)
    RUN_URL=$(echo "$PARSED" | cut -d'|' -f4)
    break
  fi
  sleep 3
done

if [ -z "$RUN_ID" ]; then
  printf "  ${Y}!${N} Build is queued or delayed. Check Actions here:\n\n"
  FINAL_URL="https://github.com/${GH_USER}/${GH_REPO}/actions"
  printf "  ${D}╭────────────────────────────────────────────────────────╮${N}\n"
  printf "\n  ${G}${FINAL_URL}${N}\n\n"
  printf "  ${D}╰────────────────────────────────────────────────────────╯${N}\n\n"
  exit 0
fi

# Poll until finished
CONCLUSION=""
while true; do
  ELAPSED=$(( $(date +%s) - START_TIME ))
  SPIN="${FRAMES[$IDX]}"
  IDX=$(( (IDX + 1) % ${#FRAMES[@]} ))

  RUN_JSON=$(curl -sf -H "Authorization: token ${GH_TOKEN}" \
    "https://api.github.com/repos/${GH_USER}/${GH_REPO}/actions/runs/${RUN_ID}" 2>/dev/null || true)
  PARSED=$(printf "%s" "$RUN_JSON" | node -e "
    try {
      const r = JSON.parse(require('fs').readFileSync(0,'utf8'));
      console.log(r.status + '|' + (r.conclusion || '') + '|' + (r.html_url || ''));
    } catch {}
  " 2>/dev/null || true)

  STATUS=$(echo "$PARSED" | cut -d'|' -f1)
  CONCLUSION=$(echo "$PARSED" | cut -d'|' -f2)
  [ -n "$(echo "$PARSED" | cut -d'|' -f3)" ] && RUN_URL=$(echo "$PARSED" | cut -d'|' -f3)

  if [ "$STATUS" = "completed" ]; then
    printf "\r                                                                \r"
    break
  fi

  MINS=$(( ELAPSED / 60 ))
  SECS=$(( ELAPSED % 60 ))
  printf "\r  ${Y}${SPIN}${N} Building Android APK... ${D}[%s]${N} ${C}%02d:%02d${N}  " "${STATUS:-queued}" "$MINS" "$SECS"
  sleep 5
done

if [ "$CONCLUSION" = "success" ]; then
  TOTAL_TIME=$(( $(date +%s) - START_TIME ))
  MINS=$(( TOTAL_TIME / 60 ))
  SECS=$(( TOTAL_TIME % 60 ))
  printf "  ${G}✓ Build Completed Successfully!${N} ${D}(%02d:%02d)${N}\n\n" "$MINS" "$SECS"

  if [ "$GH_PRIVATE" = "false" ]; then
    DOWNLOAD_URL="https://github.com/${GH_USER}/${GH_REPO}/releases/download/latest/Noor-Al-Huda.apk"
    printf "  ${W}Direct APK Download Link ${D}(copy & open in browser):${N}\n"
  else
    DOWNLOAD_URL="$RUN_URL"
    printf "  ${W}Actions Download Link ${D}(private repo - login required):${N}\n"
  fi

  # Clean isolated box for one-tap copy
  printf "  ${G}╭────────────────────────────────────────────────────────────╮${N}\n"
  printf "\n"
  printf "%s\n" "$DOWNLOAD_URL"
  printf "\n"
  printf "  ${G}╰────────────────────────────────────────────────────────────╯${N}\n\n"
else
  printf "  ${R}✗ Build Failed (${CONCLUSION}).${N}\n"
  printf "  ${W}Check logs here:${N}\n"
  printf "  ${R}╭────────────────────────────────────────────────────────────╮${N}\n"
  printf "\n"
  printf "%s\n" "$RUN_URL"
  printf "\n"
  printf "  ${R}╰────────────────────────────────────────────────────────────╯${N}\n\n"
  exit 1
fi
